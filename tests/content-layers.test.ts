// Content packs per campaign (core/content/layers.ts): a note sees its own
// campaign's packs, a note outside any campaign the active one's; campaigns
// using the same packs share one layer; a reset reads the packs again.
import { describe, expect, it } from 'vitest';
import { ContentLayers, LayerSource } from '../src/core/content/layers';
import type { LoadedPack } from '../src/core/content/packs';

const pack = (name: string): LoadedPack => ({ path: `Content/${name}.json`, name, system: 'dnd5e', entries: [{ kind: 'spell', name: `${name} spell`, value: {} }], rejected: [], warnings: [] });
const A = pack('A');
const B = pack('B');

/** Three campaigns: North uses A, South uses B, West uses A too; Empty uses none. */
function world(active = 'North') {
	const uses: Record<string, LoadedPack[]> = { North: [A], South: [B], West: [A], Empty: [] };
	const state = { active, reads: 0, uses };
	const source: LayerSource = {
		campaign: (path) => {
			const folder = path && /^(North|South|West|Empty)\//.exec(path)?.[1];
			const at = folder || state.active;
			return { folder: at, home: `${at}/${at}.md` };
		},
		packs: (home) => { state.reads++; return state.uses[(home ?? `${state.active}/`).split('/')[0]]; },
	};
	const made: string[][] = [];
	const layers = new ContentLayers(source, (packs) => { made.push(packs.map(p => p.name)); return { names: packs.flatMap(p => p.entries.map(e => e.name)) }; });
	return { layers, state, made };
}

describe('content layers per campaign', () => {
	it('gives each note its own campaign\'s packs, whichever campaign is active', () => {
		const { layers } = world('North');
		expect(layers.for('North/Notes/Fight.md')?.names).toEqual(['A spell']);
		expect(layers.for('South/Notes/Fight.md')?.names).toEqual(['B spell']);
	});

	it('gives a campaign with no packs nothing', () => {
		const { layers, made } = world();
		expect(layers.for('Empty/Notes/Fight.md')).toBeNull();
		expect(made).toEqual([]);
	});

	it('gives a note outside any campaign, or no note, the active campaign\'s', () => {
		const { layers, state } = world('South');
		expect(layers.for('Loose note.md')?.names).toEqual(['B spell']);
		expect(layers.for()?.names).toEqual(['B spell']);
		state.active = 'North';
		expect(layers.for()?.names).toEqual(['A spell']);
	});

	it('shares one layer between campaigns using the same packs, and reads each campaign once', () => {
		const { layers, made, state } = world();
		const north = layers.for('North/a.md');
		expect(layers.for('West/b.md')).toBe(north);
		expect(layers.for('North/c.md')).toBe(north);
		expect(made).toEqual([['A']]);
		expect(state.reads).toBe(2);
	});

	it('reads the packs again after a reset', () => {
		const { layers, state } = world();
		const before = layers.for('North/a.md');
		state.uses.North = [A, B];
		expect(layers.for('North/a.md')).toBe(before);
		layers.reset();
		const after = layers.for('North/a.md');
		expect(after).not.toBe(before);
		expect(after?.names).toEqual(['A spell', 'B spell']);
	});
});
