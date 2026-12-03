// Our icons are registered as `ev-<name>`, and Obsidian puts that id on the icon's <svg> as a class.
// A class of ours with the same name would style every one of those icons too (it happened once:
// the map's pin markers were .ev-map-pin, and the map-pin icon took their position).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHOSPHOR_BOLD } from '../src/core/icons-data';

const STYLES = 'src/styles';
const css = readdirSync(STYLES).filter(f => f.endsWith('.css')).map(f => readFileSync(join(STYLES, f), 'utf8')).join('\n');
const classes = new Set([...css.matchAll(/\.(ev-[a-z0-9]+(?:-[a-z0-9]+)*)(?![A-Za-z0-9_-])/g)].map(m => m[1]));

describe('class names', () => {
	it('no class of ours is named like one of our icons', () => {
		const icons = [...Object.keys(PHOSPHOR_BOLD), 'd20'].map(n => `ev-${n}`);
		expect(icons.filter(i => classes.has(i))).toEqual([]);
	});
});
