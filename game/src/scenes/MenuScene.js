import Phaser from 'phaser';
import { scenePage } from '../components/fieldUI.js';
export default class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
  }
  create() {
    scenePage(
      this,
      `<section class="cover"><div class="cover-card"><span class="eyebrow">河谷森林消防站</span><h1>野火</h1><h2>河谷救援</h2><p>山风越过河湾。你有五分钟，守住林地与村庄。</p><div class="actions"><button class="primary" data-action="play">进入火场</button><button data-action="tutorial">救援教学</button></div></div></section>`,
      (action) =>
        this.scene.start(
          action === 'tutorial' ? 'TutorialScene' : 'MapScene',
          {}
        )
    );
  }
}
