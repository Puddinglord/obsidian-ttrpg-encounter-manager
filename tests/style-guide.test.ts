import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RULES, SURFACES, THEMING } from '../prototypes/style-guide/content.mjs';
import { buildGuide } from '../prototypes/style-guide/build.mjs';

const root = join(__dirname, '..');
const read = (f: string) => readFileSync(join(root, f), 'utf8');
const built = buildGuide();
const REBUILD = 'out of date: run `node prototypes/style-guide/build.mjs` and commit what it writes';

describe('the style guide', () => {
	it('is built from the content and the studies as they are now', () => {
		// toBe on a megabyte of HTML prints all of it, so compare first.
		expect(read('prototypes/style-guide.html') === built.html, `prototypes/style-guide.html is ${REBUILD}`).toBe(true);
		expect(read('prototypes/style-guide/GUIDE.md') === built.md, `prototypes/style-guide/GUIDE.md is ${REBUILD}`).toBe(true);
	});

	it('points at code that exists', () => {
		const paths = [...SURFACES.flatMap((s) => [...s.reuse.map(([p]) => p), ...s.look]), ...THEMING.steps.map(([p]) => p)];
		expect(paths.filter((p) => !existsSync(join(root, p)))).toEqual([]);
	});

	it('names visual checks that exist', () => {
		const names = [...read('e2e/visual-surfaces.mjs').matchAll(/name: ['`]([^'`]+)/g)].map((m) => m[1]);
		const missing = SURFACES.flatMap((s) => s.visual.split(',')).filter((v) => !names.some((n) => n.includes(v)));
		expect(missing).toEqual([]);
	});

	it('has a drawing for every rule and surface', () => {
		const js = read('prototypes/style-guide/src/guide.js');
		const drawn = (table: string) => new RegExp(`const ${table} = \\{([\\s\\S]*?)\\n\\};`).exec(js)?.[1] ?? '';
		for (const r of RULES) expect(drawn('DRAW_RULE')).toMatch(new RegExp(`^\\t${r.id}:`, 'm'));
		for (const s of SURFACES) expect(drawn('DRAW_SURFACE')).toMatch(new RegExp(`^\\t${s.id}:`, 'm'));
	});

	it('has only our own pictures', () => {
		expect(built.html).not.toMatch(/data:image\/(jpe?g|png|webp)/);
		expect(built.html).not.toMatch(/src="refs\//);
		expect(built.html).not.toContain('sbed/shield');
		expect(built.images.length).toBeGreaterThan(0);
		expect(built.images.filter((i) => !existsSync(join(root, 'prototypes', i)))).toEqual([]);
	});
});
