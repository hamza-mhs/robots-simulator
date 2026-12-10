// Renders the Learn page's goal images from our own 3D models (route #/render/<goal>) into src/assets/goals.
// Usage: start the dev server on :5199, then `node scripts/render-goals.cjs`. Needs Playwright + Chromium.
const { chromium } = require('playwright');
const GOALS = ['robots', 'circuits', 'logic', 'components', 'mcu', 'machines'];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.on('pageerror', e => console.log('pageerror', e.message));
  for (const g of GOALS) {
    await p.goto('http://localhost:5199/#/render/' + g);
    await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
    await p.waitForTimeout(300);
    await p.screenshot({ path: `src/assets/goals/${g}.jpg`, type: 'jpeg', quality: 84 });
    console.log('rendered', g);
    await p.evaluate(() => { document.title = ''; });
  }
  await b.close();
})();
