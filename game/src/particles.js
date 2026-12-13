// particles.js — fireflies drifting over the hedges, dewlight sparkles,
// lantern embers and the burst when a gate swings open. All in cell units,
// so they live in the maze rather than on the screen.

export class Particles {
  constructor() {
    this.items = [];
    this.fireflies = [];
  }

  seedFireflies(cols, rows, rng, count = 46) {
    this.fireflies = [];
    for (let i = 0; i < count; i += 1) {
      this.fireflies.push({
        x: rng.range(0, cols),
        y: rng.range(0, rows),
        phase: rng.range(0, Math.PI * 2),
        drift: rng.range(0.05, 0.16),
      });
    }
  }

  burst(x, y, { count = 16, color = '#ffd76a', speed = 1.6, life = 0.7, size = 0.05 } = {}) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.85);
      this.items.push({
        x, y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - 0.35,
        life: life * (0.6 + Math.random() * 0.7),
        age: 0,
        color,
        size: size * (0.6 + Math.random() * 0.9),
      });
    }
  }

  ember(x, y) {
    this.items.push({
      x: x + (Math.random() - 0.5) * 0.14,
      y,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.55 - Math.random() * 0.4,
      life: 0.8 + Math.random() * 0.6,
      age: 0,
      color: '#ffca7a',
      size: 0.028 + Math.random() * 0.02,
    });
  }

  update(dt, time) {
    for (const p of this.items) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.2 * dt;
      p.vy = p.vy * (1 - 1.4 * dt) - 0.12 * dt;
    }
    this.items = this.items.filter((p) => p.age < p.life);
    for (const f of this.fireflies) {
      f.x += Math.cos(time * 0.35 + f.phase) * f.drift * dt;
      f.y += Math.sin(time * 0.27 + f.phase * 1.7) * f.drift * dt;
    }
  }

  draw(ctx, toScreen, time, visibleAt) {
    for (const f of this.fireflies) {
      if (!visibleAt(f.x, f.y)) continue;
      const [sx, sy] = toScreen(f.x, f.y);
      const pulse = 0.35 + 0.65 * Math.max(0, Math.sin(time * 1.6 + f.phase * 3));
      ctx.save();
      ctx.globalAlpha = 0.75 * pulse;
      ctx.fillStyle = '#ffe9a8';
      ctx.shadowColor = '#ffd76a';
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const p of this.items) {
      const [sx, sy] = toScreen(p.x, p.y);
      const fade = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.6, p.size * 56 * fade), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
