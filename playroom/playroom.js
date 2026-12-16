/*
 * The Playroom: six small, playable scenes from the thoughts in "Thriving, not just surviving".
 * Each scene = { id, kind, title, quote, render(panel), enter(), leave() }.
 * kind says what the idea is: a device, a system design, or community / perk.
 * The stage (an SVG room plus overlays) is shared; scenes switch overlays on
 * with data-scene on the stage and set CSS variables for light and wall colour.
 * Anything the visitor types is kept only in this browser (localStorage).
 */
(function () {
  'use strict';
  const root = document.getElementById('playroom');
  if (!root) return;

  const stage = root.querySelector('[data-stage]');
  const panel = root.querySelector('[data-scene-panel]');
  const tabs = root.querySelector('[data-tabs]');
  const readout = root.querySelector('[data-readout]');
  const el = (sel) => stage.querySelector(sel);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  const DEFAULT_LIGHT = '#FFF1D6', DEFAULT_WALL = '#E9E2D3';
  const setLight = (light = DEFAULT_LIGHT, wall = DEFAULT_WALL) => {
    stage.style.setProperty('--light', light);
    stage.style.setProperty('--wall', wall);
  };
  const say = (text) => { readout.textContent = text; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem('playroom:' + k)) ?? d; } catch (_) { return d; } },
    set: (k, v) => { try { localStorage.setItem('playroom:' + k, JSON.stringify(v)); } catch (_) { /* private mode */ } },
  };
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const clearTimers = () => { timers.forEach(clearTimeout); timers.clear(); };

  // ───────── 1. Borrowed Seasons ─────────
  const FALLS = {
    none: { label: 'Habitat default', light: DEFAULT_LIGHT, wall: DEFAULT_WALL, leaves: 0, scent: 'clean, neutral air', humidity: 40, colors: [] },
    newengland: { label: 'New England fall', light: '#FFC98A', wall: '#EAD7C0', leaves: 18, scent: 'a faint scent of foliage', humidity: 45, colors: ['#B5523B', '#D9822B', '#E0A84F', '#8C3B2E'] },
    florida: { label: 'Florida fall', light: '#FFE3A3', wall: '#E8E0C6', leaves: 7, scent: 'a faint scent of foliage, warm and damp', humidity: 70, colors: ['#9AA85A', '#C9A646', '#7E9A6A'] },
  };
  const seasons = {
    id: 'seasons', kind: 'System design', title: 'Borrowed Seasons',
    quote: 'As the crew venture further away from Earth, I picture the habitat’s light warms toward autumn with a faint scent of foliage in month fourteen, because season no longer existed outside their windows.',
    month: 14, fall: 'newengland',
    render(p) {
      p.innerHTML = `
        <label class="pr-field">Mission month <output data-month-out>${this.month}</output>
          <input type="range" min="1" max="24" value="${this.month}" data-month></label>
        <fieldset class="pr-field"><legend>Which fall should the habitat recreate?</legend>
          ${Object.entries(FALLS).map(([k, f]) => `<label class="pr-choice"><input type="radio" name="fall" value="${k}" ${k === this.fall ? 'checked' : ''}> ${f.label}</label>`).join('')}
        </fieldset>
        <p class="pr-hint">Watch the window: home gets smaller every month.</p>`;
      p.querySelector('[data-month]').addEventListener('input', (e) => { this.month = +e.target.value; p.querySelector('[data-month-out]').textContent = this.month; this.apply(); });
      p.querySelectorAll('input[name=fall]').forEach((r) => r.addEventListener('change', (e) => { this.fall = e.target.value; this.apply(); }));
    },
    enter() { this.apply(); },
    apply() {
      const f = FALLS[this.fall];
      setLight(f.light, f.wall);
      // Earth shrinks as the mission goes on.
      el('[data-earth]').setAttribute('r', (10 - (this.month - 1) * 0.36).toFixed(2));
      const leaves = el('[data-leaves]');
      leaves.innerHTML = '';
      if (!calm.matches) {
        for (let i = 0; i < f.leaves; i++) {
          const s = document.createElement('span');
          s.style.left = `${Math.random() * 96}%`;
          s.style.background = f.colors[i % f.colors.length];
          s.style.animationDelay = `${-Math.random() * 9}s`;
          s.style.animationDuration = `${7 + Math.random() * 5}s`;
          leaves.appendChild(s);
        }
      }
      say(`Month ${this.month} · ${f.label} · light ${this.fall === 'none' ? 'neutral' : 'warm'} · ${f.scent} · humidity ${f.humidity}%`);
    },
  };

  // ───────── 2. Dinner at Home ─────────
  const CHANNELS = ['Sight', 'Sound', 'Touch (haptics)', 'Scent', 'Humidity'];
  const dinner = {
    id: 'dinner', kind: 'Device', title: 'Dinner at Home',
    quote: 'Occasionally, a crew member steps into a VR recording of her family walking through their kitchen and living room back home preparing for dinner. … Then she records one of her own in reply. It’s slower than a call, but for an evening she is home, with her family.',
    render(p) {
      p.innerHTML = `
        <div class="pr-actions">
          <button type="button" class="jg-btn" data-step-in>Step into the recording</button>
          <button type="button" class="jg-btn ghost" data-reply disabled>Record a reply</button>
        </div>
        <ul class="pr-channels" data-channels>${CHANNELS.map((c) => `<li>${c}</li>`).join('')}</ul>
        <div class="pr-progress" data-progress hidden><span></span></div>`;
      p.querySelector('[data-step-in]').addEventListener('click', () => this.stepIn(p));
      p.querySelector('[data-reply]').addEventListener('click', () => this.reply(p));
    },
    enter() { setLight('#F7D9B0', '#E5D8C6'); say('A recording from home is waiting.'); },
    leave() { stage.classList.remove('is-home'); },
    stepIn(p) {
      clearTimers();
      const items = [...p.querySelectorAll('[data-channels] li')];
      items.forEach((li) => li.classList.remove('on'));
      stage.classList.add('is-home');
      setLight('#FFD39A', '#5A4A3E');
      items.forEach((li, i) => later(() => li.classList.add('on'), 400 + i * 450));
      later(() => { say('For an evening she is home, with her family.'); p.querySelector('[data-reply]').disabled = false; }, 400 + items.length * 450);
      say('Stepping in…');
    },
    reply(p) {
      clearTimers();
      const bar = p.querySelector('[data-progress]');
      bar.hidden = false;
      const fill = bar.querySelector('span');
      fill.style.transition = 'none'; fill.style.width = '0%';
      requestAnimationFrame(() => { fill.style.transition = 'width 4s linear'; fill.style.width = '100%'; });
      say('Recording a reply: the greenhouse, today’s repair, a wave goodbye…');
      later(() => {
        stage.classList.remove('is-home');
        setLight('#F7D9B0', '#E5D8C6');
        say('Reply sent home. It’s slower than a call.');
        bar.hidden = true;
      }, 4200);
    },
  };

  // ───────── 3. The 19th ─────────
  const STARTERS = ['A rock from the crater rim', 'The first greenhouse tomato', 'A sketch of the dust storm'];
  const nineteenth = {
    id: 'nineteenth', kind: 'Community &amp; perk', title: 'The 19th',
    quote: 'On the 19th of each month, the whole crew come together in a room that is continuously being furnish with their discoveries and stories. It feels almost like Christmas if Santa were to come to town 12 times a year.',
    day: 16,
    render(p) {
      const n = store.get('gatherings', 0);
      p.innerHTML = `
        <p class="pr-big"><span data-day>Day ${this.day}</span> <small>of the month · gatherings so far: <b data-count>${n}</b></small></p>
        <div class="pr-actions"><button type="button" class="jg-btn" data-next>Next day</button></div>
        <form class="jg-join pr-add" data-add>
          <label class="visually-hidden" for="pr-discovery">A discovery or story to bring</label>
          <input id="pr-discovery" class="jg-input pr-input" maxlength="40" placeholder="Bring a discovery or story" autocomplete="off">
          <button type="submit" class="jg-btn ghost">Add</button>
        </form>`;
      p.querySelector('[data-next]').addEventListener('click', () => this.next(p));
      p.querySelector('[data-add]').addEventListener('submit', (e) => {
        e.preventDefault();
        const input = e.target.querySelector('input');
        const text = input.value.trim();
        if (!text) return;
        const items = store.get('shelf', STARTERS);
        items.push(text);
        store.set('shelf', items.slice(-8));
        input.value = '';
        this.drawShelf();
        say(`“${text}” is waiting for the 19th.`);
      });
    },
    enter() { setLight(DEFAULT_LIGHT, DEFAULT_WALL); this.drawShelf(); say(`Day ${this.day}. The shelf is filling up.`); },
    leave() { stage.classList.remove('is-party'); },
    drawShelf() {
      const items = store.get('shelf', STARTERS);
      el('[data-shelf]').innerHTML = items.map((t) => `<li>${esc(t)}</li>`).join('');
    },
    next(p) {
      this.day = this.day >= 30 ? 1 : this.day + 1;
      p.querySelector('[data-day]').textContent = `Day ${this.day}`;
      stage.classList.toggle('is-party', this.day === 19);
      if (this.day === 19) {
        const n = store.get('gatherings', 0) + 1;
        store.set('gatherings', n);
        p.querySelector('[data-count]').textContent = n;
        setLight('#FFD9A8', '#EADCC8');
        say('It’s the 19th! Everyone gathers to add to the room.');
      } else {
        setLight(DEFAULT_LIGHT, DEFAULT_WALL);
        say(this.day < 19 ? `Day ${this.day}. ${19 - this.day} day${19 - this.day === 1 ? '' : 's'} until the 19th.` : `Day ${this.day}.`);
      }
    },
  };

  // ───────── 4. Repairs Come in Pairs ─────────
  const CREW = [
    { name: 'Mae', skills: ['life support', 'electrical'] },
    { name: 'Noor', skills: ['electrical', 'robotics'] },
    { name: 'Theo', skills: ['robotics', 'plumbing'] },
    { name: 'Ines', skills: ['plumbing', 'life support'] },
    { name: 'Kofi', skills: ['electrical', 'plumbing'] },
    { name: 'Sana', skills: ['robotics', 'life support'] },
  ];
  const REPAIRS = [
    ['Air scrubber fan', 'life support', 'electrical'],
    ['Rover arm joint', 'robotics', 'electrical'],
    ['Greenhouse water line', 'plumbing', 'life support'],
    ['Airlock sensor', 'electrical', 'robotics'],
    ['Water recycler pump', 'plumbing', 'electrical'],
    ['Dust filter robot', 'robotics', 'life support'],
  ];
  const pairs = {
    id: 'pairs', kind: 'System design', title: 'Repairs Come in Pairs',
    quote: 'Work-wise, system repairs always come in pairs, especially rotating pairs if skill sets align the tasks. The pair this time have quietly drifted apart without either realizing it.',
    render(p) {
      p.innerHTML = `
        <div class="pr-actions"><button type="button" class="jg-btn" data-assign>Assign the next repair</button></div>
        <p class="pr-assignment" data-assignment>No repair assigned yet.</p>
        <div class="pr-actions"><button type="button" class="jg-btn ghost" data-finish hidden>Finish the repair</button></div>
        <p class="pr-hint">The rotation prefers pairs who haven’t worked together in a while.</p>`;
      p.querySelector('[data-assign]').addEventListener('click', () => this.assign(p));
      p.querySelector('[data-finish]').addEventListener('click', () => this.finish(p));
    },
    enter() { setLight(DEFAULT_LIGHT, DEFAULT_WALL); say('Something always needs fixing.'); },
    leave() { el('[data-pair]').innerHTML = ''; },
    key: (a, b) => [a, b].sort().join('+'),
    assign(p) {
      const n = store.get('repairNo', 0);
      const [task, s1, s2] = REPAIRS[n % REPAIRS.length];
      const last = store.get('lastTogether', {});
      // Every pair that covers both skills; pick the one apart the longest.
      const options = [];
      for (let i = 0; i < CREW.length; i++) for (let j = i + 1; j < CREW.length; j++) {
        const a = CREW[i], b = CREW[j], skills = new Set([...a.skills, ...b.skills]);
        if (skills.has(s1) && skills.has(s2)) options.push([a.name, b.name]);
      }
      options.sort((x, y) => (last[this.key(...x)] ?? -99) - (last[this.key(...y)] ?? -99) || Math.random() - 0.5);
      const [a, b] = options[0];
      const apart = n - (last[this.key(a, b)] ?? -99);
      this.current = { a, b, task, n };
      p.querySelector('[data-assignment]').innerHTML =
        `<b>${task}</b> needs ${s1} + ${s2}. <br>Assigned: <b>${a}</b> &amp; <b>${b}</b>${apart > 6 ? ', who haven’t paired up in a long while.' : '.'}`;
      p.querySelector('[data-finish]').hidden = false;
      el('[data-pair]').innerHTML = `<span>${a}</span><span class="pr-wrench">🔧</span><span>${b}</span>`;
      say(apart > 6 ? 'They have quietly drifted apart without either realizing it.' : 'Back to work.');
    },
    finish(p) {
      if (!this.current) return;
      const { a, b, n } = this.current;
      const last = store.get('lastTogether', {});
      last[this.key(a, b)] = n;
      store.set('lastTogether', last);
      store.set('repairNo', n + 1);
      this.current = null;
      p.querySelector('[data-finish]').hidden = true;
      p.querySelector('[data-assignment]').innerHTML = `Done. ${esc(a)} and ${esc(b)} pass the climbing wall and agree to meet back there Friday.`;
      el('[data-pair]').innerHTML = `<span>${a}</span><span>🧗</span><span>${b}</span>`;
      say('A common purpose, and the feeling of being needed.');
    },
  };

  // ───────── 5. Gentle Nudges ─────────
  const NUDGES = { playlist: 'play my gym playlist', birdsong: 'play morning birdsong', lights: 'brighten the lights' };
  const nudges = {
    id: 'nudges', kind: 'System design', title: 'Gentle Nudges',
    quote: 'Each person can input their own environmental nudges into their habitat. One set her gym playlist to start after three missing taps at the gym.',
    missed: 0, after: 3, nudge: 'playlist', day: 1,
    render(p) {
      p.innerHTML = `
        <div class="pr-rule">When I miss the gym
          <select data-after aria-label="Number of missed days">${[2, 3, 4, 5].map((v) => `<option ${v === this.after ? 'selected' : ''}>${v}</option>`).join('')}</select>
          days in a row,
          <select data-nudge aria-label="Nudge">${Object.entries(NUDGES).map(([k, v]) => `<option value="${k}" ${k === this.nudge ? 'selected' : ''}>${v}</option>`).join('')}</select>.
        </div>
        <p class="pr-big"><span data-day>Day ${this.day}</span> <small>missed in a row: <b data-missed>${this.missed}</b></small></p>
        <div class="pr-actions" data-daily>
          <button type="button" class="jg-btn ghost" data-went>Went to the gym</button>
          <button type="button" class="jg-btn ghost" data-skip>Skipped</button>
        </div>
        <div class="pr-actions" data-choice hidden>
          <button type="button" class="jg-btn" data-go>Head to the gym</button>
          <button type="button" class="jg-btn ghost" data-greenhouse>Stop it, sit in the greenhouse</button>
        </div>`;
      p.querySelector('[data-after]').addEventListener('change', (e) => { this.after = +e.target.value; });
      p.querySelector('[data-nudge]').addEventListener('change', (e) => { this.nudge = e.target.value; });
      p.querySelector('[data-went]').addEventListener('click', () => { this.missed = 0; this.advance(p, 'Gym done.'); });
      p.querySelector('[data-skip]').addEventListener('click', () => {
        this.missed += 1;
        if (this.missed > this.after) this.fire(p);
        else this.advance(p, `Skipped. ${this.after + 1 - this.missed} more and the habitat will nudge.`);
      });
      p.querySelector('[data-go]').addEventListener('click', () => { this.missed = 0; this.settle(p, 'Off to the gym.'); });
      p.querySelector('[data-greenhouse]').addEventListener('click', () => {
        this.missed = 0;
        stage.classList.add('is-greenhouse');
        this.settle(p, 'She knows herself better, and sometimes that’s what she needed more than gym.');
      });
    },
    enter() { setLight(DEFAULT_LIGHT, DEFAULT_WALL); say('You set the nudges. You can always say no.'); },
    leave() { stage.classList.remove('is-nudge', 'is-greenhouse'); },
    advance(p, msg) {
      this.day += 1;
      stage.classList.remove('is-nudge', 'is-greenhouse');
      setLight(DEFAULT_LIGHT, DEFAULT_WALL);
      p.querySelector('[data-day]').textContent = `Day ${this.day}`;
      p.querySelector('[data-missed]').textContent = this.missed;
      say(msg);
    },
    fire(p) {
      p.querySelector('[data-missed]').textContent = this.missed;
      p.querySelector('[data-daily]').hidden = true;
      p.querySelector('[data-choice]').hidden = false;
      if (this.nudge === 'lights') setLight('#FFFFFF', '#F1ECE2'); else stage.classList.add('is-nudge');
      say(`Day ${this.missed} without the gym: the habitat starts to ${NUDGES[this.nudge]}.`);
    },
    settle(p, msg) {
      stage.classList.remove('is-nudge');
      setLight(DEFAULT_LIGHT, DEFAULT_WALL);
      p.querySelector('[data-daily]').hidden = false;
      p.querySelector('[data-choice]').hidden = true;
      p.querySelector('[data-missed]').textContent = this.missed;
      say(msg);
    },
  };

  // ───────── 6. The Unfinished Room ─────────
  const unfinished = {
    id: 'unfinished', kind: 'Perk', title: 'The Unfinished Room',
    quote: 'Somewhere in the settlement there is a room that the first crew deliberately left unfinished. It waits for the next generation to decide what it becomes.',
    render(p) {
      p.innerHTML = `
        <form class="jg-join pr-add" data-wish>
          <label class="visually-hidden" for="pr-wish">What should the room become?</label>
          <input id="pr-wish" class="jg-input pr-input" maxlength="40" placeholder="What should it become?" autocomplete="off">
          <button type="submit" class="jg-btn ghost">Pin it</button>
        </form>
        <button type="button" class="pr-textbtn" data-clear>Clear my notes</button>`;
      p.querySelector('[data-wish]').addEventListener('submit', (e) => {
        e.preventDefault();
        const input = e.target.querySelector('input');
        const text = input.value.trim();
        if (!text) return;
        store.set('wishes', [...store.get('wishes', []), text].slice(-6));
        input.value = '';
        this.draw();
        say('Pinned. The room is still unfinished.');
      });
      p.querySelector('[data-clear]').addEventListener('click', () => { store.set('wishes', []); this.draw(); say('The room waits.'); });
    },
    enter() { setLight('#F4F1EA', '#DCD6CA'); this.draw(); say('It waits for the next generation to decide what it becomes.'); },
    draw() {
      el('[data-wishes]').innerHTML = store.get('wishes', []).map((t) => `<li>${esc(t)}</li>`).join('');
    },
  };

  // ───────── Scene switching ─────────
  const SCENES = [seasons, dinner, nineteenth, pairs, nudges, unfinished];
  let current = null;

  SCENES.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pr-tab';
    b.setAttribute('role', 'tab');
    b.id = `pr-tab-${s.id}`;
    b.innerHTML = `<span>${String(i + 1).padStart(2, '0')}</span> ${s.title}`;
    b.addEventListener('click', () => show(s.id));
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
      const next = SCENES[(i + d + SCENES.length) % SCENES.length];
      show(next.id);
      document.getElementById(`pr-tab-${next.id}`).focus();
    });
    tabs.appendChild(b);
  });

  function show(id) {
    const scene = SCENES.find((s) => s.id === id) || SCENES[0];
    if (current && current.leave) current.leave();
    clearTimers();
    current = scene;
    stage.dataset.scene = scene.id;
    tabs.querySelectorAll('.pr-tab').forEach((b) => {
      const on = b.id === `pr-tab-${scene.id}`;
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', `pr-tab-${scene.id}`);
    panel.innerHTML = `<p class="pr-kind">${scene.kind}</p><h2 class="pr-title">${scene.title}</h2><blockquote class="pr-quote">${scene.quote}</blockquote><div data-controls></div>`;
    scene.render(panel.querySelector('[data-controls]'));
    if (scene.id !== 'seasons') { el('[data-leaves]').innerHTML = ''; el('[data-earth]').setAttribute('r', '9'); }
    scene.enter();
    if (location.hash.slice(1) !== scene.id) {
      try { history.replaceState(null, '', `#${scene.id}`); } catch (_) { /* some file:// setups disallow it */ }
    }
  }

  show(location.hash.slice(1));
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
})();
