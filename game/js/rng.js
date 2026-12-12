// Deterministic, dependency-free random numbers for reproducible vault floors.

export function hashString(value) {
  const text = String(value);
  let hash = 2166136261 >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0x5bd1e995) >>> 0;
  return (hash ^ (hash >>> 15)) >>> 0;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed) {
    this.seed = typeof seed === 'number' ? seed >>> 0 : hashString(seed);
    this.state = this.seed;
    this.random = mulberry32(this.seed);
  }

  next() {
    return this.random();
  }

  int(min, max) {
    if (max < min) return min;
    return min + Math.floor(this.random() * (max - min + 1));
  }

  range(min, max) {
    return min + this.random() * (max - min);
  }

  chance(probability) {
    return this.random() < probability;
  }

  pick(list) {
    if (!list.length) return undefined;
    return list[Math.floor(this.random() * list.length)];
  }

  weighted(list, weightOf) {
    let total = 0;
    for (const item of list) total += Math.max(0, weightOf(item));
    if (total <= 0) return this.pick(list);
    let ticket = this.random() * total;
    for (const item of list) {
      ticket -= Math.max(0, weightOf(item));
      if (ticket <= 0) return item;
    }
    return list[list.length - 1];
  }

  shuffle(list) {
    for (let index = list.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(this.random() * (index + 1));
      const value = list[index];
      list[index] = list[swap];
      list[swap] = value;
    }
    return list;
  }

  fork(salt) {
    return new RNG(`${this.seed}:${salt}:${this.int(0, 0xffffffff)}`);
  }
}

export function seedForFloor(runSeed, floorNumber, salt = 'vault') {
  return hashString(`${runSeed}|floor-${floorNumber}|${salt}`);
}

export function floorRng(runSeed, floorNumber, salt = 'vault') {
  return new RNG(seedForFloor(runSeed, floorNumber, salt));
}

export function hash2(x, y, salt = 0) {
  let value = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 1442695041);
  value = (value ^ (value >>> 13)) >>> 0;
  value = Math.imul(value, 1274126177) >>> 0;
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

export function noise2(x, y, salt = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = x - xi;
  const ty = y - yi;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(xi, yi, salt);
  const b = hash2(xi + 1, yi, salt);
  const c = hash2(xi, yi + 1, salt);
  const d = hash2(xi + 1, yi + 1, salt);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return top + (bottom - top) * sy;
}

export function createRunSeed(label = 'lantern') {
  const stamp = Date.now().toString(36);
  const jitter = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `${label}-${stamp}-${jitter}`;
}
