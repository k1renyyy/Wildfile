import TerrainTile from './TerrainTile.js';

// A fixed atlas. Each character is a tile, including individual village buildings.
export const VALLEY = [
  'ttttttss....~~...ssttttttt',
  'ttttttss...~~....ssstttttt',
  'ttttssss..~~~..hhh..sttttt',
  'tttss....~~~...h.h..sstttt',
  'tts..hh.~~~..........ssttt',
  'ss...h..~~...ssss...sstttt',
  '...hhh..~~..stttsss..ssstt',
  's.....s.~~~.ttttttss...sst',
  'ss....ss.~~.ttttttts.h...s',
  'ttsss..s.~~~~~ttttss.hhh..',
  'ttttss....~t~~~ssss....h..',
  'tttttss...~~~.~~~....sssss',
  'tttttsss........~~..sstttt',
  'stttssss..hhhh..~~.ssttttt',
  'sss...ss...h.h..~~~.sttttt',
  '..ss.............~~..ssttt',
  '........sss......~~~..ssss',
];
const names = {
  t: 'tree',
  s: 'shrub',
  '.': 'grass',
  '~': 'water',
  h: 'grass-house',
};
export function createMap(rows = VALLEY) {
  const width = rows[0].length;
  if (rows.some((row) => row.length !== width)) throw Error('地形行宽不一致');
  return {
    width,
    height: rows.length,
    grid: rows.map((row, y) =>
      Array.from(row, (ch, x) => new TerrainTile(x, y, names[ch]))
    ),
  };
}
