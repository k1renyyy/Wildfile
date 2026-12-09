import { it, expect } from 'vitest';
import { createMap, VALLEY } from '../src/components/valley.js';
import { RescueRound } from '../src/components/RescueRound.js';
it('按固定行列构建地图，河流、林地、村庄逐格相同', () => {
  const a = createMap(),
    b = createMap();
  expect(a.grid.length).toBe(VALLEY.length);
  expect(a.width).toBe(26);
  expect(a.grid).toEqual(b.grid);
  expect(new Set(a.grid.flat().map((t) => t.terrain))).toEqual(
    new Set(['tree', 'shrub', 'grass', 'water', 'grass-house'])
  );
  a.grid[0][0].fuel = 0;
  expect(b.grid[0][0].fuel).toBe(6);
});
it('不同随机源产生不同火场与风向，初始明火四邻相连', () => {
  const make = (seed) => {
    let n = seed;
    return () => {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      return n / 4294967296;
    };
  };
  const a = new RescueRound({ random: make(1) }),
    b = new RescueRound({ random: make(1000) });
  expect(a.wind).not.toBe(b.wind);
  expect(a.flames.map((t) => [t.x, t.y])).not.toEqual(
    b.flames.map((t) => [t.x, t.y])
  );
  const visited = new Set([a.flames[0]]);
  for (const t of visited)
    for (const n of a.spread.getNeighbors(t.x, t.y)) {
      const tile = a.map.grid[n.y][n.x];
      if (tile.burnStatus === 'burning') visited.add(tile);
    }
  expect(visited.size).toBe(a.flames.length);
  expect(visited.size).toBeGreaterThan(5);
});
it('风向箭头和四邻顺风判定一致', () => {
  const a = new RescueRound();
  for (const [wind, dx, dy] of [
    ['N', 0, -1],
    ['E', 1, 0],
    ['S', 0, 1],
    ['W', -1, 0],
  ]) {
    a.spread.weather.windDirection = wind;
    expect(
      a.spread.isTileDownwind({ x: 4, y: 4 }, { x: 4 + dx, y: 4 + dy })
    ).toBe(true);
    expect(
      a.spread.isTileDownwind({ x: 4, y: 4 }, { x: 4 - dx, y: 4 - dy })
    ).toBe(false);
  }
});
it('遍历抽取区间，开局均为连续多格火场，排除单格河心岛',()=>{
 for(let i=0;i<450;i++){
  const r=new RescueRound({wind:'E',random:()=>(i+.5)/450});
  expect(r.flames.length).toBeGreaterThanOrEqual(13);
  expect(r.map.grid[10][11].burnStatus).toBe('unburned');
 }
});
