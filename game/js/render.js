// Canvas painting: textured vault tiles, lantern fog, portal light and the filling minimap.

import { hash2, noise2 } from './rng.js';
import { cellKey } from './maze-gen.js';

export const CELL = 34;

export function cellCenter(x, y) {
  return { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL };
}

export function worldToCell(x, y) {
  return { x: Math.floor(x / CELL), y: Math.floor(y / CELL) };
}

function hexToRgba(hex, alpha) {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((part) => part + part).join('') : value;
  const number = parseInt(full, 16);
  const red = (number >> 16) & 255;
  const green = (number >> 8) & 255;
  const blue = number & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function easeOut(value) {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, value)), 3);
}

export function drawBackdrop(ctx, game) {
  const { width, height } = game;
  const palette = game.palette;
  const gradient = ctx.createRadialGradient(width * 0.5, height * 0.52, 40, width * 0.5, height * 0.52, Math.max(width, height) * 0.72);
  gradient.addColorStop(0, palette.deep);
  gradient.addColorStop(0.68, palette.void);
  gradient.addColorStop(1, '#010203');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = 0.18;
  for (let index = 0; index < 26; index += 1) {
    const x = ((index * 157 + game.animTime * 9) % (width + 120)) - 60;
    const y = (index * 83) % height;
    const radius = 18 + (index % 5) * 12;
    ctx.fillStyle = index % 2 ? palette.accent : palette.gold;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawUnknownTile(ctx, x, y, palette, time) {
  const px = x * CELL;
  const py = y * CELL;
  ctx.fillStyle = hexToRgba(palette.deep, 0.94);
  ctx.fillRect(px, py, CELL + 1, CELL + 1);
  ctx.fillStyle = 'rgba(46, 64, 82, 0.5)';
  ctx.fillRect(px, py, CELL + 1, CELL + 1);
  const tint = hash2(x, y, 17);
  if (tint > 0.5) {
    ctx.fillStyle = 'rgba(72, 94, 114, 0.24)';
    ctx.fillRect(px + 7, py + 8, CELL - 13, CELL - 15);
  }
  if (tint > 0.94) {
    ctx.fillStyle = hexToRgba(palette.accent, 0.08 + Math.sin(time * 0.001 + x) * 0.03);
    ctx.fillRect(px + 12, py + 12, 5, 5);
  }
}

function drawFloorTile(ctx, x, y, palette, time) {
  const px = x * CELL;
  const py = y * CELL;
  const check = (x + y) % 2 === 0;
  ctx.fillStyle = check ? shadeColor(palette.floorA, 34) : shadeColor(palette.floorB, 40);
  ctx.fillRect(px, py, CELL + 1, CELL + 1);
  const sheen = ctx.createLinearGradient(px, py, px, py + CELL);
  sheen.addColorStop(0, 'rgba(255, 244, 214, 0.1)');
  sheen.addColorStop(1, 'rgba(255, 244, 214, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(px, py, CELL + 1, CELL + 1);

  const grain = hash2(x, y, 3);
  if (grain > 0.68) {
    ctx.fillStyle = hexToRgba(palette.floorLine, 0.34);
    const sx = 5 + Math.floor(hash2(x, y, 5) * (CELL - 14));
    const sy = 5 + Math.floor(hash2(x, y, 7) * (CELL - 14));
    ctx.fillRect(px + sx, py + sy, 2 + Math.floor(grain * 4), 1);
  }
  if (grain < 0.16) {
    ctx.strokeStyle = hexToRgba(palette.wallSide, 0.48);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 9);
    ctx.lineTo(px + 11, py + 14);
    ctx.lineTo(px + 8, py + 20);
    ctx.stroke();
  }

  const shimmer = noise2(x * 0.24, y * 0.24 + time * 0.0003, 11);
  if (shimmer > 0.64) {
    ctx.fillStyle = hexToRgba(palette.accent, 0.035 + shimmer * 0.045);
    ctx.fillRect(px + 2, py + 3, CELL - 4, 2);
  }
}

function drawWallTile(ctx, x, y, palette, time) {
  const px = x * CELL;
  const py = y * CELL;
  const glow = 0.5 + Math.sin(time * 0.0012 + x * 0.7 + y * 0.3) * 0.5;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(px + 5, py + 7, CELL, CELL);

  ctx.fillStyle = shadeColor(palette.wallSide, -14);
  ctx.fillRect(px, py, CELL + 1, CELL + 1);

  const face = ctx.createLinearGradient(px, py, px + CELL, py + CELL);
  face.addColorStop(0, shadeColor(palette.wallTop, -28));
  face.addColorStop(0.52, shadeColor(palette.wallTop, -40));
  face.addColorStop(1, shadeColor(palette.wallSide, -18));
  ctx.fillStyle = face;
  ctx.fillRect(px + 2, py + 2, CELL - 4, CELL - 4);

  ctx.fillStyle = hexToRgba(palette.wallHigh, 0.82 + glow * 0.16);
  ctx.fillRect(px + 2, py + 2, CELL - 4, 3);
  ctx.fillStyle = hexToRgba(palette.gold, 0.2 + glow * 0.12);
  ctx.fillRect(px + 2, py + 1, CELL - 4, 1);
  ctx.fillStyle = hexToRgba(palette.wallLine, 0.9);
  ctx.fillRect(px + 2, py + Math.floor(CELL * 0.52), CELL - 4, 1);

  const offset = y % 2 === 0 ? 8 : 18;
  ctx.fillStyle = hexToRgba(palette.wallLine, 0.82);
  ctx.fillRect(px + offset, py + 3, 1, CELL * 0.5 - 3);
  ctx.fillRect(px + CELL - offset, py + CELL * 0.52, 1, CELL * 0.5 - 3);

  if (hash2(x, y, 23) > 0.56) {
    ctx.fillStyle = hexToRgba(palette.wallHigh, 0.36);
    const sx = px + 8 + Math.floor(hash2(x, y, 29) * 14);
    const sy = py + 6 + Math.floor(hash2(x, y, 31) * 18);
    ctx.fillRect(sx, sy, 3, 2);
  }
  ctx.strokeStyle = hexToRgba(palette.wallHigh, 0.2);
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 2.5, py + 2.5, CELL - 5, CELL - 5);
}

function shadeColor(hex, amount) {
  const value = hex.replace('#', '');
  const number = parseInt(value, 16);
  const red = Math.max(0, Math.min(255, ((number >> 16) & 255) + amount));
  const green = Math.max(0, Math.min(255, ((number >> 8) & 255) + amount));
  const blue = Math.max(0, Math.min(255, (number & 255) + amount));
  return `rgb(${red}, ${green}, ${blue})`;
}

function drawGem(ctx, cx, cy, game, scale = 1) {
  const pulse = 0.68 + Math.sin(game.animTime * 0.004 + cx * 0.02) * 0.22;
  ctx.save();
  ctx.translate(cx, cy);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 18 * scale);
  glow.addColorStop(0, hexToRgba(game.palette.goldSoft, 0.44 * pulse));
  glow.addColorStop(1, hexToRgba(game.palette.gold, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(-20 * scale, -20 * scale, 40 * scale, 40 * scale);
  ctx.rotate(game.animTime * 0.0012);
  ctx.fillStyle = game.palette.gold;
  ctx.strokeStyle = game.palette.goldSoft;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -7 * scale);
  ctx.lineTo(6 * scale, 0);
  ctx.lineTo(0, 7 * scale);
  ctx.lineTo(-6 * scale, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.56)';
  ctx.beginPath();
  ctx.moveTo(0, -6 * scale);
  ctx.lineTo(2 * scale, -1 * scale);
  ctx.lineTo(-1 * scale, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawKeyIcon(ctx, cx, cy, game) {
  ctx.save();
  ctx.translate(cx, cy);
  const bob = Math.sin(game.animTime * 0.003 + cx) * 1.6;
  ctx.translate(0, bob);
  ctx.strokeStyle = game.palette.gold;
  ctx.fillStyle = game.palette.gold;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(-5, 0, 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, 0);
  ctx.moveTo(7, 0);
  ctx.lineTo(7, 4);
  ctx.moveTo(10, 0);
  ctx.lineTo(10, 5);
  ctx.stroke();
  ctx.restore();
}

function drawFeature(ctx, feature, game) {
  const cx = (feature.x + 0.5) * CELL;
  const cy = (feature.y + 0.5) * CELL;
  const palette = game.palette;
  const time = game.animTime;
  const tint = feature.type === 'rune'
    ? (feature.runePair % 2 === 0 ? palette.violet : palette.ice)
    : (['gem', 'key', 'gate', 'oil'].includes(feature.type) ? palette.gold
      : (['cracked', 'trap'].includes(feature.type) ? palette.danger
        : (feature.type === 'rapid' || feature.type === 'ladder' ? palette.accent : palette.accentSoft)));
  const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, 24);
  aura.addColorStop(0, hexToRgba(tint, 0.3 + Math.sin(time * 0.003 + cx) * 0.08));
  aura.addColorStop(1, hexToRgba(tint, 0));
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(tint, 0.4);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.stroke();

  if (feature.type === 'gem') {
    drawGem(ctx, cx, cy, game, 1.14);
    return;
  }
  if (feature.type === 'key') {
    ctx.fillStyle = hexToRgba(palette.gold, 0.15 + Math.sin(time * 0.003) * 0.06);
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fill();
    drawKeyIcon(ctx, cx, cy, game);
    return;
  }
  if (feature.type === 'gate') {
    ctx.save();
    const alpha = feature.open ? 0.24 : 0.92;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = hexToRgba(palette.wallSide, 0.8);
    ctx.fillRect(cx - 14, cy - 15, 28, 30);
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 3;
    for (let bar = -2; bar <= 2; bar += 1) {
      ctx.beginPath();
      ctx.moveTo(cx + bar * 5, cy - 14);
      ctx.lineTo(cx + bar * 5, cy + 14);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 12, cy - 13, 24, 26);
    ctx.fillStyle = palette.goldSoft;
    ctx.fillRect(cx - 3, cy - 3, 6, 7);
    ctx.restore();
    return;
  }
  if (feature.type === 'cracked') {
    ctx.fillStyle = shadeColor(palette.wallTop, -6);
    ctx.fillRect(cx - 15, cy - 15, 30, 30);
    ctx.strokeStyle = shadeColor(palette.wallSide, 8);
    ctx.lineWidth = 1;
    for (let line = 0; line < 3; line += 1) {
      ctx.beginPath();
      const sx = cx - 13 + line * 9;
      ctx.moveTo(sx, cy - 15 + hash2(feature.x, line, 3) * 7);
      ctx.lineTo(sx + 5, cy - 1);
      ctx.lineTo(sx + 1, cy + 15 - hash2(feature.x, line, 4) * 6);
      ctx.stroke();
    }
    ctx.fillStyle = hexToRgba(palette.danger, 0.34 + Math.sin(time * 0.004) * 0.12);
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (feature.type === 'rune') {
    const color = feature.runePair % 2 === 0 ? palette.violet : palette.ice;
    ctx.save();
    ctx.translate(cx, cy);
    const pulse = 0.55 + Math.sin(time * 0.003 + feature.runePair) * 0.25;
    ctx.strokeStyle = hexToRgba(color, 0.72);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 15 + pulse * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(time * 0.0009 * (feature.runePair % 2 === 0 ? 1 : -1));
    ctx.fillStyle = hexToRgba(color, 0.22);
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 9);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hexToRgba(color, 0.86);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 7);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (feature.type === 'rapid') {
    const [dx, dy] = feature.dir || [1, 0];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = hexToRgba(palette.accent, 0.28 + Math.sin(time * 0.004 + cx) * 0.12);
    ctx.lineWidth = 2;
    for (let arrow = -1; arrow <= 1; arrow += 1) {
      const ox = -dx * arrow * 7;
      const oy = -dy * arrow * 7;
      ctx.beginPath();
      ctx.moveTo(ox - dx * 5 - dy * 4, oy - dy * 5 - dx * 4);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox - dx * 5 + dy * 4, oy - dy * 5 + dx * 4);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  if (feature.type === 'ice') {
    ctx.fillStyle = hexToRgba(palette.ice, 0.13);
    ctx.fillRect(cx - 17, cy - 17, 34, 34);
    ctx.strokeStyle = hexToRgba(palette.ice, 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy + 10);
    ctx.lineTo(cx + 8, cy - 12);
    ctx.moveTo(cx - 7, cy + 13);
    ctx.lineTo(cx + 12, cy - 5);
    ctx.stroke();
    return;
  }
  if (feature.type === 'trap') {
    const active = Math.sin(time * 0.0026 + feature.phase) > 0.35;
    ctx.fillStyle = hexToRgba(palette.danger, active ? 0.22 : 0.08);
    ctx.fillRect(cx - 13, cy - 13, 26, 26);
    ctx.strokeStyle = hexToRgba(palette.danger, active ? 0.9 : 0.35);
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cx - 12, cy - 12, 24, 24);
    for (let spike = 0; spike < 4; spike += 1) {
      const sx = cx - 9 + spike * 6;
      const height = active ? 8 : 3;
      ctx.fillStyle = active ? '#e8eef0' : hexToRgba('#e8eef0', 0.3);
      ctx.beginPath();
      ctx.moveTo(sx, cy + 9);
      ctx.lineTo(sx + 3, cy + 9 - height);
      ctx.lineTo(sx + 6, cy + 9);
      ctx.fill();
    }
    return;
  }
  if (feature.type === 'oil') {
    const pulse = 0.5 + Math.sin(time * 0.003 + feature.y) * 0.2;
    ctx.fillStyle = hexToRgba(palette.gold, 0.16 * pulse);
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.gold;
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 10);
    ctx.lineTo(cx + 5, cy - 10);
    ctx.lineTo(cx + 7, cy + 8);
    ctx.quadraticCurveTo(cx, cy + 15, cx - 7, cy + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.goldSoft;
    ctx.fillRect(cx - 3, cy - 14, 6, 5);
    return;
  }
  if (feature.type === 'ladder') {
    ctx.strokeStyle = hexToRgba(palette.accentSoft, 0.84);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 16);
    ctx.lineTo(cx - 9, cy + 16);
    ctx.moveTo(cx + 9, cy - 16);
    ctx.lineTo(cx + 9, cy + 16);
    for (let rung = -12; rung <= 12; rung += 6) {
      ctx.moveTo(cx - 8, cy + rung);
      ctx.lineTo(cx + 8, cy + rung);
    }
    ctx.stroke();
    ctx.fillStyle = hexToRgba(palette.accent, 0.1 + Math.sin(time * 0.003) * 0.05);
    ctx.fillRect(cx - 14, cy - 15, 28, 30);
    return;
  }
}

function drawPortal(ctx, game) {
  const exit = game.maze.exit;
  const cx = (exit.x + 0.5) * CELL;
  const cy = (exit.y + 0.5) * CELL;
  const palette = game.palette;
  const time = game.animTime;
  const pulse = 0.62 + Math.sin(time * 0.003) * 0.18;

  ctx.save();
  const beam = ctx.createLinearGradient(cx, cy - 620, cx, cy + 24);
  beam.addColorStop(0, hexToRgba(palette.accentSoft, 0.04));
  beam.addColorStop(0.55, hexToRgba(palette.accent, 0.2));
  beam.addColorStop(0.9, hexToRgba(palette.accent, 0.52 * pulse + 0.16));
  beam.addColorStop(1, hexToRgba('#f2fffd', 0.86));
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(cx - 14, cy - 620);
  ctx.lineTo(cx + 14, cy - 620);
  ctx.lineTo(cx + 32, cy + 12);
  ctx.lineTo(cx - 32, cy + 12);
  ctx.closePath();
  ctx.fill();

  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 64);
  glow.addColorStop(0, hexToRgba('#e8fffb', 0.9 * pulse));
  glow.addColorStop(0.24, hexToRgba(palette.accent, 0.56 * pulse));
  glow.addColorStop(1, hexToRgba(palette.accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 70, cy - 70, 140, 140);

  for (let ring = 0; ring < 4; ring += 1) {
    const radius = 8 + ring * 6 + Math.sin(time * 0.004 + ring) * 2;
    ctx.strokeStyle = hexToRgba(ring % 2 ? palette.accentSoft : palette.accent, 0.9 - ring * 0.12);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.translate(cx, cy);
  ctx.rotate(time * 0.0018);
  for (let ray = 0; ray < 8; ray += 1) {
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = hexToRgba(palette.accentSoft, 0.62);
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(18 + pulse * 3, 0);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labelY = cy - 34;
  const labelWidth = 46;
  ctx.fillStyle = 'rgba(3, 16, 19, 0.78)';
  ctx.fillRect(cx - labelWidth / 2, labelY - 8, labelWidth, 16);
  ctx.strokeStyle = hexToRgba(palette.accentSoft, 0.78);
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - labelWidth / 2 + 0.5, labelY - 7.5, labelWidth - 1, 15);
  ctx.fillStyle = '#f2fffd';
  ctx.fillText('EXIT', cx, labelY + 0.5);
  ctx.restore();
}

function drawWardenCone(ctx, warden, game) {
  const cx = warden.x * CELL;
  const cy = warden.y * CELL;
  const angle = Math.atan2(warden.dirY, warden.dirX);
  const range = (warden.range || 5.4) * CELL;
  const half = (warden.fov || 0.74) / 2;
  const gradient = ctx.createRadialGradient(cx, cy, 8, cx, cy, range);
  gradient.addColorStop(0, 'rgba(255, 200, 90, 0.34)');
  gradient.addColorStop(0.55, 'rgba(255, 170, 70, 0.16)');
  gradient.addColorStop(1, 'rgba(255, 140, 50, 0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, range, angle - half, angle + half);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 193, 101, 0.26)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(angle - half) * range, cy + Math.sin(angle - half) * range);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(angle + half) * range, cy + Math.sin(angle + half) * range);
  ctx.stroke();
}

export function drawWardens(ctx, game) {
  ctx.save();
  const palette = game.palette;
  for (const warden of game.wardens) {
    drawWardenCone(ctx, warden, game);
  }
  for (const warden of game.wardens) {
    const cx = warden.x * CELL;
    const cy = warden.y * CELL;
    const bob = Math.sin(game.animTime * 0.003 + warden.seed * 6) * 2;
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.scale(1.3, 1.3);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(2, 11, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = warden.alert > 0.5 ? '#ff6655' : '#c23b34';
    ctx.strokeStyle = warden.alert > 0.5 ? '#ffd0b0' : '#8d201c';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-9, 9);
    ctx.lineTo(-6, -7);
    ctx.lineTo(0, -12);
    ctx.lineTo(7, -6);
    ctx.lineTo(9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-7, -6);
    ctx.quadraticCurveTo(0, -19, 7, -6);
    ctx.closePath();
    ctx.fillStyle = warden.alert > 0.5 ? '#e04a3e' : '#a32b27';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 190, 120, 0.7)';
    ctx.stroke();
    ctx.fillStyle = '#ffcf77';
    ctx.beginPath();
    ctx.arc(Math.cos(Math.atan2(warden.dirY, warden.dirX)) * 4, Math.sin(Math.atan2(warden.dirY, warden.dirX)) * 4, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 224, 164, 0.72)';
    ctx.beginPath();
    ctx.arc(0, -4, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawPlayer(ctx, game) {
  const player = game.player;
  const palette = game.palette;
  const bob = Math.sin(player.walkPhase) * 1.7;
  const facing = player.facingX || 0;
  const facingY = player.facingY || 1;

  ctx.save();
  ctx.translate(player.x, player.y + bob);
  ctx.scale(1.36, 1.36);
  const shadow = ctx.createRadialGradient(0, 10, 1, 0, 12, 17);
  shadow.addColorStop(0, 'rgba(0,0,0,0.48)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(0, 12, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 66);
  halo.addColorStop(0, hexToRgba('#fff1c4', 0.5));
  halo.addColorStop(0.38, hexToRgba('#ffd083', 0.22));
  halo.addColorStop(1, hexToRgba('#ffd083', 0));
  ctx.fillStyle = halo;
  ctx.fillRect(-68, -68, 136, 136);
  const arrowAngle = Math.atan2(facingY, facing || 0.0001);
  ctx.save();
  ctx.rotate(arrowAngle);
  ctx.fillStyle = hexToRgba(palette.goldSoft, 0.92);
  ctx.strokeStyle = 'rgba(48, 30, 8, 0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(13, -4.4);
  ctx.lineTo(13, 4.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#1d5460';
  ctx.strokeStyle = palette.accentSoft;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-8, 10);
  ctx.lineTo(-6, -7);
  ctx.lineTo(0, -10);
  ctx.lineTo(7, -7);
  ctx.lineTo(9, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.gold;
  ctx.fillRect(-2, -7, 4, 12);
  ctx.fillStyle = '#f4dfc3';
  ctx.beginPath();
  ctx.arc(0, -11, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0e2c31';
  ctx.beginPath();
  ctx.arc(0, -13, 4.4, Math.PI, 0);
  ctx.fill();

  const lampX = facing * 8;
  const lampY = -2 + facingY * 2;
  const lampGlow = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, 20);
  lampGlow.addColorStop(0, 'rgba(255, 236, 173, 0.8)');
  lampGlow.addColorStop(0.38, 'rgba(255, 194, 91, 0.28)');
  lampGlow.addColorStop(1, 'rgba(255, 184, 80, 0)');
  ctx.fillStyle = lampGlow;
  ctx.fillRect(lampX - 22, lampY - 22, 44, 44);
  ctx.fillStyle = palette.goldSoft;
  ctx.fillRect(lampX - 2.6, lampY - 3.2, 5.2, 6.4);
  ctx.strokeStyle = '#5d3f1d';
  ctx.lineWidth = 1;
  ctx.strokeRect(lampX - 2.6, lampY - 3.2, 5.2, 6.4);
  ctx.restore();
}

export function drawParticles(ctx, game) {
  for (const particle of game.particles) {
    const alpha = Math.max(0, particle.life / particle.max);
    if (particle.kind === 'ripple') {
      ctx.strokeStyle = hexToRgba(particle.color || game.palette.accent, alpha * 0.42);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * (1.4 - alpha * 0.7), 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = particle.color || game.palette.gold;
    if (particle.kind === 'spark') {
      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rotation || 0);
      ctx.fillRect(-particle.size * 0.5, -particle.size * 0.22, particle.size, particle.size * 0.44);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, Math.max(0.2, particle.size * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawMaze(ctx, game) {
  const palette = game.palette;
  const maze = game.maze;
  const shake = game.shake || 0;
  const shakeX = shake > 0 ? (Math.random() - 0.5) * shake : 0;
  const shakeY = shake > 0 ? (Math.random() - 0.5) * shake : 0;
  const left = Math.floor(game.camera.x / CELL) - 2;
  const top = Math.floor(game.camera.y / CELL) - 2;
  const right = Math.ceil((game.camera.x + game.width) / CELL) + 2;
  const bottom = Math.ceil((game.camera.y + game.height) / CELL) + 2;
  const minX = Math.max(0, left);
  const minY = Math.max(0, top);
  const maxX = Math.min(maze.w, right);
  const maxY = Math.min(maze.h, bottom);

  ctx.save();
  ctx.translate(-game.camera.x + shakeX, -game.camera.y + shakeY);

  for (let y = minY; y < maxY; y += 1) {
    for (let x = minX; x < maxX; x += 1) {
      const explored = game.explored[y * maze.w + x] === 1;
      if (!explored) {
        drawUnknownTile(ctx, x, y, palette, game.animTime);
      } else if (maze.grid[y][x] === 0) {
        drawFloorTile(ctx, x, y, palette, game.animTime);
      }
    }
  }

  for (let y = minY; y < maxY; y += 1) {
    for (let x = minX; x < maxX; x += 1) {
      const explored = game.explored[y * maze.w + x] === 1;
      if (explored && maze.grid[y][x] === 1) drawWallTile(ctx, x, y, palette, game.animTime);
    }
  }

  for (let y = minY; y < maxY; y += 1) {
    for (let x = minX; x < maxX; x += 1) {
      if (game.explored[y * maze.w + x] !== 1) continue;
      const feature = game.maze.features[cellKey(x, y)];
      if (feature && !feature.taken && !feature.opened) drawFeature(ctx, feature, game);
    }
  }

  drawPortal(ctx, game);
  drawWardens(ctx, game);
  if (game.state !== 'menu') drawPlayer(ctx, game);
  drawParticles(ctx, game);
  ctx.restore();
}

export function drawLanternFog(ctx, game) {
  const { width, height } = game;
  const player = game.player;
  const screenX = player.x - game.camera.x;
  const screenY = player.y - game.camera.y;
  const oilFactor = 0.76 + Math.min(1, game.oil / 100) * 0.24;
  const radius = (CELL * 7.8 + Math.sin(game.animTime * 0.0024) * 7) * oilFactor;

  if (game.surveyTime > 0) {
    const sceneTint = ctx.createRadialGradient(screenX, screenY, 30, screenX, screenY, Math.max(width, height));
    sceneTint.addColorStop(0, 'rgba(0,0,0,0)');
    sceneTint.addColorStop(1, hexToRgba(game.palette.accent, 0.1));
    ctx.fillStyle = sceneTint;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const dark = ctx.createRadialGradient(screenX, screenY, radius * 0.42, screenX, screenY, radius * 1.38);
  dark.addColorStop(0, 'rgba(0, 0, 0, 0)');
  dark.addColorStop(0.5, 'rgba(0, 4, 6, 0.02)');
  dark.addColorStop(0.8, 'rgba(0, 3, 5, 0.25)');
  dark.addColorStop(1, 'rgba(0, 2, 4, 0.55)');
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, width, height);

  const warmth = ctx.createRadialGradient(screenX, screenY, 2, screenX, screenY, radius);
  warmth.addColorStop(0, 'rgba(255, 226, 158, 0.2)');
  warmth.addColorStop(0.4, 'rgba(255, 191, 100, 0.08)');
  warmth.addColorStop(1, 'rgba(255, 180, 80, 0)');
  ctx.fillStyle = warmth;
  ctx.fillRect(screenX - radius, screenY - radius, radius * 2, radius * 2);

  const vignette = ctx.createRadialGradient(width * 0.5, height * 0.5, Math.min(width, height) * 0.26, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

export function drawMinimap(ctx, game) {
  const canvas = ctx.canvas;
  const dpr = game.dpr || 1;
  const width = canvas.width / dpr;
  const height = canvas.height / dpr;
  const maze = game.maze;
  const palette = game.palette;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(2, 8, 14, 0.82)';
  ctx.fillRect(0, 0, width, height);
  const scale = Math.min((width - 14) / maze.w, (height - 14) / maze.h);
  const originX = (width - maze.w * scale) / 2;
  const originY = (height - maze.h * scale) / 2;
  const stone = (x, y) => {
    const cc = hash2(x, y, 44);
    ctx.fillStyle = hexToRgba(palette.wallSide, 0.18 + cc * 0.14);
    ctx.fillRect(originX + x * scale, originY + y * scale, scale + 0.4, scale + 0.4);
  };
  for (let y = 0; y < maze.h; y += 1) {
    for (let x = 0; x < maze.w; x += 1) {
      if (maze.grid[y][x] === 1) stone(x, y);
    }
  }

  let revealed = 0;
  let openTotal = 0;
  for (let y = 0; y < maze.h; y += 1) {
    for (let x = 0; x < maze.w; x += 1) {
      if (maze.grid[y][x] !== 0) continue;
      openTotal += 1;
      if (game.explored[y * maze.w + x] !== 1) continue;
      revealed += 1;
      const distance = Math.hypot((x + 0.5) * CELL - game.player.x, (y + 0.5) * CELL - game.player.y) / CELL;
      const alpha = distance < 7 ? 1 : 0.8;
      ctx.fillStyle = hexToRgba(palette.gold, alpha);
      ctx.fillRect(originX + x * scale + 0.2, originY + y * scale + 0.2, Math.max(1, scale - 0.3), Math.max(1, scale - 0.3));
      if (scale > 4 && (x + y) % 3 === 0) {
        ctx.fillStyle = hexToRgba(palette.goldSoft, alpha * 0.26);
        ctx.fillRect(originX + x * scale + 1, originY + y * scale + 1, Math.max(0.7, scale - 3), 0.7);
      }
    }
  }

  if (game.seenExit) {
    const ex = originX + (maze.exit.x + 0.5) * scale;
    const ey = originY + (maze.exit.y + 0.5) * scale;
    const pulse = 0.8 + Math.sin(game.animTime * 0.006) * 0.35;
    ctx.fillStyle = hexToRgba(palette.accent, 0.22);
    ctx.beginPath();
    ctx.arc(ex, ey, 6.5 + pulse * 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.accentSoft;
    drawStar(ctx, ex, ey, 5.6, 2.6, 5, game.animTime * 0.0006);
  }

  for (const feature of Object.values(maze.features)) {
    if (feature.taken || feature.opened) continue;
    if (game.explored[feature.y * maze.w + feature.x] !== 1) continue;
    const fx = originX + (feature.x + 0.5) * scale;
    const fy = originY + (feature.y + 0.5) * scale;
    if (feature.type === 'gem') {
      ctx.fillStyle = palette.goldSoft;
      ctx.fillRect(fx - 0.8, fy - 0.8, 1.6, 1.6);
    } else if (feature.type === 'key') {
      ctx.strokeStyle = palette.gold;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(fx, fy, 2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (feature.type === 'trap') {
      ctx.fillStyle = hexToRgba(palette.danger, 0.56);
      ctx.fillRect(fx - 1, fy - 1, 2, 2);
    }
  }

  for (const warden of game.wardens) {
    if (game.explored[Math.floor(warden.y) * maze.w + Math.floor(warden.x)] !== 1) continue;
    const wx = originX + warden.x * scale;
    const wy = originY + warden.y * scale;
    ctx.fillStyle = palette.danger;
    ctx.beginPath();
    ctx.arc(wx, wy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const px = originX + (game.player.x / CELL) * scale;
  const py = originY + (game.player.y / CELL) * scale;
  ctx.fillStyle = 'rgba(230, 255, 250, 0.24)';
  ctx.beginPath();
  ctx.arc(px, py, 6.2 + Math.sin(game.animTime * 0.006) * 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f5fffc';
  ctx.beginPath();
  ctx.arc(px, py, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = hexToRgba(palette.gold, 0.8);
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  ctx.fillStyle = hexToRgba(palette.goldSoft, 0.64);
  ctx.font = '7px ui-monospace, monospace';
  ctx.fillText('N', 5, 9);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round((revealed / Math.max(1, openTotal)) * 100)}%`, width - 6, height - 5);
  ctx.textAlign = 'left';
}

function drawStar(ctx, cx, cy, outer, inner, points, rotation) {
  ctx.beginPath();
  for (let point = 0; point < points * 2; point += 1) {
    const radius = point % 2 === 0 ? outer : inner;
    const angle = rotation + (point * Math.PI) / points;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (point === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

export function drawScene(ctx, game) {
  ctx.setTransform(game.dpr || 1, 0, 0, game.dpr || 1, 0, 0);
  drawBackdrop(ctx, game);
  drawMaze(ctx, game);
  drawLanternFog(ctx, game);
}

export function drawBeaconFlare(ctx, game, x, y, strength = 1) {
  const radius = 180 * strength;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, radius);
  glow.addColorStop(0, 'rgba(225, 255, 250, 0.82)');
  glow.addColorStop(0.14, hexToRgba(game.palette.accent, 0.58));
  glow.addColorStop(0.5, hexToRgba(game.palette.accent, 0.16));
  glow.addColorStop(1, hexToRgba(game.palette.accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  const beam = ctx.createLinearGradient(x, y - 900, x, y + 20);
  beam.addColorStop(0, 'rgba(175, 255, 244, 0)');
  beam.addColorStop(0.7, hexToRgba(game.palette.accent, 0.12));
  beam.addColorStop(1, hexToRgba(game.palette.accentSoft, 0.8));
  ctx.fillStyle = beam;
  ctx.fillRect(x - 20, y - 900, 40, 920);
}

export function drawColdDraft(ctx, game) {
  if (!game.hintGlow) return;
  const alpha = Math.min(1, game.hintGlow) * 0.18;
  ctx.fillStyle = hexToRgba(game.palette.ice, alpha);
  ctx.fillRect(0, 0, game.width, game.height);
}
