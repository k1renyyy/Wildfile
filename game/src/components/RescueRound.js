import FireSpread from './FireSpread.js';
import Weather from './Weather.js';
import { generateValley } from './incident.js';

export const LIMIT = 300000;
export const STEP = 20000;
const trainingRhythm = { interval: STEP, intensity: 1, label: '下次蔓延' };
const opening = { interval: 22000, intensity: 1, label: '下次蔓延' };
const gusts = { interval: 17000, intensity: 1, label: '阵风蔓延' };
const lull = { interval: 24000, intensity: 0.5, label: '风缓蔓延' };
export const TOOLS = {
  truck: {
    name: '消防车',
    stock: 3,
    price: 250,
    reward: 50,
    delay: 3000,
    every: 5,
    cooldown: 5000,
    text: '单格降燃料 4',
  },
  jumper: {
    name: '空降消防员',
    stock: 5,
    price: 250,
    reward: 0,
    delay: 5000,
    every: 4,
    text: '落地扑灭一格',
  },
  heli: {
    name: '直升机',
    stock: 2,
    price: 300,
    reward: 30,
    delay: 3500,
    every: 2,
    cooldown: 7000,
    text: '十字覆盖五格',
  },
  plane: {
    name: '灭火飞机',
    stock: 1,
    price: 250,
    reward: 30,
    delay: 1700,
    every: 2,
    cooldown: 10000,
    text: '沿直线扑灭五格',
  },
  crew: {
    name: '森林消防突击队',
    stock: 2,
    price: 700,
    reward: 0,
    delay: 3000,
    every: 3,
    cooldown: 3000,
    text: '沿直线修隔离带',
  },
};
const around = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const open = (t) =>
  t &&
  t.fuel > 0 &&
  ['unburned', 'burning'].includes(t.burnStatus) &&
  t.terrain !== 'fire-break';
export const buildable = (t) => open(t) && t.burnStatus === 'unburned';
export function footprint(key, x, y, vertical) {
  const delta =
    key === 'heli'
      ? [[0, 0], ...around]
      : ['plane', 'crew'].includes(key)
        ? [-2, -1, 0, 1, 2].map((d) => (vertical ? [0, d] : [d, 0]))
        : [[0, 0]];
  return delta.map(([dx, dy]) => [x + dx, y + dy]);
}

function reachable(map, seeds) {
  const seen = new Set();
  const queue = [];
  function visit(tile) {
    if (!open(tile) || seen.has(tile)) return;
    seen.add(tile);
    queue.push(tile);
  }
  seeds.forEach(visit);
  for (let i = 0; i < queue.length; i++) {
    const {x, y} = queue[i];
    for (const [dx, dy] of around) visit(map.grid[y + dy]?.[x + dx]);
  }
  return seen;
}

function exterior(map) {
  return reachable(map, map.grid.flat().filter(t =>
    t.x === 0 || t.y === 0 || t.x === map.width - 1 || t.y === map.height - 1
  ));
}

// Ash can already have separated a tract from the map boundary. Within such a
// tract, a line must split the burning pocket from a larger outside fuel area,
// or remove its last accessible fuel. Simply narrowing a corridor earns no credit.
function isolatedTracts(map, fires, outside) {
  const byTile = new Map();
  for (const fire of fires) {
    if (outside.has(fire) || byTile.has(fire)) continue;
    const tract = reachable(map, [fire]);
    for (const t of tract) byTile.set(t, tract);
  }
  return byTile;
}

export class RescueRound {
  constructor({
    random = Math.random,
    map = generateValley(random),
    initial = null,
    wind,
    viewWidth = 1280,
  } = {}) {
    this.map = map;
    this.random = random;
    this.viewWidth = viewWidth;
    this.wind = wind || ['N', 'S', 'E', 'W'][Math.floor(random() * 4)];
    this.spread = new FireSpread(
      map,
      new Weather(63, 65, 6, this.wind),
      random
    );
    this.phase = 'reading';
    this.rhythm = this.rhythmAt(0);
    this.score = 0;
    this.coins = 0;
    this.now = 0;
    this.stock = {};
    this.ready = {};
    for (const [id, d] of Object.entries(TOOLS)) {
      this.stock[id] = d.stock;
      this.ready[id] = 0;
    }
    this.pending = [];
    this.covered = new Set();
    this.events = [];
    this.result = null;
    if (initial)
      initial.forEach(([x, y]) => (this.map.grid[y][x].burnStatus = 'burning'));
    else this.seedFire();
  }
  seedFire() {
    if (!this.map.fronts) {
      const land = [...exterior(this.map)];
      if (!land.length) return;
      const start = land[Math.floor(this.random() * land.length)];
      const connected = [...reachable(this.map, [start])];
      const count = 13 + Math.floor(this.random() * 5);
      for (const tile of connected.slice(0, count)) tile.burnStatus = 'burning';
      return;
    }
    for (const [index, front] of this.map.fronts.entries()) {
      const count = [8, 15, 12][index] + Math.floor(this.random() * 3);
      const candidates = front.sites
        .map((p) => ({
          tile: this.map.grid[p.y][p.x],
          distance:
            Math.hypot(p.x - front.x, p.y - front.y) + this.random() * 2,
        }))
        .sort((a, b) => a.distance - b.distance);
      for (const { tile } of candidates.slice(0, count))
        tile.burnStatus = 'burning';
    }
  }

  rhythmAt(elapsed) {
    if (!this.map.fronts) return trainingRhythm;
    if (elapsed < 100000) return opening;
    if (elapsed < 200000) return gusts;
    return lull;
  }

  remainingBurnSteps() {
    if (this.phase !== 'active') return Infinity;
    let count = 0;
    for (
      let at = this.nextSpread;
      at <= this.deadline;
      at += this.rhythmAt(at - this.startAt).interval
    ) {
      count++;
    }
    return count;
  }
  get flames() {
    return this.map.grid.flat().filter((t) => t.burnStatus === 'burning');
  }
  start(now) {
    if (this.phase !== 'reading') return;
    this.phase = 'active';
    this.startAt = now;
    this.now = now;
    this.deadline = now + LIMIT;
    this.nextSpread = now + this.rhythm.interval;
  }
  finish(result) {
    this.phase = 'ended';
    this.result = result;
    this.pending = [];
    this.events.push({ type: 'end', result });
  }
  advance(now) {
    if (this.phase !== 'active') return;
    const end = Math.min(now, this.deadline);
    while (this.phase === 'active') {
      const due = this.pending[0]?.at ?? Infinity;
      const at = Math.min(due, this.nextSpread);
      if (at > end) break;
      this.now = at;
      // Equal timestamps: completed deployments, then the spread step, then deadline.
      while (this.pending[0]?.at === at && this.phase === 'active')
        this.apply(this.pending.shift());
      if (this.phase === 'active' && this.nextSpread === at) {
        const before = this.flames;
        this.spread.simulateFireStep(this.rhythm.intensity);
        this.rhythm = this.rhythmAt(at - this.startAt);
        this.nextSpread += this.rhythm.interval;
        const after = this.flames;
        this.events.push({
          type: 'spread',
          newFire: after.some((t) => !before.includes(t)),
        });
        if (!after.length)
          this.finish(
            before.every((t) => this.covered.has(t)) ? 'contained' : 'natural'
          );
      }
    }
    if (this.phase === 'active') {
      this.now = end;
      if (now >= this.deadline) this.finish('timeout');
    }
  }
  deploy(key, x, y, vertical, now) {
    this.advance(now);
    const tool = TOOLS[key],
      tile = this.map.grid[y]?.[x];
    if (this.phase !== 'active') return '先开始救援';
    if (!tool || !tile) return '请选择目标';
    if (!this.stock[key]) return '库存已用完，可前往补给商店';
    if (this.ready[key] > now) return '队伍正在冷却';
    if (key === 'crew' ? !buildable(tile) : tile.burnStatus !== 'burning')
      return key === 'crew' ? '请在未燃的陆地施工' : '请点击明火';
    this.stock[key]--;
    if (this.stock[key] % tool.every === 0)
      this.ready[key] =
        now + (tool.cooldown ?? Math.max(0, this.viewWidth - 50));
    this.pending.push({ key, x, y, vertical, at: now + tool.delay });
    this.pending.sort((a, b) => a.at - b.at);
    return '';
  }
  buy(key, now) {
    this.advance(now);
    if (this.phase !== 'active' || !TOOLS[key] || this.coins < TOOLS[key].price)
      return false;
    this.coins -= TOOLS[key].price;
    this.stock[key]++;
    return true;
  }
  apply({ key, x, y, vertical }) {
    const tiles = footprint(key, x, y, vertical)
      .map(([a, b]) => this.map.grid[b]?.[a])
      .filter(Boolean);
    if (key === 'crew') {
      const before = exterior(this.map);
      const fires = this.flames;
      const priorTracts = isolatedTracts(this.map, fires, before);
      const built = tiles.filter(buildable);
      for (const t of built) {
        t.terrain = 'fire-break';
        t.fuel = 0;
      }
      const after = exterior(this.map);
      let sealed = false;
      const inspected = new Set();
      for (const fire of fires) {
        if (this.covered.has(fire) || inspected.has(fire) || after.has(fire)) continue;
        const pocket = reachable(this.map, [fire]);
        for (const tile of pocket) inspected.add(tile);
        let closed = before.has(fire);
        const prior = priorTracts.get(fire);
        if (prior && built.some(t => prior.has(t))) {
          const innerFuel = [...pocket].filter(buildable).length;
          const outerFuel = [...prior].filter(t => !pocket.has(t) && buildable(t)).length;
          closed = innerFuel === 0 || outerFuel > innerFuel;
        }
        if (!closed) continue;
        sealed = true;
        for (const tile of pocket) this.covered.add(tile);
      }
      this.events.push({
        type: 'line',
        built: built.length,
        sealed,
        tiles: built,
      });
      return;
    }
    let hits = 0,
      partial = false;
    const extinguished = [];
    for (const t of tiles)
      if (t.burnStatus === 'burning') {
        t.fuel = key === 'truck' ? Math.max(0, t.fuel - 4) : 0;
        if (t.fuel > 0) {
          partial = true;
          continue;
        }
        t.burnStatus = 'extinguished';
        hits++;
        extinguished.push(t);
      }
    this.score += hits;
    this.coins += hits * TOOLS[key].reward;
    this.events.push({
      type: 'drop',
      key,
      hits,
      partial,
      tiles: extinguished,
      coins: hits * TOOLS[key].reward,
    });
    if (hits && !this.flames.length) this.finish('active');
  }
}
