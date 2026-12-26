/**
 * Renders the icons for the site, the app and the store, and the wide pictures with the logo.
 * `node tools/logo/raster.cjs [background.jpg] [store folder]`
 * runner.webp is a cut-out of the game's own horse and jockey (tools/qa/rig.html, `cut: true`).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../..');
const brand = path.join(root, 'public/brand');
const res = path.join(root, 'android/app/src/main/res');
const uri = (f, type) => `data:${type};base64,${fs.readFileSync(f).toString('base64')}`;
const runner = uri(path.join(__dirname, 'runner.webp'), 'image/webp');
const logo = uri(path.join(brand, 'horsefun.svg'), 'image/svg+xml');

/** Rays behind the runner. `zoom` sizes the runner, x and y move it, all in shares of the icon. */
const scene = (size, { zoom, x, y, radius = 0 }) => {
  const edge = size * 0.011;
  const rim = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].map(([a, b]) => `drop-shadow(${a * edge * 0.5}px ${b * edge * 0.5}px 0 #fff)`).join(' ');
  return `<div style="position:relative;overflow:hidden;width:${size}px;height:${size}px;border-radius:${radius * size}px;background:radial-gradient(circle at 62% 42%,#ffffff70,#ffffff00 58%),repeating-conic-gradient(from 4deg at 62% 46%,#1c9bf0 0 11.25deg,#0f7fd6 11.25deg 22.5deg)">
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,#0b1b2d00 55%,#0a2f66b0)"></div>
    <img src="${runner}" style="position:absolute;width:${zoom * size}px;left:${x * size}px;top:${y * size}px;filter:${rim} drop-shadow(0 ${size * 0.015}px ${size * 0.02}px #06224a80)"></div>`;
};
const icon = { zoom: 1.8, x: -0.33, y: -0.4 };
/** Android cuts its own shape and may crop everything outside the middle two thirds. */
const adaptive = { zoom: 1.28, x: -0.1, y: -0.14 };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const shot = async (html, w, h, out, opts = {}) => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<body style="margin:0;background:transparent">${html}`);
    await p.waitForTimeout(200);
    await p.screenshot({ path: out, omitBackground: true, ...opts });
  };
  await shot(scene(192, { ...icon, radius: 0.22 }), 192, 192, path.join(brand, 'icon-192.png'));
  await shot(scene(512, { ...icon, radius: 0.22 }), 512, 512, path.join(brand, 'icon-512.png'));
  await shot(scene(180, icon), 180, 180, path.join(brand, 'icon-180.png'));
  await shot(scene(512, adaptive), 512, 512, path.join(brand, 'icon-maskable-512.png'));
  for (const [name, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const dir = path.join(res, `mipmap-${name}`);
    await shot(scene(48 * k, { ...icon, radius: 0.22 }), 48 * k, 48 * k, path.join(dir, 'ic_launcher.png'));
    await shot(scene(48 * k, { ...icon, radius: 0.5 }), 48 * k, 48 * k, path.join(dir, 'ic_launcher_round.png'));
    await shot(scene(108 * k, adaptive), 108 * k, 108 * k, path.join(dir, 'ic_launcher_foreground.png'));
  }
  const [, , background, store] = process.argv;
  const wide = (w, h, logoWidth) =>
    `<div style="width:${w}px;height:${h}px;background:linear-gradient(90deg,#0b1b2dd0,#0b1b2d00 62%),url(${uri(background, 'image/jpeg')}) center/cover;display:flex;align-items:center"><img style="width:${logoWidth}px;margin-left:${w * 0.045}px" src="${logo}"></div>`;
  if (background) await shot(wide(1200, 630, 560), 1200, 630, path.join(brand, 'og.jpg'), { type: 'jpeg', quality: 86, omitBackground: false });
  if (store) {
    await shot(scene(512, icon), 512, 512, path.join(store, 'simge-512.png'));
    await shot(wide(1024, 500, 460), 1024, 500, path.join(store, 'one-cikan-1024x500.jpg'), { type: 'jpeg', quality: 92, omitBackground: false });
  }
  await b.close();
})();
