const sharp = require('sharp');
(async () => {
  const src = process.argv[2], out = process.argv[3];
  const { data, info } = await sharp(src).extract({ left: 0, top: 0, width: 470, height: 1024 }).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, C = info.channels;
  const o = Buffer.alloc(W * H * 4);
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < W * H; i++) {
    const r = data[i * C], g = data[i * C + 1], b = data[i * C + 2];
    const l = (r * 0.3 + g * 0.6 + b * 0.1) / 255;
    const a = Math.max(0, Math.min(1, (l - 0.07) / 0.06));
    o[i * 4] = r; o[i * 4 + 1] = g; o[i * 4 + 2] = b; o[i * 4 + 3] = a * 255;
    if (a > 0.9) { sr += r; sg += g; sb += b; n++; }
  }
  sr /= n; sg /= n; sb /= n;
  for (let i = 0; i < W * H; i++) if (o[i * 4 + 3] < 128) { o[i * 4] = sr; o[i * 4 + 1] = sg; o[i * 4 + 2] = sb; }
  await sharp(o, { raw: { width: W, height: H, channels: 4 } }).resize(256, 512).png().toFile(out);
  console.log('avg', sr | 0, sg | 0, sb | 0);
})();
