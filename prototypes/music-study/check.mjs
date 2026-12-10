// Every page of the music study in headless Chrome: script errors, empty pages, sideways scroll; a screenshot of
// each into /tmp/music-study/ (or the folder given).
//
//   node prototypes/music-study/check.mjs [outdir]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const errors = [];

const executablePath = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const file = new URL('../music-study.html', import.meta.url).href;
const out = process.argv[2] || '/tmp/music-study';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath, headless: true });
// The reviewer is on a phone: check at 390 (touch, 3x) as well as a laptop.
for (const [vw, vh, mobile] of [[390, 844, true], [1440, 900, false]]) {
const tag = mobile ? 'phone' : 'laptop';
const p = await b.newPage({ viewport: { width: vw, height: vh }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 3 : 1 });
p.on('pageerror', e => errors.push(e.message));
p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(file); await p.waitForTimeout(800);
const pages = await p.evaluate(() => [...document.querySelectorAll('#tabs button')].map(b => b.dataset.p));
for (const theme of ['light', 'dark']) {
	if (theme === 'dark') { await p.click('#theme button[data-t="dark"]'); await p.waitForTimeout(500); }
	for (const id of pages) {
		await p.evaluate((id) => { location.hash = id; }, id);
		await p.waitForTimeout(250);
		const info = await p.evaluate(() => { const s = document.querySelector('section.page.on'); return { text: s ? s.innerText.length : 0, pre: !!s?.querySelector('pre'), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
		if (!info.text || info.pre) errors.push(`${tag} ${id} (${theme}): ${info.pre ? 'threw' : 'empty'}`);
		if (info.sideways > 0) errors.push(`${tag} ${id} (${theme}): ${info.sideways}px sideways scroll`);
		const empty = await p.evaluate(() => [...document.querySelectorAll('section.page.on svg.ev-i')].filter(s => !s.innerHTML.trim()).map(s => s.dataset.icon));
		if (empty.length) errors.push(`${tag} ${id}: icons with no drawing: ${[...new Set(empty)].join(', ')}`);
		if (theme === 'light' || id === 'panel') await p.screenshot({ path: `${out}/${tag}-${id}-${theme}.png`, fullPage: true });
	}
}
await p.close();
}
await b.close();
console.log(errors.length ? errors.join('\n') : 'no errors');
process.exit(errors.length ? 1 : 0);
