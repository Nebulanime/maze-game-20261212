// Pure maze construction and feature placement. No DOM, no audio, no globals.

const CARDINALS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function cellKey(x, y) {
  return `${x},${y}`;
}

export function parseKey(key) {
  const [x, y] = key.split(',').map(Number);
  return { x, y };
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.w && y < maze.h;
}

export function isOpen(maze, x, y) {
  return inBounds(maze, x, y) && maze.grid[y][x] === 0;
}

export function openNeighbors(maze, x, y) {
  const result = [];
  for (const [dx, dy] of CARDINALS) {
    if (isOpen(maze, x + dx, y + dy)) result.push({ x: x + dx, y: y + dy });
  }
  return result;
}

function makeGrid(w, h) {
  const grid = [];
  for (let y = 0; y < h; y += 1) grid.push(new Uint8Array(w).fill(1));
  return grid;
}

export function carveRooms(maze, rng, roomCount = 4) {
  const rooms = [];
  const attempts = roomCount * 8;
  for (let attempt = 0; attempt < attempts && rooms.length < roomCount; attempt += 1) {
    const roomW = rng.int(3, 6);
    const roomH = rng.int(3, 5);
    const x = rng.int(1, Math.max(1, maze.w - roomW - 2));
    const y = rng.int(1, Math.max(1, maze.h - roomH - 2));
    if (x <= 1 || y <= 1 || x + roomW >= maze.w - 1 || y + roomH >= maze.h - 1) continue;
    let overlap = false;
    for (const room of rooms) {
      if (x < room.x + room.w + 1 && x + roomW + 1 > room.x && y < room.y + room.h + 1 && y + roomH + 1 > room.y) {
        overlap = true;
        break;
      }
    }
    if (overlap) continue;
    for (let yy = y; yy < y + roomH; yy += 1) {
      for (let xx = x; xx < x + roomW; xx += 1) maze.grid[yy][xx] = 0;
    }
    rooms.push({ x, y, w: roomW, h: roomH, cx: x + Math.floor(roomW / 2), cy: y + Math.floor(roomH / 2) });
  }

  // Rooms are carved from solid rock; tie each one back to the maze with a short choke.
  for (const room of rooms) {
    let best = null;
    let bestDistance = Infinity;
    for (let y = 1; y < maze.h - 1; y += 1) {
      for (let x = 1; x < maze.w - 1; x += 1) {
        if (maze.grid[y][x] !== 0) continue;
        const inside = x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
        if (inside) continue;
        const distance = Math.abs(x - room.cx) + Math.abs(y - room.cy);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = { x, y };
        }
      }
    }
    if (!best) continue;
    let cx = room.cx;
    let cy = room.cy;
    while (cx !== best.x) {
      cx += Math.sign(best.x - cx);
      maze.grid[cy][cx] = 0;
    }
    while (cy !== best.y) {
      cy += Math.sign(best.y - cy);
      maze.grid[cy][cx] = 0;
    }
  }
  return rooms;
}

export function generateMaze(rng, width, height, options = {}) {
  const w = Math.max(9, width % 2 === 0 ? width + 1 : width);
  const h = Math.max(9, height % 2 === 0 ? height + 1 : height);
  const grid = makeGrid(w, h);
  const start = { x: 1, y: 1 };
  grid[start.y][start.x] = 0;
  const stack = [start];
  const visited = new Set([cellKey(start.x, start.y)]);

  while (stack.length) {
    const current = stack[stack.length - 1];
    const candidates = [];
    for (const [dx, dy] of CARDINALS) {
      const nx = current.x + dx * 2;
      const ny = current.y + dy * 2;
      if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
      if (visited.has(cellKey(nx, ny))) continue;
      candidates.push({ x: nx, y: ny, mx: current.x + dx, my: current.y + dy });
    }
    if (!candidates.length) {
      stack.pop();
      continue;
    }
    const next = rng.pick(candidates);
    grid[next.my][next.mx] = 0;
    grid[next.y][next.x] = 0;
    visited.add(cellKey(next.x, next.y));
    stack.push({ x: next.x, y: next.y });
  }

  const maze = { w, h, grid, start, exit: { x: 1, y: 1 }, features: {}, rooms: [], mainPath: new Set() };
  maze.rooms = options.rooms === false ? [] : carveRooms(maze, rng, options.roomCount ?? Math.max(2, Math.floor((w + h) / 10)));

  // A few missing walls turn perfect corridors into loops and richer route choices.
  const braid = options.braid ?? 0.1;
  const wallCells = [];
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      if (grid[y][x] !== 1) continue;
      const horizontal = isOpen(maze, x - 1, y) && isOpen(maze, x + 1, y);
      const vertical = isOpen(maze, x, y - 1) && isOpen(maze, x, y + 1);
      if (horizontal !== vertical) wallCells.push({ x, y });
    }
  }
  rng.shuffle(wallCells);
  const braidCount = Math.floor(wallCells.length * braid);
  for (let index = 0; index < braidCount; index += 1) grid[wallCells[index].y][wallCells[index].x] = 0;

  return maze;
}

export function breadthFirst(maze, start, options = {}) {
  const blocked = options.blocked || (() => false);
  const distances = new Map();
  const parents = new Map();
  const queue = [start];
  distances.set(cellKey(start.x, start.y), 0);
  let head = 0;
  let farthest = start;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const key = cellKey(current.x, current.y);
    const distance = distances.get(key);
    if (distance > (distances.get(cellKey(farthest.x, farthest.y)) || 0)) farthest = current;
    for (const [dx, dy] of CARDINALS) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      if (!isOpen(maze, nx, ny)) continue;
      const nextKey = cellKey(nx, ny);
      if (distances.has(nextKey)) continue;
      if (blocked(nx, ny, maze)) continue;
      distances.set(nextKey, distance + 1);
      parents.set(nextKey, key);
      queue.push({ x: nx, y: ny });
    }
  }
  return { distances, parents, farthest, order: queue };
}

export function findPath(maze, startCell, goalCell, blocked = () => false) {
  if (!startCell || !goalCell) return [];
  if (startCell.x === goalCell.x && startCell.y === goalCell.y) return [];
  const startKey = cellKey(startCell.x, startCell.y);
  const goalKey = cellKey(goalCell.x, goalCell.y);
  const queue = [startCell];
  const parents = new Map([[startKey, null]]);
  let head = 0;
  let found = false;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (cellKey(current.x, current.y) === goalKey) {
      found = true;
      break;
    }
    for (const [dx, dy] of CARDINALS) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      if (!isOpen(maze, nx, ny)) continue;
      const key = cellKey(nx, ny);
      if (parents.has(key)) continue;
      if (blocked(nx, ny, maze)) continue;
      parents.set(key, cellKey(current.x, current.y));
      queue.push({ x: nx, y: ny });
    }
  }
  if (!found) return [];
  const path = [];
  let cursor = goalKey;
  while (cursor && cursor !== startKey) {
    const cell = parseKey(cursor);
    path.push(cell);
    cursor = parents.get(cursor);
  }
  path.reverse();
  return path;
}

function degree(maze, x, y) {
  return openNeighbors(maze, x, y).length;
}

function shuffledOpenCells(maze, rng, filter = () => true) {
  const cells = [];
  for (let y = 1; y < maze.h - 1; y += 1) {
    for (let x = 1; x < maze.w - 1; x += 1) {
      if (!isOpen(maze, x, y)) continue;
      if (x === maze.start.x && y === maze.start.y) continue;
      if (x === maze.exit.x && y === maze.exit.y) continue;
      if (!filter(x, y)) continue;
      cells.push({ x, y });
    }
  }
  return rng.shuffle(cells);
}

function chooseCorridor(maze, rng, used, mainPath, requireStraight = false) {
  const cells = shuffledOpenCells(maze, rng, (x, y) => {
    if (used.has(cellKey(x, y))) return false;
    if (mainPath.has(cellKey(x, y))) return false;
    const d = degree(maze, x, y);
    return requireStraight ? d === 2 : d >= 1;
  });
  return cells[0] || null;
}

export function placeFeatures(maze, rng, config) {
  const features = {};
  const used = new Set([cellKey(maze.start.x, maze.start.y)]);
  const wardens = [];
  const explore = breadthFirst(maze, maze.start);
  maze.exit = explore.farthest;
  used.add(cellKey(maze.exit.x, maze.exit.y));
  const mainPath = new Set();
  let cursor = cellKey(maze.exit.x, maze.exit.y);
  while (cursor) {
    mainPath.add(cursor);
    cursor = explore.parents.get(cursor);
  }
  maze.mainPath = mainPath;

  const add = (x, y, data, force = false) => {
    const key = cellKey(x, y);
    if (!force && used.has(key)) return false;
    used.add(key);
    features[key] = { x, y, ...data };
    return true;
  };
  const openCells = shuffledOpenCells(maze, rng);
  const deadEnds = openCells.filter((cell) => degree(maze, cell.x, cell.y) === 1 && !mainPath.has(cellKey(cell.x, cell.y)));

  // Gem caches make wrong turns pay. Dead ends come first, then quiet side rooms.
  let gemCount = config.gems || 6;
  for (const cell of deadEnds) {
    if (gemCount <= 0) break;
    if (add(cell.x, cell.y, { type: 'gem', value: 150 })) gemCount -= 1;
  }
  for (const cell of openCells) {
    if (gemCount <= 0) break;
    if (mainPath.has(cellKey(cell.x, cell.y))) continue;
    if (add(cell.x, cell.y, { type: 'gem', value: 150 })) gemCount -= 1;
  }

  for (let index = 0; index < (config.keys || 1); index += 1) {
    const cell = chooseCorridor(maze, rng, used, mainPath) || openCells[index % openCells.length];
    if (cell) add(cell.x, cell.y, { type: 'key' });
  }

  for (let index = 0; index < (config.keys || 1); index += 1) {
    const cell = chooseCorridor(maze, rng, used, mainPath, true) || chooseCorridor(maze, rng, used, mainPath);
    if (cell) add(cell.x, cell.y, { type: 'gate' });
  }

  for (let index = 0; index < (config.cracked || 0); index += 1) {
    const cell = chooseCorridor(maze, rng, used, mainPath) || chooseCorridor(maze, rng, used, mainPath);
    if (cell) add(cell.x, cell.y, { type: 'cracked' });
  }

  for (let pair = 0; pair < (config.runes || 0); pair += 1) {
    const first = chooseCorridor(maze, rng, used, mainPath);
    const second = chooseCorridor(maze, rng, used, mainPath);
    if (first && second) {
      add(first.x, first.y, { type: 'rune', runePair: pair, partner: cellKey(second.x, second.y) });
      add(second.x, second.y, { type: 'rune', runePair: pair, partner: cellKey(first.x, first.y) });
    }
  }

  for (let pair = 0; pair < (config.ladders || 0); pair += 1) {
    const first = chooseCorridor(maze, rng, used, mainPath);
    const second = chooseCorridor(maze, rng, used, mainPath);
    if (first && second) {
      add(first.x, first.y, { type: 'ladder', partner: cellKey(second.x, second.y) });
      add(second.x, second.y, { type: 'ladder', partner: cellKey(first.x, first.y) });
    }
  }

  for (let index = 0; index < (config.oil || 0); index += 1) {
    const cell = chooseCorridor(maze, rng, used, mainPath);
    if (cell) add(cell.x, cell.y, { type: 'oil' });
  }

  for (let index = 0; index < (config.traps || 0); index += 1) {
    const cell = chooseCorridor(maze, rng, used, mainPath);
    if (cell) add(cell.x, cell.y, { type: 'trap', phase: rng.range(0, Math.PI * 2) });
  }

  for (let index = 0; index < (config.rapids || 0); index += 1) {
    const cell = chooseCorridor(maze, rng, used, mainPath);
    if (!cell) continue;
    const neighbors = openNeighbors(maze, cell.x, cell.y);
    let direction = [1, 0];
    if (neighbors.length === 2) {
      const [a, b] = neighbors;
      direction = [Math.sign(b.x - a.x), Math.sign(b.y - a.y)];
    } else if (neighbors.length >= 1) {
      const pick = rng.pick(neighbors);
      direction = [Math.sign(pick.x - cell.x), Math.sign(pick.y - cell.y)];
    }
    if (rng.chance(0.5)) direction = [-direction[0], -direction[1]];
    if (direction[0] === 0 && direction[1] === 0) direction = [1, 0];
    if (!add(cell.x, cell.y, { type: 'rapid', dir: direction })) continue;
    // Currents run for two cells so they actually move the lantern-keeper.
    const nextX = cell.x + direction[0];
    const nextY = cell.y + direction[1];
    if (isOpen(maze, nextX, nextY) && !used.has(cellKey(nextX, nextY))) {
      add(nextX, nextY, { type: 'rapid', dir: direction });
      index += 1;
    }
  }

  for (let patch = 0; patch < (config.icePatches || 0); patch += 1) {
    const center = chooseCorridor(maze, rng, used, mainPath);
    if (!center) continue;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (!isOpen(maze, center.x + dx, center.y + dy)) continue;
        if (rng.chance(0.25)) continue;
        const key = cellKey(center.x + dx, center.y + dy);
        if (used.has(key)) continue;
        used.add(key);
        features[key] = { x: center.x + dx, y: center.y + dy, type: 'ice' };
      }
    }
  }

  const wardenCells = shuffledOpenCells(maze, rng, (x, y) => !mainPath.has(cellKey(x, y)) && degree(maze, x, y) >= 2);
  for (let index = 0; index < (config.enemies || 0); index += 1) {
    const cell = wardenCells[index % Math.max(1, wardenCells.length)] || openCells[index % openCells.length];
    if (cell) wardens.push({ x: cell.x, y: cell.y, direction: rng.pick(CARDINALS) });
  }

  const gemTotal = Object.values(features).filter((feature) => feature.type === 'gem').length;
  maze.features = features;
  maze.wardenSpawns = wardens;
  maze.meta = {
    gemTotal,
    deadEnds: deadEnds.length,
    mainPathLength: mainPath.size,
  };
  return maze;
}

export function randomOpenCell(maze, rng, filter = () => true) {
  const cells = shuffledOpenCells(maze, rng, filter);
  return cells[0] || { ...maze.start };
}

export function blockedFeatures(maze, unlockedGates = 0, bombedCracks = new Set()) {
  return (x, y) => {
    const feature = maze.features[cellKey(x, y)];
    if (!feature) return false;
    if (feature.type === 'gate') return !feature.open;
    if (feature.type === 'cracked') return !bombedCracks.has(cellKey(x, y));
    return false;
  };
}

export function openFeatureCount(maze) {
  let count = 0;
  for (let y = 1; y < maze.h - 1; y += 1) {
    for (let x = 1; x < maze.w - 1; x += 1) if (maze.grid[y][x] === 0) count += 1;
  }
  return count;
}
