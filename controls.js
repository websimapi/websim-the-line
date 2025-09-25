export class Controls {
  #axis = 0;
  #target = 0;
  #isMobile = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  #cleanup = null;

  constructor({ onAvailable } = {}) {
    if (this.#isMobile) {
      import('nipplejs').then(({ default: nipplejs }) => {
        const zone = document.getElementById('joystick');
        const manager = nipplejs.create({
          zone,
          mode: 'static',
          position: { left: '50%', bottom: '50%' },
          color: 'black',
          size: 140,
          restOpacity: 0.2,
        });
        const handler = (evt, data) => {
          const x = data.vector?.x ?? 0;
          this.#target = Math.max(-1, Math.min(1, x));
        };
        manager.on('move', handler);
        manager.on('end', () => { this.#target = 0; });
        this.#cleanup = () => manager.destroy();
        onAvailable && onAvailable();
      });
    } else {
      const down = new Set();
      const keyMap = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1, A: -1, D: 1 };
      const onKeyDown = (e) => { if (keyMap[e.key] !== undefined) { down.add(e.key); e.preventDefault(); } };
      const onKeyUp = (e) => { down.delete(e.key); };
      window.addEventListener('keydown', onKeyDown, { passive: false });
      window.addEventListener('keyup', onKeyUp);
      this.#cleanup = () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
      const update = () => {
        const left = down.has('ArrowLeft') || down.has('a') || down.has('A');
        const right = down.has('ArrowRight') || down.has('d') || down.has('D');
        this.#target = (right ? 1 : 0) + (left ? -1 : 0);
        requestAnimationFrame(update);
      };
      update();
      onAvailable && onAvailable();
    }
  }

  getAxis(dt) {
    const accel = 6; // responsiveness
    const decay = 8; // damping
    // Approach target smoothly, then decay towards 0 when target is near 0
    this.#axis += (this.#target - this.#axis) * Math.min(1, accel * dt);
    if (Math.abs(this.#target) < 0.01) {
      this.#axis *= Math.max(0, 1 - decay * dt);
    }
    return this.#axis;
  }

  destroy() { this.#cleanup && this.#cleanup(); }
}

