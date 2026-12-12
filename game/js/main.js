// LANTERN DEPTHS — game state, input, movement, hazards, HUD and the deterministic demo shots.

import { RNG, createRunSeed, seedForFloor } from './rng.js';
import { FLOOR_COUNT, DIFFICULTIES, floorConfig, floorTitle, themeCssVariables } from './floors.js';
import {
  generateMaze,
  placeFeatures,
  findPath,
  cellKey,
  isOpen,
  inBounds,
  openNeighbors,
} from './maze-gen.js';
import { CELL, drawScene, drawMinimap, drawColdDraft, worldToCell } from './render.js';
import { ParticleField, createWardens } from './entities.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';

const STORAGE = {
  best: 'lantern-best-v1',
  unlocked: 'lantern-unlocked-v1',
  continue: 'lantern-continue-v1',
  difficulty: 'lantern-difficulty-v1',
};

const $ = (id) => document.getElementById(id);
const el = {
  root: $('game'), scene: $('scene'), minimap: $('minimap'), menu: $('menu'),
  pause: $('pause'), finish: $('finish'), gameover: $('gameover'),
  floorLabel: $('floor-label'), depthTheme: $('depth-theme'), timer: $('timer'),
  steps: $('steps'), score: $('score'), best: $('best'), mapPct: $('map-pct'),
  threatLabel: $('threat-label'), surveyChip: $('survey-chip'), oilPct: $('oil-pct'),
  oilFill: $('oil-fill'), invKey: $('inv-key'), invBomb: $('inv-bomb'),
  invSurvey: $('inv-survey'), invGem: $('inv-gem'), objective: $('objective'),
  progressFill: $('floor-progress-fill'), progressText: $('floor-progress-text'),
  descentCount: $('descent-count'), compass: $('compass'), compassArrow: $('compass-arrow'),
  compassDistance: $('compass-distance'), banner: $('banner'), bannerTitle: $('banner-title'),
  bannerMechanic: $('banner-mechanic'), callout: $('callout'), calloutTitle: $('callout-title'),
  calloutText: $('callout-text'), toastStack: $('toast-stack'), statusText: $('status-text'),
  statusDot: $('status-dot'), startBtn: $('start-btn'), continueBtn: $('continue-btn'),
  continueFloor: $('continue-floor'), difficultySelect: $('difficulty-select'),
  difficultyNote: $('difficulty-note'), floorSelect: $('floor-select'),
  unlockedLabel: $('unlocked-label'), menuSeed: $('menu-seed'), muteState: $('mute-state'),
  resumeBtn: $('resume-btn'), restartBtn: $('restart-btn'), pauseMenuBtn: $('pause-menu-btn'),
  pauseFloor: $('pause-floor'), pauseTime: $('pause-time'), pauseScore: $('pause-score'),
  againBtn: $('again-btn'), finishMenuBtn: $('finish-menu-btn'), finalGrade: $('final-grade'),
  gradeNote: $('grade-note'), finalTime: $('final-time'), finalSteps: $('final-steps'),
  finalGems: $('final-gems'), finalScore: $('final-score'), finalOil: $('final-oil'),
  finalBest: $('final-best'), retryBtn: $('retry-btn'), overMenuBtn: $('over-menu-btn'),
  overFloor: $('over-floor'), overTime: $('over-time'), overScore: $('over-score'),
};

const sceneCtx = el.scene.getContext('2d');
const miniCtx = el.minimap.getContext('2d');
const sound = new SoundEngine();

function readStorage(key) {
  try { return localStorage.getItem(key); } catch (error) { return null; }
}

function readNumber(key, fallback) {
  const value = Number(readStorage(key));
  return Number.isFinite(value) ? value : fallback;
}

function readJson(key) {
  try { const raw = readStorage(key); return raw ? JSON.parse(raw) : null; } catch (error) { return null; }
}

function writeStorage(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch (error) {
    // A private-mode browser may refuse storage; the run still plays.
  }
}

function clamp(value, min, max) { return value < min ? min : value > max ? max : value; }

function formatTime(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}

function formatCount(value) { return Math.floor(value).toLocaleString('en-US'); }

const game = {
  state: 'menu', shotMode: false, animTime: 0, width: 0, height: 0, dpr: 1,
  camera: { x: 0, y: 0 }, maze: null, explored: new Uint8Array(0),
  player: { x: 0, y: 0, facingX: 0, facingY: 1, walkPhase: 0 },
  palette: floorConfig(1).palette, oil: 100, surveyTime: 0, surveySnapshot: null,
  wardens: [], particles: [], particlesField: new ParticleField(), shake: 0, hintGlow: 0,
  portalSeen: false, seenExit: false, difficulty: DIFFICULTIES.standard,
  rng: new RNG('idle'), invulnerable: 0, rapidPush: { dirX: 0, dirY: 0, time: 0 },
  rapidCooldown: 0, runeCooldown: 0, slideX: 0, slideY: 0, trapCooldown: 0,
  floorNumber: 1, config: floorConfig(1), runSeed: 'lantern-idle',
  runTime: 0, steps: 0, score: 0, gemsRun: 0, gemsFloor: 0, gemsPossible: 0,
  inv: { key: 0, bomb: 0, survey: 0, gem: 0 },
  best: readNumber(STORAGE.best, 0), unlocked: Math.max(1, Math.floor(readNumber(STORAGE.unlocked, 1))),
  selectedDifficulty: 'standard', path: [], lastCell: '', deadEndsVisited: new Set(),
  floorCheckpoint: null, bannerTimer: 0, calloutTimer: 0, ambientTimer: 0, exitCooldown: 0,
  onCaught: null,
};

game.onCaught = () => caughtByWarden();

let input = null;

function applyPalette(palette) {
  game.palette = palette;
  for (const [name, value] of Object.entries(themeCssVariables(palette))) {
    el.root.style.setProperty(name, value);
  }
}

function cellCenterWorld(cell) { return { x: (cell.x + 0.5) * CELL, y: (cell.y + 0.5) * CELL }; }

function featureAt(x, y) {
  if (!game.maze) return null;
  return game.maze.features[cellKey(x, y)] || null;
}

function walkableCell(x, y) {
  if (!game.maze || !isOpen(game.maze, x, y)) return false;
  const feature = featureAt(x, y);
  if (!feature) return true;
  if (feature.type === 'gate') return Boolean(feature.opened);
  if (feature.type === 'cracked') return Boolean(feature.opened);
  return true;
}

function exploredPercent() {
  const maze = game.maze;
  if (!maze) return 0;
  let shown = 0;
  let total = 0;
  for (let y = 1; y < maze.h - 1; y += 1) {
    for (let x = 1; x < maze.w - 1; x += 1) {
      if (maze.grid[y][x] !== 0) continue;
      total += 1;
      if (game.explored[y * maze.w + x] === 1) shown += 1;
    }
  }
  return total ? shown / total : 0;
}

function revealCell(x, y) {
  const maze = game.maze;
  if (!maze || !inBounds(maze, x, y)) return;
  game.explored[y * maze.w + x] = 1;
}

function revealAround(x, y, radius) {
  const maze = game.maze;
  if (!maze) return;
  const r = Math.ceil(radius);
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (Math.hypot(dx, dy) > radius) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(maze, nx, ny)) continue;
      revealCell(nx, ny);
    }
  }
}

function revealRegion(targetFraction) {
  const maze = game.maze;
  if (!maze) return;
  let total = 0;
  for (let y = 1; y < maze.h - 1; y += 1) {
    for (let x = 1; x < maze.w - 1; x += 1) if (maze.grid[y][x] === 0) total += 1;
  }
  const target = Math.ceil(Math.max(1, total) * clamp(targetFraction, 0, 1));
  const dist = new Map();
  const queue = [];
  for (const key of maze.mainPath) {
    const [x, y] = key.split(',').map(Number);
    if (!inBounds(maze, x, y)) continue;
    dist.set(key, 0);
    queue.push({ x, y });
  }
  if (!queue.length) queue.push({ ...maze.start });
  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const currentKey = cellKey(current.x, current.y);
    const currentDist = dist.get(currentKey) || 0;
    for (const next of openNeighbors(maze, current.x, current.y)) {
      const key = cellKey(next.x, next.y);
      if (dist.has(key)) continue;
      dist.set(key, currentDist + 1);
      queue.push(next);
    }
  }
  const cells = queue
    .filter((cell) => isOpen(maze, cell.x, cell.y))
    .map((cell) => ({ ...cell, d: dist.get(cellKey(cell.x, cell.y)) || 0 }))
    .sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  let shown = 0;
  for (const cell of cells) {
    revealCell(cell.x, cell.y);
    shown += 1;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = cell.x + dx;
        const ny = cell.y + dy;
        if (inBounds(maze, nx, ny) && maze.grid[ny][nx] === 1) revealCell(nx, ny);
      }
    }
    if (shown >= target) break;
  }
  revealCell(maze.exit.x, maze.exit.y);
  revealCell(maze.start.x, maze.start.y);
}

function updateCamera(immediate = false) {
  const maze = game.maze;
  if (!maze) return;
  const worldW = maze.w * CELL;
  const worldH = maze.h * CELL;
  const minX = Math.min(0, (worldW - game.width) / 2);
  const maxX = Math.max(0, worldW - game.width);
  const minY = Math.min(0, (worldH - game.height) / 2);
  const maxY = Math.max(0, worldH - game.height);
  const targetX = clamp(game.player.x - game.width / 2, minX, maxX);
  const targetY = clamp(game.player.y - game.height / 2, minY, maxY);
  if (immediate) {
    game.camera.x = targetX;
    game.camera.y = targetY;
  } else {
    game.camera.x += (targetX - game.camera.x) * 0.14;
    game.camera.y += (targetY - game.camera.y) * 0.14;
  }
}

function resize() {
  const rect = el.scene.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  game.width = Math.max(1, rect.width);
  game.height = Math.max(1, rect.height);
  game.dpr = dpr;
  el.scene.width = Math.max(1, Math.round(rect.width * dpr));
  el.scene.height = Math.max(1, Math.round(rect.height * dpr));
  const mini = el.minimap.getBoundingClientRect();
  if (mini.width > 0 && mini.height > 0) {
    el.minimap.width = Math.max(1, Math.round(mini.width * dpr));
    el.minimap.height = Math.max(1, Math.round(mini.height * dpr));
  }
  updateCamera(true);
}

function setBanner(title, mechanic, seconds = 4.6) {
  el.bannerTitle.textContent = title;
  el.bannerMechanic.textContent = mechanic;
  el.banner.classList.add('show');
  window.clearTimeout(game.bannerTimer);
  if (seconds > 0) game.bannerTimer = window.setTimeout(() => el.banner.classList.remove('show'), seconds * 1000);
}

function hideBanner() {
  window.clearTimeout(game.bannerTimer);
  el.banner.classList.remove('show');
}

function toast(message, kind = '') {
  const node = document.createElement('div');
  node.className = `toast ${kind}`.trim();
  node.textContent = message;
  el.toastStack.appendChild(node);
  window.setTimeout(() => node.remove(), 2800);
}

function showCallout(title, text, seconds = 4.2) {
  el.calloutTitle.textContent = title;
  el.calloutText.textContent = text;
  el.callout.classList.remove('hidden');
  window.clearTimeout(game.calloutTimer);
  game.calloutTimer = window.setTimeout(() => el.callout.classList.add('hidden'), seconds * 1000);
}

function hideCallout() {
  window.clearTimeout(game.calloutTimer);
  el.callout.classList.add('hidden');
}

function hideOverlays() {
  el.menu.classList.add('hidden');
  el.pause.classList.add('hidden');
  el.finish.classList.add('hidden');
  el.gameover.classList.add('hidden');
}

function syncInv() {
  game.inv.key = Math.max(0, game.inv.key);
  game.inv.bomb = Math.max(0, game.inv.bomb);
  game.inv.survey = Math.max(0, game.inv.survey);
  game.inv.gem = Math.max(0, game.inv.gem);
}

function setupFloor(floorNumber, addTools = true) {
  const config = floorConfig(floorNumber);
  game.floorNumber = floorNumber;
  game.config = config;
  applyPalette(config.palette);
  const rng = new RNG(seedForFloor(game.runSeed, floorNumber));
  const maze = generateMaze(rng, config.w, config.h, {
    braid: 0.09,
    roomCount: Math.max(2, Math.floor((config.w + config.h) / 12)),
  });
  placeFeatures(maze, rng, config);
  game.maze = maze;
  game.rng = new RNG(seedForFloor(game.runSeed, floorNumber, 'wardens'));
  game.explored = new Uint8Array(maze.w * maze.h);
  game.wardens = createWardens(maze, new RNG(seedForFloor(game.runSeed, floorNumber, 'patrol')));
  game.particlesField = new ParticleField();
  game.particles = game.particlesField.items;
  game.player.x = (maze.start.x + 0.5) * CELL;
  game.player.y = (maze.start.y + 0.5) * CELL;
  game.player.facingX = 0;
  game.player.facingY = 1;
  game.player.walkPhase = 0;
  game.path = [];
  game.lastCell = cellKey(maze.start.x, maze.start.y);
  game.deadEndsVisited.clear();
  game.surveyTime = 0;
  game.surveySnapshot = null;
  game.portalSeen = false;
  game.seenExit = false;
  game.invulnerable = 0;
  game.rapidPush = { dirX: 0, dirY: 0, time: 0 };
  game.rapidCooldown = 0;
  game.runeCooldown = 0;
  game.slideX = 0;
  game.slideY = 0;
  game.trapCooldown = 0;
  game.exitCooldown = 0.5;
  game.gemsFloor = 0;
  game.hintGlow = 0;
  game.shake = 0;
  if (addTools) {
    game.inv.key += config.keys || 0;
    game.inv.bomb += config.bombs || 0;
    game.inv.survey += config.surveys || 0;
    game.gemsPossible += maze.meta.gemTotal;
  }
  syncInv();
  revealAround(maze.start.x, maze.start.y, 3.4);
  updateCamera(true);
  el.objective.textContent = config.mechanic;
  game.floorCheckpoint = {
    oil: game.oil, runTime: game.runTime, steps: game.steps, score: game.score,
    gemsRun: game.gemsRun, gemsPossible: game.gemsPossible, inv: { ...game.inv },
  };
}

function saveRun() {
  if (game.shotMode) return;
  writeStorage(STORAGE.continue, JSON.stringify({
    floor: game.floorNumber, difficulty: game.difficulty.id, oil: game.oil,
    runTime: game.runTime, steps: game.steps, score: game.score,
    gemsRun: game.gemsRun, gemsPossible: game.gemsPossible, inv: game.inv,
    runSeed: game.runSeed, unlocked: game.unlocked,
  }));
}

function unlockFloor(floorNumber) {
  const deepest = Math.max(game.unlocked, Math.min(FLOOR_COUNT, floorNumber));
  if (deepest !== game.unlocked) {
    game.unlocked = deepest;
    writeStorage(STORAGE.unlocked, deepest);
  }
}

function startRun(floorNumber = 1, difficultyId = game.selectedDifficulty, options = {}) {
  game.shotMode = false;
  game.difficulty = DIFFICULTIES[difficultyId] || DIFFICULTIES.standard;
  game.selectedDifficulty = game.difficulty.id;
  game.runSeed = options.seed || createRunSeed('lantern');
  game.runTime = 0;
  game.steps = 0;
  game.score = 0;
  game.gemsRun = 0;
  game.gemsPossible = 0;
  game.oil = 100;
  game.inv = { key: 0, bomb: 0, survey: 0, gem: 0 };
  game.state = 'playing';
  hideOverlays();
  hideCallout();
  setupFloor(clamp(Math.floor(floorNumber), 1, FLOOR_COUNT), true);
  if (options.restore) {
    const saved = options.restore;
    game.oil = clamp(Number(saved.oil) || 100, 1, 100);
    game.runTime = Math.max(0, Number(saved.runTime) || 0);
    game.steps = Math.max(0, Number(saved.steps) || 0);
    game.score = Math.max(0, Number(saved.score) || 0);
    game.gemsRun = Math.max(0, Number(saved.gemsRun) || 0);
    game.gemsPossible = Math.max(game.gemsPossible, Number(saved.gemsPossible) || 0);
    game.inv = {
      key: Math.max(0, Number(saved.inv && saved.inv.key) || 0),
      bomb: Math.max(0, Number(saved.inv && saved.inv.bomb) || 0),
      survey: Math.max(0, Number(saved.inv && saved.inv.survey) || 0),
      gem: Math.max(0, Number(saved.inv && saved.inv.gem) || 0),
    };
    game.floorCheckpoint = {
      oil: game.oil, runTime: game.runTime, steps: game.steps, score: game.score,
      gemsRun: game.gemsRun, gemsPossible: game.gemsPossible, inv: { ...game.inv },
    };
  }
  if (!options.quietBanner) setBanner(floorTitle(game.config), game.config.mechanic, 4.6);
  if (!options.silent) saveRun();
  updateCamera(true);
}

function continueRun() {
  const saved = readJson(STORAGE.continue);
  if (!saved || !saved.floor) {
    startRun(1, game.selectedDifficulty);
    return;
  }
  startRun(saved.floor, saved.difficulty || game.selectedDifficulty, { seed: saved.runSeed, restore: saved });
  toast(`CONTINUED ON FLOOR ${game.floorNumber}`, 'good');
}

function restartFloor() {
  if (game.state !== 'playing' && game.state !== 'paused') return;
  if (game.shotMode) return;
  const checkpoint = game.floorCheckpoint;
  setupFloor(game.floorNumber, false);
  if (checkpoint) {
    game.oil = checkpoint.oil;
    game.runTime = checkpoint.runTime;
    game.steps = checkpoint.steps;
    game.score = checkpoint.score;
    game.gemsRun = checkpoint.gemsRun;
    game.gemsPossible = checkpoint.gemsPossible;
    game.inv = { ...checkpoint.inv };
    syncInv();
    game.floorCheckpoint = { ...checkpoint, inv: { ...checkpoint.inv } };
  }
  game.state = 'playing';
  hideOverlays();
  hideCallout();
  setBanner(floorTitle(game.config), 'The stair resets. The dark does not.', 3.4);
  sound.descend();
  updateCamera(true);
  saveRun();
}

function descend() {
  if (game.shotMode || game.state !== 'playing') return;
  if (game.floorNumber >= FLOOR_COUNT) {
    finishRun();
    return;
  }
  game.floorNumber += 1;
  unlockFloor(game.floorNumber);
  setupFloor(game.floorNumber, true);
  game.state = 'playing';
  hideOverlays();
  setBanner(floorTitle(game.config), game.config.mechanic, 4.6);
  sound.descend();
  saveRun();
  updateCamera(true);
}

function updateStatsFromRun() {
  el.finalTime.textContent = formatTime(game.runTime);
  el.finalSteps.textContent = formatCount(game.steps);
  el.finalGems.textContent = `${game.gemsRun} / ${game.gemsPossible}`;
  el.finalScore.textContent = formatCount(game.score);
  el.finalOil.textContent = `${Math.round(game.oil)}%`;
  el.finalBest.textContent = game.best ? formatTime(game.best) : '--:--.-';
}

function gradeRun() {
  if (game.shotMode) return { grade: 'S', note: 'Flawless keeper' };
  const efficiency = game.gemsRun / Math.max(1, game.gemsPossible);
  const scoreLine = game.score + game.oil * 15 + efficiency * 6000;
  if (scoreLine >= 30000 && game.oil > 30) return { grade: 'S', note: 'Flawless keeper' };
  if (scoreLine >= 21000) return { grade: 'A', note: 'Steady flame' };
  if (scoreLine >= 12000) return { grade: 'B', note: 'The dark took its tithe' };
  return { grade: 'C', note: 'A flicker, still' };
}

function finishRun() {
  if (game.state === 'finish') return;
  game.state = 'finish';
  game.path = [];
  updateStatsFromRun();
  const result = gradeRun();
  el.finalGrade.textContent = result.grade;
  el.gradeNote.textContent = result.note;
  if (!game.best || game.runTime < game.best) {
    game.best = game.runTime;
    writeStorage(STORAGE.best, game.best);
  }
  el.finalBest.textContent = game.best ? formatTime(game.best) : '--:--.-';
  el.finish.classList.remove('hidden');
  el.menu.classList.add('hidden');
  el.pause.classList.add('hidden');
  el.gameover.classList.add('hidden');
  game.unlocked = FLOOR_COUNT;
  writeStorage(STORAGE.unlocked, FLOOR_COUNT);
  writeStorage(STORAGE.continue, null);
  sound.victory();
}

function endRun() {
  if (game.state === 'gameover') return;
  game.state = 'gameover';
  game.path = [];
  game.oil = 0;
  el.overFloor.textContent = `FLOOR ${game.floorNumber}`;
  el.overTime.textContent = formatTime(game.runTime);
  el.overScore.textContent = formatCount(game.score);
  el.gameover.classList.remove('hidden');
  el.menu.classList.add('hidden');
  el.pause.classList.add('hidden');
  el.finish.classList.add('hidden');
  writeStorage(STORAGE.continue, null);
  sound.catch();
}

function pauseRun() {
  if (game.state !== 'playing') return;
  game.state = 'paused';
  game.path = [];
  el.pauseFloor.textContent = `FLOOR ${game.floorNumber}`;
  el.pauseTime.textContent = formatTime(game.runTime);
  el.pauseScore.textContent = formatCount(game.score);
  el.pause.classList.remove('hidden');
  el.menu.classList.add('hidden');
  hideCallout();
  saveRun();
}

function resumeRun() {
  if (game.state !== 'paused') return;
  game.state = 'playing';
  el.pause.classList.add('hidden');
}

function showMenu() {
  if (game.state === 'playing' || game.state === 'paused') saveRun();
  game.state = 'menu';
  game.path = [];
  hideOverlays();
  hideBanner();
  hideCallout();
  el.menu.classList.remove('hidden');
  el.compass.classList.add('hidden');
  setupMenuBackdrop();
  refreshMenu();
}

function setupMenuBackdrop() {
  const config = floorConfig(7);
  game.config = config;
  applyPalette(config.palette);
  const rng = new RNG(seedForFloor('menu-backdrop-2026', 7, 'still-life'));
  const maze = generateMaze(rng, config.w, config.h, { braid: 0.11, roomCount: 5 });
  placeFeatures(maze, rng, config);
  game.maze = maze;
  game.floorNumber = 7;
  game.explored = new Uint8Array(maze.w * maze.h);
  game.wardens = createWardens(maze, new RNG('menu-patrol'));
  game.particlesField = new ParticleField();
  game.particles = game.particlesField.items;
  const cells = [];
  for (let y = 1; y < maze.h - 1; y += 1) {
    for (let x = 1; x < maze.w - 1; x += 1) if (isOpen(maze, x, y)) cells.push({ x, y });
  }
  const pick = cells[Math.floor(cells.length * 0.46)] || maze.start;
  game.player.x = (pick.x + 0.5) * CELL;
  game.player.y = (pick.y + 0.5) * CELL;
  game.player.facingX = 1;
  game.player.facingY = 0;
  game.lastCell = cellKey(pick.x, pick.y);
  revealRegion(0.4);
  revealAround(pick.x, pick.y, 3.2);
  game.oil = 78;
  game.portalSeen = true;
  game.seenExit = true;
  game.rng = new RNG('menu-rng');
  el.menuSeed.textContent = 'MZ-12-7F';
  updateCamera(true);
}

function refreshMenu() {
  el.unlockedLabel.textContent = `FLOOR ${game.unlocked}`;
  el.menuSeed.textContent = 'MZ-12-7F';
  const saved = readJson(STORAGE.continue);
  if (saved && saved.floor) {
    el.continueBtn.classList.remove('hidden');
    el.continueFloor.textContent = `FLOOR ${saved.floor}`;
  } else {
    el.continueBtn.classList.add('hidden');
    el.continueFloor.textContent = 'FLOOR 1';
  }
  el.difficultySelect.querySelectorAll('button').forEach((button) => {
    button.classList.toggle('selected', button.dataset.difficulty === game.selectedDifficulty);
  });
  const diff = DIFFICULTIES[game.selectedDifficulty] || DIFFICULTIES.standard;
  el.difficultyNote.textContent = diff.blurb;
  el.floorSelect.innerHTML = '';
  for (let floor = 1; floor <= FLOOR_COUNT; floor += 1) {
    const config = floorConfig(floor);
    const button = document.createElement('button');
    button.className = 'floor-tile';
    button.dataset.floor = String(floor);
    button.disabled = floor > game.unlocked;
    const label = document.createElement('b');
    label.textContent = `F${String(floor).padStart(2, '0')}`;
    const small = document.createElement('small');
    small.textContent = config.name.replace(/^THE /, '');
    button.append(label, small);
    button.addEventListener('click', () => {
      if (button.disabled) return;
      startRun(floor, game.selectedDifficulty);
      sound.ui();
    });
    el.floorSelect.appendChild(button);
  }
  updateMuteLabel();
}

function updateMuteLabel() { el.muteState.textContent = sound.muted ? 'SOUND OFF' : 'SOUND ON'; }

function toggleMute() {
  sound.toggleMuted();
  updateMuteLabel();
  toast(sound.muted ? 'SOUND OFF' : 'SOUND ON');
}

function openGate(feature) {
  if (!feature || feature.opened || game.inv.key <= 0) return false;
  feature.opened = true;
  game.inv.key -= 1;
  game.score += 45;
  const c = cellCenterWorld(feature);
  game.particlesField.sparkle(c.x, c.y, game.palette.gold, 12);
  sound.gate();
  toast('GATE UNLOCKED', 'good');
  return true;
}

function bombNearby() {
  if (game.state !== 'playing' || game.shotMode) return;
  if (game.inv.bomb <= 0) {
    toast('NO BOMB CHARGES LEFT', 'bad');
    return;
  }
  const cell = worldToCell(game.player.x, game.player.y);
  let best = null;
  let bestDistance = Infinity;
  for (const feature of Object.values(game.maze.features)) {
    if (feature.type !== 'cracked' || feature.opened) continue;
    const distance = Math.hypot(feature.x - cell.x, feature.y - cell.y);
    if (distance < 1.8 && distance < bestDistance) {
      best = feature;
      bestDistance = distance;
    }
  }
  if (!best) {
    toast('NO CRACKED WALL IN REACH', 'bad');
    return;
  }
  best.opened = true;
  game.inv.bomb -= 1;
  game.score += 60;
  const c = cellCenterWorld(best);
  game.particlesField.burst(c.x, c.y, game.palette.goldSoft, 30, 150);
  game.shake = 17;
  sound.bomb();
  toast('CRACKED WALL BREACHED', 'good');
}

function useSurvey() {
  if (game.state !== 'playing' || game.shotMode || game.surveyTime > 0) return;
  if (game.inv.survey <= 0) {
    toast('NO SURVEY CHARGES', 'bad');
    return;
  }
  game.inv.survey -= 1;
  game.surveySnapshot = new Uint8Array(game.explored);
  game.explored.fill(1);
  game.surveyTime = 4.5;
  game.portalSeen = true;
  game.seenExit = true;
  game.score += 20;
  sound.ui();
  toast('SURVEY LIGHT REVEALS THE FLOOR', 'good');
}

function interact() {
  if (game.state !== 'playing' || game.shotMode) return;
  const cell = worldToCell(game.player.x, game.player.y);
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const feature = featureAt(cell.x + dx, cell.y + dy);
      if (feature && feature.type === 'gate' && !feature.opened && openGate(feature)) return;
    }
  }
  bombNearby();
}

function handleAction(action) {
  switch (action) {
    case 'pause':
      if (game.state === 'playing') pauseRun();
      else if (game.state === 'paused') resumeRun();
      break;
    case 'mute': toggleMute(); break;
    case 'bomb': bombNearby(); break;
    case 'survey': useSurvey(); break;
    case 'interact': interact(); break;
    case 'restart':
      if (game.state === 'playing' || game.state === 'paused') restartFloor();
      break;
    case 'confirm':
      if (game.state === 'menu' || game.state === 'finish' || game.state === 'gameover') startRun(1, game.selectedDifficulty);
      else if (game.state === 'paused') resumeRun();
      break;
    default: break;
  }
}

function nearestOpenCell(cell) {
  if (isOpen(game.maze, cell.x, cell.y)) return cell;
  for (let radius = 1; radius <= 3; radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const x = cell.x + dx;
        const y = cell.y + dy;
        if (isOpen(game.maze, x, y)) return { x, y };
      }
    }
  }
  return null;
}

function handleClick(screenX, screenY) {
  if (game.state !== 'playing' || game.shotMode) return;
  const target = nearestOpenCell(worldToCell(screenX + game.camera.x, screenY + game.camera.y));
  if (!target) return;
  const startCell = worldToCell(game.player.x, game.player.y);
  const blocked = (x, y) => {
    const feature = featureAt(x, y);
    if (!feature) return false;
    if (feature.type === 'gate') return !feature.opened && game.inv.key <= 0;
    if (feature.type === 'cracked') return !feature.opened;
    return false;
  };
  const path = findPath(game.maze, startCell, target, blocked);
  if (!path.length && (startCell.x !== target.x || startCell.y !== target.y)) {
    toast('THE WAY IS SEALED', 'bad');
    return;
  }
  game.path = path;
  game.particlesField.sparkle((target.x + 0.5) * CELL, (target.y + 0.5) * CELL, game.palette.accent, 5);
}

function canStand(x, y) {
  const radius = 8.2;
  const offsets = [
    [0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius],
    [radius * 0.72, radius * 0.72], [-radius * 0.72, radius * 0.72],
    [radius * 0.72, -radius * 0.72], [-radius * 0.72, -radius * 0.72],
  ];
  for (const [ox, oy] of offsets) {
    const cell = worldToCell(x + ox, y + oy);
    if (!walkableCell(cell.x, cell.y)) return false;
  }
  return true;
}

function tryOpenGateAhead(x, y) {
  const cell = worldToCell(x, y);
  const feature = featureAt(cell.x, cell.y);
  if (!feature || feature.type !== 'gate' || feature.opened) return false;
  return openGate(feature);
}

function moveAxis(dx, dy) {
  if (dx !== 0) {
    const nextX = game.player.x + dx;
    if (canStand(nextX, game.player.y)) game.player.x = nextX;
    else if (tryOpenGateAhead(nextX, game.player.y) && canStand(nextX, game.player.y)) game.player.x = nextX;
  }
  if (dy !== 0) {
    const nextY = game.player.y + dy;
    if (canStand(game.player.x, nextY)) game.player.y = nextY;
    else if (tryOpenGateAhead(game.player.x, nextY) && canStand(game.player.x, nextY)) game.player.y = nextY;
  }
}

function followPathDirection() {
  if (!game.path.length) return { x: 0, y: 0 };
  let target = game.path[0];
  let tx = (target.x + 0.5) * CELL;
  let ty = (target.y + 0.5) * CELL;
  if (Math.hypot(tx - game.player.x, ty - game.player.y) < 4.2) {
    game.path.shift();
    if (!game.path.length) return { x: 0, y: 0 };
    target = game.path[0];
    tx = (target.x + 0.5) * CELL;
    ty = (target.y + 0.5) * CELL;
  }
  const dx = tx - game.player.x;
  const dy = ty - game.player.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

function updateMovement(dt) {
  const axis = input ? input.axis() : { x: 0, y: 0, active: false };
  let dirX = 0;
  let dirY = 0;
  if (axis.active) {
    game.path = [];
    dirX = axis.x;
    dirY = axis.y;
  } else if (game.path.length) {
    const follow = followPathDirection();
    dirX = follow.x;
    dirY = follow.y;
  }
  if (dirX || dirY) {
    game.player.facingX = dirX;
    game.player.facingY = dirY;
  }
  const speed = 116;
  let vx = dirX * speed;
  let vy = dirY * speed;
  const cell = worldToCell(game.player.x, game.player.y);
  const current = featureAt(cell.x, cell.y);
  const onIce = Boolean(current && current.type === 'ice');
  if (onIce) {
    if (axis.active || game.path.length) {
      game.slideX = vx;
      game.slideY = vy;
    }
    vx = game.slideX;
    vy = game.slideY;
  } else {
    game.slideX *= Math.pow(0.02, dt);
    game.slideY *= Math.pow(0.02, dt);
    if (Math.abs(game.slideX) < 1) game.slideX = 0;
    if (Math.abs(game.slideY) < 1) game.slideY = 0;
  }
  if (game.rapidPush.time > 0) {
    game.rapidPush.time = Math.max(0, game.rapidPush.time - dt);
    vx += game.rapidPush.dirX * 68;
    vy += game.rapidPush.dirY * 68;
  }
  if (vx || vy) {
    moveAxis(vx * dt, 0);
    moveAxis(0, vy * dt);
    game.player.walkPhase += dt * 12;
  }
}

function usePair(feature, kind) {
  if (!feature.partner) return;
  const [tx, ty] = feature.partner.split(',').map(Number);
  const target = game.maze.features[cellKey(tx, ty)];
  if (!target || !isOpen(game.maze, tx, ty)) return;
  const from = cellCenterWorld(feature);
  const to = cellCenterWorld(target);
  game.particlesField.burst(from.x, from.y, game.palette.violet, 20, 110);
  game.particlesField.burst(to.x, to.y, game.palette.accentSoft, 24, 120);
  game.player.x = to.x;
  game.player.y = to.y;
  game.lastCell = cellKey(tx, ty);
  game.path = [];
  game.runeCooldown = 1.4;
  revealAround(tx, ty, 2.6);
  updateCamera(true);
  if (kind === 'ladder') sound.portal();
  else sound.rune();
  toast(kind === 'ladder' ? 'LADDER RUNG — NEW CORRIDOR' : 'RUNE PAIR ANSWERED', 'good');
}

function handleCellEnter(cell) {
  game.steps += 1;
  game.particlesField.footstep(game.player.x, game.player.y, game.palette.accent);
  if (Math.random() < 0.3) sound.step();
  revealAround(cell.x, cell.y, 3.5);
  const feature = featureAt(cell.x, cell.y);
  if (feature && !feature.taken) {
    if (feature.type === 'gem') {
      feature.taken = true;
      game.inv.gem += 1;
      game.gemsRun += 1;
      game.gemsFloor += 1;
      game.score += feature.value || 150;
      const c = cellCenterWorld(feature);
      game.particlesField.sparkle(c.x, c.y, game.palette.goldSoft, 14);
      sound.gem();
    } else if (feature.type === 'key') {
      feature.taken = true;
      game.inv.key += 1;
      game.score += 30;
      const c = cellCenterWorld(feature);
      game.particlesField.sparkle(c.x, c.y, game.palette.gold, 10);
      sound.key();
      toast('BRASS KEY FOUND', 'good');
    } else if (feature.type === 'oil') {
      feature.taken = true;
      game.oil = Math.min(100, game.oil + 34);
      game.score += 15;
      const c = cellCenterWorld(feature);
      game.particlesField.sparkle(c.x, c.y, game.palette.goldSoft, 12);
      sound.oil();
      toast('LANTERN OIL REFILLED +34%', 'good');
    } else if (feature.type === 'rapid') {
      if (game.rapidCooldown <= 0) {
        game.rapidPush = { dirX: feature.dir[0], dirY: feature.dir[1], time: 0.62 };
        game.rapidCooldown = 0.9;
        toast('CURRENT PULLS YOU', 'bad');
      }
    } else if (feature.type === 'rune' && game.runeCooldown <= 0) {
      usePair(feature, 'rune');
    } else if (feature.type === 'ladder' && game.runeCooldown <= 0) {
      usePair(feature, 'ladder');
    }
  }
  const degree = openNeighbors(game.maze, cell.x, cell.y).length;
  const hintKey = cellKey(cell.x, cell.y);
  const atStart = cell.x === game.maze.start.x && cell.y === game.maze.start.y;
  if (degree === 1 && !atStart && !game.deadEndsVisited.has(hintKey)) {
    game.deadEndsVisited.add(hintKey);
    game.hintGlow = 1;
    showCallout('A COLD DRAFT', 'Dead end. The map remembers what the lantern forgets.');
  }
  if (cell.x === game.maze.exit.x && cell.y === game.maze.exit.y && game.exitCooldown <= 0) {
    game.exitCooldown = 1;
    game.seenExit = true;
    game.portalSeen = true;
    descend();
  }
}

function updateCellTracking() {
  const cell = worldToCell(game.player.x, game.player.y);
  const key = cellKey(cell.x, cell.y);
  if (key !== game.lastCell) {
    game.lastCell = key;
    handleCellEnter(cell);
  }
}

function caughtByWarden() {
  if (game.state !== 'playing' || game.shotMode) return;
  const cost = game.difficulty.catchCost;
  game.oil = Math.max(0, game.oil - cost);
  game.invulnerable = 2.6;
  game.shake = 22;
  game.path = [];
  game.particlesField.burst(game.player.x, game.player.y, game.palette.danger, 28, 150);
  sound.catch();
  game.player.x = (game.maze.start.x + 0.5) * CELL;
  game.player.y = (game.maze.start.y + 0.5) * CELL;
  game.lastCell = cellKey(game.maze.start.x, game.maze.start.y);
  revealAround(game.maze.start.x, game.maze.start.y, 2.6);
  updateCamera(true);
  toast(`WARDEN SEIZED THE LANTERN −${cost}% OIL`, 'bad');
  if (game.oil <= 0) endRun();
}

function updateTraps(dt) {
  game.trapCooldown = Math.max(0, game.trapCooldown - dt);
  if (game.trapCooldown > 0 || game.invulnerable > 0) return;
  const cell = worldToCell(game.player.x, game.player.y);
  const feature = featureAt(cell.x, cell.y);
  if (!feature || feature.type !== 'trap') return;
  if (Math.sin(game.animTime * 0.0026 + feature.phase) <= 0.35) return;
  const damage = game.difficulty.trapDamage;
  game.oil = Math.max(0, game.oil - damage);
  game.trapCooldown = 1.35;
  game.shake = 14;
  const c = cellCenterWorld(feature);
  game.particlesField.burst(c.x, c.y, game.palette.danger, 16, 90);
  sound.trap();
  toast(`SPIKES — OIL −${damage}%`, 'bad');
  if (game.oil <= 0) endRun();
}

function updateAmbient(dt) {
  game.ambientTimer -= dt;
  if (game.ambientTimer > 0) return;
  game.ambientTimer = 0.11;
  if (!game.maze) return;
  const glowing = Object.values(game.maze.features)
    .filter((feature) => !feature.taken && (feature.type === 'gem' || feature.type === 'oil' || feature.type === 'rune'));
  if (glowing.length && Math.random() < 0.5) {
    const feature = glowing[Math.floor(Math.random() * glowing.length)];
    const c = cellCenterWorld(feature);
    game.particlesField.ambient(c.x, c.y, feature.type === 'rune' ? game.palette.violet : game.palette.gold, 22);
  } else {
    const exit = cellCenterWorld(game.maze.exit);
    game.particlesField.portalMote(exit.x, exit.y, game.palette.accent);
  }
}

function update(dt) {
  game.animTime += dt * 1000;
  game.shake = Math.max(0, game.shake - dt * 40);
  game.hintGlow = Math.max(0, game.hintGlow - dt * 0.32);
  if (game.state === 'playing') {
    if (!game.shotMode) {
      game.runTime += dt;
      game.invulnerable = Math.max(0, game.invulnerable - dt);
      game.runeCooldown = Math.max(0, game.runeCooldown - dt);
      game.rapidCooldown = Math.max(0, game.rapidCooldown - dt);
      game.exitCooldown = Math.max(0, game.exitCooldown - dt);
      if (game.surveyTime > 0) {
        game.surveyTime -= dt;
        if (game.surveyTime <= 0 && game.surveySnapshot) {
          game.explored.set(game.surveySnapshot);
          game.surveySnapshot = null;
        }
      }
      game.oil -= game.difficulty.oilDrain * (game.config.oilDrainScale || 1) * dt;
      if (game.oil <= 0) { game.oil = 0; endRun(); }
      if (game.state === 'playing') {
        updateMovement(dt);
        updateCellTracking();
        updateTraps(dt);
      }
    }
    for (const warden of game.wardens) warden.update(dt, game);
  } else if (game.state === 'menu' || game.state === 'finish') {
    for (const warden of game.wardens) warden.update(dt, game);
  }
  game.particlesField.update(dt);
  updateAmbient(dt);
  updateCamera(false);
}

function updateHud() {
  const maze = game.maze;
  if (!maze) return;
  el.floorLabel.textContent = `FLOOR ${game.floorNumber} / ${FLOOR_COUNT}`;
  el.depthTheme.textContent = (game.config && game.config.theme ? game.config.theme : 'VAULT').toUpperCase();
  el.timer.textContent = formatTime(game.runTime);
  el.steps.textContent = formatCount(game.steps);
  el.score.textContent = formatCount(game.score);
  el.best.textContent = game.best ? formatTime(game.best) : '--:--.-';
  el.mapPct.textContent = `${Math.round(exploredPercent() * 100)}%`;
  el.threatLabel.textContent = `WARDENS ${game.wardens.length}`;
  el.surveyChip.classList.toggle('hidden', game.surveyTime <= 0);
  const oil = clamp(game.oil, 0, 100);
  el.oilPct.textContent = `${Math.round(oil)}%`;
  el.oilFill.style.width = `${oil}%`;
  el.invKey.textContent = String(game.inv.key);
  el.invBomb.textContent = String(game.inv.bomb);
  el.invSurvey.textContent = String(game.inv.survey);
  el.invGem.textContent = String(game.inv.gem);
  const gemTotal = (maze.meta && maze.meta.gemTotal) || 1;
  el.progressText.textContent = `${game.gemsFloor} / ${gemTotal} GEMS`;
  el.progressFill.style.width = `${clamp((game.gemsFloor / Math.max(1, gemTotal)) * 100, 0, 100)}%`;
  el.descentCount.textContent = `${game.floorNumber} / ${FLOOR_COUNT} DESCENT`;
  const dx = (maze.exit.x + 0.5) * CELL - game.player.x;
  const dy = (maze.exit.y + 0.5) * CELL - game.player.y;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  el.compassArrow.style.transform = `rotate(${angle.toFixed(1)}deg)`;
  el.compassDistance.textContent = `${Math.round((Math.hypot(dx, dy) / CELL) * 2)} m`;
  el.compass.classList.toggle('hidden', game.state === 'menu' || game.state === 'finish');
  let status = 'LANTERN LIT';
  if (game.state === 'paused') status = 'FLAME HELD — PAUSED';
  else if (game.state === 'finish') status = 'BEACON RELIT';
  else if (game.state === 'gameover') status = 'OIL SPENT';
  else if (game.surveyTime > 0) status = 'SURVEY LIGHT';
  else if (game.oil < 25) status = 'FLAME LOW';
  el.statusText.textContent = status;
  const low = game.oil < 25;
  el.statusDot.style.background = low ? 'var(--danger)' : 'var(--accent)';
  el.statusDot.style.boxShadow = `0 0 9px ${low ? 'var(--danger)' : 'var(--accent)'}`;
}

function render() {
  if (!game.maze) return;
  drawScene(sceneCtx, game);
  drawMinimap(miniCtx, game);
  if (game.hintGlow > 0) drawColdDraft(sceneCtx, game);
}

function frame(now) {
  if (!frame.last) frame.last = now;
  const dt = Math.min(0.05, Math.max(0, (now - frame.last) / 1000));
  frame.last = now;
  update(dt);
  render();
  updateHud();
  requestAnimationFrame(frame);
}

function setShotState(mode) {
  game.shotMode = true;
  document.body.dataset.shot = mode;
  if (mode === 'menu') {
    hideOverlays();
    el.menu.classList.remove('hidden');
    el.compass.classList.add('hidden');
    setupMenuBackdrop();
    refreshMenu();
    return;
  }
  if (mode === 'finish') {
    startRun(12, 'standard', { seed: 'lantern-shot-finish-2026', silent: true, quietBanner: true });
    game.shotMode = true;
    game.explored.fill(1);
    game.portalSeen = true;
    game.seenExit = true;
    game.oil = 42;
    game.runTime = 8 * 60 + 12.4;
    game.steps = 1284;
    game.score = 28460;
    game.gemsRun = 118;
    game.gemsPossible = 120;
    game.inv = { key: 3, bomb: 4, survey: 2, gem: 118 };
    game.gemsFloor = 16;
    game.best = 8 * 60 + 31.6;
    const exit = cellCenterWorld(game.maze.exit);
    game.player.x = exit.x;
    game.player.y = exit.y;
    game.lastCell = cellKey(game.maze.exit.x, game.maze.exit.y);
    updateCamera(true);
    game.state = 'finish';
    hideOverlays();
    el.finish.classList.remove('hidden');
    el.compass.classList.add('hidden');
    hideBanner();
    updateStatsFromRun();
    el.finalGrade.textContent = 'S';
    el.gradeNote.textContent = 'Flawless keeper';
    el.finalBest.textContent = formatTime(game.best);
    return;
  }

  const floor = mode === 'deep' ? 9 : 5;
  startRun(floor, 'standard', {
    seed: mode === 'deep' ? 'lantern-shot-deep-2026' : 'lantern-shot-cover-2026',
    silent: true,
    quietBanner: true,
  });
  game.shotMode = true;
  const config = game.config;
  const maze = game.maze;
  const path = findPath(maze, maze.start, maze.exit, () => false);
  const exitCell = maze.exit;
  const featureList = Object.values(maze.features);
  const nearestFeatureDistance = (cell, type) => {
    let best = 8;
    for (const feature of featureList) {
      if (feature.type !== type || feature.taken || feature.opened) continue;
      best = Math.min(best, Math.hypot(cell.x - feature.x, cell.y - feature.y));
    }
    return best;
  };
  const wanted = mode === 'deep'
    ? ['cracked', 'rune', 'rapid', 'gate', 'key', 'gem']
    : ['rapid', 'rune', 'gate', 'key', 'gem'];
  let anchor = path[Math.max(1, Math.floor(path.length * 0.78))] || maze.start;
  let bestScore = Infinity;
  for (let index = 2; index < path.length - 1; index += 1) {
    const cell = path[index];
    const exitDistance = Math.hypot(cell.x - exitCell.x, cell.y - exitCell.y);
    if (exitDistance < 3 || exitDistance > 5.6) continue;
    let score = Math.abs(exitDistance - 4.2) * 1.5;
    for (const type of wanted) score += Math.min(5, nearestFeatureDistance(cell, type)) * 0.65;
    if (score < bestScore) {
      bestScore = score;
      anchor = cell;
    }
  }
  game.player.x = (anchor.x + 0.5) * CELL;
  game.player.y = (anchor.y + 0.5) * CELL;
  game.player.facingX = mode === 'deep' ? -1 : 1;
  game.player.facingY = 0;
  game.lastCell = cellKey(anchor.x, anchor.y);
  revealRegion(mode === 'deep' ? 0.87 : 0.6);
  revealAround(anchor.x, anchor.y, 6.2);
  revealAround(maze.exit.x, maze.exit.y, 3.2);
  game.portalSeen = true;
  game.seenExit = true;

  const wardenCells = [];
  for (let dy = -4; dy <= 4; dy += 1) {
    for (let dx = -4; dx <= 4; dx += 1) {
      const distance = Math.hypot(dx, dy);
      if (distance < 2.4 || distance > 4.6) continue;
      if (isOpen(maze, anchor.x + dx, anchor.y + dy)) wardenCells.push({ x: anchor.x + dx, y: anchor.y + dy });
    }
  }
  if (game.wardens.length) {
    const spot = wardenCells[0] || { x: anchor.x + 3, y: anchor.y };
    const warden = game.wardens[0];
    warden.x = spot.x + 0.5;
    warden.y = spot.y + 0.5;
    warden.target = null;
    warden.dirX = Math.sign(anchor.x - spot.x) || 1;
    warden.dirY = Math.sign(anchor.y - spot.y) || 0;
    warden.alert = 0.8;
  }

  if (mode === 'deep') {
    game.runTime = 11 * 60 + 52.3;
    game.steps = 504;
    game.score = 24180;
    game.oil = 54;
    game.inv = { key: 1, bomb: 2, survey: 2, gem: 9 };
    game.gemsFloor = 9;
    game.gemsRun = 9;
  } else {
    game.runTime = 4 * 60 + 37;
    game.steps = 263;
    game.score = 12840;
    game.oil = 62;
    game.inv = { key: 2, bomb: 1, survey: 1, gem: 5 };
    game.gemsFloor = 5;
    game.gemsRun = 5;
  }
  setBanner(floorTitle(config), config.mechanic, 2.2);
  game.state = 'playing';
  hideOverlays();
  updateCamera(true);
}

function boot() {
  const savedDifficulty = readStorage(STORAGE.difficulty);
  game.selectedDifficulty = ['calm', 'standard', 'brutal'].includes(savedDifficulty) ? savedDifficulty : 'standard';
  const saved = readJson(STORAGE.continue);
  if (saved && saved.unlocked) game.unlocked = Math.max(game.unlocked, Math.floor(saved.unlocked));
  resize();
  setupMenuBackdrop();
  refreshMenu();
  el.menu.classList.remove('hidden');

  input = new Input(el.scene, {
    onAction: handleAction,
    onPointerDown: handleClick,
    onFirstGesture: () => sound.init(),
  });

  el.startBtn.addEventListener('click', () => { sound.init(); startRun(1, game.selectedDifficulty); sound.ui(); });
  el.continueBtn.addEventListener('click', () => { sound.init(); continueRun(); saveRun(); });
  el.difficultySelect.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', () => {
      game.selectedDifficulty = button.dataset.difficulty;
      writeStorage(STORAGE.difficulty, game.selectedDifficulty);
      refreshMenu();
      sound.ui();
    });
  });
  el.resumeBtn.addEventListener('click', resumeRun);
  el.restartBtn.addEventListener('click', restartFloor);
  el.pauseMenuBtn.addEventListener('click', showMenu);
  el.againBtn.addEventListener('click', () => startRun(1, game.selectedDifficulty));
  el.finishMenuBtn.addEventListener('click', showMenu);
  el.retryBtn.addEventListener('click', () => startRun(1, game.selectedDifficulty));
  el.overMenuBtn.addEventListener('click', showMenu);
  window.addEventListener('resize', resize);
  window.addEventListener('beforeunload', saveRun);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state === 'playing' && !game.shotMode) pauseRun();
  });

  const mode = new URLSearchParams(window.location.search).get('shot');
  if (mode && ['cover', 'deep', 'finish', 'menu'].includes(mode)) setShotState(mode);
  requestAnimationFrame(frame);
}

boot();
