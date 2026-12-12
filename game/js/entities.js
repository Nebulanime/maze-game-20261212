// Moving hazards and the particle field: wardens, vision cones, dust, sparks and ripples.

import { CELL } from './render.js';
import { cellKey, isOpen, openNeighbors } from './maze-gen.js';
import { hashString } from './rng.js';

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export class Warden {
  constructor(spawn, index = 0) {
    this.x = spawn.x + 0.5;
    this.y = spawn.y + 0.5;
    this.dirX = spawn.direction ? spawn.direction[0] : 1;
    this.dirY = spawn.direction ? spawn.direction[1] : 0;
    if (this.dirX === 0 && this.dirY === 0) this.dirX = 1;
    this.target = null;
    this.range = 5.2;
    this.fov = 0.86;
    this.alert = 0;
    this.seed = hashString(`warden-${index}-${spawn.x}-${spawn.y}`) / 4294967296;
    this.speed = 1.28 + this.seed * 0.24;
    this.cooldown = 0.6 + this.seed * 0.8;
  }

  chooseTarget(maze, game) {
    const cx = Math.floor(this.x);
    const cy = Math.floor(this.y);
    const options = [];
    for (const [dx, dy] of DIRS) {
      if (!isOpen(maze, cx + dx, cy + dy)) continue;
      if (dx === -Math.sign(this.dirX) && dy === -Math.sign(this.dirY) && openNeighbors(maze, cx, cy).length > 1) continue;
      options.push({ x: cx + dx + 0.5, y: cy + dy + 0.5, dx, dy });
    }
    if (!options.length) {
      for (const [dx, dy] of DIRS) {
        if (isOpen(maze, cx + dx, cy + dy)) options.push({ x: cx + dx + 0.5, y: cy + dy + 0.5, dx, dy });
      }
    }
    if (!options.length) {
      this.target = { x: this.x, y: this.y, dx: this.dirX, dy: this.dirY };
      return;
    }
    // A hunting warden drifts toward the player's corridor if it is close.
    let choice = options[Math.floor(game.rng.next() * options.length)];
    const playerX = game.player.x / CELL;
    const playerY = game.player.y / CELL;
    const distance = Math.hypot(playerX - this.x, playerY - this.y);
    if (this.alert > 0.15 && distance < 9 && game.rng.chance(0.62)) {
      choice = options.reduce((best, option) => {
        const score = Math.hypot(playerX - option.x, playerY - option.y);
        return score < best.score ? { ...option, score } : best;
      }, { ...options[0], score: Infinity });
    }
    this.target = choice;
    this.dirX = choice.dx;
    this.dirY = choice.dy;
  }

  seesPlayer(game) {
    const playerX = game.player.x / CELL;
    const playerY = game.player.y / CELL;
    const dx = playerX - this.x;
    const dy = playerY - this.y;
    const distance = Math.hypot(dx, dy);
    if (distance > this.range) return false;
    if (distance < 0.4) return true;
    const length = Math.max(0.0001, Math.hypot(this.dirX, this.dirY));
    const dot = (dx * this.dirX + dy * this.dirY) / (length * distance);
    if (dot < Math.cos(this.fov / 2)) return false;
    const steps = Math.ceil(distance * 5);
    for (let step = 1; step < steps; step += 1) {
      const t = step / steps;
      const sx = Math.floor(this.x + dx * t);
      const sy = Math.floor(this.y + dy * t);
      if (!isOpen(game.maze, sx, sy)) return false;
    }
    return true;
  }

  update(dt, game) {
    this.alert = Math.max(0, this.alert - dt * 0.45);
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.target) this.chooseTarget(game.maze, game);
    const speed = this.speed * game.difficulty.wardenSpeed * (this.alert > 0.4 ? 1.22 : 1);
    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.028) {
      this.x = this.target.x;
      this.y = this.target.y;
      this.chooseTarget(game.maze, game);
      return;
    }
    const step = Math.min(distance, speed * dt);
    this.x += (dx / distance) * step;
    this.y += (dy / distance) * step;
    if (Math.abs(dx) > Math.abs(dy)) {
      this.dirX = Math.sign(dx);
      this.dirY = 0;
    } else {
      this.dirX = 0;
      this.dirY = Math.sign(dy);
    }

    if (!game.shotMode && this.cooldown <= 0 && game.invulnerable <= 0 && this.seesPlayer(game)) {
      this.alert = 1;
      this.cooldown = 2.4;
      game.onCaught(this);
    }
  }
}

export class ParticleField {
  constructor() {
    this.items = [];
    this.budget = 0;
  }

  trim() {
    if (this.items.length > 420) this.items.splice(0, this.items.length - 420);
  }

  add(particle) {
    this.items.push({
      kind: 'dust',
      vx: 0,
      vy: 0,
      gravity: 0,
      drag: 0.94,
      rotation: 0,
      spin: 0,
      ...particle,
      max: particle.life,
    });
    this.trim();
  }

  footstep(x, y, color) {
    this.add({ kind: 'ripple', x, y, life: 0.62, size: 6, color, drag: 1 });
    for (let index = 0; index < 2; index += 1) {
      this.add({
        kind: 'dust',
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 5,
        vx: (Math.random() - 0.5) * 12,
        vy: -4 - Math.random() * 8,
        life: 0.35 + Math.random() * 0.25,
        size: 1 + Math.random() * 1.4,
        color,
      });
    }
  }

  sparkle(x, y, color, count = 8) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 22 + Math.random() * 70;
      this.add({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 12,
        life: 0.45 + Math.random() * 0.45,
        size: 2 + Math.random() * 2.4,
        color,
        rotation: angle,
        spin: (Math.random() - 0.5) * 10,
        drag: 0.9,
      });
    }
  }

  burst(x, y, color, count = 26, power = 130) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = power * (0.25 + Math.random() * 0.75);
      this.add({
        kind: Math.random() > 0.45 ? 'spark' : 'dust',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.4 + Math.random() * 0.7,
        size: 1.4 + Math.random() * 3,
        color,
        rotation: angle,
        spin: (Math.random() - 0.5) * 12,
        drag: 0.9,
      });
    }
  }

  portalMote(x, y, color) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 10 + Math.random() * 24;
    this.add({
      kind: 'spark',
      x: x + Math.cos(angle) * radius,
      y: y + Math.sin(angle) * radius,
      vx: -Math.cos(angle) * 14,
      vy: -Math.sin(angle) * 14 - 18,
      life: 0.8 + Math.random() * 0.8,
      size: 1 + Math.random() * 2,
      color,
      rotation: angle,
      spin: 2,
      drag: 0.96,
    });
  }

  ambient(x, y, color, spread = 30) {
    this.add({
      kind: 'dust',
      x: x + (Math.random() - 0.5) * spread,
      y: y + (Math.random() - 0.5) * spread,
      vx: (Math.random() - 0.5) * 4,
      vy: -2 - Math.random() * 4,
      life: 1.2 + Math.random() * 1.8,
      size: 0.6 + Math.random() * 1.2,
      color,
      drag: 0.99,
    });
  }

  update(dt) {
    for (let index = this.items.length - 1; index >= 0; index -= 1) {
      const particle = this.items[index];
      particle.life -= dt;
      if (particle.life <= 0) {
        this.items.splice(index, 1);
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += particle.gravity * dt;
      const drag = Math.pow(particle.drag, dt * 60);
      particle.vx *= drag;
      particle.vy *= drag;
      particle.rotation += (particle.spin || 0) * dt;
    }
  }
}

export function createWardens(maze, rngForWardens) {
  const wardens = [];
  (maze.wardenSpawns || []).forEach((spawn, index) => {
    const warden = new Warden(spawn, index);
    if (rngForWardens) {
      warden.dirX = spawn.direction[0];
      warden.dirY = spawn.direction[1];
    }
    wardens.push(warden);
  });
  return wardens;
}
