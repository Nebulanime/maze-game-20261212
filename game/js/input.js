// Keyboard, pointer and touch input. The game loop only reads clean axis/action state.

const ACTION_KEYS = {
  KeyB: 'bomb',
  KeyQ: 'survey',
  KeyV: 'survey',
  KeyE: 'interact',
  Escape: 'pause',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
  Enter: 'confirm',
  Space: 'confirm',
  Tab: 'map',
};

export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.keys = new Set();
    this.pressed = new Set();
    this.virtualKeys = new Set();
    this.pointer = { x: 0, y: 0, active: false, down: false };
    this.lastMove = null;
    this.started = false;
    this.bind();
  }

  firstGesture() {
    if (this.started) return;
    this.started = true;
    if (this.handlers.onFirstGesture) this.handlers.onFirstGesture();
  }

  bind() {
    window.addEventListener('keydown', (event) => {
      const target = event.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      this.firstGesture();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(event.code)) event.preventDefault();
      if (event.repeat) return;
      this.keys.add(event.code);
      const action = ACTION_KEYS[event.code];
      if (action) {
        if (action === 'confirm') this.pressed.add('confirm');
        else this.emit(action);
      }
      if (this.handlers.onAnyKey) this.handlers.onAnyKey(event.code);
    }, { passive: false });

    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.virtualKeys.clear();
    });

    this.canvas.addEventListener('pointerdown', (event) => {
      this.firstGesture();
      this.pointer.down = true;
      this.pointer.active = true;
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = event.clientX - rect.left;
      this.pointer.y = event.clientY - rect.top;
      if (this.handlers.onPointerDown) this.handlers.onPointerDown(this.pointer.x, this.pointer.y, event);
    });

    this.canvas.addEventListener('pointermove', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = event.clientX - rect.left;
      this.pointer.y = event.clientY - rect.top;
      if (this.pointer.down && this.handlers.onPointerDrag) this.handlers.onPointerDrag(this.pointer.x, this.pointer.y, event);
    });

    window.addEventListener('pointerup', () => {
      this.pointer.down = false;
    });

    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    document.querySelectorAll('[data-key]').forEach((button) => {
      const code = button.getAttribute('data-key');
      const down = (event) => {
        event.preventDefault();
        this.firstGesture();
        this.virtualKeys.add(code);
        button.classList.add('active');
      };
      const up = (event) => {
        event.preventDefault();
        this.virtualKeys.delete(code);
        button.classList.remove('active');
      };
      button.addEventListener('pointerdown', down);
      button.addEventListener('pointerup', up);
      button.addEventListener('pointerleave', up);
      button.addEventListener('pointercancel', up);
    });

    document.querySelectorAll('[data-action]').forEach((button) => {
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.firstGesture();
        this.emit(button.getAttribute('data-action'));
      });
    });
  }

  emit(action) {
    if (this.handlers.onAction) this.handlers.onAction(action);
  }

  has(code) {
    return this.keys.has(code);
  }

  axis() {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.virtualKeys.has('KeyA')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.virtualKeys.has('KeyD')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.virtualKeys.has('KeyW')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualKeys.has('KeyS')) y += 1;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    return { x, y, active: length > 0 };
  }

  consume(action) {
    const had = this.pressed.has(action);
    this.pressed.delete(action);
    return had;
  }
}
