import { describe, expect, it } from 'vitest';
import BESTIARY from '../src/systems/nimble/data/bestiary.json';
import { BestiaryEntry, fromBestiary } from '../src/systems/nimble/bestiary';
import { encounterBlockSource, parseEncounterBlock, parseMonsterLine } from '../src/core/encounter-def';
import { parseStatblock, toStatblockSource } from '../src/systems/nimble/parser';
import { monsterRole } from '../src/systems/nimble/rules';

import V01 from '../scripts/bestiary/raw/v01-names.json';

const raw = BESTIARY as unknown as BestiaryEntry[];
const BEFORE = V01 as { id: string; name: string }[];

describe('bundled bestiary data', () => {
	it('has hundreds of monsters with unique ids and names', () => {
		expect(raw.length).toBeGreaterThan(500);
		expect(new Set(raw.map(e => e.id)).size).toBe(raw.length);
		expect(new Set(raw.map(e => e.name.toLowerCase())).size).toBe(raw.length);
	});

	it('converts every entry into a usable monster', () => {
		for (const e of raw) {
			const m = fromBestiary(e);
			expect(m.name, e.id).toBeTruthy();
			expect(['none', 'medium', 'heavy']).toContain(m.armor);
			expect(m.source, e.id).toMatch(e.book === 'Supplement' ? /^\S/ : /^(Monsters & More|GM Guide)/);
			expect((m.attacks?.length ?? 0) + (m.abilities?.length ?? 0), e.id).toBeGreaterThan(0);
		}
	});

	it('keeps every id it shipped with before Monsters & More v0.2', () => {
		const ids = new Set(raw.map(e => e.id));
		// The two v0.1 printings v0.2 cut (their GM Guide printings carry on under their own ids), and the
		// Noble, folded into Commoner/Noble (which answers to the name).
		const gone = new Set(['krogg-goblin-king', 'alaric-draegoth-the-crimson-count', 'noble']);
		const lost = BEFORE.filter(o => !ids.has(o.id) && !gone.has(o.id)).map(o => o.name);
		expect(lost).toEqual([]);
	});

	it('answers to the names it shipped under before, through aliases', () => {
		const names = new Set(raw.map(e => e.name.toLowerCase()));
		const reachable = new Set([...names, ...raw.flatMap(e => (e.aliases ?? []).map(a => a.toLowerCase()))]);
		expect(BEFORE.filter(o => !reachable.has(o.name.toLowerCase())).map(o => o.name)).toEqual([]);
		for (const e of raw) for (const a of e.aliases ?? []) expect(names.has(a.toLowerCase()), a).toBe(false);
		expect(raw.find(e => e.aliases?.includes('Hallway Mimic'))?.name).toBe('Hallway Pit Mimic');
	});

	it('carries Monsters & More v0.2 Defense, tactic and leap', () => {
		const chieftain = fromBestiary(raw.find(e => e.name === 'Bugbear Chieftain')!);
		expect(chieftain.defense).toBe(10);
		expect(chieftain.armor).toBe('medium');
		expect(chieftain.tactic).toBe('Cunning');
		expect(raw.filter(e => e.defense === 5).length).toBeGreaterThan(0);
		expect(fromBestiary(raw.find(e => e.leap)!).movement).toMatch(/leap \d+/);
		for (const e of raw) if (e.defense) expect(e.book, e.id).toBe('M&M');
	});

	it('keeps legendary and minion roles', () => {
		const roles = raw.map(e => monsterRole(fromBestiary(e)));
		expect(roles.filter(r => r === 'legendary').length).toBeGreaterThan(30);
		expect(roles.filter(r => r === 'minion').length).toBeGreaterThan(10);
	});

	it('survives a copy to the vault and back', () => {
		const krogg = raw.find(e => e.name === 'Krogg, Goblin King')!;
		const m = fromBestiary(krogg);
		const again = parseStatblock(toStatblockSource(m))!;
		expect(again.name).toBe(m.name);
		expect(again.role).toBe('legendary');
		expect(again.hp).toBe(m.hp);
		expect(again.attacks).toEqual(m.attacks);
		expect(again.lastStand).toBe(m.lastStand);
	});
});

describe('nimble-encounter blocks', () => {
	it.each([
		['- 2 Goblin', { name: 'Goblin', count: 2 }],
		['- 3x Goblin Minion', { name: 'Goblin Minion', count: 3 }],
		['- 4 × Kobold', { name: 'Kobold', count: 4 }],
		['- Ogre x2', { name: 'Ogre', count: 2 }],
		['- [[Klarg|the boss]]', { name: 'Klarg', count: 1, written: '[[Klarg|the boss]]' }],
		['- `nimble:Krogg, Goblin King`', { name: 'Krogg, Goblin King', count: 1, written: '`nimble:Krogg, Goblin King`' }],
	])('%s', (line, out) => expect(parseMonsterLine(line)).toEqual(out));

	it('parses and writes a block', () => {
		const def = parseEncounterBlock('name: Ambush\nparty: yes\nmonsters:\n- 2 Goblin\n- 1 Goblin\n- 4 Goblin Minion\nnotes: In the reeds.');
		expect(def).toEqual({ name: 'Ambush', party: true, monsters: [{ name: 'Goblin', count: 3 }, { name: 'Goblin Minion', count: 4 }], notes: 'In the reeds.' });
		expect(parseEncounterBlock(encounterBlockSource(def))).toEqual(def);
	});
});
