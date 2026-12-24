// Opens the built style guide in a headless Chrome, at phone and laptop widths, light and dark: script errors,
// pictures that don't load, empty drawings, sideways scroll.
//
//   node prototypes/style-guide/check.mjs                              (CHROME_BIN overrides where Chrome is)
//   node prototypes/style-guide/check.mjs --shots=/tmp/guide           and a picture of every section
//   node prototypes/style-guide/check.mjs --shots=/tmp/guide encounter  only that section's
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { SURFACES, THEMING } from './content.mjs';

const args = process.argv.slice(2);
const shots = args.find((a) => a.startsWith('--shots='))?.slice(8);
const only = args.filter((a) => !a.startsWith('--'));
const url = args.find((a) => a.startsWith('--url='))?.slice(6) ?? new URL('../style-guide.html', import.meta.url).href;
const ids = ['rules', ...SURFACES.map((s) => s.id), THEMING.id];
const unknown = only.filter((id) => !ids.includes(id));
if (unknown.length) { console.error(`No section called ${unknown.join(', ')}. There's ${ids.join(', ')}.`); process.exit(1); }
if (shots) mkdirSync(shots, { recursive: true });

const problems = [];
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }) });
await Promise.all([['laptop', 1280, 900], ['phone', 390, 844]].map(async ([size, width, height]) => {
	const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
	page.setDefaultTimeout(8000);
	page.on('pageerror', (e) => problems.push(`${size}: ${e.message}`));
	page.on('requestfailed', (r) => problems.push(`${size}: didn't load ${r.url()}`));
	await page.goto(url, { waitUntil: 'load' });
	// A script error leaves the page empty: say so now, with nothing to take pictures of.
	if (!await page.$('#theming')) { problems.push(`${size}: the page didn't finish drawing`); return; }
	for (const theme of ['light', 'dark']) {
		await page.click(`#theme button[data-t="${theme}"]`);
		const found = await page.evaluate((want) => {
			const out = [];
			const sideways = document.documentElement.scrollWidth - document.documentElement.clientWidth;
			if (sideways > 0) out.push(`${sideways}px of sideways scroll`);
			for (const id of want) if (!document.getElementById(id)) out.push(`no ${id} section`);
			for (const el of document.querySelectorAll('.sg-stage, .sg-try .in')) if (el.getBoundingClientRect().height < 40) out.push(`an empty drawing in ${el.closest('section').id}`);
			for (const el of document.querySelectorAll('.sg-fit')) if (el.scrollWidth > el.clientWidth + 1) out.push(`a drawing is cut off in ${el.closest('section').id} (${el.scrollWidth} in ${el.clientWidth}px)`);
			for (const i of document.images) if (!i.naturalWidth) out.push(`a picture that didn't load: ${i.getAttribute('src')}`);
			for (const s of document.querySelectorAll('svg.ev-i')) if (!s.innerHTML.trim()) out.push(`an icon with no drawing: ${s.dataset.icon}`);
			return [...new Set(out)];
		}, ids);
		problems.push(...found.map((p) => `${size}, ${theme}: ${p}`));
		// The bars that stay on screen would land across the pictures.
		if (shots) {
			const hide = await page.addStyleTag({ content: '.top, .sg-nav { visibility: hidden; }' });
			for (const id of only.length ? only : ids) await page.locator(`#${id}`).screenshot({ path: `${shots}/${id}-${size}-${theme}.png` });
			await hide.evaluate((el) => el.remove());
		}
	}
	await page.close();
}));
await browser.close();
console.log(problems.length ? problems.join('\n') : `no problems${shots ? `; pictures in ${shots}` : ''}`);
process.exitCode = problems.length ? 1 : 0;
