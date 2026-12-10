import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
const root = new URL('..', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
export async function serve(port = 8123) {
  const s = createServer(async (q, r) => { try { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const b = await readFile(join(root, p)); r.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
  await new Promise((ok) => s.listen(port, ok)); return s;
}
export const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (process.argv[1].endsWith('shot.mjs')) {
  const server = await serve(), browser = await launch();
  for (const [name, w, h, hash] of [['desk', 1440, 900, ''], ['mob', 390, 844, '']]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-12-10T16:00:00Z'));
    const t = Date.now();
    await page.goto(`http://localhost:8123/?record=1${hash}`);
    await page.waitForFunction(() => window.ebb, null, { timeout: 60000 });
    await page.evaluate(() => { for (let i = 0; i < 3; i++) window.ebb.frame(2, 1); });
    await page.screenshot({ path: `/tmp/${name}.png` });
    console.log(name, Date.now() - t, 'ms', errors.slice(0, 6), await page.evaluate(() => [window.ebb.reef.counts(), window.ebb.state.minute, document.querySelector('#verdict').textContent]));
    await page.close();
  }
  await browser.close(); server.close();
}
