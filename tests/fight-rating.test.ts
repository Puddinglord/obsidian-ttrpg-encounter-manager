import { describe, expect, it } from 'vitest';
import { difficultyTag, foeRating, rateRow, ratingBadge, ratingNote, renderFightStatus } from '../src/core/difficulty';
import { fightGroups } from '../src/systems/nimble/fight-rating';
import { fightGroups5e } from '../src/systems/dnd5e/fight-rating';
import { partyPhrase } from '../src/core/party-levels';
import { addHero, addMonster, newFight } from '../src/systems/dnd5e/combat';
import { rateEncounter } from '../src/systems/nimble/rules';
import { rateEncounter5e } from '../src/systems/dnd5e/rules';
import { EncounterStore } from '../src/systems/nimble/encounters';
import { DEFAULT_SETTINGS, NimbleStatblocksSettings } from '../src/systems/nimble/types';
import type { Dnd5eMonster } from '../src/systems/dnd5e/types';

const goblin = { name: 'Goblin', hp: 12, armor: 'none' as const, movement: '6', level: 1 };
const minion = { ...goblin, name: 'Goblin Minion', role: 'minion' as const };
const goblin5: Dnd5eMonster = { name: 'Goblin', ac: 15, hp: 7, cr: '1/4', abilities: [8, 14, 10, 10, 8, 8] };

describe('what a fight is rated by', () => {
	it('Nimble: the monsters still up, minions by how many are left, no heroes', () => {
		const settings: NimbleStatblocksSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
		const s = new EncounterStore(() => settings, async () => {});
		expect(fightGroups(s.active)).toEqual([]);
		const [down] = s.add(goblin, undefined, 2);
		down.currentHp = 0;
		const [group] = s.add(minion, undefined, 4);
		group.alive = 3;
		s.addHero({ id: 'h', name: 'Brakka', level: 2, maxHp: 20 });
		expect(fightGroups(s.active).map(g => [g.monster.name, g.count])).toEqual([['Goblin', 1], ['Goblin Minion', 3]]);
	});
	it('5e: the monsters still up, no heroes', () => {
		const f = newFight();
		const [a] = addMonster(f, goblin5, 3);
		addHero(f, { name: 'Ilse', maxHp: 20 });
		a.hp = 0;
		expect(fightGroups5e(f)).toHaveLength(2);
		expect([partyPhrase([2, 2, 2], true), partyPhrase([3], true), partyPhrase([2, 1], true)]).toEqual(['3 heroes, level 2', '1 hero, level 3', '2 heroes, levels 1/2']);
	});
});

describe('how a rating shows', () => {
	const hard = { label: 'Very Deadly', total: '11.5 of 8 monster levels' };
	it('as a tag, a badge and a notice', () => {
		const tag = difficultyTag(document.body.createDiv(), hard);
		expect([tag.textContent, tag.getAttribute('title')]).toEqual(['Very Deadly', '11.5 of 8 monster levels']);
		expect(tag.className).toContain('diff-very-deadly');
		expect(ratingBadge(hard)).toEqual({ text: 'Very Deadly', cls: 'diff-very-deadly', inline: true, title: '11.5 of 8 monster levels' });
		expect(ratingNote(hard)).toBe(' · The fight is now Very Deadly');
		expect(ratingNote(null)).toBe('');
	});
	it('quietly, for a monster on its own in a list', () => {
		const el = foeRating(document.body.createDiv(), hard, '1 × Bear for 4 heroes, level 2');
		expect([el.textContent, el.getAttribute('title')]).toEqual(['Very Deadly', '1 × Bear for 4 heroes, level 2 · 11.5 of 8 monster levels']);
		expect(el.className).toBe('ev-rate diff-very-deadly');
		const row = document.body.createDiv();
		const line = row.createDiv({ cls: 'ev-cmpx-row-pills' });
		line.createDiv({ text: 'SRD' });
		rateRow(row, null, '');
		expect(line.textContent).toBe('SRD');
		rateRow(row, hard, 'x');
		expect(line.textContent).toBe('Very DeadlySRD');
	});
	it('as a line: an empty fight has no tag of its own, only what it would become', () => {
		const el = document.body.createDiv();
		const base = { party: '4 heroes, level 1', openParty: () => {} };
		renderFightStatus(el, { ...base, count: 0, now: { label: 'Trivial', total: '0 of 8 monster levels' }, then: { count: 2, name: 'Goblin', rating: hard } });
		expect(el.querySelectorAll('.ev-difficulty')).toHaveLength(1);
		expect(el.textContent).toBe('No monsters yet · 4 heroes, level 1Very Deadlywith 2 × Goblin');
		renderFightStatus(el, { ...base, count: 1, now: hard });
		expect(el.textContent).toBe('Very Deadly1 monster · 4 heroes, level 1');
	});
	it('with the numbers in the game\'s own measure, never a percentage', () => {
		expect(rateEncounter([{ monster: { ...goblin, level: 2 }, count: 2 }], [2, 2, 2, 2])).toMatchObject({ label: 'Easy', total: '4 of 8 monster levels' });
		expect(rateEncounter5e([{ monster: goblin5, count: 4 }], [1, 1, 1, 1], '2024')).toMatchObject({ label: 'Low', total: '200 XP · Low 200 · Moderate 300 · High 400' });
		expect(rateEncounter5e([{ monster: goblin5, count: 4 }], [1, 1, 1, 1], '2014')).toMatchObject({ label: 'Deadly', total: '400 XP · Easy 100 · Medium 200 · Hard 300 · Deadly 400' });
	});
});
