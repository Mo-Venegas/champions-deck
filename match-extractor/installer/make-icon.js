// icon.svg -> icon.ico (PNG images at the usual Windows sizes). Run once when the logo changes:
// node make-icon.js   (needs Edge and playwright-core: tools/node_modules at the repo root, or PLAYWRIGHT=<path>)
const fs = require('fs'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || require('path').join(__dirname, '..', '..', 'tools', 'node_modules', 'playwright-core'));
(async () => {
  const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');
  const b = await chromium.launch({ channel: 'msedge' }); const p = await b.newPage();
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256], pngs = [];
  for (const s of sizes) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${s}" height="${s}" `)}</body></html>`);
    pngs.push(await p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: s, height: s } }));
  }
  await b.close();
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let off = head.length;
  sizes.forEach((s, i) => { const e = 6 + 16 * i; head.writeUInt8(s >= 256 ? 0 : s, e); head.writeUInt8(s >= 256 ? 0 : s, e + 1); head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(off, e + 12); off += pngs[i].length; });
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([head, ...pngs]));
  console.log('icon.ico', sizes.join(','), off, 'bytes');
})();
