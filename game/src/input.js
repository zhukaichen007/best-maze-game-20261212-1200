// input.js — keyboard and mouse, read as intent: a move direction (keys or
// hold-to-steer toward the pointer), sprint, and one-shot action presses.

export class Input {
  constructor(canvas, view) {
    this.canvas = canvas;
    this.view = view; // { width, height } logical size the canvas is scaled to
    this.keys = new Set();
    this.pressed = new Set();
    this.pointer = { x: 0, y: 0, down: false, clicked: false };
    this.anyGesture = false;

    window.addEventListener('keydown', (event) => {
      this.anyGesture = true;
      const code = event.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        event.preventDefault();
      }
      if (!event.repeat) this.pressed.add(code);
      this.keys.add(code);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.pointer.down = false;
    });

    const toLogical = (event) => {
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / view.width, rect.height / view.height);
      const ox = (rect.width - view.width * scale) / 2;
      const oy = (rect.height - view.height * scale) / 2;
      this.pointer.x = (event.clientX - rect.left - ox) / scale;
      this.pointer.y = (event.clientY - rect.top - oy) / scale;
    };
    canvas.addEventListener('pointermove', toLogical);
    canvas.addEventListener('pointerdown', (event) => {
      this.anyGesture = true;
      toLogical(event);
      this.pointer.down = true;
      this.pointer.clicked = true;
      canvas.setPointerCapture?.(event.pointerId);
    });
    canvas.addEventListener('pointerup', () => { this.pointer.down = false; });
    canvas.addEventListener('pointercancel', () => { this.pointer.down = false; });
  }

  // One-shot press: true once per physical press, then consumed.
  takePress(code) {
    if (!this.pressed.has(code)) return false;
    this.pressed.delete(code);
    return true;
  }

  takeAnyPress(codes) {
    return codes.some((code) => this.takePress(code));
  }

  takeClick() {
    const clicked = this.pointer.clicked;
    this.pointer.clicked = false;
    return clicked;
  }

  // Called at the end of each frame so stale presses never fire late.
  endFrame() {
    this.pressed.clear();
    this.pointer.clicked = false;
  }

  // Movement intent from keys alone, normalised; {0,0} when idle.
  keyDirection() {
    let dx = 0;
    let dy = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) dx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) dx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) dy -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) dy += 1;
    const len = Math.hypot(dx, dy);
    return len > 0 ? { dx: dx / len, dy: dy / len } : { dx: 0, dy: 0 };
  }

  get sprintHeld() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }
}
