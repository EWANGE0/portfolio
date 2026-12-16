/* Slide deck: horizontal scroll-snap track with prev/next buttons, arrow keys,
   a counter, and click-the-right-half-for-next. Markup lives in the page. */
(() => {
  document.querySelectorAll('[data-deck]').forEach((deck) => {
    const track = deck.querySelector('.deck-track');
    const slides = [...track.children];
    const prev = deck.querySelector('[data-prev]');
    const next = deck.querySelector('[data-next]');
    const count = deck.querySelector('.deck-count');
    const bar = deck.querySelector('.deck-progress span');
    const n = slides.length;
    let index = 0;

    const current = () => Math.round(track.scrollLeft / track.clientWidth);
    function go(i) {
      i = Math.max(0, Math.min(n - 1, i));
      track.scrollTo({ left: i * track.clientWidth });
      update(i);
    }
    function update(i = current()) {
      index = i;
      count.textContent = `${i + 1} / ${n}`;
      prev.disabled = i === 0;
      next.disabled = i === n - 1;
      track.classList.toggle('at-end', i === n - 1);
      if (bar) bar.style.width = `${((i + 1) / n) * 100}%`;
      slides.forEach((s, k) => s.setAttribute('aria-hidden', String(k !== i)));
      // Warm up the next slide so it is ready when the reader gets there.
      const img = slides[i + 1]?.querySelector('img');
      if (img && img.loading === 'lazy') img.loading = 'eager';
    }

    prev.addEventListener('click', () => go(index - 1));
    next.addEventListener('click', () => go(index + 1));
    track.addEventListener('click', (e) => {
      const r = track.getBoundingClientRect();
      const right = e.clientX > r.left + r.width / 2;
      go(index === n - 1 && right ? index - 1 : index + (right ? 1 : -1));
    });
    track.addEventListener('keydown', (e) => {
      const map = { ArrowRight: 1, ArrowLeft: -1 };
      if (e.key === 'Home') { e.preventDefault(); go(0); }
      else if (e.key === 'End') { e.preventDefault(); go(n - 1); }
      else if (map[e.key]) { e.preventDefault(); go(index + map[e.key]); }
    });
    let t;
    track.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => update(), 80); }, { passive: true });
    addEventListener('resize', () => track.scrollTo({ left: index * track.clientWidth, behavior: 'instant' }));
    update(0);
  });
})();
