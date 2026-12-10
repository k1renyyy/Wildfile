import { it, expect } from 'vitest';
import { createMap } from '../src/components/valley.js';
import { RescueRound, LIMIT } from '../src/components/RescueRound.js';

function randomFrom(seed) {
  return () => {
    let n = (seed += 0x6d2b79f5);
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (seed) => new RescueRound({ random: randomFrom(seed) });
const layout = (map) =>
  map.grid.map((row) => row.map((t) => t.terrain).join('/')).join('\n');
const burning = (r) => r.flames.map((t) => [t.x, t.y, t.fuel]);

it('正式地图由种子重现，地形、火点及风向均可复核，新局重建地块', () => {
  const a = round(128),
    b = round(128);
  expect([a.map.width, a.map.height]).toEqual([44, 30]);
  expect(layout(b.map)).toBe(layout(a.map));
  expect(burning(b)).toEqual(burning(a));
  expect(b.wind).toBe(a.wind);
  expect(
    new Set(Array.from({ length: 12 }, (_, i) => layout(round(i).map))).size
  ).toBe(12);
  const target = a.flames[0];
  target.fuel = 0;
  expect(b.map.grid[target.y][target.x].fuel).toBeGreaterThan(0);
});

it('教学沿用独立地形，河流、村屋和实操出口仍在固定坐标', () => {
  const map = createMap();
  expect([map.width, map.height]).toEqual([26, 17]);
  expect(map.grid[5][9].terrain).toBe('water');
  expect(map.grid[3][15].terrain).toBe('grass-house');
  expect(map.grid[5][11].fuel).toBeGreaterThan(0);
});

it('随机的三个火区均可作业，两个真实陆桥各能独立封口，村口仍需扑救', () => {
  const directions = new Set();
  // Seed 3496 has a narrow bend with only thirteen eligible ignition sites.
  for (const seed of [...Array.from({ length: 150 }, (_, i) => i), 3496]) {
    const r = round(seed);
    for (const [i, front] of r.map.fronts.entries()) {
      const lit = front.sites.filter(p => r.map.grid[p.y][p.x].burnStatus === 'burning');
      const minimum = Math.min(front.sites.length, [8, 15, 12][i]);
      expect(lit.length).toBeGreaterThanOrEqual(minimum);
    }
    expect(r.flames.length).toBeLessThanOrEqual(41);
    const start = burning(r);
    r.advance(60000);
    expect(burning(r)).toEqual(start);
    r.start(60000);
    const [town, ...bends] = r.map.fronts;
    expect(r.map.grid[town.y][town.x].terrain).toBe('grass-house');
    let now = 60000;
    for (const f of bends) {
      const g = f.gate;
      directions.add(g.vertical);
      expect(r.deploy('crew', g.x, g.y, g.vertical, now)).toBe('');
      r.advance((now += 3000));
      expect(r.events.at(-1).sealed).toBe(true);
      const enclosed = f.sites
        .map((p) => r.map.grid[p.y][p.x])
        .filter((t) => t.burnStatus === 'burning');
      expect(enclosed.length).toBeGreaterThan(0);
      expect(enclosed.every((t) => r.covered.has(t))).toBe(true);
    }
    const exposed = r.flames.filter((t) => !r.covered.has(t));
    expect(exposed.length).toBeGreaterThanOrEqual(8);
    expect(exposed.length).toBeLessThanOrEqual(10);
    expect(r.coins).toBe(0);
  }
  expect(directions.size).toBe(2);
});

it('阵风和回落在实际蔓延轮次切换，低帧率与逐轮推进得出相同结算', () => {
  const a = round(8),
    b = round(8);
  a.start(0);
  b.start(0);
  expect(a.nextSpread).toBe(22000);
  a.advance(110000);
  expect([a.rhythm.label, a.nextSpread]).toEqual(['阵风蔓延', 127000]);
  a.advance(212000);
  expect([a.rhythm.label, a.rhythm.intensity, a.nextSpread]).toEqual([
    '风缓蔓延',
    0.5,
    236000,
  ]);
  a.advance(LIMIT);
  b.advance(LIMIT);
  expect([a.result, a.now, burning(a)]).toEqual([b.result, b.now, burning(b)]);
});

it('风向箭头与四邻顺风判定一致', () => {
  const r = round(3);
  for (const [wind, dx, dy] of [
    ['N', 0, -1],
    ['E', 1, 0],
    ['S', 0, 1],
    ['W', -1, 0],
  ]) {
    r.spread.weather.windDirection = wind;
    expect(
      r.spread.isTileDownwind({ x: 4, y: 4 }, { x: 4 + dx, y: 4 + dy })
    ).toBe(true);
    expect(
      r.spread.isTileDownwind({ x: 4, y: 4 }, { x: 4 - dx, y: 4 - dy })
    ).toBe(false);
  }
});

it('慢燃预警按五分钟内真正能烧的轮次数判断，计入截止时刻整点', () => {
  const r = round(17);
  expect(r.remainingBurnSteps()).toBe(Infinity);
  r.start(0);
  const pulses = [];
  for (let at = 22000; at <= LIMIT; at += r.rhythmAt(at).interval) pulses.push(at);
  for (const at of [0, 110000, 212000, 260000, 284000]) {
    r.advance(at);
    expect(r.remainingBurnSteps()).toBe(pulses.filter(t => t > at).length);
  }
  r.nextSpread = LIMIT;
  expect(r.remainingBurnSteps()).toBe(1);
});
