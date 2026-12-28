const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const play = (el, frames, duration, delay = 0) => el.animate(frames, { duration, delay, easing: EASE, fill: 'backwards' });

// Home cards arrive one after another; other screens slide in as one.
export function enterScreen(root, stagger) {
  if (reduced()) return;
  if (stagger) {
    [...root.children].forEach((el, i) => play(el, [{ opacity: 0, transform: 'translateY(10px)' }, {}], 260, i * 45));
  } else {
    [...root.children].forEach((el) => play(el, [{ opacity: 0, transform: 'translateX(20px)' }, {}], 240));
  }
}

export function fillBars(root) {
  if (reduced()) return;
  for (const span of root.querySelectorAll('.bar span')) play(span, [{ width: span.dataset.from ?? '0%' }, { width: span.style.width }], 500);
}

export function answered(root) {
  if (reduced()) return;
  const right = root.querySelector('.opt.ok');
  const wrong = root.querySelector('.opt.bad');
  if (right) play(right, [{}, { transform: 'scale(1.03)' }, {}], 280);
  if (wrong) play(wrong, [{}, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, {}], 260);
  const why = root.querySelector('.card');
  if (why) play(why, [{ opacity: 0, transform: 'translateY(10px)' }, {}], 260);
}

export function countUp(ring) {
  const target = Number(ring.dataset.score);
  const label = ring.firstElementChild;
  const show = (value) => {
    ring.style.setProperty('--p', value);
    label.textContent = `${Math.round(value)}%`;
  };
  if (reduced()) return show(target);
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min(1, Math.max(0, (now - start) / 900));
    show(target * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(tick);
  };
  show(0);
  requestAnimationFrame(tick);
}

export function confetti() {
  if (reduced()) return;
  const colors = ['#0f6b73', '#e8a400', '#1d7a46', '#d9603b'];
  for (let i = 0; i < 40; i++) {
    const piece = document.createElement('i');
    piece.className = 'confetti';
    piece.setAttribute('aria-hidden', 'true');
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    document.body.append(piece);
    piece
      .animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: `translateY(100vh) rotate(${360 + Math.random() * 360}deg)`, opacity: 0 }], { duration: 1400, delay: Math.random() * 400, easing: 'cubic-bezier(0.3, 0.6, 0.6, 1)', fill: 'backwards' })
      .finished.finally(() => piece.remove());
  }
}
