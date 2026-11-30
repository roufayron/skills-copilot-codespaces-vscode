const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: +(process.env.VW||960), height: +(process.env.VH||540) }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto(process.argv[2]);
  await p.waitForFunction(() => window.__ready, null, { timeout: 300000 });
  await p.waitForTimeout(1500);
  await p.evaluate(process.argv[3]);
  await p.waitForTimeout(+(process.argv[5] || 2500));
  await p.screenshot({ path: process.argv[4], timeout: 120000 });
  await b.close();
})();
