// Replays an identical set of incidents for each dispatch policy using the real clock rules.
import {
  RescueRound,
  TOOLS,
  footprint,
  LIMIT,
} from '../src/components/RescueRound.js';

function seeded(seed) {
  return () => {
    let value = (seed += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function planDrop(round, targets, protectTown) {
  let best = null;
  const town = round.map.fronts[0];
  for (const key of ['truck', 'plane', 'heli', 'jumper']) {
    const needsPurchase = round.stock[key] === 0;
    if (
      round.ready[key] > round.now ||
      (needsPurchase && round.coins < TOOLS[key].price)
    )
      continue;
    for (const tile of targets) {
      for (const vertical of key === 'plane' ? [true, false] : [false]) {
        const hits = footprint(key, tile.x, tile.y, vertical)
          .map(([x, y]) => round.map.grid[y]?.[x])
          .filter(
            (t) =>
              t?.burnStatus === 'burning' && (key !== 'truck' || t.fuel <= 4)
          ).length;
        if (!hits) continue;
        const nearTown =
          protectTown && Math.hypot(tile.x - town.x, tile.y - town.y) < 6;
        let priority =
          hits + (nearTown ? 4 : 0) + Math.min(tile.fuel * 0.045, 0.45);
        if (key === 'plane' || key === 'heli') priority -= 0.45;
        if (key === 'truck') priority += 0.2;
        if (needsPurchase) priority -= 0.15;
        if (!best || priority > best.priority)
          best = { key, tile, vertical, priority };
      }
    }
  }
  return best;
}

function play(seed, seal, interval) {
  const round = new RescueRound({ random: seeded(seed) });
  round.start(0);
  for (let time = 0; time <= LIMIT; time += 1000) {
    round.advance(time);
    if (round.result) break;
    if (time % interval) continue;
    if (seal && (time === 0 || time === 3 * interval)) {
      const { gate } = round.map.fronts[time === 0 ? 1 : 2];
      round.deploy('crew', gate.x, gate.y, gate.vertical, time);
      continue;
    }
    const fires = round.flames;
    const exposed = fires.filter((t) => !round.covered.has(t));
    const target = planDrop(
      round,
      seal && exposed.length ? exposed : fires,
      seal
    );
    if (!target) continue;
    const { key, tile, vertical } = target;
    if (!round.stock[key]) round.buy(key, time);
    round.deploy(key, tile.x, tile.y, vertical, time);
  }
  return { time: round.now / 1000, result: round.result };
}

for (const [label, seal, interval] of [
  ['集中扑火，每 6 秒调度', false, 6000],
  ['封口护村，每 9 秒调度', true, 9000],
  ['封口护村，每 12 秒调度', true, 12000],
]) {
  const runs = Array.from({ length: 150 }, (_, i) =>
    play(i + 1, seal, interval)
  );
  const times = runs.map((r) => r.time).sort((a, b) => a - b);
  const outcomes = Object.fromEntries(
    ['active', 'contained', 'natural', 'timeout'].map((key) => [
      key,
      runs.filter((r) => r.result === key).length,
    ])
  );
  console.log(label, {
    样本: runs.length,
    中位秒数: (times[74] + times[75]) / 2,
    三至五分钟: times.filter((t) => t >= 180 && t <= 300).length,
    ...outcomes,
  });
}
