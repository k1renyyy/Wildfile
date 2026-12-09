// The atlas is painted once in world coordinates so the banks, hedges and paths
// meet across tile boundaries. Each round owns its own surface for burn scars.
const TILE = 64;
const FIRE_FRAMES = 8;
function randomAt(x, y, salt = 0) {
  let n = (((x + 131) * 59167) ^ ((y + 37) * 40739) ^ (salt * 10007)) >>> 0;
  return () => {
    n += 0x6d2b79f5;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function polygon(c, points, fill, edge, width = 1) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = width;
    c.stroke();
  }
}
function line(c, points, ink, width = 1) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.stroke();
}
function oval(c, x, y, rx, ry, color, rotation = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function crop(c, x, y, w, h, fn) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  fn();
  c.restore();
}
function canvas(w, h) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el;
}
const lerp = (a, b, v) => a + (b - a) * v;
function hillNoise(x, y, div) {
  const i = Math.floor(x / div),
    j = Math.floor(y / div);
  let a = x / div - i,
    b = y / div - j;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  return lerp(
    lerp(randomAt(i, j, 4)(), randomAt(i + 1, j, 4)(), a),
    lerp(randomAt(i, j + 1, 4)(), randomAt(i + 1, j + 1, 4)(), a),
    b
  );
}
function meadow(c, w, h) {
  const step = 5,
    low = canvas(Math.ceil(w / step), Math.ceil(h / step)),
    lc = low.getContext('2d');
  const pixels = lc.createImageData(low.width, low.height);
  for (let y = 0; y < low.height; y++)
    for (let x = 0; x < low.width; x++) {
      const i = (y * low.width + x) * 4,
        px = x * step,
        py = y * step;
      const n =
        hillNoise(px, py, 269) * 0.46 +
        hillNoise(px, py, 115) * 0.3 +
        hillNoise(px, py, 37) * 0.16 +
        hillNoise(px, py, 11) * 0.08;
      pixels.data[i] = 109 + 99 * n;
      pixels.data[i + 1] = 139 + 70 * n;
      pixels.data[i + 2] = 94 + 57 * n;
      pixels.data[i + 3] = 255;
    }
  lc.putImageData(pixels, 0, 0);
  c.drawImage(low, 0, 0, w, h);
}
// Stroke the boundary of the union of water tiles. Rounded turns produce one
// uninterrupted river without changing which cell centres count as water.
function riverOutline(map) {
  const edges = new Map(),
    id = (x, y) => x + ',' + y;
  function edge(x, y, u, v) {
    const key = id(x, y);
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push([u, v]);
  }
  const wet = (x, y) => map.grid[y]?.[x]?.terrain === 'water';
  for (const row of map.grid)
    for (const t of row)
      if (wet(t.x, t.y)) {
        const { x, y } = t;
        if (!wet(x, y - 1)) edge(x, y, x + 1, y);
        if (!wet(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
        if (!wet(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
        if (!wet(x - 1, y)) edge(x, y + 1, x, y);
      }
  const path = new Path2D();
  while (edges.size) {
    const first = edges.keys().next().value,
      points = [];
    let key = first;
    do {
      const [x, y] = key.split(',').map(Number);
      points.push([x * TILE, y * TILE]);
      const exits = edges.get(key);
      if (!exits) break;
      const next = exits.pop();
      if (!exits.length) edges.delete(key);
      key = id(...next);
    } while (key !== first);
    if (points.length < 3) continue;
    const end = points.at(-1),
      begin = points[0];
    path.moveTo((end[0] + begin[0]) / 2, (end[1] + begin[1]) / 2);
    for (let i = 0; i < points.length; i++) {
      const p = points[i],
        q = points[(i + 1) % points.length],
        prev = points[(i + points.length - 1) % points.length];
      const f = 0.48;
      path.lineTo(p[0] + (prev[0] - p[0]) * f, p[1] + (prev[1] - p[1]) * f);
      path.quadraticCurveTo(
        p[0],
        p[1],
        p[0] + (q[0] - p[0]) * f,
        p[1] + (q[1] - p[1]) * f
      );
    }
    path.closePath();
  }
  return path;
}
function water(c, map) {
  const w = map.width * TILE,
    h = map.height * TILE,
    path = riverOutline(map);
  c.strokeStyle = '#85895d';
  c.lineWidth = 12;
  c.stroke(path);
  c.strokeStyle = '#d5c28d';
  c.lineWidth = 7;
  c.stroke(path);
  const wash = c.createLinearGradient(0, 0, w, h);
  wash.addColorStop(0, '#71aea9');
  wash.addColorStop(0.42, '#609fa4');
  wash.addColorStop(1, '#78aaa7');
  c.fillStyle = wash;
  c.fill(path);
  c.save();
  c.clip(path);
  c.strokeStyle = '#a8cfb7';
  c.lineWidth = 16;
  c.stroke(path);
  c.strokeStyle = '#c7d5ad';
  c.lineWidth = 5;
  c.stroke(path);
  for (const row of map.grid)
    for (const t of row)
      if (t.terrain === 'water') {
        const r = randomAt(t.x, t.y, 95),
          ox = t.x * TILE,
          oy = t.y * TILE;
        for (let i = 0; i < 17; i++) {
          const x = ox + r() * 69,
            y = oy + r() * 68,
            l = 4 + r() * 23;
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(x + l * 0.5, y - 2 - r() * 2, x + l, y - 1);
          c.strokeStyle =
            i % 3 ? 'rgba(224,237,201,.49)' : 'rgba(56,122,134,.25)';
          c.lineWidth = 0.8 + r() * 0.9;
          c.stroke();
        }
        if (r() < 0.38) {
          const x = ox + 10 + r() * 44,
            y = oy + 18 + r() * 34;
          oval(c, x + 2, y + 2, 6, 1.6, '#549398');
          polygon(
            c,
            [
              [x - 4, y],
              [x - 2, y - 3],
              [x + 2, y - 4],
              [x + 5, y],
            ],
            '#a0a498'
          );
          line(
            c,
            [
              [x - 2, y - 3],
              [x + 1, y - 4],
            ],
            '#e4d9b8',
            1.1
          );
        }
      }
  c.restore();
}
function shoreDetails(c, map) {
  const sides = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  for (const row of map.grid)
    for (const t of row)
      if (t.terrain === 'water') {
        const r = randomAt(t.x, t.y, 53);
        for (const [dx, dy] of sides) {
          if (
            !map.grid[t.y + dy]?.[t.x + dx] ||
            map.grid[t.y + dy][t.x + dx].terrain === 'water'
          )
            continue;
          const u = (r() - 0.5) * 26,
            x = (t.x + 0.5) * 64 + dx * 31 + dy * u,
            y = (t.y + 0.5) * 64 + dy * 31 + dx * u;
          if (r() < 0.66) {
            const count = 3 + Math.floor(r() * 6);
            for (let i = 0; i < count; i++) {
              const q = (r() - 0.5) * 15,
                bx = x + q * dy + r() * 2,
                by = y + q * dx + r() * 3,
                high = 3 + r() * 6;
              line(
                c,
                [
                  [bx, by],
                  [bx - 1, by - high * 0.75],
                  [bx - 2.5, by - high],
                ],
                '#75845e',
                0.9
              );
              line(
                c,
                [
                  [bx, by],
                  [bx + 0.8, by - high * 0.62],
                  [bx + 2.2, by - high * 0.94],
                ],
                '#a2aa70',
                1.1
              );
              if (i % 4 === 0)
                oval(c, bx - 2.5, by - high, 1, 1.7, '#897353', -0.25);
            }
          } else {
            for (let i = 0; i < 5; i++) {
              const q = (r() - 0.5) * 24,
                bx = x + q * dy - dx * r() * 3,
                by = y + q * dx - dy * r() * 3,
                k = 1 + r() * 3;
              oval(c, bx + 1, by + 1.2, k * 1.5, k * 0.67, '#789489');
              oval(c, bx, by, k * 1.4, k * 0.72, '#aaa88c');
              line(
                c,
                [
                  [bx - k * 0.55, by - k * 0.3],
                  [bx + k * 0.25, by - k * 0.48],
                ],
                '#d9caab',
                0.8
              );
            }
          }
        }
      }
}
function fields(c, map) {
  const allowed = new Path2D();
  for (const row of map.grid)
    for (const t of row)
      if (t.terrain === 'grass')
        allowed.rect(t.x * TILE, t.y * TILE, TILE, TILE);
  c.save();
  c.clip(allowed);
  const tones = [
    '#c6bd76',
    '#d7c37f',
    '#b9bf7a',
    '#c9c487',
    '#aeb67a',
    '#c8b372',
  ];
  for (let y = -1; y < map.height; y += 2)
    for (let x = -1; x < map.width; x += 3) {
      const r = randomAt(x, y, 17);
      if (r() < 0.26) continue;
      const px = x * TILE + 11 + r() * 26,
        py = y * TILE + 8 + r() * 18;
      const w = 83 + r() * 90,
        h = 41 + r() * 83,
        slope = (r() - 0.5) * 31;
      c.save();
      c.translate(px, py);
      c.rotate((r() - 0.5) * 0.16);
      const path = new Path2D();
      path.moveTo(-9, 9);
      path.lineTo(w - 10, 1);
      path.lineTo(w + slope, h - 8);
      path.lineTo(2, h + 2);
      path.closePath();
      c.fillStyle = tones[Math.floor(r() * tones.length)];
      c.fill(path);
      c.strokeStyle = '#a6a66d';
      c.lineWidth = 2.1;
      c.stroke(path);
      c.clip(path);
      for (let o = -h; o < w + h; o += 6 + r() * 2) {
        c.beginPath();
        c.moveTo(o, 0);
        c.quadraticCurveTo(o + 9, h * 0.42, o + slope + 7, h + 8);
        c.strokeStyle = 'rgba(242,222,153,.62)';
        c.lineWidth = 1.5;
        c.stroke();
        c.beginPath();
        c.moveTo(o + 2, 0);
        c.quadraticCurveTo(o + 11, h * 0.42, o + slope + 9, h + 8);
        c.strokeStyle = 'rgba(122,129,78,.32)';
        c.lineWidth = 0.9;
        c.stroke();
      }
      c.restore();
    }
  c.restore();
}
function grassDetails(c, t) {
  const r = randomAt(t.x, t.y, 3),
    ox = t.x * TILE,
    oy = t.y * TILE;
  const count = t.terrain === 'grass' ? 15 : 12;
  if (t.terrain === 'grass' && r() < 0.32) {
    const x = ox + r() * 53 + 5,
      y = oy + r() * 45 + 10;
    for (let j = 0; j < 4; j++) {
      const u = x + r() * 10,
        v = y + r() * 5;
      oval(c, u + 1, v + 1.3, 3, 1.4, 'rgba(75,91,66,.25)');
      polygon(
        c,
        [
          [u - 3, v],
          [u - 1.5, v - 2],
          [u + 0.7, v - 3],
          [u + 2.8, v - 0.5],
          [u + 1.8, v + 0.6],
        ],
        '#9c9f84'
      );
      line(
        c,
        [
          [u - 1.3, v - 2],
          [u + 0.7, v - 2.6],
        ],
        '#d3c8a7',
        0.85
      );
    }
  }
  for (let i = 0; i < count; i++) {
    const x = ox + r() * 64,
      y = oy + r() * 64;
    if (i < 3 && r() > 0.43) {
      for (let j = 0; j < 4; j++) {
        const u = x + r() * 7,
          v = y + r() * 4;
        line(
          c,
          [
            [u, v + 2],
            [u + 0.5, v - 0.4],
          ],
          '#7c915e',
          0.7
        );
        oval(c, u, v - 1, 1, 0.8, i % 2 ? '#e8d08b' : '#e5ddad');
      }
    } else {
      line(
        c,
        [
          [x - 2, y - 1.3],
          [x, y],
          [x + 1.7, y - 3],
        ],
        i % 3 ? 'rgba(98,120,71,.39)' : 'rgba(231,222,155,.65)',
        0.95
      );
    }
  }
}
function villagePaths(c, map) {
  const houses = map.grid.flat().filter((t) => t.terrain.endsWith('house'));
  const edges = [],
    group = houses.map((_, i) => i);
  for (let i = 0; i < houses.length; i++)
    for (let j = i + 1; j < houses.length; j++) {
      const a = houses[i],
        b = houses[j],
        dx = b.x - a.x,
        dy = b.y - a.y,
        d = dx * dx + dy * dy;
      if (d <= 6)
        edges.push({ a, b, i, j, cost: d + randomAt(i, j, 20)() * 0.25 });
    }
  edges.sort((a, b) => a.cost - b.cost);
  for (const { a, b, i, j } of edges) {
    if (group[i] === group[j]) continue;
    const merged = group[j],
      into = group[i];
    for (let k = 0; k < group.length; k++)
      if (group[k] === merged) group[k] = into;
    const ax = a.x * TILE + 31,
      ay = a.y * TILE + 43,
      bx = b.x * TILE + 31,
      by = b.y * TILE + 43;
    const bend = (randomAt(i, j, 92)() - 0.5) * 27;
    c.beginPath();
    c.moveTo(ax, ay);
    c.quadraticCurveTo((ax + bx) / 2 + bend, (ay + by) / 2 + 9, bx, by);
    c.strokeStyle = '#9c9b76';
    c.lineWidth = 7;
    c.stroke();
    c.strokeStyle = '#d9c79a';
    c.lineWidth = 5.2;
    c.stroke();
  }
}
function pine(c, x, y, s, r) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  oval(c, 5.5, 1.2, 12.5, 4.4, 'rgba(51,78,60,.28)', 0.18);
  c.fillStyle = '#725e42';
  c.fillRect(-1.3, -9, 2.8, 11);
  const tone = Math.floor(r() * 4),
    base = ['#355b4c', '#3c6053', '#405d48', '#45644d'][tone],
    mid = ['#4b7860', '#5b8166', '#60805b', '#628564'][tone],
    lit = ['#739672', '#7f9d77', '#89a06e', '#8ca87b'][tone];
  const tiers = [
    [1, -7, 14, 18],
    [-6, -14, 11.5, 17],
    [-14, -21, 8.8, 15],
    [-20, -27, 5.5, 11],
  ];
  for (const [bottom, , wide, height] of tiers) {
    const tip = bottom - height,
      lower = bottom;
    polygon(
      c,
      [
        [1, tip],
        [-wide * 0.45, tip + height * 0.55],
        [-wide * 0.38, tip + height * 0.55],
        [-wide, lower - 1],
        [-wide * 0.55, lower - 0.7],
        [-wide * 0.52, lower + 0.8],
        [-wide * 0.13, lower - 0.8],
        [1, lower + 1.5],
        [wide * 0.33, lower],
        [wide * 0.67, lower + 0.5],
        [wide * 0.58, lower - 1],
        [wide, lower - 2],
        [wide * 0.42, tip + height * 0.55],
        [wide * 0.52, tip + height * 0.58],
      ],
      base
    );
    polygon(
      c,
      [
        [1, tip],
        [-wide * 0.45, tip + height * 0.55],
        [-wide * 0.35, tip + height * 0.53],
        [-wide * 0.95, lower - 1],
        [-wide * 0.61, lower - 2],
        [-wide * 0.55, lower - 0.1],
        [-wide * 0.1, lower - 3],
        [wide * 0.18, lower - 1],
        [-0.5, tip + height * 0.45],
      ],
      mid
    );
    line(
      c,
      [
        [-wide * 0.66, lower - 3],
        [-wide * 0.27, lower - height * 0.42],
      ],
      lit,
      0.9
    );
  }
  c.restore();
}
function oak(c, x, y, s, r, shrub = false) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  oval(c, 5, 1, 12, 4.5, 'rgba(54,77,49,.24)', 0.17);
  if (!shrub) {
    line(
      c,
      [
        [0, 2],
        [-1, -14],
      ],
      '#765f43',
      2.4
    );
    line(
      c,
      [
        [-0.6, -8],
        [4, -14],
      ],
      '#766446',
      1.8
    );
  }
  const p = shrub
    ? [
        ['#687e55', '#82915e', '#a8b077'],
        ['#74865b', '#94a468', '#b0ba78'],
        ['#6e805a', '#84966b', '#afbb85'],
      ]
    : [
        ['#587957', '#739567', '#9aad7c'],
        ['#657d54', '#879c62', '#adba79'],
        ['#52775e', '#71936c', '#a1b184'],
      ];
  const [dark, mid, lit] = p[Math.floor(r() * p.length)],
    cy = shrub ? -5 : -15;
  oval(c, 0, cy + 2, 13, 9.4, dark);
  for (const [px, py, rad] of [
    [-7, -1, 7],
    [3, -3, 8],
    [8, 2, 6],
    [-3, 4, 8],
    [0, -7, 7],
  ]) {
    const k = 0.8 + r() * 0.27;
    oval(c, px, cy + py, rad * k, rad * k * 0.86, mid);
    oval(
      c,
      px - 1.7,
      cy + py - 1.5,
      rad * k * 0.68,
      rad * k * 0.45,
      lit,
      -0.22
    );
  }
  c.restore();
}
function house(c, t) {
  const r = randomAt(t.x, t.y, 10),
    x = t.x * TILE + 30 + r() * 5,
    y = t.y * TILE + 26 + r() * 5;
  const s = 0.88 + r() * 0.28,
    w = 15 + r() * 3,
    wall = 10,
    roof = 12;
  const colors = [
    ['#b16d4e', '#ce8d62', '#95583f'],
    ['#aa604e', '#cb8368', '#965442'],
    ['#6a8077', '#91a593', '#596e66'],
    ['#ae8056', '#d19e69', '#996b4b'],
  ];
  const [tile, sun, edge] = colors[Math.floor(r() * colors.length)];
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  oval(c, 5, 12, 26, 8, 'rgba(86,86,58,.25)', 0.1);
  polygon(
    c,
    [
      [-w, 0],
      [-w + 8, 9],
      [w + 8, 11],
      [w + 8, 11 + wall],
      [-w + 7, 9 + wall],
      [-w, wall],
    ],
    '#c9b68e',
    '#8b8064',
    1
  );
  polygon(
    c,
    [
      [-w, 0],
      [-w + 7, 9],
      [-w + 7, 9 + wall],
      [-w, wall],
    ],
    '#af9d7a'
  );
  polygon(
    c,
    [
      [-w - 3, 0],
      [-w + 5, -roof],
      [w + 5, -roof + 2],
      [w + 10, 2],
      [-w + 7, 5],
    ],
    tile,
    '#84694e',
    1
  );
  polygon(
    c,
    [
      [-w - 3, 0],
      [-w + 5, -roof],
      [-w + 9, 3],
      [-w + 6, 7],
    ],
    sun
  );
  polygon(
    c,
    [
      [-w + 9, 3],
      [w + 10, 2],
      [w + 11, 4],
      [-w + 8, 7],
    ],
    edge
  );
  line(
    c,
    [
      [-w + 5, -roof],
      [w + 5, -roof + 2],
    ],
    '#e8bb81',
    1.6
  );
  for (let k = 0; k < 8; k++) {
    const xx = -w + 8 + k * ((w * 1.65) / 8);
    line(
      c,
      [
        [xx, -roof + 4 + (k % 3)],
        [xx + 2, -roof + 8 + (k % 3)],
      ],
      k % 2 ? sun : edge,
      0.8
    );
  }
  for (const bx of [-w + 12, w + 1]) {
    polygon(
      c,
      [
        [bx, 8],
        [bx + 3.4, 8],
        [bx + 3.4, 12],
        [bx, 12],
      ],
      '#536762'
    );
    line(
      c,
      [
        [bx - 0.4, 12.4],
        [bx + 4, 12.4],
      ],
      '#ecdfb6',
      0.9
    );
  }
  c.fillStyle = '#735c46';
  c.fillRect(1.7, 9, 4, 9);
  polygon(
    c,
    [
      [w - 5, -roof + 4],
      [w - 4, -roof - 2],
      [w, -roof - 1],
      [w, -roof + 6],
    ],
    '#a78b70',
    '#786a57',
    0.6
  );
  line(
    c,
    [
      [w - 5, -roof - 2],
      [w + 0.7, -roof - 1],
    ],
    '#d6c4a0',
    1.5
  );
  if (r() > 0.45) {
    // Two short rails and posts beside the cottage garden.
    for (let i = 0; i < 5; i++) {
      const fx = -22 + i * 5;
      line(
        c,
        [
          [fx, 17 + i * 0.42],
          [fx, 22 + i * 0.42],
        ],
        '#817951',
        1.6
      );
    }
    line(
      c,
      [
        [-22, 18],
        [-2, 20],
      ],
      '#b4a279',
      1.3
    );
  }
  if ((t.x + t.y) % 7 === 0) {
    // A clock loft gives a few villages a distinct silhouette at overview zoom.
    polygon(
      c,
      [
        [-8, -8],
        [-8, -20],
        [-3, -23],
        [2, -19],
        [2, -7],
      ],
      '#dac89f',
      '#8a846d',
      0.8
    );
    polygon(
      c,
      [
        [-10, -20],
        [-4, -31],
        [3, -20],
        [0, -18],
        [-4, -20],
      ],
      '#6e8074',
      '#647367',
      0.8
    );
    line(
      c,
      [
        [-4, -30],
        [-4, -34],
      ],
      '#6a7466',
      0.9
    );
    oval(c, -3.8, -15, 2.5, 2.5, '#ede0ae');
    line(
      c,
      [
        [-3.8, -17],
        [-3.8, -15],
        [-2.4, -14.6],
      ],
      '#677668',
      0.7
    );
  }
  c.restore();
}
function paintVegetation(c, map) {
  const marks = [];
  for (const row of map.grid)
    for (const t of row) {
      const r = randomAt(t.x, t.y, 79),
        ox = t.x * TILE,
        oy = t.y * TILE;
      if (t.terrain === 'tree') {
        const fullness = hillNoise(ox, oy, 135),
          deciduous = hillNoise(ox + 1500, oy, 120);
        const count = 3 + Math.floor(fullness * 5 + r() * 1.8),
          occupied = [];
        for (let i = 0; occupied.length < count && i < count * 12; i++) {
          const x = ox + r() * 64,
            y = oy + 5 + r() * 63;
          if (occupied.some(([a, b]) => (a - x) ** 2 + (b - y) ** 2 < 143))
            continue;
          occupied.push([x, y]);
          marks.push({
            x,
            y,
            s: 0.68 + r() * 0.62,
            kind: r() > 0.16 + (0.61 - deciduous) * 1.4 ? 'pine' : 'oak',
            r: randomAt(t.x * 13 + i, t.y, 12),
          });
        }
      } else if (t.terrain === 'shrub') {
        const n = 2 + Math.floor(r() * 4);
        for (let i = 0; i < n; i++)
          marks.push({
            x: ox + 8 + r() * 47,
            y: oy + 15 + r() * 43,
            s: 0.4 + r() * 0.42,
            kind: 'shrub',
            r: randomAt(t.x, t.y * 9 + i, 54),
          });
      } else if (t.terrain.endsWith('house'))
        marks.push({ kind: 'house', t, y: oy + 39, x: ox + 30 });
    }
  marks.sort((a, b) => a.y - b.y);
  for (const mark of marks) {
    if (mark.kind === 'house') house(c, mark.t);
    else if (mark.kind === 'pine') pine(c, mark.x, mark.y, mark.s, mark.r);
    else oak(c, mark.x, mark.y, mark.s, mark.r, mark.kind === 'shrub');
  }
}
function paperGrain(c, w, h) {
  const bitmap = canvas(160, 160),
    b = bitmap.getContext('2d'),
    im = b.createImageData(160, 160),
    r = randomAt(8, 3, 4);
  for (let i = 0; i < im.data.length; i += 4) {
    const k = r() > 0.51 ? 24 : 252;
    im.data[i] = k;
    im.data[i + 1] = k;
    im.data[i + 2] = k - 10;
    im.data[i + 3] = 2 + r() * 12;
  }
  b.putImageData(im, 0, 0);
  c.fillStyle = c.createPattern(bitmap, 'repeat');
  c.fillRect(0, 0, w, h);
}
function grid(c, w, h) {
  c.strokeStyle = 'rgba(54,75,55,.19)';
  c.lineWidth = 0.9;
  c.setLineDash([2.5, 4.5]);
  c.beginPath();
  for (let x = 0; x <= w; x += TILE) {
    c.moveTo(x + 0.5, 0);
    c.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += TILE) {
    c.moveTo(0, y + 0.5);
    c.lineTo(w, y + 0.5);
  }
  c.stroke();
  c.setLineDash([]);
}
function burnScar(c, t) {
  const r = randomAt(t.x, t.y, 38);
  c.fillStyle = '#706e5b';
  c.fillRect(0, 0, TILE, TILE);
  for (let i = 0; i < 24; i++) {
    const x = r() * 65,
      y = r() * 66,
      l = 5 + r() * 13;
    oval(
      c,
      x,
      y,
      l,
      2 + r() * 4,
      i % 3 === 0 ? '#676856' : i % 3 === 1 ? '#7d7b64' : '#84816c',
      -0.16
    );
  }
  if (t.terrain === 'tree' || t.terrain.endsWith('house')) {
    for (let i = 0; i < 3; i++) {
      const x = 10 + r() * 43,
        y = 20 + r() * 38,
        h = 9 + r() * 15;
      oval(c, x + 3, y, 5, 1.8, '#58594a');
      line(
        c,
        [
          [x, y],
          [x + 0.6, y - h * 0.58],
          [x - 1.6, y - h],
        ],
        '#4d5348',
        2.6
      );
      line(
        c,
        [
          [x, y - h * 0.4],
          [x - 4.5, y - h * 0.65],
          [x - 5.2, y - h * 0.78],
        ],
        '#52594a',
        1.9
      );
      line(
        c,
        [
          [x, y - h * 0.65],
          [x + 3, y - h * 0.76],
          [x + 4, y - h * 0.94],
        ],
        '#4b5146',
        1.6
      );
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = 3 + r() * 57,
      y = 4 + r() * 52;
    line(
      c,
      [
        [x, y],
        [x + 3, y - 0.4],
      ],
      '#aaa38a',
      1
    );
  }
}
function fireBreak(c, t, map) {
  const r = randomAt(t.x, t.y, 8);
  const horizontal = [map.grid[t.y]?.[t.x - 1], map.grid[t.y]?.[t.x + 1]].some(
    (n) => n?.terrain === 'fire-break'
  );
  c.fillStyle = '#baa987';
  c.fillRect(0, 0, 64, 64);
  c.save();
  if (!horizontal) {
    c.translate(64, 0);
    c.rotate(Math.PI / 2);
  }
  for (let y = 4; y < 62; y += 5) {
    c.beginPath();
    c.moveTo(-1, y);
    c.bezierCurveTo(17, y - 2, 34, y + 1, 66, y - 0.3);
    c.strokeStyle = y % 2 ? '#c9b78d' : '#a99878';
    c.lineWidth = 1.7;
    c.stroke();
  }
  for (let x = 6; x < 64; x += 11) {
    line(
      c,
      [
        [x, 14],
        [x + 5, 17],
      ],
      '#8b8268',
      1.6
    );
    line(
      c,
      [
        [x, 48],
        [x + 5, 51],
      ],
      '#8b8268',
      1.6
    );
  }
  c.restore();
  for (let i = 0; i < 11; i++)
    oval(c, r() * 64, r() * 64, 1 + r() * 2, 0.9, '#a59876', -0.3);
}
function foam(c, t) {
  const r = randomAt(t.x, t.y, 45);
  c.fillStyle = 'rgba(154,203,189,.30)';
  c.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 4; i++) {
    const x = 7 + r() * 47,
      y = 14 + r() * 43;
    oval(c, x, y, 3 + r() * 5, 1.5, 'rgba(175,220,207,.88)', -0.18);
    line(
      c,
      [
        [x - 3, y],
        [x + 1, y - 0.7],
      ],
      '#e4ead0',
      0.85
    );
  }
}
const LANDSCAPE = 'river-valley-paint';
export function makeLandscape(scene, round) {
  const map = round.map,
    w = map.width * TILE,
    h = map.height * TILE,
    surface = canvas(w, h),
    c = surface.getContext('2d');
  c.lineCap = 'round';
  c.lineJoin = 'round';
  meadow(c, w, h);
  fields(c, map);
  for (const row of map.grid)
    for (const t of row) if (t.terrain !== 'water') grassDetails(c, t);
  villagePaths(c, map);
  water(c, map);
  shoreDetails(c, map);
  paintVegetation(c, map);
  paperGrain(c, w, h);
  grid(c, w, h);
  const texture = scene.textures.addCanvas(LANDSCAPE, surface);
  scene.add.image(0, 0, LANDSCAPE).setOrigin(0);
  scene.valleyPaint = { c, map, texture };
  scene.events.once('shutdown', () => {
    scene.valleyPaint = null;
    scene.textures.remove(LANDSCAPE);
  });
}
export function refreshTerrain(scene, t) {
  if (
    t.terrain !== 'fire-break' &&
    !['burnt', 'extinguished'].includes(t.burnStatus)
  )
    return;
  const { c, map, texture } = scene.valleyPaint;
  // Neighbouring segments may acquire their longitudinal direction only when
  // the remainder of the same crew's line appears.
  const tiles =
    t.terrain === 'fire-break'
      ? [
          t,
          ...[
            [0, 1],
            [0, -1],
            [1, 0],
            [-1, 0],
          ]
            .map(([x, y]) => map.grid[t.y + y]?.[t.x + x])
            .filter((n) => n?.terrain === 'fire-break'),
        ]
      : [t];
  for (const tile of tiles) {
    c.save();
    c.translate(tile.x * TILE, tile.y * TILE);
    crop(c, 0, 0, TILE, TILE, () => {
      if (tile.terrain === 'fire-break') fireBreak(c, tile, map);
      else if (tile.burnStatus === 'burnt') burnScar(c, tile);
      else foam(c, tile);
      c.strokeStyle = 'rgba(55,70,57,.25)';
      c.lineWidth = 1;
      c.setLineDash([3, 4]);
      c.strokeRect(0.5, 0.5, 63, 63);
    });
    c.restore();
  }
  texture.refresh();
}
function flameFrame(c, f) {
  const wave = Math.sin((f * Math.PI) / 4),
    small = Math.cos((f * Math.PI) / 4);
  c.save();
  const light = c.createRadialGradient(32, 38, 3, 32, 37, 29);
  light.addColorStop(0, 'rgba(255,144,50,.65)');
  light.addColorStop(0.6, 'rgba(240,110,40,.24)');
  light.addColorStop(1, 'rgba(240,110,40,0)');
  c.fillStyle = light;
  c.fillRect(0, 0, 64, 64);
  oval(c, 34, 46, 18, 5, 'rgba(77,71,50,.29)');
  for (let i = 0; i < 3; i++) {
    const age = (f / 8 + i * 0.33) % 1,
      x = 32 + age * 11 + Math.sin(i * 4 + age * 6) * 3,
      y = 19 - age * 17;
    oval(
      c,
      x,
      y,
      3 + age * 4,
      2.8 + age * 3.4,
      'rgba(117,119,102,' + (0.18 - age * 0.14) + ')'
    );
  }
  // Keep a broad constant vermilion body under the alternating flame tips.
  c.beginPath();
  c.moveTo(31, 48);
  c.bezierCurveTo(12, 47, 14, 36, 18 + small, 28);
  c.quadraticCurveTo(18, 34, 23, 35);
  c.bezierCurveTo(20, 25, 31 + wave * 4, 23, 27 + wave * 3, 10);
  c.bezierCurveTo(44 + wave * 2, 20, 29, 28, 36, 31);
  c.quadraticCurveTo(42, 27, 42 + small * 2, 21);
  c.bezierCurveTo(54, 35, 48, 48, 35, 48);
  c.closePath();
  c.fillStyle = '#ff772d';
  c.strokeStyle = '#a44529';
  c.lineWidth = 2.1;
  c.stroke();
  c.fill();
  c.beginPath();
  c.moveTo(27, 44);
  c.quadraticCurveTo(20, 40, 23, 33);
  c.quadraticCurveTo(25, 36, 28, 36);
  c.quadraticCurveTo(27, 30, 33 + wave * 2, 24);
  c.quadraticCurveTo(32, 34, 36, 36);
  c.quadraticCurveTo(38, 33, 40 + small, 30);
  c.quadraticCurveTo(44, 43, 35, 46);
  c.quadraticCurveTo(30, 47, 27, 44);
  c.fillStyle = '#ffca58';
  c.fill();
  c.beginPath();
  c.moveTo(30, 44);
  c.quadraticCurveTo(27, 40, 32, 34);
  c.quadraticCurveTo(31, 38, 35, 39);
  c.quadraticCurveTo(38, 45, 31, 45);
  c.fillStyle = '#fff0a0';
  c.fill();
  for (let i = 0; i < 2; i++) {
    const phase = (f / 8 + i * 0.5) % 1;
    oval(
      c,
      22 + 15 * i + phase * 5,
      22 - phase * 12,
      1.25,
      0.9,
      '#ffbb50',
      -0.55
    );
  }
  c.restore();
}
const flameKey = (i) => 'river-flame-' + i;
export function preloadArt(scene) {
  if (scene.textures.exists(flameKey(0))) return;
  for (let i = 0; i < FIRE_FRAMES; i++) {
    const surface = canvas(64, 64);
    flameFrame(surface.getContext('2d'), i);
    scene.textures.addCanvas(flameKey(i), surface);
  }
}
export function fireSprite(scene, t) {
  if (!scene.anims.exists('river-blaze'))
    scene.anims.create({
      key: 'river-blaze',
      frames: Array.from({ length: FIRE_FRAMES }, (_, i) => ({
        key: flameKey(i),
      })),
      frameRate: 9,
      repeat: -1,
    });
  return scene.add
    .sprite((t.x + 0.5) * TILE, (t.y + 0.5) * TILE, flameKey(0))
    .setDepth(5)
    .play({ key: 'river-blaze', startFrame: (t.x * 3 + t.y) % FIRE_FRAMES });
}
