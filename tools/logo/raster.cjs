/** Renders the PNG icons and the share picture. `node tools/logo/raster.cjs [background.jpg]` */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const brand = path.join(__dirname, '../../public/brand');
const uri = (f, type) => `data:${type};base64,${fs.readFileSync(f).toString('base64')}`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const shot = async (html, w, h, out, opts = {}) => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<body style="margin:0;background:transparent">${html}`);
    await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(brand, out), omitBackground: true, ...opts });
  };
  for (const [src, size, out] of [['icon', 192, 'icon-192.png'], ['icon', 512, 'icon-512.png'], ['icon-maskable', 180, 'icon-180.png'], ['icon-maskable', 512, 'icon-maskable-512.png']])
    await shot(`<img width=${size} height=${size} style="display:block" src="${uri(path.join(brand, src + '.svg'), 'image/svg+xml')}">`, size, size, out);
  if (process.argv[2])
    await shot(
      `<div style="width:1200px;height:630px;background:linear-gradient(90deg,#0b1b2de8 20%,#0b1b2d30 65%),url(${uri(process.argv[2], 'image/jpeg')}) center/cover;display:flex;align-items:center"><img style="width:560px;margin-left:56px" src="${uri(path.join(brand, 'horsetjk.svg'), 'image/svg+xml')}"></div>`,
      1200, 630, 'og.jpg', { type: 'jpeg', quality: 84, omitBackground: false });
  await b.close();
})();
