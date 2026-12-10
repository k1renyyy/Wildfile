import { createMap } from './valley.js';

export const WIDTH = 44;
export const HEIGHT = 30;

const integer = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function canopy(random, width, height) {
  // Interpolate patches of canopy density so forests and clearings have a shape.
  const scale = 5;
  const samples = Array.from({ length: Math.ceil(height / scale) + 1 }, () =>
    Array.from({ length: Math.ceil(width / scale) + 1 }, random)
  );
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const i = Math.floor(x / scale),
        j = Math.floor(y / scale);
      const dx = x / scale - i,
        dy = y / scale - j;
      const top = samples[j][i] * (1 - dx) + samples[j][i + 1] * dx;
      const bottom = samples[j + 1][i] * (1 - dx) + samples[j + 1][i + 1] * dx;
      const value = top * (1 - dy) + bottom * dy;
      return value > 0.61 ? 't' : value > 0.43 ? 's' : '.';
    })
  );
}

export function generateValley(random = Math.random) {
  const sideways = random() < 0.5;
  const width = sideways ? HEIGHT : WIDTH,
    height = sideways ? WIDTH : HEIGHT;
  const point = (x, y) => (sideways ? { x: y, y: x } : { x, y });
  const rows = canopy(random, width, height);
  const river = [];
  let center = integer(
    random,
    Math.floor(width * 0.39),
    Math.floor(width * 0.61)
  );
  let bend = 0;
  for (let y = 0; y < height; y++) {
    if (y % 3 === 0) bend = integer(random, -1, 1);
    if (random() < 0.74) center = clamp(center + bend, 10, width - 11);
    river.push(center);
    rows[y][center] = rows[y][center + 1] = '~';
    if (random() < 0.42) rows[y][center - 1] = '~';
  }

  const fronts = [];
  function riverBend(name, y, side) {
    const radius = integer(random, 3, 4);
    const depth = integer(random, 7, 9);
    const bank = clamp(river[y] + side * depth, 2, width - 3);
    const gateSize = integer(random, 2, 3);
    let gateU = bank,
      gateV = y;
    let acrossCap = false;
    if (random() < 0.6) {
      const end = random() < 0.5 ? -1 : 1;
      const cap = y + end * radius;
      const edge = bank - side * 2;
      const starts = [];
      for (
        let u = Math.min(river[cap], edge) + 1;
        u + gateSize - 1 < Math.max(river[cap], edge);
        u++
      ) {
        const clear = Array.from({ length: gateSize }, (_, i) => u + i).every(
          (x) => [cap - 1, cap, cap + 1].every((v) => rows[v][x] !== '~')
        );
        if (clear) starts.push(u);
      }
      if (starts.length) {
        acrossCap = true;
        gateU = starts[integer(random, 0, starts.length - 1)] + 1;
        gateV = cap;
      }
    }
    const inGate = (u, v) =>
      acrossCap
        ? v === gateV && u >= gateU - 1 && u < gateU - 1 + gateSize
        : u === gateU && v >= gateV - 1 && v < gateV - 1 + gateSize;
    const interior = [];
    for (let v = y - radius; v <= y + radius; v++) {
      const dist = Math.abs(v - y);
      // Round off each end of the side channel and keep a straight land neck.
      const edge = bank - side * Math.max(0, dist - radius + 2);
      for (let u = river[v] + side; (edge - u) * side >= 0; u += side) {
        if (rows[v][u] === '~') continue;
        if (dist === radius || u === edge) {
          rows[v][u] = inGate(u, v) ? '.' : '~';
        } else {
          const n = random();
          rows[v][u] = n < 0.45 ? 't' : n < 0.78 ? 's' : '.';
          interior.push({ u, v });
        }
      }
    }
    const sites = interior.filter(
      (p) => Math.abs(p.u - gateU) + Math.abs(p.v - gateV) >= 3
    );
    const middle = sites.reduce((best, p) =>
      Math.abs(p.v - y) + Math.abs(p.u - (bank - side * 4)) <
      Math.abs(best.v - y) + Math.abs(best.u - (bank - side * 4))
        ? p
        : best
    );
    fronts.push({
      name,
      ...point(middle.u, middle.v),
      gate: {
        ...point(gateU, gateV),
        vertical: acrossCap ? sideways : !sideways,
        size: gateSize,
      },
      sites: sites.map((p) => point(p.u, p.v)),
    });
  }
  const side = random() < 0.5 ? -1 : 1;
  riverBend('河湾林地', integer(random, 6, Math.floor(height * 0.37)), side);
  riverBend(
    '支流滩地',
    integer(random, Math.ceil(height * 0.65), height - 7),
    -side
  );

  // The settlement and its fire sit inland from the side channels.
  const villageSide = random() < 0.5 ? -1 : 1;
  const baseX = villageSide < 0 ? 4 : width - 5;
  const baseY = villageSide === side ? fronts[1] : fronts[0];
  const villageY = clamp(
    (sideways ? baseY.x : baseY.y) + integer(random, -2, 2),
    5,
    height - 6
  );
  function houses(x, y) {
    for (let v = -2; v <= 2; v++)
      for (let u = -2; u <= 2; u++) {
        const row = rows[y + v];
        if (!row || x + u < 0 || x + u >= width || row[x + u] === '~') continue;
        row[x + u] =
          (!u && !v) || (Math.abs(u) + Math.abs(v) <= 3 && random() < 0.29)
            ? 'h'
            : '.';
      }
  }
  houses(baseX, villageY);
  houses(width - 1 - baseX, height - 1 - villageY);
  const town = point(baseX, villageY);
  const townSites = [];
  for (let v = -2; v <= 2; v++)
    for (let u = 0; u < 3; u++) {
      const x = baseX - villageSide * (u + 1),
        y = villageY + v;
      if (rows[y][x] !== '~') townSites.push(point(x, y));
    }
  fronts.unshift({ name: '村口', ...town, sites: townSites });
  const map = createMap(
    Array.from({ length: HEIGHT }, (_, y) =>
      Array.from({ length: WIDTH }, (_, x) =>
        sideways ? rows[x][y] : rows[y][x]
      ).join('')
    )
  );
  for (const { x, y } of fronts
    .slice(1)
    .flatMap((f) =>
      f.sites.filter((p) => Math.hypot(p.x - f.x, p.y - f.y) <= 3)
    )) {
    const tile = map.grid[y][x];
    if (tile.terrain === 'tree') {
      tile.initialFuel = tile.fuel = integer(random, 10, 12);
    }
  }
  for (const t of map.grid.flat()) {
    const distance = (f) => (t.x - f.x) ** 2 + (t.y - f.y) ** 2;
    t.front = fronts.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
  }
  map.fronts = fronts;
  return map;
}
