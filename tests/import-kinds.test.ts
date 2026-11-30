import { describe, expect, it } from 'vitest';
import { checkBundle, emptyBundle } from '../src/core/import/bundle';
import { BLOCKS_5E, KINDS_5E } from '../src/systems/dnd5e/content';
import { parseSpell5e, parseItem5e } from '../src/systems/dnd5e/homebrew';
import { writeEntry5e } from '../src/systems/dnd5e/import-write';
import { toolsSpell } from '../src/systems/dnd5e/import-5etools';
import { KINDS_NIMBLE, NIMBLE_BLOCKS } from '../src/systems/nimble/content';
import { writeEntryNimble } from '../src/systems/nimble/import-write';

type Field = { type: string; required?: boolean; enum?: readonly string[]; min?: number; fields?: Record<string, Field>; of?: Record<string, Field> };
/** Only the fields a thing must have. */
const leastOf = (fields: Record<string, Field>): Record<string, unknown> => Object.fromEntries(Object.entries(fields).filter(([, x]) => x.required).map(([k, x]) => [k, least(x)]));
/** The least a field takes. */
function least(f: Field): unknown {
	if (f.enum?.length) return f.enum[0];
	switch (f.type) {
		case 'number': return f.min ?? 1;
		case 'boolean': return true;
		case 'strings': return ['a'];
		case 'object': return leastOf(f.fields ?? {});
		case 'list': return [leastOf(f.of ?? {})];
		case 'map': return { a: 'b' };
		default: return 'A';
	}
}

/** What a kind needs that its fields alone don't say (its `check`). */
const MORE: Record<string, Record<string, unknown>> = { 'nimble:monster': { hp: 5 }, 'nimble:class': { keyStats: ['STR'] }, 'dnd5e:monster': { ac: 10, hp: 5, abilities: [10, 10, 10, 10, 10, 10], cr: '1' } };

describe.each([['dnd5e', KINDS_5E, writeEntry5e, BLOCKS_5E], ['nimble', KINDS_NIMBLE, writeEntryNimble, NIMBLE_BLOCKS]] as const)('%s: every kind with only what it needs', (id, kinds, write, blocks) => {
	const games = { resolve: (g: string) => (g === id ? { id, kinds: kinds as never } : undefined) };
	it.each((kinds as readonly { kind: string; fields: Record<string, Field> }[]).map(k => [k.kind, k] as const))('%s', (kind, spec) => {
		const entry = { ...leastOf(spec.fields), ...MORE[`${id}:${kind}`] };
		const r = checkBundle(emptyBundle({ system: id, content: [{ ...entry, kind, name: 'Least' }] }), games).records[0];
		expect(r.errors).toEqual([]);
		const w = write(kind, r.value!);
		// Written by the game, or as core's own content block: nothing the check takes has nowhere to go.
		if (w) expect(w.body).toContain('Least');
		else expect(blocks.kinds).toContain(kind);
	});
});

describe('5etools spells', () => {
	const spell = { name: 'Frost Lance', source: 'HB', level: 1, school: 'V', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 60 } }, components: { v: true }, duration: [{ type: 'instant' }], entries: ['A lance of ice.'] };
	it('are written and read back, with and without classes', () => {
		for (const s of [spell, { ...spell, classes: { fromClassList: [{ name: 'Wizard', source: 'PHB' }] } }]) {
			const { kind, importedFrom: _f, ...value } = toolsSpell(s, 'HB')!;
			const back = parseSpell5e(writeEntry5e(kind, value)!.body)!;
			expect([back.name, back.level, back.school, back.desc]).toEqual(['Frost Lance', 1, 'Evocation', 'A lance of ice.']);
			expect(back.classes ?? []).toEqual('classes' in s ? ['Wizard'] : []);
		}
	});
	it('items read back too', () => {
		expect(parseItem5e(writeEntry5e('item', { name: 'Lantern', rarity: 'Rare', type: 'Wondrous item', desc: 'It glows.' })!.body)?.name).toBe('Lantern');
	});
});
