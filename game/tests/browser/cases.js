// Separate test entry. The production build only loads src/app.js.
import Phaser from 'phaser';
import MapScene from '../../src/scenes/MapScene.js';
import { RescueRound, STEP, LIMIT } from '../../src/components/RescueRound.js';
import { createMap } from '../../src/components/valley.js';
import { refreshTerrain } from '../../src/components/valleyArt.js';

const name = new URLSearchParams(location.search).get('case') || 'active';
const rows = ['~~~.~~~', '~~~.~~~', '~~~.~~~', '~~~..~~', '~~~~~~~'];
if (name === 'second-exit') rows[3] = '~~~....';
if (name === 'ash') rows[3] = '.....~~';
const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;

class FixtureScene extends MapScene {
  createRound() {
    const map = createMap(rows);
    if (name === 'ash') Object.assign(map.grid[3][2], {burnStatus:'burnt', fuel:0});
    const round = new RescueRound({map, initial:[[3,3]], wind:'N', random:()=>0.99999});
    if (name === 'timeout') map.grid[3][3].fuel = 50;
    return round;
  }

  create() {
    super.create();
    if (name === 'ash') refreshTerrain(this, this.round.map.grid[3][2]);
    // The driver uses the actual camera and presses the real map, tool and shop controls.
    window.fixture = {
      point: (x,y) => {
        const c = this.cameras.main;
        const p = c.matrix.transformPoint((x+.5)*64-c.scrollX, (y+.5)*64-c.scrollY);
        return [p.x,p.y];
      },
      advance: ms => { offset += ms; this.tick(); },
      step: STEP, limit: LIMIT,
    };
  }
}
new Phaser.Game({
  type: Phaser.CANVAS, parent:'game-container',
  scale:{mode:Phaser.Scale.RESIZE,width:'100%',height:'100%'},
  audio:{noAudio:true},scene:[FixtureScene],banner:false
});
