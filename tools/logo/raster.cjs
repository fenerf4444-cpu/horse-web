/**
 * Renders the icons for the site, the app and the store, and the wide pictures with the logo.
 * `node tools/logo/raster.cjs [background.jpg] [store folder]`
 * The pictures come from `artwork.py`, which prepares the owner's icon.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../..');
const brand = path.join(root, 'public/brand');
const res = path.join(root, 'android/app/src/main/res');
const uri = (f, type) => `data:${type};base64,${fs.readFileSync(f).toString('base64')}`;
const art = uri(path.join(__dirname, 'icon.jpg'), 'image/jpeg');
const wideArt = uri(path.join(__dirname, 'icon-wide.jpg'), 'image/jpeg');
const logo = uri(path.join(brand, 'horsefun.webp'), 'image/webp');

const scene = (size, { picture = art, zoom = 1, radius = 0 }) =>
  `<div style="width:${size}px;height:${size}px;border-radius:${radius * size}px;background:url(${picture}) center/${zoom * 100}%"></div>`;
const icon = {};
/** Android cuts its own shape and may crop everything outside the middle two thirds. */
const adaptive = { picture: wideArt };
/** Browsers promise a little more, the middle four fifths. */
const maskable = { picture: wideArt, zoom: 1.19 };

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
  await shot(scene(512, maskable), 512, 512, path.join(brand, 'icon-maskable-512.png'));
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
