// Keyboard + mouse input. Keys are tracked as a set (WASD and arrows both work);
// one-shot actions (start, pause, restart, mute) are queued for the main loop.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

export function createInput(canvas, onClick) {
  const keys = new Set();
  let actions = 0;

  function down(e) {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (k === ' ' || k === 'enter') actions |= ACTION_CONFIRM;
    if (k === 'p' || k === 'escape') actions |= ACTION_PAUSE;
    if (k === 'r') actions |= ACTION_RESTART;
    if (k === 'm') actions |= ACTION_MUTE;
  }
  function up(e) { keys.delete(e.key.toLowerCase()); }
  function click(e) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    if (onClick) onClick(x, y);
    actions |= ACTION_CONFIRM;
  }
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('pointerdown', click);

  const has = (...ks) => ks.some((k) => keys.has(k));
  return {
    drive() {
      return {
        throttle: has('w', 'arrowup') ? 1 : 0,
        brake: has('s', 'arrowdown') ? 1 : 0,
        steer: (has('d', 'arrowright') ? 1 : 0) - (has('a', 'arrowleft') ? 1 : 0),
        drift: has(' '),
        boost: has('shift'),
      };
    },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
