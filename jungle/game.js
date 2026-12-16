/*
 * Jungle Game: board UI, turns, and live two-player matches.
 *
 * Modes
 *  - local:  two people take turns on one device (the default).
 *  - online: one player creates a game and gets a short key; the other enters
 *            it to join.
 *
 * How two players get connected (tried in this order when joining):
 *  1. Same browser, different tabs → BroadcastChannel. Instant, needs no
 *     internet and no server. Requires both tabs on the same origin (e.g. both
 *     on http://localhost:8000 or both on the live site).
 *  2. Different browsers / devices → WebRTC via PeerJS. PeerJS's free public
 *     server only introduces the two players; moves then travel directly
 *     between them. Needs internet; some strict networks block it.
 *
 * Fairness: when a game starts the host flips two coins — which colour the
 * host plays, and which colour moves first — then tells the guest.
 * Both browsers check every move with rules.js; if they ever disagree, the
 * guest asks the host for the authoritative game state.
 */
(function () {
  'use strict';
  const R = window.JungleRules;
  const root = document.getElementById('jungle-game');
  if (!R || !root) return;

  const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const ID_PREFIX = 'evw-jungle-';          // PeerJS id = prefix + key
  const TAB_PREFIX = 'evw-jungle-tab-';     // BroadcastChannel name = prefix + key
  const KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
  const KEY_LENGTH = 5;
  const JOIN_TIMEOUT = 15000;
  const NAMES = { blue: 'Blue', red: 'Red' };
  const REASONS = {
    den: 'by reaching the den',
    wipeout: 'by capturing every animal',
    stuck: 'by leaving no legal moves',
  };

  const $ = (sel) => root.querySelector(sel);
  const board = $('[data-board]');
  const ui = {
    status: $('[data-status]'),
    sub: $('[data-sub]'),
    lobby: $('[data-lobby]'),
    ingame: $('[data-ingame]'),
    joinForm: $('[data-join]'),
    keyInput: $('[data-key-input]'),
    hostBtn: $('[data-host]'),
    localBtn: $('[data-local-reset]'),
    rematchBtn: $('[data-rematch]'),
    leaveBtn: $('[data-leave]'),
    capturedBlue: $('[data-captured="blue"]'),
    capturedRed: $('[data-captured="red"]'),
  };

  let state = R.newGame();
  let mode = 'local';          // 'local' | 'hosting' | 'joining' | 'online'
  let mySide = null;           // online only
  let selected = null;         // id of the selected piece
  let gameKey = null, notice = null, progress = '';
  const net = { myId: null, tab: null, peer: null, link: null, web: 'off', timer: null };

  // ───────── Board ─────────
  const cells = [];
  for (let i = 0; i < R.COLS * R.ROWS; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'jg-cell';
    b.addEventListener('click', () => onCellClick(b));
    board.appendChild(b);
    cells.push(b);
  }

  // Each online player sees their own animals at the bottom.
  const flipped = () => mode === 'online' && mySide === 'blue';
  const cellCoords = (i) => {
    let x = i % R.COLS, y = Math.floor(i / R.COLS);
    if (flipped()) { x = R.COLS - 1 - x; y = R.ROWS - 1 - y; }
    return [x, y];
  };
  const canControl = (side) =>
    !state.winner && side === state.turn && (mode === 'local' || (mode === 'online' && side === mySide));

  function onCellClick(btn) {
    const [x, y] = btn.dataset.xy.split(',').map(Number);
    const piece = R.pieceAt(state, x, y);
    const sel = selected && state.pieces.find((p) => p.id === selected);
    if (sel) {
      const move = R.legalMoves(state, sel).find((m) => m.x === x && m.y === y);
      if (move) { makeMove([sel.x, sel.y], [x, y]); return; }
    }
    selected = piece && canControl(piece.side) && piece.id !== selected ? piece.id : null;
    render();
  }

  function makeMove(from, to) {
    const n = state.moveNo;
    const next = R.applyMove(state, from, to);
    if (!next) return;
    state = next;
    selected = null;
    if (mode === 'online') send({ t: 'move', from, to, n });
    render();
  }

  // ───────── Rendering ─────────
  function render() {
    const sel = selected && state.pieces.find((p) => p.id === selected);
    const targets = sel ? R.legalMoves(state, sel) : [];
    cells.forEach((btn, i) => {
      const [x, y] = cellCoords(i);
      btn.dataset.xy = `${x},${y}`;
      const piece = R.pieceAt(state, x, y);
      const target = targets.find((m) => m.x === x && m.y === y);
      const den = R.denOf(x, y);
      const isLast = state.last && [state.last.from, state.last.to].some(([lx, ly]) => lx === x && ly === y);

      btn.className = 'jg-cell'
        + (R.isRiver(x, y) ? ' river' : '')
        + (R.isTrap(x, y) ? ' trap' : '')
        + (den ? ' den' : '')
        + (isLast ? ' last' : '')
        + (piece && canControl(piece.side) ? ' mine' : '')
        + (sel && piece && sel.id === piece.id ? ' selected' : '')
        + (target ? ' target' + (target.capture ? ' capture' : '') : '');

      const terrain = R.isRiver(x, y) ? 'river' : R.isTrap(x, y) ? 'trap' : den ? `${NAMES[den]} den` : '';
      const col = 'ABCDEFG'[x];
      if (piece) {
        const a = R.ANIMALS[piece.rank];
        btn.innerHTML = `<span class="jg-piece ${piece.side}" aria-hidden="true">${a.emoji}<small><span>${piece.rank}</span></small></span>`;
        btn.setAttribute('aria-label', `${col}${y + 1}: ${NAMES[piece.side]} ${a.name}${terrain ? ', on ' + terrain : ''}${target ? ', capture' : ''}`);
      } else {
        btn.innerHTML = '';
        btn.setAttribute('aria-label', `${col}${y + 1}${terrain ? ': ' + terrain : ''}${target ? ', move here' : ''}`);
      }
    });

    const caps = (side) => state.captured[side].map((r) => R.ANIMALS[r].emoji).join(' ');
    ui.capturedBlue.textContent = caps('blue') || '–';
    ui.capturedRed.textContent = caps('red') || '–';
    renderStatus();
  }

  const keyChip = () => `<span class="jg-key">${gameKey}</span>`;
  const WEB_LABEL = {
    off: '',
    connecting: 'Other devices: connecting…',
    ready: 'Other devices: ready',
    unavailable: 'Other devices: unavailable right now (tabs in this browser still work)',
  };

  function renderStatus() {
    let status, sub = '';
    const coin = state.moveNo === 0 && !state.winner ? `Coin toss: ${NAMES[state.firstTurn || state.turn]} goes first. ` : '';
    if (mode === 'hosting') {
      status = 'Waiting for a friend…';
      sub = `Share this key: ${keyChip()} <button type="button" class="jg-btn ghost jg-copy" data-copy>Copy</button>`
        + `<span class="jg-net">Tabs in this browser: ready${WEB_LABEL[net.web] ? ' · ' + WEB_LABEL[net.web] : ''}</span>`;
    } else if (mode === 'joining') {
      status = 'Joining…';
      sub = `Looking for game ${keyChip()}<span class="jg-net">${progress}</span>`;
    } else if (state.winner) {
      status = mode === 'online' ? (state.winner === mySide ? 'You win!' : 'You lose.') : `${NAMES[state.winner]} wins!`;
      sub = `${NAMES[state.winner]} won ${REASONS[state.reason] || ''}.`;
    } else if (mode === 'online') {
      status = state.turn === mySide ? 'Your turn' : 'Opponent’s turn';
      const via = net.link && net.link.kind === 'tab' ? 'connected between tabs' : 'connected online';
      sub = `${coin}You are ${NAMES[mySide]} · ${via} · key ${keyChip()}`;
    } else {
      status = `${NAMES[state.turn]} to move`;
      sub = `${coin}Playing on this device.`;
    }
    if (notice) sub = `<span class="jg-notice">${notice}</span>`;
    ui.status.textContent = status;
    ui.sub.innerHTML = sub;
    const copy = ui.sub.querySelector('[data-copy]');
    if (copy) copy.addEventListener('click', () => {
      if (navigator.clipboard) navigator.clipboard.writeText(gameKey).then(() => { copy.textContent = 'Copied'; });
    });

    ui.lobby.hidden = mode !== 'local';
    ui.ingame.hidden = mode === 'local';
    ui.rematchBtn.hidden = mode !== 'online';
    ui.rematchBtn.textContent = state.winner ? 'Rematch' : 'Restart game';
    ui.leaveBtn.textContent = mode === 'online' ? 'Leave game' : 'Cancel';
  }

  // ───────── Links: one interface over two transports ─────────
  // A link has: kind, send(msg), on('data'|'close', fn), close().

  function tabLink(channel, myId, theirId) {
    const handlers = { data() {}, close() {} };
    let lastSeen = Date.now(), closed = false;
    const post = (body) => channel.postMessage({ from: myId, to: theirId, body });
    const listener = (e) => {
      const m = e.data;
      if (!m || m.to !== myId || m.from !== theirId || !m.body) return;
      lastSeen = Date.now();
      if (m.body.t === 'ping') return;
      if (m.body.t === 'bye') { stop(); handlers.close(); return; }
      handlers.data(m.body);
    };
    // BroadcastChannel has no "closed" event, so use a heartbeat.
    const heartbeat = setInterval(() => {
      post({ t: 'ping' });
      if (Date.now() - lastSeen > 10000) { stop(); handlers.close(); }
    }, 3000);
    function stop() {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      channel.removeEventListener('message', listener);
    }
    channel.addEventListener('message', listener);
    return {
      kind: 'tab',
      send: (msg) => { if (!closed) post(msg); },
      on: (ev, fn) => { handlers[ev] = fn; },
      close: () => { if (!closed) post({ t: 'bye' }); stop(); },
    };
  }

  function peerLink(conn) {
    const handlers = { data() {}, close() {} };
    conn.on('data', (d) => handlers.data(d));
    conn.on('close', () => handlers.close());
    conn.on('error', () => handlers.close());
    return {
      kind: 'peer',
      send: (msg) => { if (conn.open) conn.send(msg); },
      on: (ev, fn) => { handlers[ev] = fn; },
      close: () => { try { conn.close(); } catch (_) { /* already closed */ } },
    };
  }

  const send = (msg) => { if (net.link) net.link.send(msg); };

  function useLink(link) {
    net.link = link;
    link.on('data', onMessage);
    link.on('close', () => { if (net.link === link) onOpponentLeft(); });
  }

  // ───────── Helpers ─────────
  function loadPeerJS() {
    if (window.Peer) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = PEERJS_URL;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Couldn’t load the connection library.'));
      document.head.appendChild(s);
    });
  }

  const randomString = (n, alphabet) =>
    Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => alphabet[b % alphabet.length]).join('');
  const newKey = () => randomString(KEY_LENGTH, KEY_ALPHABET);
  const hasTabs = 'BroadcastChannel' in window;

  function teardown() {
    clearTimeout(net.timer);
    const { link, tab, peer } = net;
    net.link = null; net.tab = null; net.peer = null; net.web = 'off';
    try { link && link.close(); } catch (_) { /* ignore */ }
    try { tab && tab.close(); } catch (_) { /* ignore */ }
    try { peer && peer.destroy(); } catch (_) { /* ignore */ }
  }

  let noticeTimer = null;
  function backToLocal(message) {
    teardown();
    mode = 'local'; mySide = null; gameKey = null; selected = null; progress = '';
    state = R.newGame();
    notice = message || null;
    render();
    clearTimeout(noticeTimer);
    if (message) noticeTimer = setTimeout(() => { notice = null; renderStatus(); }, 7000);
  }
  const fail = (message) => backToLocal(message);

  // ───────── Hosting ─────────
  function hostGame() {
    teardown();
    notice = null; mode = 'hosting'; mySide = null; selected = null;
    net.myId = 'host';
    openHost(newKey());
    render();
  }

  function openHost(key) {
    gameKey = key;

    // 1) Same-browser tabs.
    if (hasTabs) {
      const ch = new BroadcastChannel(TAB_PREFIX + key);
      ch.addEventListener('message', (e) => {
        const m = e.data;
        if (!m || m.to !== 'host' || !m.body || m.body.t !== 'hello') return;
        if (net.link) { ch.postMessage({ from: 'host', to: m.from, body: { t: 'full' } }); return; }
        useLink(tabLink(ch, 'host', m.from));
        ch.postMessage({ from: 'host', to: m.from, body: { t: 'welcome' } });
      });
      net.tab = ch;
    }

    // 2) Other devices.
    net.web = 'connecting';
    loadPeerJS().then(() => {
      if (mode !== 'hosting' || gameKey !== key) return;
      const peer = new window.Peer(ID_PREFIX + key);
      net.peer = peer;
      peer.on('open', () => { net.web = 'ready'; renderStatus(); });
      peer.on('error', (e) => {
        if (e.type === 'unavailable-id' && mode === 'hosting' && !net.link) {
          // Someone else holds this key: pick a new one for both transports.
          const old = net.tab; net.tab = null;
          try { old && old.close(); } catch (_) { /* ignore */ }
          try { peer.destroy(); } catch (_) { /* ignore */ }
          openHost(newKey()); render();
          return;
        }
        if (!net.link || net.link.kind === 'peer') { net.web = 'unavailable'; renderStatus(); }
      });
      peer.on('disconnected', () => { if (mode === 'hosting') { net.web = 'unavailable'; renderStatus(); } });
      peer.on('connection', (c) => {
        if (net.link) {
          c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); });
          return;
        }
        c.on('open', () => { if (!net.link) useLink(peerLink(c)); });
      });
    }).catch(() => { net.web = 'unavailable'; renderStatus(); });
  }

  // Host: start (or restart) a match with fresh coin tosses.
  function startMatch() {
    mySide = R.randomSide();
    state = R.newGame(R.randomSide());
    mode = 'online'; selected = null; notice = null;
    send({ t: 'start', state, you: R.other(mySide) });
    render();
  }

  function onOpponentLeft() {
    if (net.myId === 'host') {
      net.link = null;
      mode = 'hosting'; mySide = null; selected = null; state = R.newGame();
      render();
      notice = 'Your opponent left. Waiting for someone to join with the same key…';
      renderStatus();
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { notice = null; renderStatus(); }, 7000);
    } else {
      backToLocal('The other player left the game.');
    }
  }

  // ───────── Joining ─────────
  async function joinGame(rawKey) {
    const key = rawKey.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (key.length !== KEY_LENGTH) {
      notice = `Keys are ${KEY_LENGTH} characters long.`; renderStatus(); return;
    }
    teardown();
    notice = null; mode = 'joining'; gameKey = key;
    net.myId = randomString(10, KEY_ALPHABET);
    progress = 'Checking other tabs in this browser…';
    render();

    if (await joinViaTab(key)) return;
    if (mode !== 'joining' || gameKey !== key) return;

    progress = 'Not open in this browser. Looking on other devices…';
    renderStatus();
    try { await loadPeerJS(); } catch (e) { fail(`${e.message} Check your internet connection.`); return; }
    if (mode !== 'joining' || gameKey !== key) return;

    const peer = new window.Peer();
    net.peer = peer;
    peer.on('open', () => {
      progress = 'Found the matchmaking server. Connecting to your friend…';
      renderStatus();
      const c = peer.connect(ID_PREFIX + key, { reliable: true });
      c.on('open', () => { useLink(peerLink(c)); send({ t: 'ready' }); });
    });
    peer.on('error', (e) => {
      if (mode !== 'joining' && mode !== 'online') return;
      if (e.type === 'peer-unavailable') fail(`No game found with key ${key}. Check the key, and that the other player’s page is still open.`);
      else if (mode === 'joining') fail(`Couldn’t connect (${e.type}). Please try again.`);
    });
    net.timer = setTimeout(() => {
      if (mode === 'joining' && gameKey === key) {
        fail('Couldn’t reach the other player. Their network may block direct connections; try the same Wi-Fi, or two tabs in one browser.');
      }
    }, JOIN_TIMEOUT);
  }

  function joinViaTab(key) {
    return new Promise((resolve) => {
      if (!hasTabs) { resolve(false); return; }
      const ch = new BroadcastChannel(TAB_PREFIX + key);
      const me = net.myId;
      const done = (ok) => { clearTimeout(t); ch.removeEventListener('message', onMsg); if (!ok) ch.close(); resolve(ok); };
      const onMsg = (e) => {
        const m = e.data;
        if (!m || m.to !== me || m.from !== 'host' || !m.body) return;
        if (m.body.t === 'welcome') {
          net.tab = ch;
          useLink(tabLink(ch, me, 'host'));
          send({ t: 'ready' });
          done(true);
        } else if (m.body.t === 'full') {
          done(false);
          fail('That game already has two players.');
        }
      };
      const t = setTimeout(() => done(false), 900);
      ch.addEventListener('message', onMsg);
      ch.postMessage({ from: me, to: 'host', body: { t: 'hello' } });
    });
  }

  // ───────── Messages ─────────
  const isMove = (m) => Array.isArray(m.from) && Array.isArray(m.to) && Number.isInteger(m.n);
  const isState = (s) => s && Array.isArray(s.pieces) && (s.turn === 'blue' || s.turn === 'red');
  const amHost = () => net.myId === 'host';

  function onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'ready':        // guest is connected and listening
        if (amHost()) startMatch();
        break;
      case 'start':
        if (amHost() || !isState(msg.state)) return;
        clearTimeout(net.timer);
        state = msg.state; mySide = msg.you === 'blue' ? 'blue' : 'red';
        mode = 'online'; selected = null; notice = null; progress = '';
        render();
        break;
      case 'move': {
        if (!isMove(msg) || mode !== 'online') return;
        const next = msg.n === state.moveNo && state.turn !== mySide ? R.applyMove(state, msg.from, msg.to) : null;
        if (next) { state = next; selected = null; render(); }
        else if (amHost()) send({ t: 'state', state });
        else send({ t: 'sync' });
        break;
      }
      case 'sync':
        if (amHost()) send({ t: 'state', state });
        break;
      case 'state':
        if (!amHost() && isState(msg.state)) { state = msg.state; selected = null; render(); }
        break;
      case 'reset':
        if (amHost()) startMatch();
        break;
      case 'full':
        fail('That game already has two players.');
        break;
    }
  }

  // ───────── Controls ─────────
  ui.hostBtn.addEventListener('click', hostGame);
  ui.joinForm.addEventListener('submit', (e) => { e.preventDefault(); joinGame(ui.keyInput.value); });
  ui.rematchBtn.addEventListener('click', () => { if (amHost()) startMatch(); else send({ t: 'reset' }); });
  ui.leaveBtn.addEventListener('click', () => backToLocal());
  ui.localBtn.addEventListener('click', () => backToLocal());

  // Optional share link: jungle-chess.html?key=ABCDE
  const linkKey = new URLSearchParams(location.search).get('key');
  if (linkKey) ui.keyInput.value = linkKey;

  window.addEventListener('pagehide', teardown);
  render();
})();
