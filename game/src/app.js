import Phaser from 'phaser';
import MenuScene from './scenes/MenuScene.js';
import TutorialScene from './scenes/TutorialScene.js';
import MapScene from './scenes/MapScene.js';

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'game-container',
  backgroundColor: '#758866',
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: [MenuScene, TutorialScene, MapScene],
  audio: { noAudio: true },
  fps: { target: 30, forceSetTimeOut: false },
  banner: false,
});
