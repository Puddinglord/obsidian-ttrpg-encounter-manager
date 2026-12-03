// Nimble's one starter stat block: New → Monster (monsterStarter), the Insert
// monster template commands and /legendary, /minion all write it.
import { describe, expect, it } from 'vitest';
import { readStatblock, starterStatblock } from '../src/systems/nimble/parser';
import { nimbleSystem } from '../src/systems/nimble/system';

const body = (block: string) => block.replace(/^```nimble\n|\n```$/g, '');

describe('Nimble starter stat blocks', () => {
	it.each([
		['regular', 'Cave Bear', 1],
		['legendary', 'Legendary Monster', 3],
		['minion', 'Minion', undefined],
	] as const)('%s: a fenced block that reads cleanly, named as asked', (role, name, level) => {
		const block = starterStatblock(name, role);
		expect(block).toMatch(/^```nimble\n[\s\S]*\n```$/);
		const { monster, issues } = readStatblock(body(block));
		expect(issues).toEqual([]);
		expect(monster?.name).toBe(name);
		expect(monster?.role ?? 'regular').toBe(role);
		if (level !== undefined) expect(Number(monster?.level)).toBe(level);
	});
	it('a legendary starter has its Bloodied and Last Stand', () => {
		const m = readStatblock(body(starterStatblock('Owlbear', 'legendary'))).monster!;
		expect(m.hpPerHero).toBe(40);
		expect(m.bloodied).toBeTruthy();
		expect(m.lastStand).toBeTruthy();
	});
	it('monsterStarter is the regular starter', () => {
		expect(nimbleSystem.monsterStarter?.('Cave Bear')).toBe(starterStatblock('Cave Bear'));
		expect(starterStatblock('  ')).toMatch(/name: Monster\n/);
	});
});
