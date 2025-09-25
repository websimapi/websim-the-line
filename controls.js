export class Controls {
  #axis = 0;
  #target = 0;
  #axisY = 0;
  #targetY = 0;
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
          const y = data.vector?.y ?? 0;
          this.#target = Math.max(-1, Math.min(1, x * 1.3));
          this.#targetY = Math.max(-1, Math.min(1, -y * 1.3)); // up is positive
        };
        manager.on('move', handler);
        manager.on('end', () => { this.#target = 0; this.#targetY = 0; });
        this.#cleanup = () => manager.destroy();
        onAvailable && onAvailable();
      });
    } else {
      const down = new Set();
      const keyMap = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1, A: -1, D: 1, ArrowUp: -1, ArrowDown: 1, w: -1, s: 1, W: -1, S: 1 };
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
        const up = down.has('ArrowUp') || down.has('w') || down.has('W');
        const downK = down.has('ArrowDown') || down.has('s') || down.has('S');
        this.#target = (right ? 1 : 0) + (left ? -1 : 0);
        this.#targetY = (up ? 1 : 0) + (downK ? -1 : 0);
        requestAnimationFrame(update);
      };
      update();
      onAvailable && onAvailable();
    }
  }

  getAxes(dt) {
    const accel = 12, decay = 6;
    this.#axis += (this.#target - this.#axis) * Math.min(1, accel * dt);
    this.#axisY += (this.#targetY - this.#axisY) * Math.min(1, accel * dt);
    if (Math.abs(this.#target) < 0.01) this.#axis *= Math.max(0, 1 - decay * dt);
    if (Math.abs(this.#targetY) < 0.01) this.#axisY *= Math.max(0, 1 - decay * dt);
    return { x: this.#axis, y: this.#axisY };
  }

  destroy() { this.#cleanup && this.#cleanup(); }
}