/*
 * The portfolio dino. Include on any page:
 *
 *   <script src="dino.js" defer></script>                      wanders (links to Dreamland)
 *   <script src="dino.js" data-mode="follow" defer></script>   wanders, and ambles toward the cursor
 *   <script src="dino.js" data-mode="rest" defer></script>     sleeps, still, on the cloud in .dino-cloud (links home)
 *
 * Behaviour
 *  - Walks in straight lines. It only changes direction when it has to: at an
 *    edge of the window, when content is in the way, or (follow mode) when it
 *    re-aims at the cursor every few seconds.
 *  - Never walks over major content (text, images, the game board, the script).
 *    If scrolling slides content underneath it, it fades out, slips away to
 *    the nearest open space, and fades back in.
 *  - Faces the way it walks; only turns around after moving the other way for
 *    a moment, so it doesn't flicker.
 *  - Pauses while hovered or focused so it's easy to click.
 *  - With the OS "reduce motion" setting, it moves more slowly and doesn't bob.
 */
(() => {
  const script = document.currentScript;
  const mode = (script && script.dataset.mode) || 'wander';
  const base = new URL('.', script ? script.src : location.href);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Content the dino must not cover. Containers listed here also cover their
  // children (e.g. .screenplay covers every line of the script).
  const OBSTACLES = [
    '.site-header .wordmark', '.site-header nav',
    'main h1', 'main h2', 'main h3', 'main p', 'main li', 'main img', 'main svg',
    'main figure', 'main form', 'main button', 'main .text-link',
    'main .screenplay', 'main .jg', 'main .project', 'main .act-index', 'main .pr-stage', 'main .pr-panel',
    '.site-footer > *',
  ].join(',');

  function makeDino(href, label, tip, img = 'assets/dino-float.gif') {
    const a = document.createElement('a');
    a.className = 'dino';
    a.href = href;
    a.setAttribute('aria-label', label);
    a.innerHTML = `<img src="${new URL(img, base)}" alt="" width="240" height="240">`
      + `<span class="dino-tip" aria-hidden="true">${tip}</span>`;
    return a;
  }

  // ───────── Resting on the Dreamland cloud ─────────
  if (mode === 'rest') {
    const cloud = document.querySelector('.dino-cloud');
    if (!cloud) return;
    // Asleep: a still frame instead of the walking GIF.
    const dino = makeDino(new URL('index.html', base).href, 'Wake the dino and go back home', 'TAKE ME HOME ↩', 'assets/dino-sleep.png');
    dino.classList.add('is-resting');
    cloud.appendChild(dino);
    return;
  }

  // ───────── Roaming the window ─────────
  const dino = makeDino(new URL('dreamland.html', base).href, 'Follow the dino to Dreamland', 'TAKE ME TO DREAMLAND ↗');
  dino.classList.add('is-roaming');
  document.body.appendChild(dino);

  const PAD = 10;            // keep this much air between dino and content
  const KEEP_AWAY = 90;      // follow mode: stop this far from the cursor
  const RETARGET = 2.8;      // follow mode: seconds between re-aims at the cursor
  const TURN_RATE = 1.6;     // rad/s, so re-aims are smooth arcs, not snaps
  const FLIP_DELAY = 0.45;   // s of moving the other way before it turns around
  const POINTER_IDLE = 6;    // s without cursor movement before it goes back to wandering
  const settings = () => (calm.matches ? { speed: 40, bob: 0 } : { speed: 80, bob: 4 });

  let x = 0, y = 0, heading = 0, desired = 0, speed = 0;
  let facingRight = false, flipTimer = 0;
  let pointer = null, pointerAt = -1e9, retargetIn = 0, aimedAt = null, waiting = false;
  let blockedFor = 0, hidden = false, escape = null, restUntil = 0;
  let obstacles = [], obstacleEls = [], obstaclesDirty = true;
  let last = null, t = 0, paused = false, frame = null;

  const W = () => document.documentElement.clientWidth;
  const H = () => window.innerHeight;
  const dw = () => dino.offsetWidth;
  const dh = () => dino.offsetHeight;
  const angleDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  // Mostly-horizontal random heading (it's a walker, not a climber), optionally
  // constrained to point right (+1) / left (-1) / down (+1) / up (-1).
  function randomHeading(needX = 0, needY = 0) {
    let dx = 0.75 + Math.random() * 0.25, dy = (Math.random() * 2 - 1) * 0.6;
    if (needX) dx *= needX; else if (Math.random() < 0.5) dx = -dx;
    if (needY && Math.sign(dy) !== needY) dy = Math.abs(dy) * needY || 0.3 * needY;
    return Math.atan2(dy, dx);
  }

  // ── Obstacles ──
  function collectObstacles() {
    obstacleEls = [...document.querySelectorAll(OBSTACLES)]
      .filter((el) => !el.parentElement.closest(OBSTACLES) && !dino.contains(el));
    obstaclesDirty = true;
  }
  function measureObstacles() {
    const vw = W(), vh = H();
    obstacles = [];
    for (const el of obstacleEls) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.bottom < -50 || r.top > vh + 50 || r.right < 0 || r.left > vw) continue;
      obstacles.push({ l: r.left - PAD, t: r.top - PAD, r: r.right + PAD, b: r.bottom + PAD });
    }
    obstaclesDirty = false;
  }
  // The GIF has some empty margin, so test a slightly smaller box.
  function blockedAt(px, py) {
    const inset = dw() * 0.12;
    const l = px + inset, tp = py + inset, r = px + dw() - inset, b = py + dh() - inset;
    return obstacles.some((o) => l < o.r && r > o.l && tp < o.b && b > o.t);
  }

  // Nearest open spot, searched in rings around the dino.
  function findOpenSpot() {
    const maxX = Math.max(0, W() - dw()), maxY = Math.max(0, H() - dh());
    for (let radius = 40; radius < Math.max(W(), H()); radius += 40) {
      const tries = 16;
      const start = Math.random() * Math.PI * 2;
      for (let i = 0; i < tries; i++) {
        const a = start + (i / tries) * Math.PI * 2;
        const px = Math.min(maxX, Math.max(0, x + Math.cos(a) * radius));
        const py = Math.min(maxY, Math.max(0, y + Math.sin(a) * radius));
        if (!blockedAt(px, py)) return { x: px, y: py };
      }
    }
    return null;
  }

  function setHidden(h) {
    if (h === hidden) return;
    hidden = h;
    dino.classList.toggle('is-hidden', h);
  }

  function face(right) {
    if (right === facingRight) return;
    facingRight = right;
    dino.classList.toggle('facing-right', right);
  }

  function render(bob = 0) {
    dino.style.transform = `translate3d(${x}px, ${y + bob}px, 0)`;
  }

  // How far the dino could walk horizontally (dirX = ±1) before hitting something.
  function freeRun(dirX) {
    const maxX = Math.max(0, W() - dw());
    for (let d = 20; d <= 320; d += 20) {
      const px = x + dirX * d;
      if (px < 0 || px > maxX || blockedAt(px, y)) return d - 20;
    }
    return 320;
  }

  // New heading after a side bump. In a narrow gap, walk mostly up/down
  // (which doesn't turn the dino around) instead of pacing side to side.
  function headingAfterSideBump(awayX) {
    if (freeRun(awayX) < 240) {
      const down = Math.random() < 0.5 ? 1 : -1;
      return Math.atan2(down, awayX * (0.12 + Math.random() * 0.12));
    }
    return randomHeading(awayX);
  }

  // Wandering: after bumping into something, often stop for a breather
  // before heading off the other way. Fewer, calmer turnarounds.
  function maybeRest(following) {
    if (!following && Math.random() < 0.6) restUntil = t + 1.5 + Math.random() * 3;
  }

  // ── Main loop ──
  function step(now) {
    frame = null;
    if (paused || document.hidden) { last = null; return; }
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.05);
    last = now; t += dt;
    if (obstaclesDirty) measureObstacles();

    const { speed: maxSpeed, bob } = settings();
    const maxX = Math.max(0, W() - dw()), maxY = Math.max(0, H() - dh());
    const cx = x + dw() / 2, cy = y + dh() / 2;

    // 1) Content slid underneath (scroll/resize): fade out and slip away.
    if (blockedAt(x, y)) {
      if (!escape || blockedAt(escape.x, escape.y)) escape = findOpenSpot();
      setHidden(true);
      if (escape) {
        const dx = escape.x - x, dy = escape.y - y, d = Math.hypot(dx, dy);
        const s = Math.min(d, maxSpeed * 4 * dt);
        if (d > 0.5) { x += (dx / d) * s; y += (dy / d) * s; }
      }
      render();
      frame = requestAnimationFrame(step);
      return;
    }
    escape = null;
    setHidden(false);

    // 2) Decide where to go.
    const following = mode === 'follow' && pointer && (t - pointerAt) < POINTER_IDLE;
    let targetSpeed = t < restUntil ? 0 : maxSpeed * 0.55;
    if (following) {
      const dx = pointer.x - cx, dy = pointer.y - cy, dist = Math.hypot(dx, dy);
      retargetIn -= dt;
      const cursorMoved = !aimedAt || Math.hypot(pointer.x - aimedAt.x, pointer.y - aimedAt.y) > 100;
      if (retargetIn <= 0 && dist > KEEP_AWAY && (cursorMoved || !waiting)) {
        // Re-aim at the cursor now and then (only if it's worth it), with a little scatter.
        desired = Math.atan2(dy, dx) + (Math.random() * 2 - 1) * 0.15;
        retargetIn = RETARGET * (0.8 + Math.random() * 0.4);
        aimedAt = { ...pointer };
        waiting = false;
      }
      targetSpeed = dist <= KEEP_AWAY || waiting ? 0 : maxSpeed * Math.min(1, (dist - KEEP_AWAY) / 160);
    }
    heading += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, angleDiff(heading, desired)));
    speed += (targetSpeed - speed) * Math.min(1, dt * 2);

    // 3) Move, treating window edges and content as walls.
    let nx = x + Math.cos(heading) * speed * dt;
    let ny = y + Math.sin(heading) * speed * dt;
    let turned = false;
    if (nx < 0 || nx > maxX) { nx = Math.min(maxX, Math.max(0, nx)); desired = heading = headingAfterSideBump(nx <= 0 ? 1 : -1); turned = true; maybeRest(following); }
    if (ny < 0 || ny > maxY) { ny = Math.min(maxY, Math.max(0, ny)); desired = heading = randomHeading(Math.cos(heading) >= 0 ? 1 : -1, ny <= 0 ? 1 : -1); turned = true; }   // keep going the same way left/right: no flip
    if (!turned && blockedAt(nx, ny)) {
      if (!blockedAt(nx, y) && Math.abs(Math.cos(heading)) > 0.3) { ny = y; }          // slide along a top/bottom edge
      else if (!blockedAt(x, ny) && Math.abs(Math.sin(heading)) > 0.3) { nx = x; }     // slide along a side edge
      else {
        nx = x; ny = y;
        blockedFor += dt;
        if (following) {
          // The cursor is over content: wait at the edge instead of pacing.
          waiting = true;
        } else {
          // Turn away from whatever is in front of it.
          const backX = Math.cos(heading) > 0 ? -1 : 1;
          desired = heading = Math.abs(Math.sin(heading)) > 0.8
            ? Math.atan2(-Math.sin(heading), Math.cos(heading))   // blocked above/below: just reverse vertically
            : headingAfterSideBump(backX);
          maybeRest(following);
          blockedFor = 0;
        }
      }
    } else {
      blockedFor = 0;
    }
    x = nx; y = ny;

    // 4) Face the direction of travel, without flickering.
    const vx = Math.cos(heading) * speed;
    if (Math.abs(vx) > 12 && (vx > 0) !== facingRight) {
      flipTimer += dt;
      if (flipTimer > FLIP_DELAY) { face(vx > 0); flipTimer = 0; }
    } else if (following && speed < 5 && pointer && Math.abs(pointer.x - cx) > 60 && (pointer.x > cx) !== facingRight) {
      flipTimer += dt;
      if (flipTimer > FLIP_DELAY * 2) { face(pointer.x > cx); flipTimer = 0; }
    } else {
      flipTimer = 0;
    }

    render(Math.sin(t * 2.2) * bob * Math.min(1, speed / 20 + 0.3));
    frame = requestAnimationFrame(step);
  }

  function start() {
    if (frame === null && !paused) frame = requestAnimationFrame(step);
  }

  function place() {
    collectObstacles();
    measureObstacles();
    const maxX = Math.max(0, W() - dw()), maxY = Math.max(0, H() - dh());
    for (let i = 0; i < 60; i++) {
      x = Math.random() * maxX; y = maxY * (0.3 + Math.random() * 0.7);
      if (!blockedAt(x, y)) break;
    }
    desired = heading = randomHeading();
    face(Math.cos(heading) > 0);
    render();
  }

  // ── Events ──
  if (mode === 'follow') {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (!pointer || (t - pointerAt) >= POINTER_IDLE) retargetIn = 0;   // just found the cursor again
      pointer = { x: e.clientX, y: e.clientY };
      pointerAt = t;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer = null; });
  }

  const pause = () => { paused = true; };
  const resume = () => { paused = false; start(); };
  dino.addEventListener('mouseenter', pause);
  dino.addEventListener('mouseleave', resume);
  dino.addEventListener('focus', pause);
  dino.addEventListener('blur', resume);
  document.addEventListener('visibilitychange', start);

  window.addEventListener('scroll', () => { obstaclesDirty = true; }, { passive: true });
  window.addEventListener('resize', () => {
    obstaclesDirty = true;
    x = Math.min(x, Math.max(0, W() - dw()));
    y = Math.min(y, Math.max(0, H() - dh()));
    render();
  });
  // Layout can change after fonts/images load or the game re-renders.
  setInterval(() => { collectObstacles(); }, 2000);
  window.addEventListener('load', () => { collectObstacles(); });

  place();
  start();
})();

/* Animated tab icon: steps the browser-tab favicon through the dino GIF's
   8 frames. Chrome, Edge and Firefox show it; Safari keeps the still icon.
   Off for "reduce motion". Browsers slow timers in background tabs, so the
   icon animates smoothly while you're on the page and more slowly elsewhere. */
(() => {
  const script = document.currentScript;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const base = new URL('.', script ? script.src : location.href);
  const frames = Array.from({ length: 8 }, (_, i) => new URL(`assets/favicon/dino-${i}.png`, base).href);
  frames.forEach((src) => { new Image().src = src; }); // warm the cache so frames don't flicker
  const link = document.createElement('link');
  link.rel = 'icon';
  link.type = 'image/png';
  document.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
  document.head.appendChild(link);
  let i = 0;
  const step = () => { link.href = frames[i]; i = (i + 1) % frames.length; };
  step();
  setInterval(step, 140);
})();
