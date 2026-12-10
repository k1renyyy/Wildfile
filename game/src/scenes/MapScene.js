import Phaser from 'phaser';
import {
  RescueRound,
  TOOLS,
  LIMIT,
  footprint,
  buildable,
} from '../components/RescueRound.js';
import {
  scenePage,
  el,
  clock,
  windName,
  reasons,
  sound,
} from '../components/fieldUI.js';
import {
  preloadArt,
  makeLandscape,
  refreshTerrain,
  fireSprite,
} from '../components/valleyArt.js';
export const SIZE = 64;
const landName = {
  tree: '密林',
  grass: '草甸',
  shrub: '灌丛',
  water: '河流',
  'grass-house': '村屋',
  'fire-break': '隔离带',
};
const stateName = {
  unburned: '未燃',
  burning: '燃烧',
  burnt: '焦土',
  extinguished: '已扑灭',
};
const icon = (id) => 'assets/field/' + id + '.png';
const panKeys = {
  ArrowLeft: 'west',
  KeyA: 'west',
  ArrowRight: 'east',
  KeyD: 'east',
  ArrowUp: 'north',
  KeyW: 'north',
  ArrowDown: 'south',
  KeyS: 'south',
};
const shifts = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
export default class MapScene extends Phaser.Scene {
  constructor(key = 'MapScene') {
    super(key);
  }
  preload() {
    preloadArt(this);
    for (const id of Object.keys(TOOLS))
      if (!this.textures.exists('unit-' + id))
        this.load.image('unit-' + id, icon(id));
  }
  createRound() {
    return new RescueRound({ viewWidth: this.scale.width });
  }
  create() {
    this.round = this.createRound();
    this.tool = 'truck';
    this.vertical = false;
    this.shop = false;
    this.hover = null;
    this.units = new Map();
    this.flameSprites = new Map();
    this.terrainStates = new Map();
    this.lastSec = null;
    this.focusIndex = -1;
    this.gatePins = [];
    makeLandscape(this, this.round);
    this.preview = this.add.graphics().setDepth(9);
    this.burnWarnings = this.add.graphics().setDepth(6);
    this.pendingMarks = this.add.graphics().setDepth(8);
    scenePage(
      this,
      `<div class="field-layout">
        <div id="map-window">
          <header class="top">
            <div class="instruments sheet">
              <div class="field-name"><strong>野火</strong><small id="phase">读图准备</small></div>
              <span id="timer-field"><small>救援剩余时间</small><strong id="timer">5:00</strong></span>
              <span id="spread-field"><small id="spread-label">下次蔓延</small><strong id="spread">20 秒</strong></span>
              <span id="wind-field"><small>风向</small><strong>${windName[this.round.wind]}</strong></span>
            </div>
            <div class="totals sheet"><div class="stats">
              <span>明火 <b id="fires"></b></span><span id="score-field">得分 <b id="score">0</b></span><span id="coin-field">金币 <b id="coins">0</b></span>
            </div><button data-action="mute" id="mute" aria-pressed="${sound.enabled}">${sound.enabled ? '声音开' : '声音关'}</button></div>
          </header>
          <div class="map-feedback">
            <nav class="nav sheet" aria-label="地图视角" title="方向键或 WASD 平移，＋／－ 缩放">${[
              ['west', '←', '向西'],
              ['north', '↑', '向北'],
              ['south', '↓', '向南'],
              ['east', '→', '向东'],
              ['minus', '−', '缩小'],
              ['plus', '＋', '放大'],
              ['focus', '定位明火', '定位明火'],
            ]
              .map(
                ([action, label, name]) =>
                  `<button data-action="${action}" aria-label="${name}">${label}</button>`
              )
              .join('')}</nav>
            <div class="message sheet" id="message" role="status"></div>
          </div>
        </div>
        <section id="dispatch" aria-label="救援工具带">
          <div class="dispatch-inner">
            <div class="tool-note"><span id="hint"></span><div id="orientation" role="group" aria-label="部署方向" hidden><button data-action="horizontal">横向</button><button data-action="vertical">纵向</button></div></div>
            <div class="tools sheet" role="group" aria-label="救援队伍">${Object.entries(
              TOOLS
            )
              .map(
                ([key, d]) =>
                  `<button class="tool" data-action="tool" data-key="${key}"><img src="${icon(key)}" alt=""><strong>${d.name}</strong><b id="qty-${key}"></b><small id="cool-${key}" hidden></small></button>`
              )
              .join('')}</div>
            <div class="orders"><button id="shop" data-action="shop">补给商店</button><button class="primary" id="start" data-action="start">开始救援</button></div>
          </div>
        </section>
      </div><div id="modal"></div>`,
      (a, b) => this.act(a, b)
    );
    if (this.round.map.fronts) this.addFrontControls();
    this.layout(true);
    const mapWindow = el('map-window');
    const observer = new ResizeObserver(() => {
      const c = this.cameras.main;
      if (
        mapWindow.clientWidth !== c.width ||
        mapWindow.clientHeight !== c.height
      )
        this.layout();
    });
    observer.observe(mapWindow);
    this.syncMap();
    this.hud();
    this.message(this.round.map.fronts
      ? '点火区名巡查。村口靠近民居，两处河湾可借水岸封口。'
      : '先观察火场，再开始救援。');
    this.input.on('wheel', (p, o, dx, dy) => this.zoom(dy > 0 ? -1 : 1));
    this.bindPanKeys();
    this.input.keyboard.on('keydown', (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (['+', '=', '-'].includes(event.key))
        this.zoom(event.key === '-' ? -1 : 1);
    });
    this.input.on('pointermove', (p) => {
      this.hover = this.under(p);
      this.previewTarget();
    });
    this.input.on('pointerdown', (p) => {
      if (this.shop || this.round.phase === 'ended') return;
      const t = this.under(p);
      if (!t) return;
      if (this.round.phase === 'reading') {
        this.message(
          landName[t.terrain] +
            ' · ' +
            stateName[t.burnStatus] +
            '　燃料 ' +
            t.fuel
        );
        return;
      }
      const error = this.round.deploy(
        this.tool,
        t.x,
        t.y,
        this.vertical,
        Date.now()
      );
      this.message(error || TOOLS[this.tool].name + '已出发');
      this.hud();
    });
    const visibility = () => {
      if (document.hidden) this.heldPanKeys.clear();
      this.tick();
    };
    this.scale.on('resize', this.layout, this);
    document.addEventListener('visibilitychange', visibility);
    this.events.once('shutdown', () => {
      observer.disconnect();
      this.scale.off('resize', this.layout, this);
      document.removeEventListener('visibilitychange', visibility);
    });
  }
  addFrontControls() {
    const { fronts } = this.round.map;
    const nav = document.createElement('nav');
    nav.className = 'front-list sheet';
    nav.setAttribute('aria-label', '火区巡查');
    fronts.forEach((front, index) => {
      const button = document.createElement('button');
      button.dataset.action = 'front';
      button.dataset.index = index;
      button.innerHTML = front.name + ' <b></b>';
      nav.append(button);
    });
    el('map-window').append(nav);
    const layer = document.createElement('div');
    layer.className = 'gate-layer';
    el('map-window').append(layer);
    for (const { gate } of fronts.filter((f) => f.gate)) {
      const node = document.createElement('div');
      node.className = 'gate-outline';
      node.innerHTML = '<span>窄口</span>';
      layer.append(node);
      this.gatePins.push({ node, gate });
    }
    this.events.on('render', this.positionGates, this);
    this.events.once('shutdown', () =>
      this.events.off('render', this.positionGates, this)
    );
  }

  positionGates() {
    const c = this.cameras.main;
    for (const { node, gate } of this.gatePins) {
      const { x, y, vertical, size } = gate;
      const p = c.matrix.transformPoint(
        (x - (vertical ? 0 : 1)) * SIZE - c.scrollX,
        (y - (vertical ? 1 : 0)) * SIZE - c.scrollY
      );
      node.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
      node.style.width = SIZE * c.zoom * (vertical ? 1 : size) + 'px';
      node.style.height = SIZE * c.zoom * (vertical ? size : 1) + 'px';
    }
  }

  visitFront(index) {
    const f = this.round.map.fronts[index];
    const fires = this.round.flames.filter((t) => t.front === f);
    const steps = this.round.remainingBurnSteps();
    const risks = fires.filter((t) => t.fuel > steps);
    const candidates = risks.length ? risks : fires;
    const target = candidates.length
      ? candidates.reduce((a, b) =>
          Math.hypot(a.x - f.x, a.y - f.y) <= Math.hypot(b.x - f.x, b.y - f.y)
            ? a
            : b
        )
      : f;
    const c = this.cameras.main;
    c.panEffect.reset();
    c.setZoom(Math.max(c.zoom, this.fit * 1.75));
    this.updatePanBounds();
    c.centerOn((target.x + 0.5) * SIZE, (target.y + 0.5) * SIZE);
    this.focusIndex = index;
  }
  bindPanKeys() {
    this.heldPanKeys = new Set();
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    window.addEventListener(
      'keydown',
      (e) => {
        if (
          !panKeys[e.code] ||
          this.shop ||
          this.round.phase === 'ended' ||
          e.isComposing ||
          e.metaKey ||
          e.altKey ||
          e.ctrlKey ||
          e.target.closest?.(
            'input, textarea, select, [contenteditable="true"]'
          )
        )
          return;
        e.preventDefault();
        if (e.repeat || this.heldPanKeys.has(e.code)) return;
        const first = this.heldPanKeys.size === 0;
        this.heldPanKeys.add(e.code);
        // A quick tap can fit entirely between two frames.
        if (first) this.panView(...shifts[panKeys[e.code]], 10);
      },
      options
    );
    window.addEventListener(
      'keyup',
      (e) => this.heldPanKeys.delete(e.code),
      options
    );
    window.addEventListener('blur', () => this.heldPanKeys.clear(), options);
    this.events.once('shutdown', () => lifetime.abort());
  }
  panView(x, y, pixels) {
    const c = this.cameras.main;
    c.panEffect.reset();
    this.updatePanBounds();
    const distance = pixels / (c.zoom * Math.hypot(x, y));
    c.setScroll(
      c.clampX(c.scrollX + x * distance),
      c.clampY(c.scrollY + y * distance)
    );
    if (this.hover) {
      this.hover = this.under(this.input.activePointer);
      this.previewTarget();
    }
  }
  updatePanBounds() {
    const c = this.cameras.main;
    if (this.panBoundsZoom !== c.zoom) {
      // Bring even the first and last rows out from under the floating controls.
      const top = this.topClearance / c.zoom;
      const bottom = this.bottomClearance / c.zoom;
      const width = this.round.map.width * SIZE;
      const margin = Math.max(0, (c.displayWidth - width) / 2);
      c.setBounds(
        -margin,
        -top,
        width + 2 * margin,
        this.round.map.height * SIZE + top + bottom
      );
      this.panBoundsZoom = c.zoom;
    }
  }
  under(p) {
    const c = this.cameras.main;
    if (p.x >= c.width || p.y < c.y || p.y >= c.y + c.height) return null;
    const w = c.getWorldPoint(p.x, p.y);
    return this.round.map.grid[Math.floor(w.y / SIZE)]?.[
      Math.floor(w.x / SIZE)
    ];
  }
  layout(initial = false) {
    const c = this.cameras.main;
    const mapWindow = el('map-window');
    const w = Math.max(1, mapWindow.clientWidth),
      h = Math.max(1, mapWindow.clientHeight);
    c.setViewport(0, 0, w, h);
    const header = mapWindow.querySelector('.top');
    this.topClearance = header.offsetTop + header.offsetHeight + 4;
    this.bottomClearance =
      h - mapWindow.querySelector('.map-feedback').offsetTop + 4;
    this.panBoundsZoom = null;
    this.fit = Math.min(
      w / (this.round.map.width * SIZE),
      h / (this.round.map.height * SIZE)
    );
    c.setBounds(
      0,
      0,
      this.round.map.width * SIZE,
      this.round.map.height * SIZE
    );
    c.setZoom(
      this.round.map.fronts
        ? Math.max(
            this.fit,
            Math.min(w / (this.round.map.width * SIZE), this.fit * 1.45)
          )
        : this.fit * 1.34
    );
    if (this.round.map.fronts) this.updatePanBounds();
    c.centerOn(this.round.map.width * 32, this.round.map.height * 32);
    if (!this.round.map.fronts) this.focus(initial === true);
  }
  focus(animate = false) {
    const fire = this.round.flames;
    if (!fire.length) return;
    const { fronts } = this.round.map;
    if (fronts) {
      for (let i = 1; i <= fronts.length; i++) {
        const index = (this.focusIndex + i) % fronts.length;
        if (fire.some((t) => t.front === fronts[index]))
          return this.visitFront(index);
      }
    }
    const x = (fire.reduce((a, t) => a + t.x + 0.5, 0) / fire.length) * SIZE,
      y = (fire.reduce((a, t) => a + t.y + 0.5, 0) / fire.length) * SIZE;
    const c = this.cameras.main;
    if (animate) c.pan(x, y, 550, 'Sine.easeInOut');
    else c.centerOn(x, y);
  }
  zoom(dir) {
    if (this.shop || this.round.phase === 'ended') return;
    const c = this.cameras.main;
    c.setZoom(
      Phaser.Math.Clamp(c.zoom + dir * this.fit * 0.2, this.fit, this.fit * 3)
    );
    this.updatePanBounds();
  }
  act(action, button) {
    const r = this.round;
    r.advance(Date.now());
    this.flush();
    if (action === 'again') {
      this.scene.restart();
      return;
    }
    if (action === 'menu') {
      this.scene.start('MenuScene');
      return;
    }
    if (action === 'mute') {
      sound.toggle();
      el('mute').setAttribute('aria-pressed', String(sound.enabled));
      el('mute').textContent = sound.enabled ? '声音开' : '声音关';
      return;
    }
    if (r.phase === 'ended') return;
    if (action === 'shop') {
      if (r.phase === 'active') {
        this.heldPanKeys.clear();
        this.shop = true;
        this.showShop();
      }
      return;
    }
    if (action === 'close') {
      this.shop = false;
      el('modal').innerHTML = '';
      return;
    }
    if (action === 'buy') {
      const ok = r.buy(button.dataset.key, Date.now());
      this.flush();
      if (r.phase === 'ended') return;
      this.showShop(ok ? '已补给一份' : '金币不足');
      this.hud();
      return;
    }
    if (this.shop) return;
    if (action === 'start') {
      r.start(Date.now());
      sound.play('ignite');
      this.message('救援已开始 · 选择队伍，再点击明火。');
    }
    if (action === 'tool') this.tool = button.dataset.key;
    if (action === 'horizontal' || action === 'vertical')
      this.vertical = action === 'vertical';
    if (action === 'front') this.visitFront(Number(button.dataset.index));
    if (action === 'focus') this.focus(true);
    if (action === 'plus' || action === 'minus')
      this.zoom(action === 'plus' ? 1 : -1);
    if (shifts[action]) this.panView(...shifts[action], 140);
    this.hud();
    this.previewTarget();
  }
  message(text) {
    el('message').textContent = text;
  }
  showShop(note = '') {
    el('modal').innerHTML =
      `<section class="veil"><article class="dialog"><div class="eyebrow">河谷补给站</div><h2>补给商店</h2><p>余额 <b id="shop-coins">${this.round.coins}</b> 金币 · 剩余 <b id="shop-time"></b> · 蔓延 <b id="shop-spread"></b></p>${Object.entries(
        TOOLS
      )
        .map(
          ([k, d]) =>
            `<button class="shoprow" data-action="buy" data-key="${k}"><img src="${icon(k)}" alt=""><span>${d.name} × 1</span><b>${d.price} 金币</b></button>`
        )
        .join(
          ''
        )}<p role="status">${note || '购物期间，时间和火势继续推进。'}</p><button data-action="close">返回火场</button></article></section>`;
    this.clocks();
  }
  showEnd() {
    this.heldPanKeys.clear();
    const r = this.round,
      won = ['active', 'contained'].includes(r.result);
    this.shop = false;
    el('modal').innerHTML =
      `<section class="veil"><article class="dialog result"><div class="eyebrow">河谷消防站 · 救援记录</div><h2>${won ? '救援成功' : '救援失败'}</h2><p>${reasons[r.result]}</p><div class="result-stats"><strong>${r.score} 分</strong><span>金币余额 ${r.coins}　用时 ${clock(r.now - r.startAt)}</span></div><div class="actions"><button class="primary" data-action="again">再来一局</button><button data-action="menu">返回菜单</button></div></article></section>`;
  }
  flush() {
    for (const e of this.round.events.splice(0)) {
      if (e.type === 'spread') {
        this.syncMap();
        if (e.newFire) sound.play('ignite');
        const steps = this.round.remainingBurnSteps();
        const urgent =
          this.round.map.fronts &&
          this.round.flames.some((t) => t.fuel > steps);
        this.message(
          urgent
            ? '时钟标记的火格会烧过时限。点对应火区定位，优先扑救。'
            : '火势已更新 · 注意顺风一侧。'
        );
      }
      if (e.type === 'line') {
        this.syncMap();
        this.ripple(e.tiles, true);
        this.message(
          e.sealed
            ? '最后出口已封住，等待围内余火烧尽。'
            : '施工完成 · 铺设 ' + e.built + ' 格隔离带'
        );
      }
      if (e.type === 'drop') {
        this.syncMap();
        this.ripple(e.tiles);
        if (e.hits) sound.play('water');
        this.message(
          e.hits
            ? '扑灭 ' +
                e.hits +
                ' 格　＋' +
                e.hits +
                ' 分　＋' +
                e.coins +
                ' 金币'
            : e.partial
              ? '火势已削弱，仍需扑救。'
              : '投放抵达，目标已无明火。'
        );
      }
      if (e.type === 'end') {
        this.showEnd();
      }
      this.hud();
    }
  }
  syncMap() {
    for (const row of this.round.map.grid)
      for (const t of row) {
        const status = t.terrain + t.burnStatus;
        if (this.terrainStates.get(t) === status) continue;
        if (this.terrainStates.has(t)) refreshTerrain(this, t);
        this.terrainStates.set(t, status);
        if (t.burnStatus === 'burning' && !this.flameSprites.has(t))
          this.flameSprites.set(t, fireSprite(this, t));
        if (t.burnStatus !== 'burning' && this.flameSprites.has(t)) {
          this.flameSprites.get(t).destroy();
          this.flameSprites.delete(t);
        }
      }
  }
  previewTarget() {
    const g = this.preview;
    g.clear();
    const t = this.hover;
    if (!t || this.shop || this.round.phase === 'ended') return;
    for (const [x, y] of footprint(
      this.round.phase === 'reading' ? 'truck' : this.tool,
      t.x,
      t.y,
      this.vertical
    )) {
      const n = this.round.map.grid[y]?.[x];
      if (!n) continue;
      const valid =
        this.tool === 'crew' ? buildable(n) : n.burnStatus === 'burning';
      g.lineStyle(3, valid ? 0xfff59f : 0xe7e9d2, 1);
      g.strokeRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
  }
  clocks() {
    const r = this.round,
      time = r.phase === 'reading' ? LIMIT : r.deadline - r.now,
      spread = r.phase === 'reading' ? r.rhythm.interval : r.nextSpread - r.now;
    const a = clock(time),
      b = Math.ceil(spread / 1000) + ' 秒';
    el('timer').textContent = a;
    el('spread').textContent = b;
    if (el('shop-time')) {
      el('shop-time').textContent = a;
      el('shop-spread').textContent = b;
    }
    const s = Math.ceil(time / 1000);
    if (
      this.lastSec !== s &&
      r.phase === 'active' &&
      (s === 60 || s === 30 || s <= 10)
    )
      sound.play('warning');
    this.lastSec = s;
  }
  hud() {
    const r = this.round;
    this.clocks();
    el('fires').textContent = this.flameSprites.size;
    el('score').textContent = r.score;
    el('coins').textContent = r.coins;
    if (this.shop) el('shop-coins').textContent = r.coins;
    if (r.map.fronts) {
      const fires = r.flames;
      const steps = r.remainingBurnSteps();
      const risks = fires.filter((t) => t.fuel > steps);
      const g = this.burnWarnings;
      g.clear();
      for (const t of risks) {
        const x = (t.x + 0.81) * SIZE,
          y = (t.y + 0.24) * SIZE;
        g.fillStyle(0x6e3422).fillCircle(x, y, 10);
        g.lineStyle(2, 0xffe5a6).strokeCircle(x, y, 9);
        g.lineBetween(x, y - 5, x, y);
        g.lineBetween(x, y, x + 4, y + 2);
      }
      for (const button of document.querySelectorAll('.front-list button')) {
        const group = fires.filter(
          (t) => t.front === r.map.fronts[Number(button.dataset.index)]
        );
        const urgent = group.filter((t) => t.fuel > steps).length;
        button.classList.toggle('urgent', urgent > 0);
        button.querySelector('b').textContent = group.length
          ? (group.every((t) => r.covered.has(t)) ? '已围 ' : '') +
            group.length +
            (urgent ? ' · 需扑 ' + urgent : '')
          : '已清';
      }
      el('spread-label').textContent = r.rhythm.label;
    }
    el('phase').textContent = {
      reading: '读图准备',
      active: '救援进行中',
      ended: '救援结束',
    }[r.phase];
    el('start').hidden = r.phase !== 'reading';
    el('shop').disabled = r.phase !== 'active';
    for (const b of document.querySelectorAll('.tool')) {
      const k = b.dataset.key;
      b.classList.toggle('selected', this.tool === k);
      b.setAttribute('aria-pressed', String(this.tool === k));
      el('qty-' + k).textContent = '×' + r.stock[k];
      const cooldown = el('cool-' + k);
      cooldown.hidden = r.ready[k] <= r.now;
      cooldown.textContent = cooldown.hidden
        ? ''
        : '冷却 ' + Math.ceil((r.ready[k] - r.now) / 1000) + ' 秒';
    }
    el('orientation').hidden = !['crew', 'plane'].includes(this.tool);
    for (const b of el('orientation').children) {
      const selected = (b.dataset.action === 'vertical') === this.vertical;
      b.setAttribute('aria-pressed', String(selected));
    }
    el('hint').textContent =
      TOOLS[this.tool].name + ' · ' + TOOLS[this.tool].text;
  }
  ripple(tiles, earth = false) {
    for (const t of tiles) {
      const ring = this.add
        .circle((t.x + 0.5) * 64, (t.y + 0.5) * 64, 14)
        .setStrokeStyle(3, earth ? 0xe4c780 : 0xa9efff)
        .setDepth(8);
      this.tweens.add({
        targets: ring,
        scale: 2.1,
        alpha: 0,
        duration: 620,
        onComplete: () => ring.destroy(),
      });
    }
  }
  drawDispatch(now) {
    const g = this.pendingMarks;
    g.clear();
    const pending = this.round.pending;
    for (const [action, sprite] of this.units)
      if (!pending.includes(action)) {
        sprite.destroy();
        this.units.delete(action);
      }
    for (const action of pending) {
      const { x, y, key, at } = action,
        remaining = Phaser.Math.Clamp((at - now) / TOOLS[key].delay, 0, 1);
      const tx = (x + 0.5) * 64,
        ty = (y + 0.5) * 64;
      let sprite = this.units.get(action);
      if (!sprite) {
        sprite = this.add
          .image(tx, ty, 'unit-' + key)
          .setDepth(10)
          .setDisplaySize(46, 46);
        this.units.set(action, sprite);
      }
      const airborne = ['heli', 'plane', 'jumper'].includes(key);
      sprite.setPosition(
        tx - remaining * (airborne ? 184 : 44),
        ty - remaining * (airborne ? 104 : -21) - 18
      );
      g.lineStyle(3, 0xf7edc3, 0.93);
      g.strokeCircle(tx, ty, 13 + 4 * Math.sin(now / 140));
    }
  }
  tick() {
    if (!this.round || !el('timer')) return;
    const now = Date.now(),
      sec = Math.floor(now / 1000);
    this.round.advance(now);
    this.flush();
    if (this.tickSec !== sec) {
      this.tickSec = sec;
      this.hud();
    }
    this.drawDispatch(now);
  }
  update(time, delta) {
    this.tick();
    const keys = this.heldPanKeys;
    if (!keys.size) return;
    const x =
      Number(keys.has('ArrowRight') || keys.has('KeyD')) -
      Number(keys.has('ArrowLeft') || keys.has('KeyA'));
    const y =
      Number(keys.has('ArrowDown') || keys.has('KeyS')) -
      Number(keys.has('ArrowUp') || keys.has('KeyW'));
    if (x || y) this.panView(x, y, 0.44 * Math.min(delta, 60));
  }
}
