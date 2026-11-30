const { chromium } = require('playwright');
(async () => {
  const [url, out, wait] = [process.argv[2], process.argv[3], +(process.argv[4] || 4000)];
  const b = await chromium.launch({ args: ['--js-flags=--max-old-space-size=6000', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +(process.env.VW||960), height: +(process.env.VH||540) } });
  const errs = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.text().startsWith('sun') || m.text().startsWith('houses') || m.text().startsWith('dbg')) errs.push(m.type() + ': ' + m.text()); });
  await p.goto(url);
  try { await p.waitForFunction(() => window.__ready, null, { timeout: 180000 }); } catch (e) { errs.push('timeout ready'); }
  await p.waitForTimeout(wait);
  try { await p.waitForFunction(() => window.__shot || !location.search.includes('still'), null, { timeout: 240000 }); } catch (e) { errs.push('timeout shot'); }
  await p.screenshot({ path: out, timeout: 120000 });
  console.log(errs.join('\n'));
  await b.close();
})();
