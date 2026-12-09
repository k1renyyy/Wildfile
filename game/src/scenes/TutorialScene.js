import Phaser from 'phaser';
import { scenePage, el } from '../components/fieldUI.js';
const lessons = [
  [
    '观察火场',
    '先看河流、村庄和风向。滚轮或加减键缩放，点击四向箭头平移。点击地块可查看地形。读图时火与时间都静止。',
  ],
  [
    '开始救援',
    '点击「开始救援」启动五分钟倒计时。每二十秒火势按四邻格蔓延，顺风方向更危险。商店打开时两只钟都继续走。',
  ],
  [
    '单点灭火',
    '消防车使一格燃料减少 4；林木可能需要第二次投放。空降消防员在五秒后完整扑灭一格。点选队伍后，再点击地图上的明火。',
  ],
  [
    '范围投放',
    '直升机覆盖中心与上下左右。灭火飞机沿横向或纵向覆盖最多五格。先选方向，再看地图上的部署预览。',
  ],
  [
    '施工与围堵',
    '森林消防突击队在未燃陆地沿线施工。可借河流、焦土封住最后出口；有第二条路就还没围住。封口后仍须等余火烧尽。',
  ],
  [
    '补给与结算',
    '每主动扑灭一格得 1 分。金币单独用于补给。限时内扑灭最后一格，或让已围住的余火烧尽可胜；未围堵而自然烧尽、到时仍有明火均告失败。',
  ],
];
export default class TutorialScene extends Phaser.Scene {
  constructor() {
    super('TutorialScene');
  }
  create() {
    let page = 0;
    scenePage(
      this,
      `<section class="cover"><article class="manual"><div class="eyebrow">救援教学 · 消防员手册</div><small id="page"></small><h2 id="lesson"></h2><p id="paragraph"></p><div class="actions"><button data-action="back">返回菜单</button><button id="prev" data-action="prev">上一页</button><button class="primary" id="next" data-action="next">下一页</button></div></article></section>`,
      (a) => {
        if (a === 'back' || (a === 'next' && page === lessons.length - 1))
          return this.scene.start('MenuScene');
        page += a === 'prev' ? -1 : 1;
        draw();
      }
    );
    function draw() {
      el('page').textContent = page + 1 + ' / ' + lessons.length;
      el('lesson').textContent = lessons[page][0];
      el('paragraph').textContent = lessons[page][1];
      el('prev').disabled = !page;
      el('next').textContent =
        page === lessons.length - 1 ? '完成教学' : '下一页';
    }
    draw();
  }
}
