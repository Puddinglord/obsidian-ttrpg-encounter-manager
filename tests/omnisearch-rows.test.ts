import { describe, expect, it } from 'vitest';
import { addingRows, monsterRow } from '../src/core/omnisearch-source';
import { parseOmnisearch } from '../src/core/omnisearch-def';

type M = { name: string; type: string };
const MONSTERS: M[] = [
	{ name: 'Goblin', type: 'Humanoid' },
	{ name: 'Goblin Boss', type: 'Humanoid' },
	{ name: 'Hobgoblin', type: 'Humanoid' },
	{ name: 'Wolf', type: 'Beast' },
	{ name: 'Dire Wolf', type: 'Beast' },
];
const TEXTS = { names: (m: M) => [m.name], others: (m: M) => [m.type] };

function row(m: M, adding?: number, player = false) {
	const log: string[] = [];
	const r = monsterRow({
		name: m.name, others: [m.type], player,
		look: { kind: 'monster', title: m.name, tag: 'Adversary', alone: { rating: { label: 'Easy', share: 0.2 } as never, what: 'alone' } },
		adding: adding === undefined ? undefined : { count: adding, tag: 'Add to fight' },
		quickLook: () => { log.push('look'); },
		add: (n) => { log.push(`add ${n}`); },
	});
	return { r, log };
}

describe('monsterRow', () => {
	it('Enter opens the quick look; Cmd/Ctrl+Enter adds one', () => {
		const { r, log } = row(MONSTERS[0]);
		expect(r.look.title).toBe('Goblin');
		expect(r.names).toEqual(['Goblin']);
		expect(r.others).toEqual(['Humanoid']);
		expect(r.order).toBe(0);
		r.open();
		r.alt!();
		expect(log).toEqual(['look', 'add 1']);
	});

	it('adding several: Enter and Cmd/Ctrl+Enter both add that many, and the row says so', () => {
		const { r, log } = row(MONSTERS[0], 3);
		expect(r.look.title).toBe('Add 3 × Goblin');
		expect(r.look.tag).toBe('Add to fight');
		expect(r.look.alone).toBeUndefined();
		r.open();
		r.alt!();
		expect(log).toEqual(['add 3', 'add 3']);
	});

	it('players only look', () => {
		expect(row(MONSTERS[0], undefined, true).r.alt).toBeUndefined();
	});
});

describe('addingRows', () => {
	const rows = (input: string, player = false) => addingRows({ q: parseOmnisearch(input), player, monsters: MONSTERS, texts: TEXTS, row: (m, n) => ({ look: { kind: 'monster', title: `${n} ${m.name}` }, names: [m.name], order: 0, open: () => {} }) });

	it('the names that match, ranked, each adding the count', () => {
		expect(rows('3 goblin')!.map(r => r.look.title)).toEqual(['3 Goblin', '3 Goblin Boss', '3 Hobgoblin']);
	});

	it('else the closest typos', () => {
		const out = rows('2 wolff')!.map(r => r.look.title);
		expect(out.length).toBeGreaterThan(0);
		expect(out.length).toBeLessThanOrEqual(5);
		expect(out).toContain('2 Wolf');
	});

	it('nothing for players', () => {
		expect(rows('3 goblin', true)).toBeUndefined();
	});
});
