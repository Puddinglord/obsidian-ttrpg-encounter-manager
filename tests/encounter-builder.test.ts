import { drawMakes, makes } from '../src/core/encounter-builder/makes';
import { describe, expect, it } from 'vitest';
import { addFoe, applyChanges, balanceCounts, describeChange, foeCount, labelAt, noteLines, setCount, withLabel } from '../src/core/encounter-builder/model';
import { EncounterDef, encounterBlockSource, parseEncounterBlock } from '../src/core/encounter-def';
import { BALANCE_TARGETS, difficulty, DIFFICULTY_BANDS, levelsPhrase } from '../src/systems/nimble/rules';
import { kin5e, warnings5e } from '../src/systems/dnd5e/encounter-guide';
import { rateEncounter5e } from '../src/systems/dnd5e/rules';
import type { Dnd5eEntry, Dnd5eMonster } from '../src/systems/dnd5e/types';

const def = (monsters: EncounterDef['monsters'] = []): EncounterDef => ({ name: 'Test', party: false, monsters });

describe('the monsters in a fight', () => {
	it('adds to a monster\'s own line, whatever the case', () => {
		const d = def();
		addFoe(d, { name: 'Goblin' });
		addFoe(d, { name: 'goblin' }, 2);
		addFoe(d, { name: 'Wren', written: '[[Wren]]' });
		expect(d.monsters).toEqual([{ name: 'Goblin', count: 3 }, { name: 'Wren', count: 1, written: '[[Wren]]' }]);
		expect(foeCount(d)).toBe(4);
	});
	it('takes a line out at none, and keeps counts sane', () => {
		const d = def([{ name: 'Goblin', count: 2 }, { name: 'Wolf', count: 1 }]);
		setCount(d, d.monsters[0], 500);
		expect(d.monsters[0].count).toBe(99);
		setCount(d, d.monsters[1], 0);
		expect(d.monsters.map(m => m.name)).toEqual(['Goblin']);
	});
	it('keeps a strength and how a name was written when a suggestion changes the count', () => {
		const d = def([{ name: 'Wolf', count: 2, shift: 1, written: '`nimble:Wolf`' }]);
		applyChanges(d, [{ name: 'Wolf', from: 2, to: 4 }, { name: 'Bat', from: 0, to: 3 }]);
		expect(d.monsters).toEqual([{ name: 'Wolf', count: 4, shift: 1, written: '`nimble:Wolf`' }, { name: 'Bat', count: 3 }]);
		applyChanges(d, [{ name: 'Wolf', from: 4, to: 0 }]);
		expect(d.monsters.map(m => m.name)).toEqual(['Bat']);
	});
});

describe('balancing', () => {
	const rate = (counts: number[]) => ({ label: counts[0] + 2 * counts[1] >= 8 ? 'Hard' : 'Easy', share: (counts[0] + 2 * counts[1]) / 8 });
	const items = [{ name: 'Goblin', count: 2, span: 6 }, { name: 'Ogre', count: 1, span: 3 }];
	it('finds the smallest edits that land on the target', () => {
		const ideas = balanceCounts(items, 'Hard', 1, rate, r => r);
		expect(ideas.length).toBeGreaterThan(0);
		expect(ideas.every(i => i.rating.label === 'Hard')).toBe(true);
		// Two ogres is one change of two; four goblins is one change of four.
		expect(ideas[0].changes).toEqual([{ name: 'Ogre', from: 1, to: 3 }]);
	});
	it('says nothing when the fight is there already, and never empties it', () => {
		expect(balanceCounts(items, 'Easy', 0.5, rate, r => r)).toEqual([]);
		const down = balanceCounts([{ name: 'Goblin', count: 8, span: 8 }], 'Easy', 0, c => ({ label: c[0] >= 8 ? 'Hard' : 'Easy', share: c[0] / 8 }), r => r);
		expect(down.every(i => i.changes.every(c => c.to > 0))).toBe(true);
	});
	it('leaves a monster with no span alone', () => {
		const ideas = balanceCounts([{ name: 'Dragon', count: 1, span: 0 }, { name: 'Kobold', count: 0, span: 6 }], 'Hard', 1, c => ({ label: c[0] * 4 + c[1] >= 8 ? 'Hard' : 'Easy', share: (c[0] * 4 + c[1]) / 8 }), r => r);
		expect(ideas[0].changes).toEqual([{ name: 'Kobold', from: 0, to: 4 }]);
	});
	it('says what it changes', () => {
		expect(describeChange({ name: 'Wolf', from: 0, to: 2 })).toBe('Add 2 Wolves');
		expect(describeChange({ name: 'Goblin', from: 3, to: 1 })).toBe('Remove 2 Goblins');
		expect(describeChange({ name: 'Goblin', from: 1, to: 0 })).toBe('Remove the Goblin');
	});
});

describe('notes', () => {
	it('adds a label on its own line, ready to write after', () => {
		const a = withLabel('', 'Terrain');
		expect(a).toEqual({ text: '**Terrain:** ', at: 13 });
		const b = withLabel('They wait.\n', 'Tactics');
		expect(b.text).toBe('They wait.\n**Tactics:** ');
	});
	it('finds a label that\'s there instead of doubling it', () => {
		const notes = '**Terrain:** reeds\n**Tactics:** circle';
		expect(labelAt(notes, 'Tactics')).toBeGreaterThan(0);
		expect(withLabel(notes, 'Terrain')).toEqual({ text: notes, at: '**Terrain:** reeds'.length });
		expect(labelAt(notes, 'Treasure')).toBe(-1);
	});
	it('reads lines and bullets for the block', () => {
		expect(noteLines('One\n\n- a\n* b\nTwo')).toEqual([{ text: 'One', bullet: false }, { text: 'a', bullet: true }, { text: 'b', bullet: true }, { text: 'Two', bullet: false }]);
	});
	it('come back the same from a block, labels and bullets and all', () => {
		const notes = '**Terrain:** reeds\n- deep water\n- a footbridge\n**Goal:** hold the bridge: two rounds\nmonsters: none flee';
		const d = { ...def([{ name: 'Goblin', count: 2 }]), notes };
		const back = parseEncounterBlock(encounterBlockSource(d));
		expect(back.notes).toBe(notes);
		expect(back.monsters).toEqual(d.monsters);
	});
});

describe('Nimble in the builder', () => {
	it('draws the bands difficulty() rates by', () => {
		for (const b of DIFFICULTY_BANDS) expect(difficulty(b.from * 100, 100).label).toBe(b.label);
		for (const [label, share] of Object.entries(BALANCE_TARGETS)) expect(difficulty(share * 100, 100).label).toBe(label);
	});
	it('says levels', () => {
		expect(levelsPhrase(1)).toBe('1 level');
		expect(levelsPhrase(4.5)).toBe('4.5 levels');
	});
});

describe('5e in the builder', () => {
	const m = (name: string, cr: string): Dnd5eMonster => ({ name, cr, ac: 12, hp: 10, abilities: [10, 10, 10, 10, 10, 10] });
	const e = (name: string, cr: string): Dnd5eEntry => ({ name, filePath: '', monster: m(name, cr) });
	it('offers kin no stronger than the strongest there', () => {
		const all = [e('Goblin Boss', '1'), e('Goblin Minion', '1/8'), e('Goblin Warrior', '1/4'), e('Goblin King', '8'), e('Wolf', '1/4')];
		expect(kin5e(all, [m('Goblin Boss', '1')]).map(x => x.name)).toEqual(['Goblin Warrior', 'Goblin Minion']);
		expect(kin5e(all, [])).toEqual([]);
	});
	it('warns of a monster above the party, too many, and well past the top', () => {
		const levels = [2, 2, 2, 2];
		const g = [{ monster: m('Ogre Chief', '5'), count: 1 }];
		expect(warnings5e(g, levels, rateEncounter5e(g, levels, '2024')).join(' ')).toMatch(/Ogre Chief is CR 5/);
		const many = [{ monster: m('Rat', '0'), count: 9 }];
		expect(warnings5e(many, levels, rateEncounter5e(many, levels, '2024')).join(' ')).toMatch(/9 monsters for 4 heroes/);
		const past = [{ monster: m('Giant', '2'), count: 8 }];
		expect(warnings5e(past, levels, rateEncounter5e(past, levels, '2014')).join(' ')).toMatch(/Well past Deadly/);
	});
});

describe('what adding a monster makes of the encounter', () => {
	const rating = (label: string) => ({ label, share: 0.5, bands: [], max: 1, total: '6.0 of 8 levels', warnings: [] });
	it('says what it becomes, or that it stays, and what was added', () => {
		expect(makes(rating('Very Deadly'), 'Hard', '1 × Bear')).toEqual({ text: 'Makes it Very Deadly', cls: 'diff-very-deadly', title: 'The encounter with 1 × Bear added: 6.0 of 8 levels' });
		expect(makes(rating('Medium'), 'Medium', '1 × Bear').text).toBe('Stays Medium');
		expect(makes(rating('Easy'), undefined, '3 × Bear').text).toBe('Makes it Easy');
	});
	it('draws again in place, and shows nothing when it isn\'t rated', () => {
		const el = document.body.createSpan();
		drawMakes(el, makes(rating('Hard'), 'Medium', '1 × Bear'));
		drawMakes(el, makes(rating('Hard'), 'Hard', '1 × Bear'));
		expect([el.textContent, el.className]).toEqual(['Stays Hard', 'ev-rate xb-makes diff-hard']);
		drawMakes(el, undefined);
		expect([el.childElementCount, el.className]).toEqual([0, 'ev-rate xb-makes']);
	});
});
