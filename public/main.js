import { api, mountPhone, mountTv, mountAdmin } from './app.js';
const root = document.getElementById('app'), view = document.body.dataset.view;
if (view === 'phone') mountPhone(root, api);
if (view === 'admin') mountAdmin(root, api);
if (view === 'tv') {
  mountTv(root, api, location.origin + '/');
  const size = () => { root.style.width = Math.min(innerWidth, innerHeight * 16 / 9) + 'px'; }; size(); addEventListener('resize', size);
  const awake = () => navigator.wakeLock?.request('screen').catch(() => {}); awake(); document.addEventListener('visibilitychange', awake);
  addEventListener('click', () => document.documentElement.requestFullscreen?.().catch(() => {}));
  setTimeout(() => location.reload(), 6 * 3600 * 1000); // keeps TVs fresh when they stay on for weeks
}
