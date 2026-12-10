// On a phone every panel follows the thumb, settles with a small spring and goes the way it was flicked.
const phone = matchMedia('(max-width: 899px)');
const still = matchMedia('(prefers-reduced-motion: reduce)');
// Automated browsers click the instant a panel opens, so there they skip the opening slide.
const skipEntry = () => still.matches || navigator.webdriver;
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* not allowed here */ } };
const HANDLES = '.grip, .sheet-head, .event-grip, #detail-hero';

export function initSheetFeel({ closeSheets }) {
  // The search panel rides on top of the phone's keyboard.
  const lift = () => document.documentElement.style.setProperty('--kb',
    `${Math.max(0, Math.round(innerHeight - visualViewport.height - visualViewport.offsetTop))}px`);
  if (window.visualViewport) { visualViewport.addEventListener('resize', lift); visualViewport.addEventListener('scroll', lift); }
  // The page never scrolls; a focused field must not shove the map up and leave a gap.
  addEventListener('scroll', () => scrollTo(0, 0));

  // On a phone the map is as tall as the screen was before any keyboard: a shorter screen is the keyboard,
  // so only a taller one or a turn of the phone moves it. A laptop window just follows its own size.
  let width = innerWidth, tall = 0;
  const full = () => { tall = innerHeight; document.documentElement.style.setProperty('--full', `${tall}px`); };
  full();
  addEventListener('resize', () => {
    if (!phone.matches || innerWidth !== width || innerHeight > tall) { width = innerWidth; full(); }
  });

  const ys = new Map();
  const frames = new Map();

  function put(el, y) {
    ys.set(el, y);
    el.style.transform = y ? `translateY(${y}px)` : '';
  }

  function stop(el) {
    cancelAnimationFrame(frames.get(el));
    frames.delete(el);
  }

  function spring(el, to, v0 = 0, done) {
    stop(el);
    if (still.matches) { put(el, to); done?.(); return; }
    let p = ys.get(el) ?? 0, v = v0, last = performance.now();
    const step = now => {
      const dt = Math.min(.032, (now - last) / 1000);
      last = now;
      v += (-260 * (p - to) - 26 * v) * dt;
      p += v * dt;
      put(el, p);
      if (Math.abs(p - to) < .4 && Math.abs(v) < 8) { put(el, to); frames.delete(el); done?.(); return; }
      frames.set(el, requestAnimationFrame(step));
    };
    frames.set(el, requestAnimationFrame(step));
  }

  function dismiss(el, v) {
    buzz(5);
    spring(el, el.offsetHeight + 24, v, () => { closeSheets(); put(el, 0); });
  }

  function attach(el) {
    const grows = el.classList.contains('event-sheet');
    let g = null;

    new MutationObserver(() => {
      stop(el);
      if (el.hidden) { put(el, 0); el.style.height = ''; return; }
      if (!phone.matches || skipEntry()) return;
      put(el, el.offsetHeight);
      spring(el, 0);
    }).observe(el, { attributes: true, attributeFilter: ['hidden'] });

    el.addEventListener('pointerdown', e => {
      if (!phone.matches || e.button > 0) return;
      const handle = e.target.closest(HANDLES) || (grows && el.classList.contains('peek') ? el : null);
      if (!handle) return;
      g = { y0: e.clientY, y: ys.get(el) ?? 0, h: el.offsetHeight, moved: false, trail: [[performance.now(), e.clientY]], id: e.pointerId };
      // A mouse that leaves the panel mid-drag still reports to the page, not to the panel.
      addEventListener('pointermove', move);
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    });

    // A full event page, or a place's details, follows a downward pull from its top and closes on a flick; it never shrinks.
    let pull = null;
    if (grows || el.matches('#detail, #route-sheet, #cat-sheet')) {
      const scroller = () => (grows ? el.querySelector('.event-scroll') : el.matches('#detail') ? el : el.querySelector('.sheet-body') ?? el);
      el.addEventListener('touchstart', e => {
        if (!phone.matches || (grows && el.classList.contains('peek')) || e.target.closest(HANDLES) || e.touches.length !== 1) { pull = null; return; }
        pull = { y0: e.touches[0].clientY, on: false, trail: [[performance.now(), e.touches[0].clientY]] };
      }, { passive: true });
      el.addEventListener('touchmove', e => {
        if (!pull) return;
        const y = e.touches[0].clientY, dy = y - pull.y0;
        if (!pull.on) {
          if (scroller().scrollTop > 0 || dy < 0) { pull = null; return; }
          if (dy < 8) return;
          pull.on = true; stop(el); el.style.transition = 'none';
        }
        e.preventDefault();
        put(el, dy);
        pull.trail.push([performance.now(), y]);
        if (pull.trail.length > 5) pull.trail.shift();
      }, { passive: false });
      const release = () => {
        const t = pull;
        pull = null;
        if (!t?.on) return;
        el.style.transition = '';
        const a = t.trail[0], b = t.trail[t.trail.length - 1];
        const v = (b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000;
        const y = ys.get(el) ?? 0;
        if (y + v * .18 > el.offsetHeight * .3) dismiss(el, v); else spring(el, 0, v);
      };
      el.addEventListener('touchend', release);
      el.addEventListener('touchcancel', release);
    }

    const move = e => {
      if (!g || e.pointerId !== g.id) return;
      const dy = e.clientY - g.y0;
      if (!g.moved) {
        if (Math.abs(dy) < 6) return;
        g.moved = true;
        stop(el);
        g.y = ys.get(el) ?? 0;
        el.setPointerCapture(e.pointerId);
        el.style.transition = 'none';
      }
      const full = innerHeight - 32, peek = innerHeight * .56;
      if (grows) {
        const h = g.h - dy;
        el.style.height = `${Math.min(full, Math.max(peek, h))}px`;
        put(el, Math.max(0, peek - h));
      } else {
        put(el, dy < 0 ? dy * .25 : dy);
      }
      g.trail.push([performance.now(), e.clientY]);
      if (g.trail.length > 5) g.trail.shift();
    };

    const end = e => {
      if (!g || e.pointerId !== g.id) return;
      const t = g;
      g = null;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (!t.moved) return;
      el.style.transition = '';
      const a = t.trail[0], b = t.trail[t.trail.length - 1];
      const v = (b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000;
      const y = ys.get(el) ?? 0;
      const full = innerHeight - 32, peek = innerHeight * .56;
      if (grows) {
        const h = el.offsetHeight;
        if (y + v * .18 > peek * .35) return dismiss(el, v);
        const wantFull = h - v * .15 > (peek + full) / 2;
        if (wantFull === !el.classList.contains('peek')) { /* same state */ } else buzz(4);
        el.classList.toggle('peek', !wantFull);
        el.style.height = '';
        spring(el, 0, v);
      } else if (y + v * .18 > el.offsetHeight * .35) {
        dismiss(el, v);
      } else {
        spring(el, 0, v);
      }
    };
  }

  for (const el of document.querySelectorAll('.sheet:not(#about-sheet)')) attach(el);

  // A picture fades in over its placeholder instead of popping in.
  document.addEventListener('load', e => {
    if (e.target instanceof HTMLImageElement) e.target.classList.add('in');
  }, true);
}
