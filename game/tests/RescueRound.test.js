import { describe, it, expect } from 'vitest';
import {
  RescueRound,
  LIMIT,
  STEP,
  TOOLS,
  footprint,
} from '../src/components/RescueRound.js';
import { createMap } from '../src/components/valley.js';
function start(rows, initial, random = () => 0.999999) {
  const r = new RescueRound({
    map: createMap(rows),
    initial,
    random,
    wind: 'N',
    viewWidth: 960,
  });
  r.start(0);
  return r;
}
const river = ['~~~~~~~', '~~~.~~~', '~~~.~~~', '~~~..~~', '~~~~~~~'];
const seal = (r) => {
  expect(r.deploy('crew', 3, 1, false, 0)).toBe('');
  r.advance(3000);
};
describe('基于截止时刻的救援规则', () => {
  it('读图超过蔓延周期仍静止；再次开始不重置截止时刻', () => {
    const r = new RescueRound({ map: createMap(['...']), initial: [[1, 0]] });
    r.advance(90000);
    expect(r.phase).toBe('reading');
    expect(r.map.grid[0][1].fuel).toBe(2);
    r.start(90000);
    r.start(180000);
    expect(r.deadline).toBe(390000);
    r.advance(110000);
    expect(r.map.grid[0][1].fuel).toBe(1);
  });
  it('主动扑灭最后一格只加一分，按出发工具结算金币', () => {
    const r = start(['...'], [[1, 0]]);
    r.deploy('truck', 1, 0, false, 0);
    r.deploy('jumper', 1, 0, false, 0);
    r.advance(3000);
    expect([r.result, r.score, r.coins]).toEqual(['active', 1, 50]);
    r.advance(LIMIT + 1);
    expect(r.score).toBe(1);
  });
  it.each(['river', 'ash'])('借助 %s 堵上最后出口，等烧尽才胜', (kind) => {
    const rows = ['~~~.~~~', ...river.slice(1)];
    if (kind === 'ash') rows[3] = '.....~~';
    const r = start(rows, [[3, 3]]);
    if (kind === 'ash') {
      const t = r.map.grid[3][2];
      t.burnStatus = 'burnt';
      t.fuel = 0;
    }
    seal(r);
    expect(r.covered.has(r.map.grid[3][3])).toBe(true);
    expect(r.result).toBe(null);
    r.advance(40000);
    expect([r.result, r.score, r.coins]).toEqual(['contained', 0, 0]);
  });
  it('仍有第二出口时自然烧尽立即失败', () => {
    const r = start(
      ['~~~.~~~', '~~~.~~~', '~~~.~~~', '~~~....', '~~~~~~~'],
      [[3, 3]]
    );
    seal(r);
    r.advance(40000);
    expect(r.result).toBe('natural');
    expect(r.now).toBe(40000);
  });
  it('无施工或在别处施工不能取得围堵功劳', () => {
    const r = start(['.......', '..~~~..', '.......'], [[1, 2]]);
    r.deploy('crew', 4, 0, false, 0);
    r.advance(40000);
    expect(r.result).toBe('natural');
  });
  it('同一轮旧火烧尽而新格起火，整轮之后仍在救援', () => {
    const r = start(['..'], [[0, 0]], () => 0);
    r.map.grid[0][0].fuel = 1;
    r.advance(STEP);
    expect(r.flames.map((t) => t.x)).toEqual([1]);
    expect(r.phase).toBe('active');
  });
  it('围内新起火继承围堵，外面另一片余火不计入围内', () => {
    const r = start(
      ['.~~.~~~', '.~~.~~~', '.~~.~~~', '.~~..~~', '~~~~~~~'],
      [
        [3, 3],
        [0, 0],
      ],
      () => 0
    );
    seal(r);
    r.advance(STEP);
    expect(r.covered.has(r.map.grid[3][4])).toBe(true);
    expect(r.covered.has(r.map.grid[0][0])).toBe(false);
    expect(r.result).toBe(null);
  });
  it('已围住但到时仍有明火，延迟投放作废', () => {
    const r = start(['~~~.~~~', ...river.slice(1)], [[3, 3]]);
    r.map.grid[3][3].fuel = 50;
    seal(r);
    r.deploy('jumper', 3, 3, false, LIMIT - 4999);
    r.advance(LIMIT + 10000);
    expect([r.result, r.score, r.now]).toEqual(['timeout', 0, LIMIT]);
    expect(r.pending).toHaveLength(0);
  });
  it('恰好在截止时生效的行动优先，赶上截止的自然烧尽同样有效', () => {
    const r = start(['t'], [[0, 0]]);
    r.map.grid[0][0].fuel = 50;
    r.deploy('jumper', 0, 0, false, LIMIT - 5000);
    r.advance(LIMIT + 2000);
    expect(r.result).toBe('active');
    const f = start(['~~~.~~~', ...river.slice(1)], [[3, 3]]);
    f.map.grid[3][3].fuel = 15;
    seal(f);
    f.advance(LIMIT);
    expect(f.result).toBe('contained');
  });
  it('消防车只减四燃料；重复投放不重复得分或金币', () => {
    const r = start(
      ['tt.t'],
      [
        [0, 0],
        [3, 0],
      ]
    );
    r.deploy('truck', 0, 0, false, 0);
    r.advance(3000);
    expect([r.score, r.coins]).toEqual([0, 0]);
    r.deploy('truck', 0, 0, false, 3000);
    r.deploy('jumper', 0, 0, false, 3000);
    r.advance(8000);
    expect([r.score, r.coins]).toEqual([1, 50]);
  });
  it.each(['heli', 'plane'])('%s 满覆盖后仍不足以购买最便宜的补给', (key) => {
    const targets = footprint(key, 2, 2, false);
    const r = start(Array(5).fill('......'), [...targets, [5, 4]]);
    expect(r.deploy(key, 2, 2, false, 0)).toBe('');
    r.advance(TOOLS[key].delay);
    expect([r.phase, r.score, r.coins]).toEqual(['active', 5, 150]);
    const before = { ...r.stock };
    for (const id of Object.keys(TOOLS)) expect(r.buy(id, r.now)).toBe(false);
    expect(r.stock).toEqual(before);
    expect(r.coins).toBe(150);
  });
  it('购买立即扣款、余额不足不改库存，购物跨蔓延和截止也要结算', () => {
    const r = start(
      ['.tt.'],
      [
        [0, 0],
        [1, 0],
        [3, 0],
      ]
    );
    r.map.grid[0][3].fuel = 40;
    expect(r.buy('heli', 0)).toBe(false);
    r.deploy('heli', 1, 0, false, 0);
    r.advance(3500);
    expect([r.score, r.coins]).toEqual([2, 60]);
    expect(r.buy('heli', 4000)).toBe(false);
    r.coins = 2 * TOOLS.heli.price;
    expect(r.buy('heli', 4500)).toBe(true);
    expect(r.buy('heli', 4600)).toBe(true);
    expect(r.buy('heli', 4700)).toBe(false);
    expect([r.coins, r.stock.heli]).toEqual([0, 3]);
    r.buy('plane', STEP);
    expect(r.map.grid[0][3].fuel).toBe(39);
    r.buy('truck', LIMIT);
    expect(r.result).toBe('timeout');
  });
  it('新局重建库存、队列、分数、金币和冷却，五种工具初始库存和单价正确', () => {
    const r = start(['tt'], [[1, 0]]);
    r.deploy('jumper', 1, 0, false, 0);
    expect(r.ready.jumper).toBe(910);
    const n = new RescueRound({ map: createMap(['tt']), initial: [[1, 0]] });
    n.advance(15000);
    expect([
      n.phase,
      n.stock.jumper,
      n.pending.length,
      n.score,
      n.coins,
      n.ready.jumper,
    ]).toEqual(['reading', 5, 0, 0, 0, 0]);
    expect(Object.values(TOOLS).map((t) => [t.stock, t.price])).toEqual([
      [3, 250],
      [5, 250],
      [2, 300],
      [1, 250],
      [2, 700],
    ]);
  });
  it('直线预览与实际采用相同范围，捕获部署时方向，隔离带跳过水面、焦土、火格', () => {
    const r = start(
      ['..~..', '..t..', '..t..', '..t..', '..t..'],
      [
        [2, 1],
        [2, 4],
      ]
    );
    r.map.grid[3][2].burnStatus = 'burnt';
    expect(footprint('crew', 2, 2, true)).toHaveLength(5);
    r.deploy('crew', 2, 2, true, 0);
    r.advance(3000);
    expect(r.map.grid.map((row) => row[2].terrain)).toEqual([
      'water',
      'tree',
      'fire-break',
      'tree',
      'tree',
    ]);
  });
});
describe('五种队伍的库存、使用次数冷却和补给', () => {
  it.each(Object.entries(TOOLS))(
    '%s 只扣一份，按余量触发实际冷却，原价购回',
    (key, d) => {
      const r = start(
        ['ttttttt', '.......', 'ttttttt'],
        [
          [0, 0],
          [1, 0],
          [2, 0],
          [3, 0],
          [4, 0],
          [5, 0],
          [6, 0],
        ]
      );
      const n = d.stock % d.every || d.every;
      r.coins = d.price;
      for (let i = 0; i < n; i++)
        expect(r.deploy(key, i, key === 'crew' ? 1 : 0, false, 0)).toBe('');
      expect(r.stock[key]).toBe(d.stock - n);
      expect(r.ready[key]).toBe(d.cooldown ?? 910);
      expect(r.buy(key, 0)).toBe(true);
      expect(r.stock[key]).toBe(d.stock - n + 1);
      expect(r.coins).toBe(0);
      expect(r.deploy(key, 2, key === 'crew' ? 1 : 0, false, 100)).toBe(
        '队伍正在冷却'
      );
      r.advance(d.delay);
      expect(r.pending.length).toBe(0);
    }
  );
  it('两笔范围投放重叠只给有效格加分，当局所有事件不会被旧局队列改写', () => {
    const r = start(
      ['.....'],
      [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 0],
        [4, 0],
      ]
    );
    r.deploy('plane', 2, 0, false, 0);
    r.deploy('heli', 2, 0, false, 0);
    r.advance(1700);
    expect([r.score, r.coins, r.result, r.pending.length]).toEqual([
      5,
      150,
      'active',
      0,
    ]);
    const n = start(['.....'], [[2, 0]]);
    r.advance(99999);
    n.advance(4000);
    expect([
      n.score,
      n.coins,
      n.flames.length,
      n.stock.plane,
      n.ready.heli,
    ]).toEqual([0, 0, 1, 1, 0]);
  });
});
it('一片火已围住，另一片余火同轮在外烧尽仍判负', () => {
  const r = start(
    ['.~~.~~~', '.~~.~~~', '.~~.~~~', '.~~..~~', '~~~~~~~'],
    [
      [3, 3],
      [0, 0],
    ]
  );
  seal(r);
  r.advance(STEP * 2);
  expect(r.result).toBe('natural');
});
it('已有自然围合仍在别处铺线不能冒领功劳', () => {
  const r = start(
    ['~~~~~~~', '~~..~~~', '~~..~~~', '~~~~~~~', '.......'],
    [[2, 1]]
  );
  r.deploy('crew', 2, 4, false, 0);
  r.advance(STEP * 2);
  expect(r.result).toBe('natural');
});
it('焦土已使整片林地与地图边缘隔开，突击队仍可封住余火通往外侧林地的最后出口', () => {
  const r=start(['~~~~~~~~~','~.......~','~~~.~~~~~','~~~..~~~~','~~~~~~~~~'],[[3,3]]);
  r.deploy('crew',3,2,false,0);r.advance(3000);expect(r.covered.has(r.map.grid[3][3])).toBe(true);
  r.advance(40000);expect(r.result).toBe('contained');
});
