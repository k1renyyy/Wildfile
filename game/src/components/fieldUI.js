import { sound } from './forestAudio.js';
export { sound };
export const ui = () => document.getElementById('interface');
export const el = (id) => document.getElementById(id);
export const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
export const windName = { N: '↑ 北', S: '↓ 南', E: '→ 东', W: '← 西' };
export const reasons = {
  active: '已主动扑灭最后一格明火。',
  contained: '最后出口已封住，围内余火已烧尽。',
  natural: '余火自然烧尽，未完成围堵。',
  timeout: '救援时限已到，河谷仍有明火。',
};

export function scenePage(scene, html, click) {
  const panel = ui();
  panel.innerHTML = html;
  const handler = (e) => {
    const button = e.target.closest('button');
    if (button) {
      sound.unlock();
      click(button.dataset.action, button);
    }
  };
  panel.addEventListener('click', handler);
  scene.events.once('shutdown', () => {
    panel.removeEventListener('click', handler);
    panel.innerHTML = '';
  });
}
