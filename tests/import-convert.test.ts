import { describe, expect, it } from 'vitest';
import { checkBundle, emptyBundle } from '../src/core/import/bundle';
import { convertBundle } from '../src/core/import/convert';
import { feetToSpaces } from '../src/core/import/creature';
import { bundledMonsters } from '../src/systems/dnd5e/bestiary';
import { writeEntry5e } from '../src/systems/dnd5e/import-write';
import { attackOf, attacksIn, creatureOut5e } from '../src/systems/dnd5e/creature';
import { KINDS_NIMBLE } from '../src/systems/nimble/content';
import { armorFor, creatureInNimble } from '../src/systems/nimble/creature';
import { diceAverage, expectedRegular, expectedSolo, guessRegularLevel, guessSoloLevel } from '../src/systems/nimble/builder-math';
import { writeEntryNimble } from '../src/systems/nimble/import-write';
import { parseStatblock } from '../src/systems/nimble/parser';

const games = { resolve: (id: string) => (id === 'nimble' ? { id: 'nimble', kinds: KINDS_NIMBLE } : undefined) };
const toNimble = { from: 'dnd5e', to: 'nimble', out: creatureOut5e, in: creatureInNimble };
const srd = (name: string, ed: '2014' | '2024' = '2024') => ({ ...bundledMonsters(ed).find(m => m.name === name)!.monster }) as unknown as Record<string, unknown>;

describe('5e monsters, converted to Nimble on the GM Guide\'s numbers', () => {
	it('a goblin: level from CR, HP and damage from the table, its attacks kept with reach and range in spaces', () => {
		const n = creatureOut5e(srd('Goblin Warrior'))!;
		expect(n.power.cr).toBe(0.25);
		expect(n.attacks.map(a => [a.name, a.reach, a.range])).toEqual([['Scimitar', 5, undefined], ['Shortbow', undefined, 80]]);
		const { value, notes } = creatureInNimble(n);
		expect(value).toMatchObject({ name: 'Goblin Warrior', level: '1/4', role: 'regular', armor: 'none', hp: 10, speed: 6 });
		expect((value.actions as { name: string; text: string }[]).map(a => a.text.split('.')[0])).toEqual(['Reach 1', 'Range 16']);
		expect(notes.join(' ')).toMatch(/Level 1\/4, from CR 1\/4/);
		expect(notes.join(' ')).toMatch(/AC 15 would be medium armor, which the GM Guide starts at a higher level, so it has no armor/);
	});

	it('a legendary one is a solo: HP per hero and a Last Stand, from the legendary table', () => {
		const { value } = creatureInNimble(creatureOut5e(srd('Adult Red Dragon'))!);
		expect(value).toMatchObject({ role: 'legendary', armor: 'heavy' });
		expect(typeof value.hpPerHero).toBe('number');
		expect(value.lastStand).toMatch(/HP per hero/);
		expect(value.actionsIntro).toBe('After each hero\'s turn, choose one:');
	});

	it('every SRD monster (both rulesets) converts to a Nimble monster that checks out, writes, and plays within a level of where it was put', () => {
		const off: string[] = [];
		let n = 0;
		for (const ed of ['2014', '2024'] as const) {
			const content = bundledMonsters(ed).map(m => ({ kind: 'monster', ...(m.monster as unknown as Record<string, unknown>), name: m.name }));
			const conv = convertBundle(emptyBundle({ system: 'dnd5e', content }), toNimble);
			const checked = checkBundle(conv.bundle, games);
			for (const r of checked.records) {
				n++;
				if (r.errors.length) { off.push(`${r.name}: ${r.errors.join('; ')}`); continue; }
				const v = r.value!;
				expect(r.convertedFrom).toBe('dnd5e');
				expect(r.original?.kind).toBe('monster');
				const block = writeEntryNimble('monster', v)!.body;
				expect(parseStatblock(block)?.name).toBe(r.name);
				const [a, b] = String(v.level).split('/').map(Number); const level = b ? a / b : a;
				const guess = v.role === 'legendary'
					? guessSoloLevel({ hpPerHero: v.hpPerHero as number, armor: v.armor as never })
					: guessRegularLevel({ hp: v.hp as number, armor: v.armor as never });
				if (Math.abs(guess.level - level) > 1) off.push(`${r.name}: level ${v.level}, plays like ${guess.level}`);
			}
		}
		expect(n).toBeGreaterThan(400);
		expect(off).toEqual([]);
	});

	it('the damage in each converted block, read back from the block, is the book\'s for its level; a solo has one big attack', () => {
		const off: string[] = [];
		let attacks = 0;
		for (const ed of ['2014', '2024'] as const) for (const m of bundledMonsters(ed)) {
			const n = creatureOut5e({ ...(m.monster as unknown as Record<string, unknown>) })!;
			const { value } = creatureInNimble(n);
			const back = parseStatblock(writeEntryNimble('monster', value)!.body)!;
			const [a, b] = String(value.level).split('/').map(Number);
			const level = b ? a / b : a;
			const armor = value.armor as 'none' | 'medium' | 'heavy';
			const solo = value.role === 'legendary';
			const want = solo ? expectedSolo(level, armor) : null;
			const per = expectedRegular(level, armor, Math.max(1, Math.min(3, n.attacksPerTurn))).perAttack;
			let big = 0;
			const acts = (back.attacks ?? []).map(x => x.raw).filter(x => n.attacks.some(y => x.includes(y.name)));
			for (const y of n.attacks) if (!acts.some(x => x.includes(y.name))) off.push(`${m.name} (${ed}): ${y.name} isn't in its block`);
			for (const x of acts) {
				attacks++;
				const dice = /\d*d\d+(?:\s*[+-]\s*\d+)?/.exec(x)?.[0];
				const avg = diceAverage(dice?.replace(/\s/g, '')) ?? 0;
				const near = (t: number) => Math.abs(avg - t) <= Math.max(1.5, t * 0.15);
				if (want && near(want.big)) big++;
				if (!(want ? near(want.big) || near(want.small) : near(per))) off.push(`${m.name} (${ed}) ${x}: ${dice} is ${avg}, wanted ${want ? `${want.small} or ${want.big}` : per}`);
			}
			if (want && acts.length && !big) off.push(`${m.name} (${ed}): no big attack`);
		}
		expect(attacks).toBeGreaterThan(800);
		expect(off).toEqual([]);
	});

	it('an attack keeps every word after its damage: a poison save, extra damage, a condition', () => {
		const text = (name: string, ed: '2014' | '2024') => JSON.stringify(creatureInNimble(creatureOut5e(srd(name, ed))!).value.actions);
		expect(text('Giant Spider', '2014')).toMatch(/Constitution saving throw.*2d8.*poison/i);
		expect(text('Giant Wasp', '2024')).toMatch(/2d4.*poison/i);
		expect(text('Bone Devil', '2024')).toMatch(/4d8.*poison/i);
		// Over the whole SRD: what follows the damage is in the attack, but for "half on a save", which it says its own way.
		const lost: string[] = [];
		for (const ed of ['2014', '2024'] as const) for (const m of bundledMonsters(ed)) for (const f of (m.monster as { actions?: { name: string; desc: string }[] }).actions ?? []) {
			const a = attackOf(f as never);
			if (!a) continue;
			const tail = /(?:Hit:|Failure:|taking)\s*\d+\s*\([^)]+\)\s*(?:[A-Za-z]+)?\s*damage([\s\S]*)/i.exec(f.desc)![1];
			const words = tail.replace(/Success:\s*Half damage(?: only)?/i, '').replace(/on a failed save,? (?:or|and) half as much(?: damage)? on a (?:successful one|success)/i, '').match(/[\p{L}\d]{4,}/gu) ?? [];
			const got = (a.rider ?? '').toLowerCase();
			for (const w of words) if (!got.includes(w.toLowerCase())) { lost.push(`${m.name} (${ed}) ${f.name}: "${w}"`); break; }
		}
		expect(lost).toEqual([]);
	});

	it('Multiattack: the most of its choices, not their sum', () => {
		expect(attacksIn('The scout makes two melee attacks or two ranged attacks.')).toBe(2);
		expect(attacksIn('The dragon makes three attacks: one with its bite and two with its claws.')).toBe(3);
		expect(attacksIn('The bear makes one Bite attack and two Claw attacks.')).toBe(3);
		expect(attacksIn('The dragon makes three Rend attacks. It can replace one attack with a use of Spellcasting.')).toBe(3);
		expect(attacksIn('The kraken makes three tentacle attacks, each of which it can replace with one use of Fling.')).toBe(3);
		expect(attacksIn('The dryad makes one Vine Lash or Thorn Burst attack, and it can use Spellcasting to cast Charm Monster.')).toBe(1);
		expect(attacksIn('The marilith makes seven attacks: six with its longswords and one with its tail.')).toBe(7);
		expect(attacksIn('The hag makes two Claw attacks or it makes three Bite attacks.')).toBe(3);
		for (const n of ['Scout', 'Wight']) expect(creatureOut5e(srd(n, '2014'))!.attacksPerTurn).toBe(2);
	});

	it('a copy is written under its own name; a pasted block keeps its source', () => {
		const block = 'name: Mire Hag\nlevel: 3\nhp: 30\narmor: medium\nsource: My Book';
		const w = writeEntryNimble('monster', { name: 'Mire Hag (Pasted text)', statblock: block })!.body;
		expect(w).toMatch(/^name: Mire Hag \(Pasted text\)$/m);
		expect(w).toMatch(/source: My Book/);
		expect(writeEntry5e('monster', { name: 'Goblin (X)', statblock: 'name: Goblin\nac: 15\nhp: 7\ncr: 1/4' })!.body).toMatch(/^name: Goblin \(X\)$/m);
	});

	it('one broken record doesn\'t stop the rest converting', () => {
		const conv = convertBundle(emptyBundle({ system: 'dnd5e', content: [{ kind: 'monster', name: 'Broken', ac: 10, hp: 5, cr: '1', actions: [{ desc: 'x' }] }, { kind: 'monster', ...srd('Goblin', '2014'), name: 'Goblin' }] }), toNimble);
		expect(conv.bundle.content!.map(e => e.name)).toEqual(['Goblin']);
		expect(conv.failed.map(e => e.name)).toEqual(['Broken']);
	});

	it('an attack roll whose hit is only a saving throw keeps its words: it isn\'t an attack here', () => {
		expect(attackOf({ name: 'Spit Poison', desc: 'Ranged Weapon Attack: +8 to hit, range 15/30 ft., one creature. Hit: The target must make a DC 15 Constitution saving throw, taking 45 (10d8) poison damage on a failed save, or half as much damage on a successful one.' } as never)).toBeNull();
		expect(attackOf({ name: 'Claw', desc: 'Melee Attack Roll: +5, reach 5 feet. Hit: 7 (1d8 + 3) Slashing damage.' } as never)?.reach).toBe(5);
		// Over the whole SRD: an attack that asks for a save in its words still asks for one.
		const lost: string[] = [];
		for (const ed of ['2014', '2024'] as const) for (const m of bundledMonsters(ed)) for (const f of (m.monster as { actions?: { name: string; desc: string }[] }).actions ?? []) {
			const a = attackOf(f as never);
			if (a && /saving throw/i.test(f.desc) && !a.save && !/saving throw/i.test(a.rider ?? '')) lost.push(`${m.name} ${f.name}`);
		}
		expect(lost).toEqual([]);
	});

	it('80/320 ft. is two distances', () => {
		expect(feetToSpaces('range 80/320 ft.')).toBe('range 16/64 spaces');
	});

	it('a 2014 breath weapon ("must make a DC 21 Dexterity saving throw, taking…") is an attack with a save', () => {
		const n = creatureOut5e(srd('Adult Red Dragon', '2014'))!;
		expect(n.attacks.find(x => /fire breath/i.test(x.name))).toMatchObject({ avg: 63, save: { ability: 'dex', dc: 21 }, damageType: 'fire' });
	});

	it('with no converter either way, everything waits', () => {
		const conv = convertBundle(emptyBundle({ system: 'nimble', content: [{ kind: 'monster', name: 'Mire Hag' }, { kind: 'spell', name: 'Razor Wind' }] }), { from: 'nimble', to: 'dnd5e' });
		expect(conv.bundle.content).toEqual([]);
		expect(conv.waiting.map(e => e.name)).toEqual(['Mire Hag', 'Razor Wind']);
	});

	it('what isn\'t a monster waits (coming soon); a converted one keeps its original', () => {
		const conv = convertBundle(emptyBundle({ system: 'dnd5e', content: [{ kind: 'spell', name: 'Fireball' }, { kind: 'monster', ...srd('Goblin', '2014'), name: 'Goblin' }] }), toNimble);
		expect(conv.bundle.content!.map(e => e.name)).toEqual(['Goblin']);
		// Not dropped: waiting, for the dialog to show as coming soon.
		expect(conv.waiting.map(e => e.name)).toEqual(['Fireball']);
		expect(conv.bundle.content![0]).toMatchObject({ convertedFrom: 'dnd5e', original: { kind: 'monster', name: 'Goblin', cr: '1/4' } });
	});

	it('feet become spaces; AC becomes armor, early armor stepped down', () => {
		expect(feetToSpaces('Each creature within 30 feet, in a 15-foot cone, or 60 ft. away.')).toBe('Each creature within 6 spaces, in a 3-space cone, or 12 spaces away.');
		expect(armorFor(18, 10, false).armor).toBe('heavy');
		expect(armorFor(18, 5, false).armor).toBe('medium');
		expect(armorFor(15, 2, false).armor).toBe('none');
		expect(armorFor(12, 9, false).armor).toBe('none');
	});

	it('a save action keeps its ability, with the table\'s DC', () => {
		const a = attackOf({ name: 'Fire Breath (Recharge 5–6)', desc: 'Dexterity Saving Throw: DC 21, each creature in a 60-foot Cone. Failure: 59 (17d6) Fire damage. Success: Half damage.' })!;
		expect(a).toMatchObject({ name: 'Fire Breath', save: { ability: 'dex', dc: 21 }, uses: 'Recharge 5–6', damageType: 'fire' });
	});
});
