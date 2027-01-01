// Nimble 3.3 rules (and GM Guide 3.0) used by the tracker and builder. Pure functions only (no
// Obsidian imports), so every rule here is unit-tested.

import { AppliedCondition, ArmorType, MonsterRole, NimbleMonster } from './types';
import { balanceCounts, FoeChange } from '../../core/encounter-builder/model';
import { relevelRegular, relevelSolo, scaleAttack, stepLevel } from './builder-math';

// ----------------------------------------------------------------------------
// Monster facts
// ----------------------------------------------------------------------------

export function monsterRole(m: NimbleMonster): MonsterRole {
	if (m.role) return m.role;
	if (m.monsterType === 'solo') return 'legendary';
	return 'regular';
}

export function isTrap(m: NimbleMonster): boolean {
	return monsterRole(m) === 'trap';
}

/** "1/2" → 0.5, "3" → 3, "3x" → 3, "" or "min" → null. */
export function levelValue(level: number | string | undefined): number | null {
	if (level === undefined || level === null) return null;
	if (typeof level === 'number') return Number.isFinite(level) ? level : null;
	const s = level.trim();
	const frac = s.match(/^(\d+)\s*\/\s*(\d+)/);
	if (frac) return Number(frac[1]) / Number(frac[2]);
	const n = s.match(/^\d+(\.\d+)?/);
	return n ? Number(n[0]) : null;
}

export function formatLevel(level: number | string | undefined): string {
	if (level === undefined || level === null || level === '') return '';
	if (typeof level === 'string') return level;
	const fractions: [number, string][] = [[1 / 8, '1/8'], [1 / 4, '1/4'], [1 / 3, '1/3'], [1 / 2, '1/2'], [2 / 3, '2/3'], [3 / 4, '3/4']];
	for (const [v, s] of fractions) if (Math.abs(level - v) < 0.01) return s;
	return String(level);
}

/** Saves as one string: new `saves` field, or the legacy str/dex/will fields. */
export function monsterSaves(m: NimbleMonster): string | undefined {
	if (m.saves?.trim()) return m.saves.trim().replace(/\s+/g, ' ');
	const parts: string[] = [];
	if (m.str) parts.push(`STR${m.str}`);
	if (m.dex) parts.push(`DEX${m.dex}`);
	if (m.will) parts.push(`WIL${m.will}`);
	return parts.length ? parts.join(' ') : undefined;
}

/** HP for a party of `partySize`, honouring per-hero HP. */
export function scaledHp(m: NimbleMonster, partySize: number): number {
	if (m.hpPerHero && m.hpPerHero > 0) return m.hpPerHero * Math.max(1, partySize);
	return m.hp;
}

/** Damage a hit loses to armor: the printed Defense when there is one, else Medium −10, Heavy −20. */
export function armorReduction(armor: ArmorType | undefined, defense?: number): number {
	if (typeof defense === 'number') return Math.max(0, defense);
	if (armor === 'medium') return 10;
	if (armor === 'heavy') return 20;
	return 0;
}

export function armorLabel(armor: ArmorType | undefined, defense?: number): string {
	if (typeof defense === 'number') return `Defense ${defense}`;
	return armor === 'medium' ? 'Medium armor' : armor === 'heavy' ? 'Heavy armor' : 'No armor';
}

/** Die size a minion attacks with: explicit, or the first die in its actions. */
export function minionDie(m: NimbleMonster): number {
	if (m.minionDie && m.minionDie > 0) return m.minionDie;
	const text = (m.attacks || []).map(a => a.raw).join(' ');
	const d = text.match(/\b\d*d(\d+)\b/);
	return d ? Number(d[1]) : 6;
}

// ----------------------------------------------------------------------------
// HP entry: "7" damage, "7!" crit damage, "+7" heal, "=20" set, "t5" temp HP
// ----------------------------------------------------------------------------

// The HP command language is every tracker's (core/tracker/hp.ts).
export { describeChange, pluralName } from '../../core/encounter-builder/model';
export { parseHpCommand } from '../../core/tracker/hp';
export type { DamageMod, HpCommand } from '../../core/tracker/hp';
import type { DamageMod } from '../../core/tracker/hp';
import { type EffectBearer, turnEvent } from '../../core/tracker/effects';

export interface DamageResult {
	/** Damage actually taken after armor and resistances. */
	applied: number;
	/** Human-readable working, e.g. "15 − 10 (Medium armor) = 5". */
	breakdown: string;
}

/**
 * Damage a monster takes from one attack (GM Guide 3.0: Medium armor −10, Heavy −20; Monsters & More v0.2: its Defense;
 * crits ignore either; vulnerable +10, resistant −10).
 */
export function monsterDamage(armor: ArmorType | undefined, amount: number, crit: boolean, opts: { autoArmor: boolean; mod?: DamageMod; defense?: number }): DamageResult {
	const parts: string[] = [String(amount)];
	let dmg = amount;
	const reduce = opts.autoArmor ? armorReduction(armor, opts.defense) : 0;
	if (reduce) {
		if (crit) parts.push(typeof opts.defense === 'number' ? '(crit ignores Defense)' : '(crit ignores armor)');
		else { dmg -= reduce; parts.push(`− ${reduce} (${armorLabel(armor, opts.defense)})`); }
	}
	if (opts.mod === 'vulnerable') { dmg += 10; parts.push('+ 10 (vulnerable)'); }
	if (opts.mod === 'resisted') { dmg -= 10; parts.push('− 10 (resistant)'); }
	dmg = Math.max(0, dmg);
	return { applied: dmg, breakdown: parts.length > 1 ? `${parts.join(' ')} = ${dmg}` : String(dmg) };
}

export interface HeroDamageResult {
	hp: number;
	wounds: number;
	/** What happened, for the log: "drops to 0 HP: Dying, 1 Wound". */
	events: string[];
}

/** Nimble heroes: at 0 HP gain 1 Wound and become Dying; damage while Dying adds 2 Wounds (3 on a crit). */
export function heroDamage(hp: number, wounds: number, maxWounds: number, amount: number, crit: boolean): HeroDamageResult {
	const events: string[] = [];
	if (amount <= 0) return { hp, wounds, events };
	if (hp <= 0) {
		const w = crit ? 3 : 2;
		wounds = Math.min(maxWounds, wounds + w);
		events.push(`hit while Dying: +${w} Wounds (${wounds}/${maxWounds})`);
	} else {
		hp = Math.max(0, hp - amount);
		if (hp === 0) {
			wounds = Math.min(maxWounds, wounds + 1);
			events.push(`drops to 0 HP: Dying, ${wounds} Wound${wounds === 1 ? '' : 's'}`);
		}
	}
	if (wounds >= maxWounds) events.push('has taken their last Wound and dies');
	return { hp, wounds, events };
}

/** Minions die to any damage; with overkill, each full die-size of damage drops another. */
export function minionKills(amount: number, die: number, overkill: boolean): number {
	if (amount <= 0) return 0;
	if (!overkill || die <= 0) return 1;
	return Math.max(1, Math.floor(amount / die));
}

export interface GroupAttackResult {
	dice: number[];
	total: number;
	misses: number;
}

/** Minions attacking one target roll together: one die each, 1s miss, no crits. */
export function groupAttack(count: number, die: number, rng: () => number = Math.random): GroupAttackResult {
	const dice = Array.from({ length: Math.max(0, count) }, () => 1 + Math.floor(rng() * die));
	const hits = dice.filter(d => d > 1);
	return { dice, total: hits.reduce((a, b) => a + b, 0), misses: dice.length - hits.length };
}

// ----------------------------------------------------------------------------
// Legendary phases
// ----------------------------------------------------------------------------

export type LastStandEffect =
	| { kind: 'regain'; hp: number; armor?: ArmorType; defense?: number }
	| { kind: 'pool'; hp: number; armor?: ArmorType; defense?: number };

/**
 * The armor a Last Stand leaves the monster with, if its text says: "Lose Defense 10" or "Lose Heavy Armor"
 * (none), "Defense 20" (Monsters & More v0.2), or "Medium/Heavy Armor" (the GM Guide).
 */
function lastStandArmor(text: string): { armor: ArmorType; defense?: number } | null {
	if (/\blos(?:e|es|ing)\s+(?:its\s+|their\s+|your\s+|his\s+|her\s+)?(?:Defense\b|(?:Medium\s+|Heavy\s+)?Armou?r\b)/i.test(text)) return { armor: 'none', defense: 0 };
	const defense = text.match(/\bDefense\s+(\d+)/i);
	if (defense) {
		const n = Number(defense[1]);
		return { armor: n >= 20 ? 'heavy' : n > 0 ? 'medium' : 'none', defense: n };
	}
	const armor = text.match(/\b(Medium|Heavy)\s+armou?r/i);
	return armor ? { armor: armor[1].toLowerCase() as ArmorType } : null;
}

/** Reads a Last Stand's text for an HP effect the tracker can apply, and the armor it leaves. */
export function lastStandEffect(text: string | undefined, partySize: number): LastStandEffect | null {
	if (!text) return null;
	const armor = lastStandArmor(text) ?? {};
	const perHero = text.match(/regains?\s+(\d+)\s*HP\s*(?:per|\/)\s*hero/i);
	if (perHero) return { kind: 'regain', hp: Number(perHero[1]) * Math.max(1, partySize), ...armor };
	const flat = text.match(/regains?\s+(\d+)\s*HP\b/i);
	if (flat) return { kind: 'regain', hp: Number(flat[1]), ...armor };
	const pool = text.match(/(\d+)\s+more\s+damage/i);
	if (pool) return { kind: 'pool', hp: Number(pool[1]), ...armor };
	return null;
}

// ----------------------------------------------------------------------------
// Conditions
// ----------------------------------------------------------------------------

/**
 * End of a combatant's turn (or the round, if it never marked a turn): count
 * durations down, by core's timing rules (core/tracker/effects.ts; the store
 * calls the engine itself, with the whole fight). Leaves `conditions` as it was.
 */
export function tickConditions(conditions: AppliedCondition[], round: number): { kept: AppliedCondition[]; expired: string[] } {
	const self: EffectBearer = { id: 'self', conditions: conditions.map(c => ({ ...c })) };
	const r = turnEvent([self], { combatantId: self.id, when: 'end', round });
	return { kept: self.conditions, expired: r.expired.map(e => e.condition.name) };
}

/** Core's, the same in every game: "Bleeding 2". */
export { conditionLabel } from '../../core/tracker/conditions';

// ----------------------------------------------------------------------------
// Initiative and encounter difficulty (GM Guide: Combat Encounter Guidelines)
// ----------------------------------------------------------------------------

/** d20 + DEX: single digits start with 1 action, double digits 2, 20+ or a natural 20 all 3. */
export function initiativeActions(total: number, natural20 = false): 1 | 2 | 3 {
	if (natural20 || total >= 20) return 3;
	if (total >= 10) return 2;
	return 1;
}

export type DifficultyLabel = 'Trivial' | 'Easy' | 'Medium' | 'Hard' | 'Deadly' | 'Very Deadly';

/** Monster levels a group is worth against a party. */
export function monsterValue(m: NimbleMonster, count: number, partyLevel: number, partySize: number): number {
	const role = monsterRole(m);
	const lvl = levelValue(m.level) ?? 0;
	// 2 minions per hero count as 1 monster of hero level → each minion is worth half the party's level.
	if (role === 'minion') return count * partyLevel / 2;
	// Legendary monsters are built to take on the whole party.
	if (role === 'legendary') return lvl * Math.max(1, partySize) * count;
	return lvl * count;
}

const budgetShare = (value: number, budget: number) => (budget > 0 ? value / budget : 0);

export function difficulty(value: number, budget: number): { label: DifficultyLabel; pct: number } {
	const pct = budget > 0 ? value / budget : 0;
	const label = [...DIFFICULTY_BANDS].reverse().find(b => pct >= b.from)?.label ?? 'Trivial';
	return { label, pct };
}

export interface EncounterRating {
	budget: number;
	value: number;
	pct: number;
	label: DifficultyLabel;
	/** "4 of 8 monster levels". */
	total: string;
	warnings: string[];
}

/** Where each difficulty starts, as a share of the budget (`difficulty`). */
export const DIFFICULTY_BANDS: { label: DifficultyLabel; from: number }[] = [
	{ label: 'Trivial', from: 0 }, { label: 'Easy', from: 0.3 }, { label: 'Medium', from: 0.625 }, { label: 'Hard', from: 0.875 }, { label: 'Deadly', from: 1.125 }, { label: 'Very Deadly', from: 1.375 },
];

/** "1 level", "4.5 levels": what a group is worth, or a difficulty has to spend. */
export function levelsPhrase(n: number): string {
	const r = Math.round(n * 10) / 10;
	return `${r} ${r === 1 ? 'level' : 'levels'}`;
}

/** "a 6-level budget", "an 8-level budget": the article that reads right before a number. */
export function budgetPhrase(budget: number): string {
	const n = String(Math.round(budget));
	const an = /^8/.test(n) || /^1[18](\d{3})*$/.test(n);
	return `${an ? 'an' : 'a'} ${budget}-level budget`;
}

/** Who an encounter is rated against, as every game says it: "4 heroes, level 2", "3 heroes, levels 2/3" (core's). */
export { partyPhrase } from '../../core/party-levels';

/** Rate a list of monsters against party levels (one entry per hero). */
export function rateEncounter(groups: { monster: NimbleMonster; count: number }[], partyLevels: number[]): EncounterRating {
	const heroes = partyLevels.length || 1;
	const budget = partyLevels.reduce((a, b) => a + b, 0);
	const avg = partyLevels.length ? budget / heroes : 1;
	let value = 0;
	let nonMinions = 0;
	let hasLegendary = false;
	const warnings: string[] = [];
	for (const { monster, count } of groups) {
		if (count <= 0) continue;
		value += monsterValue(monster, count, avg, heroes);
		const role = monsterRole(monster);
		if (role === 'legendary') hasLegendary = true;
		if (role !== 'minion') nonMinions += count;
		if (monster.armor === 'medium' && avg < 3) warnings.push(`${monster.name} has ${armorLabel(monster.armor, monster.defense)}; the GM Guide holds armor back until level 3.`);
		if (monster.armor === 'heavy' && avg < 8) warnings.push(`${monster.name} has ${armorLabel(monster.armor, monster.defense)}; the GM Guide holds it back until level 8.`);
	}
	if (!hasLegendary && nonMinions && nonMinions / heroes > 3) {
		warnings.push(`${nonMinions} monsters for ${heroes} heroes: more than 3 per hero can swamp the party with attacks, whatever the budget says. Consider minions instead.`);
	} else if (!hasLegendary && nonMinions && nonMinions < heroes && budgetShare(value, budget) >= 0.75) {
		warnings.push(`Only ${nonMinions} monster${nonMinions === 1 ? '' : 's'} against ${heroes} heroes: few, strong monsters get focused down fast. The GM Guide suggests 1–3 per hero, or a legendary monster.`);
	}
	const { label, pct } = difficulty(value, budget);
	if (pct > 1.5) warnings.push('Over 150% of the budget: past Very Deadly.');
	const tenth = (n: number) => String(Math.round(n * 10) / 10);
	return { budget, value, pct, label, total: `${tenth(value)} of ${tenth(budget)} monster levels`, warnings };
}

// ----------------------------------------------------------------------------
// Balancing: the smallest edits that bring an encounter to a target difficulty
// ----------------------------------------------------------------------------

export type BalanceTarget = 'Easy' | 'Medium' | 'Hard' | 'Deadly';
/** Budget share at the middle of each band. */
export const BALANCE_TARGETS: Record<BalanceTarget, number> = { Easy: 0.5, Medium: 0.75, Hard: 1, Deadly: 1.25 };

export interface BalanceGroup {
	name: string;
	monster: NimbleMonster;
	count: number;
}

export type BalanceChange = FoeChange;

export interface BalanceSuggestion {
	changes: BalanceChange[];
	counts: { name: string; count: number }[];
	rating: EncounterRating;
}

/**
 * Suggest small edits (counts of the monsters already there, plus optional
 * extras like a matching minion type) that land the encounter in the target
 * band (core's balanceCounts). Legendary monsters are kept: they're usually the
 * point of the fight. Returns [] when the encounter is already on target.
 */
export function balanceEncounter(groups: BalanceGroup[], partyLevels: number[], target: BalanceTarget, extras: BalanceGroup[] = [], limit = 3): BalanceSuggestion[] {
	const heroes = Math.max(1, partyLevels.length);
	const all = [...groups, ...extras.filter(x => !groups.some(g => g.name === x.name)).map(x => ({ ...x, count: 0 }))];
	const items = all.map(g => {
		const role = monsterRole(g.monster);
		return { name: g.name, count: g.count, span: role === 'legendary' ? 0 : role === 'minion' ? Math.max(6, heroes * 2) : 3 };
	});
	return balanceCounts(items, target, BALANCE_TARGETS[target],
		counts => rateEncounter(all.map((g, k) => ({ monster: g.monster, count: counts[k] })), partyLevels),
		r => ({ label: r.label, share: r.pct, penalty: r.warnings.filter(w => !/armor/i.test(w)).length * 1.5 }), limit)
		.map(s => ({
			changes: s.changes, rating: s.rating,
			counts: all.map(g => ({ name: g.name, count: s.changes.find(c => c.name === g.name)?.to ?? g.count })).filter(x => x.count > 0),
		}));
}

// ----------------------------------------------------------------------------
// Tougher / weaker monsters: shift a stat block up or down a level.

/** The level `shift` steps away on Nimble's ladder (… 1/3, 1/2, 1, 2, 3 …): the builder's ladder (builder-math LEVELS). */
export function shiftLevel(level: number, shift: number): number {
	return stepLevel(level, shift);
}

/** When a monster has no level to read from: HP ×1.25 (or ÷1.25) a step, as before the GM Guide tables were built in. */
export const SHIFT_HP = 1.25;

export function shiftLabel(shift: number): string {
	return shift > 0 ? `+${shift}` : shift < 0 ? `−${Math.abs(shift)}` : '';
}

/**
 * A copy of `m` made `shift` levels tougher (positive) or weaker (negative),
 * the GM Guide's way: HP and attack damage move along the Monster Builder table
 * (the Legendary table for solos) from its level to the new one, so a glass
 * cannon stays one. Armor drops a step below the book's floor for it. Minions
 * are unchanged (they're valued by the party's level, and die to any hit).
 */
export function shiftMonster(m: NimbleMonster, shift: number): NimbleMonster {
	if (!shift || monsterRole(m) === 'minion') return m;
	const lvl = levelValue(m.level);
	const to = lvl === null ? null : shiftLevel(lvl, shift);
	const legendary = monsterRole(m) === 'legendary';
	let hp: number;
	let hpPerHero = m.hpPerHero;
	let armor = m.armor;
	let ratio = 1;
	if (lvl === null || to === null) {
		hp = Math.max(1, Math.round((m.hp || 0) * Math.pow(SHIFT_HP, shift)));
		if (hpPerHero) hpPerHero = Math.max(1, Math.round(hpPerHero * Math.pow(SHIFT_HP, shift)));
	} else if (legendary) {
		const perHero = m.hpPerHero ?? Math.max(1, Math.round((m.hp || 0) / 4));
		const r = relevelSolo({ level: lvl, hpPerHero: perHero, armor: m.armor ?? 'none' }, to);
		ratio = r.damageRatio;
		hpPerHero = m.hpPerHero ? r.hpPerHero : undefined;
		hp = m.hpPerHero ? m.hp * (r.hpPerHero / m.hpPerHero) : Math.max(1, Math.round((m.hp || 0) * (r.hpPerHero / perHero)));
		hp = Math.max(1, Math.round(hp));
	} else {
		const attacks = Math.max(1, Math.min(3, m.attacks?.length ?? 1));
		const r = relevelRegular({ level: lvl, hp: m.hp || 0, armor: m.armor ?? 'none', attacks }, to);
		hp = r.hp;
		armor = r.armor;
		ratio = r.damageRatio;
	}
	const steps = Math.abs(shift);
	const pct = m.hp ? Math.round(Math.abs(hp / m.hp - 1) * 100) : 0;
	const what = [`${shift > 0 ? '+' : '−'}${pct}% HP`];
	if (ratio !== 1) what.push(`attacks ${ratio > 1 ? 'up' : 'down'} to level ${formatLevel(to ?? 0)} damage`);
	if (armor !== m.armor) what.push(`${armor === 'none' ? 'no armor' : `${armor} armor`} (too early for ${m.armor})`);
	const note = {
		name: shift > 0 ? `Tougher (${shiftLabel(shift)} level${steps > 1 ? 's' : ''})` : `Weaker (${shiftLabel(shift)} level${steps > 1 ? 's' : ''})`,
		description: `${what.join(', ')}, from the GM Guide's monster tables.`,
	};
	return {
		...m,
		level: to === null ? m.level : formatLevel(to),
		hp,
		hpPerHero,
		armor,
		attacks: ratio === 1 ? m.attacks : m.attacks?.map(a => ({ ...a, raw: scaleAttack(a.raw, ratio) })),
		levelShift: (m.levelShift ?? 0) + shift,
		abilities: [note, ...(m.abilities ?? []).filter(a => !/^(Tougher|Weaker) \(/.test(a.name))],
	};
}

/** Tapping a pip: core's one rule for pips (core/pips.ts), here for Nimble's code. */
export { pipStep } from '../../core/pips';
