const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto(process.argv[2]);
  await p.waitForFunction(() => window.__ready, null, { timeout: 300000 });
  const r = await p.evaluate(process.argv[3]);
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
