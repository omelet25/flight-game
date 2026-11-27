// input.js — keyboard and mouse control state.
// Keyboard: arrows pitch and roll, W/S move the throttle lever, Space is
// the ground brake. Mouse: pointer position steers, wheel moves the
// throttle, click starts and confirms. Both feed one shared state.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, active: false, clicked: false };
    this.throttleTarget = 0; // shared lever, 0..1
    this.events = []; // one-shot event names: 'start', 'restart', 'pause', 'mute'
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'Enter' || e.code === 'Space') this.events.push('start');
      if (e.code === 'KeyR') this.events.push('restart');
      if (e.code === 'KeyP') this.events.push('pause');
      if (e.code === 'KeyM') this.events.push('mute');
      if (e.code === 'Digit1') this.events.push('sortie1');
      if (e.code === 'Digit2') this.events.push('sortie2');
      if (e.code === 'Digit3') this.events.push('sortie3');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouse.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      this.mouse.active = true;
    });
    canvas.addEventListener('mousedown', () => {
      this.mouse.clicked = true;
      this.events.push('start');
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.throttleTarget = Math.max(0, Math.min(1, this.throttleTarget - Math.sign(e.deltaY) * 0.08));
    }, { passive: false });
  }

  takeEvent(name) {
    const i = this.events.indexOf(name);
    if (i < 0) return false;
    this.events.splice(i, 1);
    return true;
  }

  // Current control deflections. Keyboard wins while a key is held;
  // otherwise the mouse position steers (dead zone in the middle).
  deflections() {
    let pitch = 0;
    let roll = 0;
    if (this.keys.has('ArrowDown')) pitch += 1; // pull: nose up
    if (this.keys.has('ArrowUp')) pitch -= 1;
    if (this.keys.has('ArrowRight')) roll += 1;
    if (this.keys.has('ArrowLeft')) roll -= 1;
    if (pitch === 0 && roll === 0 && this.mouse.active) {
      const dz = 0.12;
      if (Math.abs(this.mouse.x) > dz) roll = (this.mouse.x - Math.sign(this.mouse.x) * dz) * 1.1;
      if (Math.abs(this.mouse.y) > dz) pitch = -(this.mouse.y - Math.sign(this.mouse.y) * dz) * 1.1;
    }
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      brake: this.keys.has('Space'),
    };
  }

  // Holding W/S walks the lever continuously (called once per frame).
  updateThrottle(dt) {
    if (this.keys.has('KeyW')) this.throttleTarget = Math.min(1, this.throttleTarget + dt * 0.7);
    if (this.keys.has('KeyS')) this.throttleTarget = Math.max(0, this.throttleTarget - dt * 0.7);
  }

  syncThrottle(flight) {
    flight.throttleTarget = this.throttleTarget;
  }

  resetThrottle(value) {
    this.throttleTarget = value;
  }
}
