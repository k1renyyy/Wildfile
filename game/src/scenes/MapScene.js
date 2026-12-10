import Phaser from 'phaser';
import {
  RescueRound,
  TOOLS,
  LIMIT,
  STEP,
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
    makeLandscape(this, this.round);
    this.preview = this.add.graphics().setDepth(9);
    this.pendingMarks = this.add.graphics().setDepth(8);
    scenePage(
      this,
      `<header class="top"><h2>野火 <em>河谷救援</em></h2><span id="wind-field">风向 <strong>${windName[this.round.wind]}</strong></span><span id="timer-field">救援剩余时间 <strong id="timer">5:00</strong></span><span id="spread-field">下次蔓延 <strong id="spread">20 秒</strong></span><button data-action="mute" id="mute">${sound.enabled ? '声音开' : '声音关'}</button></header>
    <aside class="side"><div class="eyebrow" id="phase">读图准备</div><h3>调度台</h3><div class="stats">明火 <b id="fires"></b>　得分 <b id="score">0</b>　金币 <b id="coins">0</b></div><div class="tools">${Object.entries(
      TOOLS
    )
      .map(
        ([k, d]) =>
          `<button class="tool" data-action="tool" data-key="${k}"><img src="${icon(k)}" alt=""><span><strong>${d.name}</strong><small>${d.text}</small></span><b id="qty-${k}"></b></button>`
      )
      .join(
        ''
      )}</div><div class="actions" id="orientation" hidden><button data-action="horizontal">横向</button><button data-action="vertical">纵向</button></div><button id="shop" data-action="shop">补给商店</button><footer id="hint">读图时火势与时间静止。</footer><button class="primary" id="start" data-action="start">开始救援</button></aside>
    <nav class="nav" aria-label="地图视角" title="方向键或 WASD 平移，＋／－ 缩放">${[
      ['west', '←'],
      ['north', '↑'],
      ['south', '↓'],
      ['east', '→'],
      ['minus', '−'],
      ['plus', '＋'],
      ['focus', '定位明火'],
    ]
      .map(
        ([a, b]) =>
          `<button data-action="${a}" aria-label="${{ west: '向西', east: '向东', north: '向北', south: '向南', minus: '缩小', plus: '放大' }[a] || b}">${b}</button>`
      )
      .join(
        ''
      )}</nav><div class="message" id="message" role="status"></div><div id="modal"></div>`,
      (a, b) => this.act(a, b)
    );
    this.layout(true);
    this.syncMap();
    this.hud();
    this.message('先观察火场，再开始救援。');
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
      this.scale.off('resize', this.layout, this);
      document.removeEventListener('visibilitychange', visibility);
    });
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
  under(p) {
    const c = this.cameras.main;
    if (p.x >= c.width || p.y < c.y || p.y >= c.y + c.height) return null;
    const w = c.getWorldPoint(p.x, p.y);
    return this.round.map.grid[Math.floor(w.y / SIZE)]?.[
      Math.floor(w.x / SIZE)
    ];
  }
  layout(initial = false) {
    const c = this.cameras.main,
      w = Math.max(120, this.scale.width - 254),
      h = Math.max(100, this.scale.height - 76 - this.bottomInset());
    c.setViewport(0, 70, w, h);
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
    c.setZoom(this.fit * 1.26);
    c.centerOn(this.round.map.width * 32, this.round.map.height * 32);
    this.focus(initial === true);
  }
  bottomInset() {
    return 0;
  }
  focus(animate = false) {
    const fire = this.round.flames;
    if (!fire.length) return;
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
      `<section class="veil"><article class="dialog"><div class="eyebrow">河谷补给站</div><h2>补给商店</h2><p>余额 <b>${this.round.coins}</b> 金币 · 剩余 <b id="shop-time"></b> · 蔓延 <b id="shop-spread"></b></p>${Object.entries(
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
        this.message('火势已更新 · 注意顺风一侧。');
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
      spread = r.phase === 'reading' ? STEP : r.nextSpread - r.now;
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
      el('qty-' + k).textContent =
        r.ready[k] > r.now
          ? Math.ceil((r.ready[k] - r.now) / 1000) + '秒'
          : '×' + r.stock[k];
    }
    el('orientation').hidden = !['crew', 'plane'].includes(this.tool);
    for (const b of el('orientation').children)
      b.classList.toggle(
        'selected',
        (b.dataset.action === 'vertical') === this.vertical
      );
    el('hint').textContent =
      r.phase === 'reading'
        ? '读图时火势与时间静止。'
        : TOOLS[this.tool].name + ' · ' + TOOLS[this.tool].text;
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
