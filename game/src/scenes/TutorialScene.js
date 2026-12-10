import MapScene, { SIZE } from './MapScene.js';
import { RescueRound, TOOLS, footprint } from '../components/RescueRound.js';
import { createMap } from '../components/valley.js';
import { refreshTerrain } from '../components/valleyArt.js';
import { el, ui } from '../components/fieldUI.js';

const river = [9, 5],
  village = [15, 3],
  outlet = [11, 5],
  ash = [10, 6];
const fireCentre = [14, 6];
const pocketFire = [10, 5];
const exerciseFires = [pocketFire, ...footprint('heli', ...fireCentre, false)];
const toolButton = (key) => '.tool[data-key="' + key + '"]';

const lessons = [
  {
    title: '先认出河流、村庄和风向',
    text: '找到地图上标出的<b class="water-ink">河流</b>和<b class="village-ink">村庄</b>。再看左上角的<b>风向</b>：这次箭头向东，火更容易往画面右侧蔓延。点一下村屋，可以查看地形。',
    controls: ['#wind-field'],
  },
  {
    title: '移动视角，找到明火',
    text: '按<b>方向键 ↑ ↓ ← →</b>或<b>W A S D</b>平移视角。轻点微调，按住连续移动，松开即停。也可点左下角箭头平移，用滚轮或加减键缩放。点一格火查看燃料，点<b>定位明火</b>找回火场。',
    controls: ['.nav'],
  },
  {
    title: '亲手启动两只钟',
    text: '读图时，时间和火势都静止。点底部工具带右端的<b>开始救援</b>，看顶部的<b>救援剩余时间</b>从 5:00 倒数。<b>下次蔓延</b>每到零，火场就更新一次。练习场每 20 秒一轮，正式火场有阵风和风缓阶段。',
    controls: ['#start', '#timer-field', '#spread-field'],
  },
  {
    title: '用一支队伍扑救一格火',
    text: '在底部工具带选<b>消防车</b>，点标出的明火，燃料会减少 4。密林可能还在烧。换<b>空降消防员</b>再点一次，队员 5 秒后落地，会扑灭整格。',
    controls: [toolButton('truck'), toolButton('jumper')],
    tool: 'truck',
  },
  {
    title: '看清十字和直线的投放范围',
    text: '<b>直升机</b>覆盖中心和上下左右。换成<b>灭火飞机</b>，金框会排成一条线；点工具带上方的<b>横向／纵向</b>就能转向。点击中心火格即可投放。',
    controls: [toolButton('heli'), toolButton('plane'), '#orientation'],
    tool: 'heli',
  },
  {
    title: '借河流和焦土封住出口',
    text: '看河湾里的火：河水挡住北面和西面，南面已烧成焦土。选<b>森林消防突击队</b>，沿<b>纵向</b>点东侧出口施工。封口后还要等余火烧尽。正式救援会换一张大地图，可点火区名巡查窄口。',
    controls: [toolButton('crew'), '#orientation'],
    tool: 'crew',
  },
  {
    title: '打开商店，看着时钟补给',
    text: `用 <b>${TOOLS.heli.price} 枚练习金币</b>在<b>补给商店</b>试买一份队伍。正式救援从 0 金币开始。每扑灭一格，消防车赚 ${TOOLS.truck.reward}，直升机和飞机赚 ${TOOLS.plane.reward}。购物时倒计时和火势继续推进。`,
    controls: ['#shop', '#coin-field'],
  },
  {
    title: '看懂得分和结算',
    text: '扑灭一格得 <b>1 分</b>。主动清火，或封住最后出口并在限时内等余火烧尽，都能获胜。未围堵就自然烧尽或到时有火，都会失败。正式火场中带<b>时钟标记</b>的火格会烧过时限，要派队扑救。',
    controls: ['#score-field', '#coin-field', '#timer-field'],
  },
];

export default class TutorialScene extends MapScene {
  constructor() {
    super('TutorialScene');
  }

  createRound() {
    const map = createMap();
    // The river guards two sides of this pocket. One burnt tile leaves an east exit.
    Object.assign(map.grid[ash[1]][ash[0]], { burnStatus: 'burnt', fuel: 0 });
    const round = new RescueRound({
      map,
      wind: 'E',
      initial: exerciseFires,
      viewWidth: this.scale.width,
    });
    round.coins = TOOLS.heli.price;
    return round;
  }

  create(data) {
    this.step = data.step ?? 0;
    this.pins = [];
    this.markKey = null;
    super.create();
    refreshTerrain(this, this.round.map.grid[ash[1]][ash[0]]);
    const panel = ui();
    panel.classList.add('training');
    el('map-window').insertAdjacentHTML(
      'afterbegin',
      '<div id="map-pins" aria-hidden="true"></div>'
    );
    el('dispatch').insertAdjacentHTML(
      'beforebegin',
      `<section id="field-guide" class="sheet" aria-label="救援教学">
        <div class="guide-copy"><div class="guide-meta">救援教学 <b id="guide-count"></b></div>
        <h2 id="guide-title" tabindex="-1"></h2><p id="guide-text"></p></div>
        <div class="guide-controls"><div class="guide-links"><button id="retry-guide" data-action="again" hidden>重练本步</button><button data-action="menu">退出教学</button></div>
        <div class="guide-actions"><button data-action="prev">上一步</button><button class="primary" data-action="next"></button></div></div>
      </section>`
    );
    this.layout();
    this.drawLesson(false);
    this.events.on('render', this.positionPins, this);
    this.events.once('shutdown', () => {
      this.events.off('render', this.positionPins, this);
      panel.classList.remove('training');
      panel.style.removeProperty('--map-height');
    });
  }

  layout() {
    super.layout(false);
    ui().style.setProperty('--map-height', this.cameras.main.height + 'px');
    this.frameLesson();
  }

  frameLesson() {
    const c = this.cameras.main;
    const [x, y] =
      this.step === 0 ? [12, 5] : this.step === 5 ? outlet : fireCentre;
    c.panEffect.reset();
    c.setZoom(
      Math.min(this.fit * 2.1, c.width / (13 * SIZE), c.height / (8 * SIZE))
    );
    c.centerOn((x + 0.5) * SIZE, (y + 0.5) * SIZE);
  }

  act(action, button) {
    if (action === 'again') return this.scene.restart({ step: this.step });
    if (action === 'prev' || action === 'next') {
      if (action === 'next' && this.step === lessons.length - 1)
        return this.scene.start('MapScene');
      this.step += action === 'next' ? 1 : -1;
      if (this.round.phase === 'ended')
        return this.scene.restart({ step: this.step });
      if (this.shop) super.act('close');
      this.drawLesson(true);
      return;
    }
    super.act(action, button);
    if (el('field-guide')) this.highlightControls();
  }

  drawLesson(focusHeading) {
    const lesson = lessons[this.step];
    el('guide-count').textContent = this.step + 1 + ' / ' + lessons.length;
    el('guide-title').textContent = lesson.title;
    el('guide-text').innerHTML = lesson.text;
    el('field-guide').querySelector('[data-action="prev"]').disabled =
      !this.step;
    el('field-guide').querySelector('[data-action="next"]').textContent =
      this.step === lessons.length - 1 ? '完成教学，进入火场' : '下一步';
    if (lesson.tool) this.tool = lesson.tool;
    this.vertical = lesson.tool === 'crew';
    this.hover = null;
    this.preview.clear();
    this.hud();
    this.highlightControls();
    this.frameLesson();
    this.message(
      this.round.phase === 'reading'
        ? this.step < 2
          ? '点地图上的地块，查看地形。'
          : '点「开始救援」可以实操，也可以继续阅读。'
        : this.round.phase === 'active'
          ? '练习进行中，可从底部选队，再点地图投放。'
          : '本次练习已结算。'
    );
    if (
      this.step === 5 &&
      this.round.map.grid[pocketFire[1]][pocketFire[0]].burnStatus !== 'burning'
    ) {
      this.message('河湾里的火已经熄灭。点「重练本步」可以重新尝试封口。');
    }
    if (focusHeading) el('guide-title').focus({ preventScroll: true });
  }

  highlightControls() {
    const panel = ui();
    panel
      .querySelectorAll('.guide-target')
      .forEach((node) => node.classList.remove('guide-target'));
    if (this.shop || this.round.phase === 'ended') {
      const target = el('modal').querySelector(
        this.shop ? '.dialog p:first-of-type' : '.result-stats'
      );
      target?.classList.add('guide-target');
      return;
    }
    const selectors = [...lessons[this.step].controls];
    if (this.step >= 2 && this.round.phase === 'reading')
      selectors.push('#start');
    panel
      .querySelectorAll(selectors.join(','))
      .forEach((node) => node.classList.add('guide-target'));
  }

  showEnd() {
    super.showEnd();
    el('modal').querySelector('[data-action="again"]').textContent = '重新练习';
    this.highlightControls();
  }

  updateMarkers() {
    const r = this.round;
    const [fx, fy] = fireCentre;
    let fire = r.map.grid[fy][fx];
    if (fire.burnStatus !== 'burning') {
      fire = r.flames.sort(
        (a, b) =>
          Math.abs(a.x - fx) +
          Math.abs(a.y - fy) -
          (Math.abs(b.x - fx) + Math.abs(b.y - fy))
      )[0];
    }
    const key = [
      this.step,
      this.tool,
      this.vertical,
      r.phase,
      fire?.x,
      fire?.y,
      r.map.grid[outlet[1]][outlet[0]].terrain,
      r.map.grid[outlet[1]][outlet[0]].burnStatus,
    ].join('/');
    if (key === this.markKey) return;
    this.markKey = key;
    // Pins sit on actual world cells, including the same footprint used for deployment.
    const marks = [];
    const pin = (pos, label = '', kind = 'gold') =>
      marks.push({ pos, label, kind });
    if (this.step === 0) {
      pin(river, '河流', 'water');
      pin(village, '村庄', 'village');
    } else if (this.step === 5) {
      const exit = r.map.grid[outlet[1]][outlet[0]];
      pin(
        outlet,
        exit.terrain === 'fire-break'
          ? '已建隔离带'
          : exit.burnStatus === 'unburned'
            ? '东侧出口'
            : '出口已过火'
      );
      pin(ash, '焦土', 'ash');
    } else if (fire && [1, 2, 3, 4, 7].includes(this.step)) {
      if (this.step === 4 && ['heli', 'plane'].includes(this.tool)) {
        for (const [x, y] of footprint(
          this.tool,
          fire.x,
          fire.y,
          this.vertical
        )) {
          if (r.map.grid[y]?.[x])
            pin([x, y], x === fire.x && y === fire.y ? '投放中心' : '');
        }
      } else pin([fire.x, fire.y], '明火');
    }
    this.pins = marks.map(({ pos, label, kind }) => {
      const node = document.createElement('div');
      node.className = 'map-pin pin-' + kind;
      if (label) {
        const tag = document.createElement('span');
        tag.textContent = label;
        node.append(tag);
      }
      return { node, pos };
    });
    el('map-pins').replaceChildren(...this.pins.map((p) => p.node));
    this.pinTransform = null;
    this.positionPins();
  }

  positionPins() {
    const layer = el('map-pins');
    if (!layer) return;
    const c = this.cameras.main;
    const key = [
      c.matrix.e,
      c.matrix.f,
      c.scrollX,
      c.scrollY,
      c.zoom,
      c.width,
      c.height,
    ].join('/');
    if (this.pinTransform === key) return;
    this.pinTransform = key;
    const size = SIZE * c.zoom;
    for (const {
      node,
      pos: [x, y],
    } of this.pins) {
      const p = c.matrix.transformPoint(
        x * SIZE - c.scrollX,
        y * SIZE - c.scrollY
      );
      node.style.cssText = `width:${size}px;height:${size}px;transform:translate(${p.x}px,${p.y - c.y}px)`;
    }
    layer.style.width = c.width + 'px';
    layer.style.height = c.height + 'px';
  }

  hud() {
    super.hud();
    if (el('map-pins')) {
      el('retry-guide').hidden = this.round.phase === 'reading';
      this.updateMarkers();
    }
  }
}
