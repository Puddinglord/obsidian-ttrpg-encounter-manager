// End-to-end tests: drives a real, isolated Obsidian with the built plugin.
//
//   npm run test:e2e              build, then run every test
//   node e2e/run.mjs hover        run tests whose name contains "hover"
//   KEEP_E2E=1 node e2e/run.mjs   keep the temp vault for inspection
//   E2E_LIST=1 node e2e/run.mjs   list the tests that would run, in order, without starting Obsidian
//
// The tests live in e2e/tests/, one file per area, and run in the order they're imported below, then the
// order they're written in each file. Helpers several files share are in e2e/lib/helpers.mjs.
//
// Screenshots of failures (and a few showcase shots) go to e2e/artifacts/.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { launchObsidian } from './harness.mjs';
import { tests, test } from './lib/suite.mjs';
import { ARTIFACTS } from './lib/helpers.mjs';

// Order matters: a test may rely on the one before it, and parallel runs split the list into contiguous slices.
import './tests/010-rendering.mjs';
import './tests/020-builders.mjs';
import './tests/030-references.mjs';
import './tests/040-compendium.mjs';
import './tests/050-tracker.mjs';
import './tests/060-slash-and-links.mjs';
import './tests/070-encounter-blocks.mjs';
import './tests/080-dice-and-settings.mjs';
import './tests/090-omnisearch.mjs';
import './tests/100-phone-and-npc-card.mjs';
import './tests/110-campaign-panel.mjs';
import './tests/120-dice-3d.mjs';
import './tests/130-sync-and-player-campaign.mjs';
import './tests/140-character-sheet.mjs';
import './tests/150-campaigns.mjs';
import './tests/160-pills.mjs';
import './tests/170-5e-encounters.mjs';
import './tests/180-maps.mjs';
import './tests/190-encounter-builder.mjs';
import './tests/200-5e-slash-and-fights.mjs';
import './tests/210-note-cards.mjs';
import './tests/220-5e-builders.mjs';
import './tests/230-content.mjs';
import './tests/240-import.mjs';
import './tests/250-5e-compendium-and-sheets.mjs';
import './tests/260-entities-nimble.mjs';
import './tests/270-entities-5e.mjs';
import './tests/280-music.mjs';
import './tests/290-creature-rules.mjs';

// A fresh artifacts folder for each run, keeping the visual check's and the timings the parallel runs split by. A slice of a
// parallel run (E2E_SHARD) leaves it alone: parallel.mjs cleans it once, before starting the slices. So does a listing.
const KEPT = (f) => f === 'visual' || f === 'timings.json' || /^shard-\d+\.log$/.test(f);
if (!process.env.E2E_SHARD && !process.env.E2E_LIST && existsSync(ARTIFACTS)) for (const f of readdirSync(ARTIFACTS)) if (!KEPT(f)) rmSync(join(ARTIFACTS, f), { recursive: true, force: true });
mkdirSync(ARTIFACTS, { recursive: true });

const filter = process.argv[2];

test('no console errors during the run', async (o) => {
	const errors = o.consoleErrors.filter(e => !/net::ERR_|favicon/.test(e));
	assert.deepEqual(errors, []);
});

// ---------------------------------------------------------------------------

// E2E_RANGE=10-20 runs tests 10..20 by position, plus any whose name contains the filter: for finding which earlier test upsets a later one.
const range = process.env.E2E_RANGE?.split('-').map(Number);
// A file-chooser wait left pending by a test that failed earlier must not take the whole run down with it.
process.on('unhandledRejection', (e) => console.log(`      (ignored a late rejection: ${String(e?.message ?? e).split('\n')[0]})`));
const selected = range ? tests.filter((t, i) => (i >= range[0] && i <= range[1]) || (filter && t.name.includes(filter))) : tests.filter(t => !filter || t.name.includes(filter));
// E2E_SHARD=2/3 runs the second of three slices, for e2e/parallel.mjs. A slice is a contiguous run of tests in the order
// they're written (so a test that leans on the one before it keeps it), sized by how long each took last time
// (artifacts/timings.json), and every slice ends with the console check.
const CONSOLE_CHECK = 'no console errors during the run';
const TIMINGS = join(ARTIFACTS, 'timings.json');
const shard = process.env.E2E_SHARD?.match(/^(\d+)\/(\d+)$/)?.slice(1).map(Number);
let run = selected;
if (shard) {
	const [k, n] = shard;
	let last = {};
	try { last = JSON.parse(readFileSync(TIMINGS, 'utf8')); } catch { /* first run: equal counts */ }
	const cost = (t) => last[t.name] ?? 5000;
	const rest = selected.filter(t => t.name !== CONSOLE_CHECK);
	const total = rest.reduce((a, t) => a + cost(t), 0) || 1;
	let at = 0;
	run = rest.filter((t) => { const mid = at + cost(t) / 2; at += cost(t); return Math.min(n, Math.floor((mid / total) * n) + 1) === k; });
	run.push(...selected.filter(t => t.name === CONSOLE_CHECK));
}
if (process.env.E2E_LIST) {
	for (const t of run) console.log(t.name);
	process.exit(0);
}
// 3D dice are off for the general run (notices would wait for them to land); one test turns them on.
// Reading view for campaign pages is off for the general run (tests open campaign notes in Source mode on purpose); one test turns it on.
const o = await launchObsidian({ settings: { dice3d: false, readingView: false } });
await o.page.setViewportSize?.({ width: 1400, height: 900 }).catch(() => {});
let failed = 0;
const started = Date.now();
const took = {};
for (const t of run) {
	const t0 = Date.now();
	try {
		await t.fn(o);
		took[t.name] = Date.now() - t0;
		console.log(`  ✓ ${t.name} (${took[t.name]}ms)`);
	} catch (e) {
		failed++;
		const file = join(ARTIFACTS, `FAIL-${t.name.replace(/[^a-z0-9]+/gi, '-')}.png`);
		await o.page.screenshot({ path: file }).catch(() => {});
		if (process.env.E2E_STACK) console.log(e.stack);
		console.log(`  ✗ ${t.name}\n      ${String(e.message).split('\n').join('\n      ')}\n      screenshot: ${file}`);
	}
}
await o.close();
// What each test took, so the next parallel run can split the suite evenly. Shards write their own file; parallel.mjs merges them.
try {
	mkdirSync(ARTIFACTS, { recursive: true });
	if (shard) writeFileSync(join(ARTIFACTS, `timings-${shard[0]}.json`), JSON.stringify(took));
	else { let all = {}; try { all = JSON.parse(readFileSync(TIMINGS, 'utf8')); } catch { /* none yet */ } writeFileSync(TIMINGS, JSON.stringify({ ...all, ...took })); }
} catch { /* timings are a nicety */ }
console.log(`\n${run.length - failed}/${run.length} passed in ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(failed ? 1 : 0);
