import { describe, expect, it } from 'vitest';
import { applyHpInput, crossedThreshold, eligibleHeroTargets, EncounterStore, nextLabel, shownLabel } from '../src/systems/nimble/encounters';
import { rollsDamage } from '../src/systems/nimble/tracker-view';
import { DEFAULT_SETTINGS, NimbleStatblocksSettings } from '../src/systems/nimble/types';

const goblin = { name: 'Goblin', hp: 12, armor: 'none' as const, movement: '6' };

function store() {
	const settings: NimbleStatblocksSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
	return { settings, store: new EncounterStore(() => settings, async () => {}) };
}

describe('nextLabel', () => {
	it('numbers from the highest existing label', () => {
		expect(nextLabel([], 'Goblin')).toBe('Goblin-1');
		expect(nextLabel(['Goblin-2', 'Goblin-3'], 'Goblin')).toBe('Goblin-4');
		expect(nextLabel(['Goblin Boss-1', 'Goblin-1'], 'Goblin')).toBe('Goblin-2');
		expect(nextLabel(['Goblin-x', 'Fred'], 'Goblin')).toBe('Goblin-1');
	});
});

describe('shownLabel', () => {
	it('drops the number while a monster is the only one of its kind, and keeps the saved label', () => {
		const { store: s } = store();
		const [one] = s.add(goblin);
		const enc = s.active!;
		expect(one.label).toBe('Goblin-1');
		expect(shownLabel(one, enc.creatures)).toBe('Goblin');
		const [two] = s.add(goblin);
		expect(shownLabel(one, enc.creatures)).toBe('Goblin-1');
		expect(shownLabel(two, enc.creatures)).toBe('Goblin-2');
		s.remove(enc.id, one.id);
		expect(shownLabel(two, enc.creatures)).toBe('Goblin');
		expect(two.label).toBe('Goblin-2');
	});

	it('leaves heroes, minion groups and renamed monsters as they are', () => {
		const { store: s } = store();
		const [boss] = s.add(goblin);
		const enc = s.active!;
		s.renameCreature(enc.id, boss.id, 'Gob the Great');
		expect(shownLabel(boss, enc.creatures)).toBe('Gob the Great');
		const hero = s.addHero({ id: 'h', name: 'Goblin-1', level: 1, maxHp: 10 })!;
		expect(shownLabel(hero, enc.creatures)).toBe('Goblin-1');
	});

	it('names a lone monster plainly in the log', () => {
		const { store: s } = store();
		const [one] = s.add(goblin);
		const enc = s.active!;
		s.applyHp(enc.id, one.id, { kind: 'damage', amount: 3 });
		expect(enc.log?.[0]?.text).toMatch(/^Goblin takes 3/);
	});
});

describe('applyHpInput', () => {
	it.each([
		['7', 20, 13], ['-7', 20, 13], ['+5', 10, 15], ['+50', 10, 20], ['=3', 10, 3], ['99', 10, 0], [' 4 ', 10, 6], ['abc', 10, null], ['', 10, null],
	])('%s from %d -> %s', (input, current, out) => expect(applyHpInput(input as string, current as number, 20)).toBe(out));
});

describe('crossedThreshold', () => {
	it('detects phases', () => {
		expect(crossedThreshold(100, 50, 100)).toBe('bloodied');
		expect(crossedThreshold(60, 51, 100)).toBeNull();
		expect(crossedThreshold(40, 0, 100)).toBe('last-stand');
		expect(crossedThreshold(40, 60, 100)).toBe('recovered');
	});
});

describe('EncounterStore', () => {
	it('creates a single encounter on demand and adds creatures', () => {
		const { store: s, settings } = store();
		const added = s.add(goblin, 'Goblin.md', 3);
		expect(added.map(c => c.label)).toEqual(['Goblin-1', 'Goblin-2', 'Goblin-3']);
		expect(new Set(added.map(c => c.id)).size).toBe(3);
		expect(settings.encounters).toHaveLength(1);
	});

	it('never duplicates labels after a removal', () => {
		const { store: s } = store();
		const [g1] = s.add(goblin, undefined, 3);
		s.remove(s.active!.id, g1.id);
		const [next] = s.add(goblin);
		expect(next.label).toBe('Goblin-4');
	});

	it('copies the monster so edits do not leak between creatures', () => {
		const { store: s } = store();
		const [a, b] = s.add(goblin, undefined, 2);
		expect(a.monster).not.toBe(b.monster);
	});

	it('clamps hp and reports thresholds', () => {
		const { store: s } = store();
		const [g] = s.add(goblin);
		const enc = s.active!.id;
		expect(s.adjustHp(enc, g.id, -6)).toBe('bloodied');
		expect(s.adjustHp(enc, g.id, -100)).toBe('last-stand');
		expect(s.creature(enc, g.id)!.currentHp).toBe(0);
		s.adjustHp(enc, g.id, 100);
		expect(s.creature(enc, g.id)!.currentHp).toBe(12);
	});

	it('emits changed on every mutation', () => {
		const { store: s } = store();
		let n = 0;
		s.on('changed', () => { n++; });
		const [g] = s.add(goblin);
		s.toggleCondition(s.active!.id, g.id, 'Prone', true);
		s.toggleCondition(s.active!.id, g.id, 'Prone', true); // no-op
		s.setRound(s.active!.id, 2);
		expect(n).toBe(3);
	});

	it('migrates nothing it does not need to: plain monsters default to the monster side', () => {
		const { store: s } = store();
		const [g] = s.add(goblin);
		expect(g.side).toBe('monster');
		expect(g.conditions).toEqual([]);
	});
});

describe('ending combat', () => {
	it('goes back to setup, keeps HP and the log, and reports the rounds fought', () => {
		const { store: s } = store();
		const [g] = s.add(goblin, 'Goblin.md', 1);
		const enc = s.active!;
		expect(s.end(enc.id)).toBe(0); // not fighting yet: nothing to end
		s.start(enc.id);
		s.applyHp(enc.id, g.id, { kind: 'damage', amount: 5, crit: false });
		s.setDone(enc.id, g.id, true);
		s.nextRound(enc.id);
		s.nextRound(enc.id);
		expect(s.end(enc.id)).toBe(3);
		expect(enc.phase).toBe('setup');
		expect(enc.creatures[0].currentHp).toBe(7);
		expect(enc.creatures.every(c => !c.done)).toBe(true);
		expect(enc.log?.[0].text).toBe('Combat ends after 3 rounds');
		s.start(enc.id);
		expect([enc.round, enc.phase]).toEqual([1, 'heroes']);
	});
});

describe('resume and restore', () => {
	it('ending remembers where combat stopped, and resume goes back to it', () => {
		const { store: s } = store();
		const [g] = s.add(goblin, 'Goblin.md', 1);
		const enc = s.active!;
		expect(s.resume(enc.id)).toBe(false);
		s.start(enc.id);
		s.nextRound(enc.id);
		s.setPhase(enc.id, 'monsters');
		s.end(enc.id);
		expect(enc.paused).toEqual({ round: 2, phase: 'monsters' });
		expect(s.resume(enc.id)).toBe(true);
		expect([enc.round, enc.phase, enc.paused]).toEqual([2, 'monsters', undefined]);
		s.end(enc.id);
		s.start(enc.id);
		expect([enc.round, enc.paused]).toEqual([1, undefined]);
		expect(g.id).toBeTruthy();
	});

	it('restores a saved snapshot into the active encounter without sharing objects', () => {
		const { store: s } = store();
		s.add(goblin, 'Goblin.md', 2);
		const enc = s.active!;
		s.start(enc.id);
		s.applyHp(enc.id, enc.creatures[0].id, { kind: 'damage', amount: 4, crit: false });
		const snap = JSON.parse(JSON.stringify(enc));
		s.applyHp(enc.id, enc.creatures[0].id, { kind: 'damage', amount: 4, crit: false });
		s.restore(snap);
		expect(s.active!.id).toBe(enc.id);
		expect(s.active!.creatures[0].currentHp).toBe(8);
		snap.creatures[0].currentHp = 1;
		expect(s.active!.creatures[0].currentHp).toBe(8);
	});
});

describe('monster roll hero damage helpers', () => {
	it('defaults applyMonsterRollDamage to false', () => {
		expect(DEFAULT_SETTINGS.applyMonsterRollDamage).toBe(false);
	});

	it('eligibleHeroTargets includes living and Dying heroes and excludes monsters and dead heroes', () => {
		const { store: s } = store();
		s.add(goblin, 'Goblin.md', 1);
		const living = s.addHero({ id: 'h1', name: 'Thorga', level: 1, maxHp: 24, defense: 4 })!;
		const dying = s.addHero({ id: 'h2', name: 'Lyra', level: 1, maxHp: 18, defense: 2 })!;
		const dead = s.addHero({ id: 'h3', name: 'Bram', level: 1, maxHp: 20, defense: 3 })!;
		const enc = s.active!;
		dying.currentHp = 0;
		dying.wounds = 2;
		dead.currentHp = 0;
		dead.wounds = 6;
		expect(eligibleHeroTargets(enc.creatures).map(h => h.id)).toEqual([living.id, dying.id]);
	});

	it('heroHit handles interpose: true, defend, and crit bypass', () => {
		const { store: s } = store();
		const hero = s.addHero({ id: 'h1', name: 'Thorga', level: 1, maxHp: 24, defense: 4 })!;
		const enc = s.active!;

		// Interpose + Defend: spends 2 actions, reduces damage by Defense
		const r1 = s.heroHit(enc.id, hero.id, { kind: 'damage', amount: 10, crit: false }, { defend: true, interpose: true });
		expect(hero.currentHp).toBe(18);
		expect(hero.actions).toBe(1);
		expect(r1.breakdown).toBe('10 − 4 Defense = 6');
		expect(enc.log?.some(l => l.text === 'Thorga interposes')).toBe(true);

		// Crit: Defend does not reduce damage
		s.heroHit(enc.id, hero.id, { kind: 'damage', amount: 10, crit: true }, { defend: true });
		expect(hero.currentHp).toBe(8);
		expect(hero.actions).toBe(0);
	});

	it('rollsDamage skips distances, ally counts, minion sizes, and table rolls', () => {
		const check = (before: string, dice: string, after: string) => {
			const el = document.body.createDiv();
			el.appendText(before);
			const span = el.createSpan({ text: dice });
			el.appendText(after);
			return rollsDamage(span);
		};
		expect(check('**Claws.** ', '2d8+9', ' damage')).toBe(true);
		expect(check('Move a target ', '1d10', ' spaces.')).toBe(false);
		expect(check('Move ', '1d4', ' undead allies')).toBe(false);
		expect(check('Summon 3 spider minions (size:', 'd8', ')')).toBe(false);
		expect(check('Roll ', '1d6', ' (or choose) twice')).toBe(false);
		// A Bloodied or Last Stand prompt's dice.
		expect(check('Immolate! (Reach 12, AoE) ', '2d12', ' to all enemies.')).toBe(true);
		expect(check('Both roll ', '3d6', ' instead.')).toBe(true);
		expect(check('Immediately use Warping Ray and spawn ', '1d6', ' Eye Sprouts.')).toBe(false);
	});
});
