// Encounter state and every mutation of it. Views subscribe to 'changed' and
// re-render; nothing here touches the DOM. The rules themselves live in rules.ts.

import { Events } from 'obsidian';
import {
	ArmorType, CreatureRule, Encounter, EncounterCreature, EncounterPhase, HitDetails, NimbleMonster, NimbleStatblocksSettings, PartyMember, RuleWhen, Side, uid,
} from './types';
import {
	DamageMod, HpCommand, heroDamage, lastStandEffect, minionDie, minionKills, monsterDamage, monsterRole, parseHpCommand, scaledHp,
	shiftMonster,
} from './rules';
import { EffectBearer, EffectPrompt, retime, TurnEventResult, undoTurnEvent } from '../../core/tracker/effects';
import { applied as markRuleApplied, dueHitRules, dueRules, expiredRules, saveEnds } from '../../core/tracker/rules';
import { applyNimbleRuleEffects, commitHitRuleState, evaluateHitModifiers, hasPostHitEffects, scaleHitDamage, undoNimbleRule } from './rule-effects';
import { gainTempHp } from '../../core/tracker/hp';
import { dropCondition, findCondition, patchCondition, putCondition, runTurnBoundary } from '../../core/tracker/conditions';
import type { ConditionTiming, TurnBoundary } from '../../core/types';
import { heroesMissing } from '../../core/tracker/party';
import { conditionOffLine, conditionOnLine, joinLine, prependLogLine } from '../../core/tracker/log';
import { numberedLabel } from '../../core/tracker/labels';

export type HpThreshold = 'bloodied' | 'last-stand' | 'recovered' | null;

/** The next "<name>-N" label (core/tracker/labels.ts): one past the highest, so removing Goblin-1 never yields two Goblin-3s. */
export function nextLabel(existing: string[], name: string, used?: Record<string, number>): string {
	return numberedLabel(existing, name, { sep: '-' }, used);
}

/**
 * Parse quick HP entry without any armor rules. "7" or "-7" is damage, "+7"
 * heals, "=20" sets HP. Returns the new HP (clamped) or null.
 */
export function applyHpInput(input: string, current: number, max: number): number | null {
	const cmd = parseHpCommand(input);
	if (!cmd) return null;
	let next: number;
	if (cmd.kind === 'heal') next = current + cmd.amount;
	else if (cmd.kind === 'set') next = cmd.amount;
	else if (cmd.kind === 'temp') return null;
	else next = current - cmd.amount;
	return Math.max(0, Math.min(max, next));
}

/** Which legendary phase boundary (if any) an HP change crossed. */
export function crossedThreshold(before: number, after: number, max: number): HpThreshold {
	const half = max / 2;
	if (after === 0 && before > 0) return 'last-stand';
	if (after <= half && before > half) return 'bloodied';
	if (after > half && before <= half) return 'recovered';
	return null;
}

/**
 * What a hit does to a monster: armor first, then temp HP soaks what's left.
 * The store applies this and the HP pad previews it, so the two always agree.
 */
export function monsterHit(c: Pick<EncounterCreature, 'monster' | 'currentHp' | 'tempHp'>, amount: number, crit: boolean, opts: { autoArmor: boolean; mod?: DamageMod }): {
	/** After armor and Vulnerable/Resisted. */
	applied: number;
	/** Soaked by temp HP. */
	absorbed: number;
	/** What actually comes off HP. */
	taken: number;
	hp: number;
	breakdown: string;
} {
	const r = monsterDamage(c.monster.armor, amount, crit, { ...opts, defense: c.monster.defense });
	const absorbed = Math.min(c.tempHp ?? 0, r.applied);
	const taken = r.applied - absorbed;
	return { applied: r.applied, absorbed, taken, hp: Math.max(0, c.currentHp - taken), breakdown: r.breakdown };
}

/**
 * Full monster hit calculation including creature-rule modifiers (armor, Vulnerable/Resisted,
 * rule multipliers, temp HP, and breakdown). Shared by EncounterStore.applyHp and the HP pad.
 */
export function resolveMonsterHit(
	c: EncounterCreature,
	amount: number,
	crit: boolean,
	opts: { autoArmor: boolean; mod?: DamageMod; hit?: HitDetails; round?: number },
) {
	const mods = opts.hit ? evaluateHitModifiers(c, opts.hit, opts.round ?? 1, opts.mod) : null;
	const effectiveCrit = mods ? mods.crit : crit;
	const r = monsterHit(c, amount, effectiveCrit, { autoArmor: opts.autoArmor, mod: mods ? mods.mod : opts.mod });
	const applied = mods ? scaleHitDamage(r.applied, mods.mult) : r.applied;
	const absorbed = Math.min(c.tempHp ?? 0, applied);
	const taken = applied - absorbed;
	const hp = Math.max(0, c.currentHp - taken);
	const note = mods?.notes.length ? ` (${mods.notes.join(', ')})` : '';
	const preview = `${r.breakdown}${note}${mods?.mult !== undefined ? ` → ${applied}` : ''}`;
	const breakdown = r.breakdown !== String(r.applied) || note || mods?.mult !== undefined ? preview : undefined;
	return { crit: effectiveCrit, applied, absorbed, taken, hp, preview, breakdown, mods };
}

/** True when loading something else over this encounter would lose a fight: it has started, was ended mid-way, or someone is hurt. */
export interface FightGroup { monster: NimbleMonster; count: number }

/** The monsters still up, as rateEncounter takes them. */
export function fightGroups(enc: Encounter | null | undefined): FightGroup[] {
	return (enc?.creatures ?? []).filter(c => !isHero(c) && !isDown(c))
		.map(c => ({ monster: c.monster, count: isMinionGroup(c) ? c.alive ?? 0 : 1 }));
}

export function fightInProgress(enc: Encounter | null | undefined): boolean {
	if (!enc || !enc.creatures.length) return false;
	if ((enc.phase && enc.phase !== 'setup') || enc.paused) return true;
	return enc.creatures.some(c => isMinionGroup(c) ? (c.alive ?? 0) < (c.count ?? 0) : c.currentHp < c.maxHp || (c.wounds ?? 0) > 0);
}

/**
 * Whether two encounter states are the same fight at different moments.
 * Combatant ids survive saving and restoring, and are new for every freshly
 * loaded encounter, so they tell fights apart even in single-encounter mode,
 * where every encounter shares one id.
 */
export function sameFight(a: Encounter, b: Encounter): boolean {
	if (!a.creatures?.length || !b.creatures?.length) return a.id === b.id && !a.creatures?.length === !b.creatures?.length;
	const ids = new Set(a.creatures.map(c => c.id));
	return b.creatures.some(c => ids.has(c.id));
}

export const isMinionGroup = (c: EncounterCreature) => c.count !== undefined;
export const isHero = (c: EncounterCreature) => c.side === 'hero';
export const isTrapCreature = (c: EncounterCreature) => !isHero(c) && monsterRole(c.monster) === 'trap';

/**
 * A creature's name as it's shown. Monsters are saved numbered ("Goblin-1", nextLabel), but the number only
 * shows while two or more of that monster are in the fight: a lone one reads "Goblin". Heroes, minion groups
 * and monsters the GM renamed show their label as it is. Saved labels never change.
 */
export function shownLabel(c: EncounterCreature, creatures: readonly EncounterCreature[]): string {
	if (isHero(c) || isMinionGroup(c)) return c.label;
	const name = c.monster.name;
	if (!c.label.startsWith(`${name}-`) || !/^\d+$/.test(c.label.slice(name.length + 1))) return c.label;
	return creatures.some(o => o.id !== c.id && !isHero(o) && o.monster.name === name) ? c.label : name;
}
/** A legendary monster at 0 HP whose Last Stand hasn't been played yet is still in the fight. */
export const awaitingLastStand = (c: EncounterCreature) =>
	!isHero(c) && !isMinionGroup(c) && c.currentHp <= 0 && !!c.monster.lastStand && !c.lastStand && monsterRole(c.monster) === 'legendary';
export const isDown = (c: EncounterCreature) =>
	isMinionGroup(c) ? (c.alive ?? 0) <= 0
		: isHero(c) ? (c.wounds ?? 0) >= (c.maxWounds ?? 6)
			: isTrapCreature(c) ? (c.maxHp > 0 && c.currentHp <= 0)
				: c.currentHp <= 0 && !awaitingLastStand(c);

/** Heroes in the encounter who can still take damage (living or Dying, not dead). */
export function eligibleHeroTargets(creatures: readonly EncounterCreature[]): EncounterCreature[] {
	return creatures.filter(c => isHero(c) && !isDown(c));
}

/** True when a living monster has an active `act-first` rule (acts before heroes at round start). */
export function hasActFirst(c: EncounterCreature): boolean {
	return !isHero(c) && !isTrapCreature(c) && !isDown(c) && !!c.rules?.some(r =>
		r.effects.some(e => e.kind === 'act-first')
		&& (r.when === 'fight-start' || r.when === 'round-start' || !!r.state?.applied),
	);
}

/** The next living monster with `act-first` that hasn't acted this round. */
export function nextActFirst(enc: Encounter, skipId?: string): EncounterCreature | undefined {
	return enc.creatures.find(c => c.id !== skipId && hasActFirst(c) && !c.done);
}

/** Whoever is on the card now (Encounter.acting), if they're still in the encounter. */
export function actingCreature(enc: Encounter): EncounterCreature | undefined {
	return enc.acting ? enc.creatures.find(c => c.id === enc.acting) : undefined;
}

/** The legendary monster still in the fight, if any (it acts after each hero's turn). */
export function legendaryUp(enc: Encounter): EncounterCreature | undefined {
	return enc.creatures.find(c => !isHero(c) && !isMinionGroup(c) && monsterRole(c.monster) === 'legendary' && !isDown(c));
}

/** The monsters' side's next: the first monster still to act, in the list's order (a legendary has no turn of its own there). */
export function nextMonster(enc: Encounter, except?: string): EncounterCreature | undefined {
	return enc.creatures.find(c => !isHero(c) && !isTrapCreature(c) && !c.done && !isDown(c) && c.id !== except && monsterRole(c.monster) !== 'legendary');
}

/** Heroes who haven't gone this round (and can). */
export function heroesToAct(enc: Encounter): EncounterCreature[] {
	return enc.creatures.filter(c => isHero(c) && !c.done && !isDown(c));
}

/** Nimble Initiative: 1–9 starts with one action, 10–19 with two, 20 or more with all three. */
export function initiativeActions(roll: number): number {
	return roll >= 20 ? 3 : roll >= 10 ? 2 : 1;
}

/**
 * What the players said at the table when a hero is hit, as the keypad's quiet chips: Defend takes the
 * Armor of whoever is hit off the damage (not on a crit); Interpose sends the hit to a friend. Each costs
 * the one who does it an action off their next turn.
 */
export interface HeroReaction {
	defend?: boolean;
	/** The friend who steps in and takes it, or `true` when the clicked hero itself interposes. */
	interpose?: string | boolean;
}

/** Damage after a Defend: the defender's Defense off, nothing off a crit. */
export function defendedDamage(amount: number, armor: number | undefined, crit: boolean): number {
	return crit ? amount : Math.max(0, amount - Math.max(0, armor ?? 0));
}

/** One step of the turn flow, kept in memory so Back can undo it. */
interface FlowStep {
	encId: string;
	prev: {
		round?: number;
		phase?: EncounterPhase;
		acting?: string;
		beat?: { after: string };
		done: Record<string, boolean>;
		actions: Record<string, number | undefined>;
		rules: Record<string, CreatureRule[] | undefined>;
		armor: Record<string, { armor: ArmorType; defense?: number }>;
	};
	results: TurnEventResult[];
}

export interface HpResult {
	crossed: HpThreshold;
	/** Working shown to the GM: "15 − 10 (Medium armor) = 5". */
	breakdown?: string;
	events: string[];
}

/** A creature rule that is due to prompt the GM. */
export interface RulePromptEvent {
	creatureId: string;
	ruleId: string;
	reason: 'trigger' | 'save-ends';
	/** Hero who made the triggering hit (pre-selected in reflect / hero-condition prompts). */
	attackerId?: string;
	/** Raw damage of the triggering hit (default for reflect when amount is omitted). */
	hitAmount?: number;
}

export interface EncounterTemplate {
	name: string;
	monsters: { monster: NimbleMonster; count: number; sourceFile?: string }[];
	/** Add the party's heroes too. */
	withParty?: boolean;
}

export class EncounterStore extends Events {
	constructor(private settings: () => NimbleStatblocksSettings, private persist: () => Promise<void>,
		private defaults: () => { level: number; heroes: number } = () => ({ level: 1, heroes: 4 })) {
		super();
	}

	private get s() { return this.settings(); }

	private commit(): void {
		void this.persist();
		this.trigger('changed');
	}

	get encounters(): Encounter[] { return this.s.encounters; }

	get active(): Encounter | null {
		const id = this.s.activeEncounterId;
		return (id && this.s.encounters.find(e => e.id === id)) || null;
	}

	/** Heroes in the party, or the default size when no party is set up. */
	partySize(enc?: Encounter | null): number {
		const heroesHere = enc?.creatures.filter(isHero).length ?? 0;
		return heroesHere || this.s.party.length || this.defaults().heroes || this.s.defaultPartySize || 4;
	}

	/** In single-encounter mode there is always exactly one active encounter. */
	ensureActive(): Encounter | null {
		if (this.s.multipleEncounters) return this.active;
		if (this.s.encounters.length === 0) {
			this.s.encounters = [this.blank('Current Encounter', 'single-encounter')];
			this.s.activeEncounterId = 'single-encounter';
			void this.persist();
		} else if (!this.active) {
			this.s.activeEncounterId = this.s.encounters[0].id;
			void this.persist();
		}
		return this.active;
	}

	private blank(name: string, id = uid()): Encounter {
		return { id, name, creatures: [], round: 1, phase: 'setup', log: [] };
	}

	/** The encounters, for putting away with their campaign (core/campaigns.ts). */
	take(): { encounters: Encounter[]; activeEncounterId: string | null } {
		return { encounters: this.s.encounters, activeEncounterId: this.s.activeEncounterId };
	}

	/** Swap in another campaign's encounters (undefined: none yet), and redraw. */
	put(saved: unknown): void {
		const v = (saved && typeof saved === 'object' ? saved : {}) as { encounters?: unknown; activeEncounterId?: unknown };
		this.s.encounters = Array.isArray(v.encounters) ? v.encounters as Encounter[] : [];
		this.s.activeEncounterId = typeof v.activeEncounterId === 'string' ? v.activeEncounterId : null;
		this.ensureActive();
		this.commit();
	}

	setActive(id: string | null): void {
		this.s.activeEncounterId = id;
		this.commit();
	}

	create(name: string): Encounter {
		const enc = this.blank(name);
		this.s.encounters.push(enc);
		this.s.activeEncounterId = enc.id;
		this.commit();
		return enc;
	}

	delete(id: string): void {
		this.s.encounters = this.s.encounters.filter(e => e.id !== id);
		if (this.s.activeEncounterId === id) this.s.activeEncounterId = this.s.encounters[0]?.id ?? null;
		this.commit();
	}

	clear(encId: string): void {
		const enc = this.find(encId);
		if (!enc) return;
		enc.creatures = [];
		enc.round = 1;
		enc.phase = 'setup';
		enc.log = [];
		delete enc.paused; // or the emptied encounter would still offer "Resume round N"
		delete enc.acting;
		delete enc.beat;
		this.forgetSteps(enc.id);
		this.commit();
	}

	rename(encId: string, name: string): void {
		const enc = this.find(encId);
		if (!enc || !name.trim()) return;
		enc.name = name.trim();
		this.commit();
	}

	find(encId: string): Encounter | undefined {
		return this.s.encounters.find(e => e.id === encId);
	}

	creature(encId: string, creatureId: string): EncounterCreature | undefined {
		return this.find(encId)?.creatures.find(c => c.id === creatureId);
	}

	// ------------------------------------------------------------------------
	// Adding combatants

	private newMonster(enc: Encounter, monster: NimbleMonster, sourceFile?: string): EncounterCreature {
		const hp = scaledHp(monster, this.partySize(enc));
		const rules = monster.rules?.length
			? (JSON.parse(JSON.stringify(monster.rules)) as CreatureRule[]).map(({ state: _s, ...r }) => r)
			: undefined;
		const isTrap = monsterRole(monster) === 'trap';
		return {
			id: uid(),
			side: 'monster',
			monster: JSON.parse(JSON.stringify(monster)) as NimbleMonster,
			label: nextLabel(enc.creatures.map(c => c.label), monster.name, enc.labelsUsed ??= {}),
			currentHp: hp,
			maxHp: hp,
			sourceFile,
			conditions: [],
			...(rules ? { rules } : {}),
			...(isTrap && monster.trapTimer && monster.trapTimer > 0 ? { trapTimerLeft: monster.trapTimer } : {}),
		};
	}

	/** Insert `count` of `monster` at `pos` (minions join an existing group or create one at `pos`). */
	private insertMonsters(enc: Encounter, monster: NimbleMonster, sourceFile: string | undefined, count: number, pos = enc.creatures.length): EncounterCreature[] {
		if (!Number.isFinite(count) || count <= 0) return [];
		if (monsterRole(monster) === 'minion') {
			let group = enc.creatures.find(c => isMinionGroup(c) && c.monster.name === monster.name);
			if (group) {
				group.count = (group.count ?? 0) + count;
				group.alive = (group.alive ?? 0) + count;
			} else {
				group = { ...this.newMonster(enc, monster, sourceFile), label: monster.name, count, alive: count };
				enc.creatures.splice(pos, 0, group);
			}
			group.currentHp = group.alive!;
			group.maxHp = group.count!;
			return [group];
		}
		const added: EncounterCreature[] = [];
		for (let i = 0; i < count; i++) added.push(this.newMonster(enc, monster, sourceFile));
		enc.creatures.splice(pos, 0, ...added);
		return added;
	}

	/** Adds `count` of a monster to an encounter (the active one by default). Minions join one group. */
	add(monster: NimbleMonster, sourceFile?: string, count = 1, encId?: string): EncounterCreature[] {
		const enc = encId ? this.find(encId) : this.ensureActive();
		if (!enc || !Number.isFinite(count) || count <= 0) return [];
		const added = this.insertMonsters(enc, monster, sourceFile, count);
		if (monsterRole(monster) === 'minion') {
			this.log(enc, `${count} × ${monster.name} join${count === 1 ? 's' : ''} the fight`, false);
		} else if (enc.phase && enc.phase !== 'setup') {
			this.log(enc, joinLine(added.map(c => shownLabel(c, enc.creatures))), false);
		}
		this.commit();
		return added;
	}

	addHero(member: PartyMember, encId?: string): EncounterCreature | null {
		const enc = encId ? this.find(encId) : this.ensureActive();
		if (!enc) return null;
		const existing = enc.creatures.find(c => c.heroId === member.id);
		if (existing) return existing;
		const hero: EncounterCreature = {
			id: uid(),
			side: 'hero',
			heroId: member.id,
			monster: { name: member.name, armor: 'none', hp: member.maxHp, movement: '6', type: member.className, level: member.level },
			label: member.name,
			currentHp: member.maxHp,
			maxHp: member.maxHp,
			conditions: [],
			wounds: 0,
			maxWounds: member.maxWounds || 6,
			actions: 3,
			defense: member.defense,
		};
		// Heroes act first in Nimble, so keep them at the top.
		const firstMonster = enc.creatures.findIndex(c => !isHero(c));
		if (firstMonster === -1) enc.creatures.push(hero);
		else enc.creatures.splice(firstMonster, 0, hero);
		this.commit();
		return hero;
	}

	/** Adds every party member who isn't already in the encounter. */
	addParty(encId?: string): number {
		const enc = encId ? this.find(encId) : this.ensureActive();
		if (!enc) return 0;
		const missing = heroesMissing(this.s.party, enc.creatures.filter(isHero).map(c => ({ heroId: c.heroId, name: c.monster.name })));
		for (const m of missing) this.addHero(m, enc.id);
		return missing.length;
	}

	/** Load a prepared encounter: a new tracker encounter (multi mode) or a fresh active one (single mode). */
	loadTemplate(t: EncounterTemplate, sourcePath?: string): Encounter | null {
		let enc: Encounter | null;
		if (this.s.multipleEncounters) {
			enc = this.blank(t.name);
			this.s.encounters.push(enc);
			this.s.activeEncounterId = enc.id;
		} else {
			enc = this.ensureActive();
			if (!enc) return null;
			Object.assign(enc, this.blank(t.name, enc.id));
			delete enc.paused;
		}
		enc.sourcePath = sourcePath;
		if (t.withParty) for (const m of this.s.party) this.addHero(m, enc.id);
		for (const g of t.monsters) this.add(g.monster, g.sourceFile, g.count, enc.id);
		this.log(enc, `Encounter loaded: ${t.name}`, false);
		this.commit();
		return enc;
	}

	remove(encId: string, creatureId: string): void {
		const enc = this.find(encId);
		if (!enc) return;
		enc.creatures = enc.creatures.filter(c => c.id !== creatureId);
		if (enc.acting === creatureId) { delete enc.acting; delete enc.beat; }
		if (enc.beat?.after === creatureId) delete enc.beat;
		this.commit();
	}

	renameCreature(encId: string, creatureId: string, label: string): void {
		const c = this.creature(encId, creatureId);
		if (!c || !label.trim()) return;
		c.label = label.trim();
		this.commit();
	}

	/** @deprecated kept for older callers; use renameCreature */
	renameLabel(encId: string, creatureId: string, label: string): void {
		this.renameCreature(encId, creatureId, label);
	}

	/** Make a monster tougher or weaker by a level; current HP scales in proportion. */
	shiftLevel(encId: string, creatureId: string, delta: number): void {
		const c = this.creature(encId, creatureId);
		if (!c || isHero(c) || isMinionGroup(c)) return;
		const before = c.maxHp || 1;
		c.monster = shiftMonster(c.monster, delta);
		const enc = this.find(encId);
		c.maxHp = c.monster.hpPerHero ? scaledHp(c.monster, this.partySize(enc)) : c.monster.hp;
		c.currentHp = Math.max(0, Math.round(c.currentHp * (c.maxHp / before)));
		if (enc) this.log(enc, `${shownLabel(c, enc.creatures)} is now ${delta > 0 ? 'tougher' : 'weaker'} (level ${c.monster.level})`, false);
		this.commit();
	}

	duplicate(encId: string, creatureId: string): EncounterCreature | null {
		const c = this.creature(encId, creatureId);
		if (!c || isHero(c)) return null;
		return this.add(c.monster, c.sourceFile, 1, encId)[0] ?? null;
	}

	// ------------------------------------------------------------------------
	// HP

	/** Sets HP directly (no armor rules) and reports which phase was crossed. */
	setHp(encId: string, creatureId: string, hp: number): HpThreshold {
		const c = this.creature(encId, creatureId);
		if (!c) return null;
		const before = c.currentHp;
		c.currentHp = Math.max(0, Math.min(c.maxHp, Math.round(hp)));
		if (isMinionGroup(c)) c.alive = c.currentHp;
		this.commit();
		return crossedThreshold(before, c.currentHp, c.maxHp);
	}

	adjustHp(encId: string, creatureId: string, delta: number): HpThreshold {
		const c = this.creature(encId, creatureId);
		if (!c) return null;
		return this.setHp(encId, creatureId, c.currentHp + delta);
	}

	/** Apply a typed command ("12", "12!", "+5", "=20", "t5") with Nimble rules for this combatant. */
	applyHp(encId: string, creatureId: string, cmd: HpCommand, hit?: HitDetails): HpResult {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c) return { crossed: null, events: [] };
		const events: string[] = [];
		let breakdown: string | undefined;
		const before = c.currentHp;

		if (isMinionGroup(c)) {
			const alive = c.alive ?? 0;
			if (cmd.kind === 'damage') {
				const die = minionDie(c.monster);
				const kills = Math.min(alive, minionKills(cmd.amount, die, this.s.minionOverkill));
				c.alive = alive - kills;
				breakdown = kills > 1 ? `${cmd.amount} damage ÷ d${die} = ${kills} down` : kills === 1 ? '1 down' : undefined;
				if (kills) events.push(`${kills} ${c.monster.name}${kills === 1 ? '' : 's'} down (${c.alive} left)`);
			} else if (cmd.kind === 'heal') {
				c.alive = Math.min(c.count ?? 0, alive + cmd.amount);
			} else if (cmd.kind === 'set') {
				c.alive = Math.max(0, Math.min(c.count ?? 0, cmd.amount));
			}
			c.currentHp = c.alive ?? 0;
		} else if (isHero(c)) {
			if (cmd.kind === 'damage') {
				let amount = cmd.amount;
				if (c.tempHp) {
					const absorbed = Math.min(c.tempHp, amount);
					c.tempHp -= absorbed;
					amount -= absorbed;
				}
				const r = heroDamage(c.currentHp, c.wounds ?? 0, c.maxWounds ?? 6, amount, !!cmd.crit);
				c.currentHp = r.hp;
				c.wounds = r.wounds;
				events.push(...r.events.map(e => `${shownLabel(c, enc.creatures)} ${e}`));
				if (!r.events.length) events.push(`${shownLabel(c, enc.creatures)} takes ${amount}${cmd.crit ? ' (crit)' : ''} → ${c.currentHp}/${c.maxHp}`);
			} else if (cmd.kind === 'heal') {
				const was = c.currentHp;
				c.currentHp = Math.min(c.maxHp, c.currentHp + cmd.amount);
				events.push(`${shownLabel(c, enc.creatures)} heals ${c.currentHp - was}${was === 0 && c.currentHp > 0 ? ' and is no longer Dying' : ''}`);
			} else if (cmd.kind === 'set') {
				c.currentHp = Math.max(0, Math.min(c.maxHp, cmd.amount));
			} else if (cmd.kind === 'temp') {
				c.tempHp = gainTempHp(c.tempHp, cmd.amount);
			}
		} else {
			if (cmd.kind === 'damage') {
				const round = enc.round ?? 1;
				const effectiveHit: HitDetails | undefined = this.s.creatureRules ? { ...hit, amount: cmd.amount, crit: !!cmd.crit } : undefined;
				const res = resolveMonsterHit(c, cmd.amount, !!cmd.crit, { autoArmor: this.s.autoArmor, mod: cmd.type, hit: effectiveHit, round });
				if (c.tempHp) c.tempHp -= res.absorbed;
				c.currentHp = res.hp;
				breakdown = res.breakdown;
				events.push(`${shownLabel(c, enc.creatures)} takes ${res.taken}${res.crit ? ' (crit)' : ''}${breakdown ? ` [${breakdown}]` : ''} → ${c.currentHp}/${c.maxHp}`);
				if (c.currentHp === 0 && before > 0 && !(monsterRole(c.monster) === 'legendary' && c.monster.lastStand && !c.lastStand)) {
					events.push(`${shownLabel(c, enc.creatures)} is defeated`);
				}
				if (effectiveHit && res.mods) {
					commitHitRuleState(c, effectiveHit, round, res.crit);
					const due = dueHitRules(c.rules, { ...effectiveHit, crit: res.crit }, c.hitsTotal ?? 1, c.hitsInRound ?? 1).filter(hasPostHitEffects);
					for (const rule of due) {
						this.pendingRules.push({ creatureId: c.id, ruleId: rule.id, reason: 'trigger', attackerId: effectiveHit.attackerId, hitAmount: cmd.amount });
					}
				}
			} else if (cmd.kind === 'heal') {
				c.currentHp = Math.min(c.maxHp, c.currentHp + cmd.amount);
				events.push(`${shownLabel(c, enc.creatures)} regains ${cmd.amount} → ${c.currentHp}/${c.maxHp}`);
			} else if (cmd.kind === 'set') {
				c.currentHp = Math.max(0, Math.min(c.maxHp, cmd.amount));
			} else if (cmd.kind === 'temp') {
				c.tempHp = gainTempHp(c.tempHp, cmd.amount);
			}
		}

		for (const e of events) this.log(enc, e, false);
		const crossed = isMinionGroup(c) || isHero(c) ? null : crossedThreshold(before, c.currentHp, c.maxHp);
		if (crossed === 'bloodied') {
			this.log(enc, `${shownLabel(c, enc.creatures)} is Bloodied`, false);
			this.queueRules(enc, c, 'bloodied');
		}
		if (crossed === 'last-stand') {
			if (c.monster.lastStand && !c.lastStand) this.log(enc, `${shownLabel(c, enc.creatures)} reaches 0 HP: Last Stand`, false);
			this.queueRules(enc, c, 'zero-hp');
		}
		this.commit();
		this.flushRules(enc);
		return { crossed, breakdown, events };
	}

	/**
	 * A hit on a hero with the players' answer (the keypad's Defend and Interpose chips): Interpose sends
	 * it to the friend, Defend takes the Armor of whoever takes it off (not a crit), and each reaction costs
	 * the one who made it an action off their next turn. Nothing is asked; the table already said it.
	 */
	heroHit(encId: string, creatureId: string, cmd: HpCommand, react: HeroReaction): HpResult {
		const enc = this.find(encId);
		const hit = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !hit || cmd.kind !== 'damage') return this.applyHp(encId, creatureId, cmd);
		const friend = typeof react.interpose === 'string' ? enc.creatures.find(x => x.id === react.interpose && isHero(x)) : undefined;
		const target = friend ?? hit;
		const spend = (c: EncounterCreature) => { c.actions = Math.max(0, (c.actions ?? 3) - 1); };
		let amount = cmd.amount;
		const said: string[] = [];
		if (friend) { spend(friend); said.push(`${friend.label} interposes for ${hit.label}`); }
		else if (react.interpose === true) { spend(target); said.push(`${shownLabel(target, enc.creatures)} interposes`); }
		if (react.defend) {
			amount = defendedDamage(amount, target.defense, !!cmd.crit);
			spend(target);
			said.push(cmd.crit ? `${target.label} defends (a crit: Defense doesn't help)` : `${target.label} defends (−${target.defense ?? 0})`);
		}
		for (const s of said) this.log(enc, s, false);
		const r = this.applyHp(encId, target.id, { ...cmd, amount });
		const working = react.defend && !cmd.crit ? `${cmd.amount} − ${target.defense ?? 0} Defense = ${amount}` : undefined;
		return { ...r, breakdown: working ?? r.breakdown };
	}

	setAlive(encId: string, creatureId: string, alive: number): void {
		const c = this.creature(encId, creatureId);
		if (!c || !isMinionGroup(c)) return;
		c.alive = Math.max(0, Math.min(c.count ?? 0, alive));
		c.currentHp = c.alive;
		this.commit();
	}

	/** Legendary at 0 HP: apply what its Last Stand text says (regain HP per hero, or a final damage pool). */
	applyLastStand(encId: string, creatureId: string): string | null {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c || c.lastStand) return null; // a Last Stand happens once
		const effect = lastStandEffect(c.monster.lastStand, this.partySize(enc));
		c.lastStand = true;
		let msg = `${shownLabel(c, enc.creatures)} makes a Last Stand`;
		if (effect) {
			c.currentHp = effect.hp;
			c.maxHp = Math.max(c.maxHp, effect.hp);
			if (effect.armor) {
				c.monster.armor = effect.armor;
				// A Monsters & More monster's Defense follows: the number the text gives, or its armor's.
				if (effect.defense !== undefined) c.monster.defense = effect.defense;
				else if (c.monster.defense !== undefined) c.monster.defense = effect.armor === 'heavy' ? 20 : effect.armor === 'medium' ? 10 : 0;
			}
			const now = !effect.armor ? '' : c.monster.defense ? `, now Defense ${c.monster.defense}` : `, now ${effect.armor === 'none' ? 'no' : effect.armor} armor`;
			msg += effect.kind === 'regain' ? ` and regains ${effect.hp} HP${now}` : ` (${effect.hp} more damage to finish${now})`;
		}
		this.log(enc, msg, false);
		this.commit();
		return msg;
	}

	// ------------------------------------------------------------------------
	// Heroes

	setWounds(encId: string, creatureId: string, wounds: number): void {
		const c = this.creature(encId, creatureId);
		if (!c) return;
		c.wounds = Math.max(0, Math.min(c.maxWounds ?? 6, wounds));
		this.commit();
	}

	setActions(encId: string, creatureId: string, actions: number): void {
		const c = this.creature(encId, creatureId);
		if (!c) return;
		c.actions = Math.max(0, Math.min(3, actions));
		this.commit();
	}

	setNote(encId: string, creatureId: string, note: string): void {
		const c = this.creature(encId, creatureId);
		if (!c) return;
		c.note = note.trim() || undefined;
		this.commit();
	}

	// ------------------------------------------------------------------------
	// Conditions

	/**
	 * Put a condition on a combatant, with its timing (a preset's, your own
	 * condition's, or the GM's: core/tracker/effects.ts). `sourceId` is who
	 * caused it, for one that counts down on their side's turn.
	 */
	addCondition(encId: string, creatureId: string, name: string, opts: { rounds?: number; value?: number; timing?: ConditionTiming; sourceId?: string } = {}): void {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c) return;
		const src = opts.sourceId ? enc.creatures.find(x => x.id === opts.sourceId) : undefined;
		// Nimble's sides have no one current turn, so nothing is skipped: "1 round" ends when its turn is marked done.
		const { applied } = putCondition(c.conditions, name, opts, { bearerId: c.id, source: src ? { id: src.id, label: shownLabel(src, enc.creatures) } : undefined });
		this.log(enc, conditionOnLine(shownLabel(c, enc.creatures), applied.name, applied.value, applied.rounds), false);
		this.commit();
	}

	removeCondition(encId: string, creatureId: string, name: string): void {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		const was = c && findCondition(c.conditions, name);
		if (!enc || !c || !was) return;
		c.conditions = dropCondition(c.conditions, name) ?? c.conditions;
		this.log(enc, conditionOffLine(shownLabel(c, enc.creatures), was.name), false);
		this.commit();
	}

	updateCondition(encId: string, creatureId: string, name: string, patch: { rounds?: number | null; value?: number | null }): void {
		const c = this.creature(encId, creatureId);
		const cond = c && findCondition(c.conditions, name);
		if (!cond) return;
		patchCondition(cond, patch);
		this.commit();
	}

	/** Change how long a condition lasts and what it does each turn (the condition editor, from its chip). */
	retimeCondition(encId: string, creatureId: string, name: string, timing: ConditionTiming, sourceId?: string): void {
		const enc = this.find(encId);
		const conds = enc?.creatures.find(x => x.id === creatureId)?.conditions;
		const cond = conds && findCondition(conds, name);
		if (!enc || !cond) return;
		const src = sourceId ? enc.creatures.find(x => x.id === sourceId) : undefined;
		retime(cond, timing, { bearerId: creatureId, source: src ? { id: src.id, label: shownLabel(src, enc.creatures) } : undefined });
		this.commit();
	}

	/**
	 * A turn boundary for one creature, by core's rules (core/tracker/effects.ts):
	 * conditions count down and end, and what they ask (damage, saves, reminders)
	 * goes out as an 'effects' event once the change is saved.
	 */
	private boundary(enc: Encounter, creatureId: string, when: TurnBoundary): TurnEventResult {
		const r = runTurnBoundary(enc.creatures, isDown, { combatantId: creatureId, when, round: enc.round ?? 1 });
		// What ran out on someone else (counting on this creature's turn) goes in the log.
		for (const e of r.expired) {
			if (e.bearerId === creatureId) continue;
			const bearer = enc.creatures.find(c => c.id === e.bearerId);
			this.log(enc, `${bearer ? shownLabel(bearer, enc.creatures) : '?'}: ${e.condition.name} wore off`, false);
		}
		this.pendingEffects.push(...r.prompts);
		this.recording?.push(r);
		const actor = enc.creatures.find(c => c.id === creatureId);
		if (actor && !isHero(actor) && !isDown(actor)) {
			if (when === 'start') {
				this.queueRules(enc, actor, 'turn-start');
			} else {
				this.expireCreatureRules(enc, actor, 'turn-end');
				if (this.s.creatureRules) {
					for (const rule of saveEnds(actor.rules)) {
						// Condition effects already carry their own save-ends prompt on the target.
						if (rule.effects.some(e => e.kind === 'condition') && !rule.state?.undo) continue;
						this.pendingRules.push({ creatureId: actor.id, ruleId: rule.id, reason: 'save-ends' });
					}
				}
				this.queueRules(enc, actor, 'turn-end');
			}
		}
		return r;
	}

	/** The start of a side's turn: every creature on it that's still up and hasn't already acted. */
	private sideStarts(enc: Encounter, side: 'heroes' | 'monsters'): void {
		for (const c of enc.creatures) {
			if (side === 'monsters' && isTrapCreature(c)) continue;
			if ((side === 'heroes') === isHero(c) && !isDown(c) && !c.done) this.boundary(enc, c.id, 'start');
		}
	}

	private pendingEffects: EffectPrompt[] = [];
	private pendingRules: RulePromptEvent[] = [];
	private pendingTraps: string[] = [];

	private queueRules(enc: Encounter, c: EncounterCreature, when: RuleWhen): void {
		if (!this.s.creatureRules || !c.rules?.length) return;
		for (const r of dueRules(c.rules, when, enc.round ?? 1)) {
			if (r.effects.length && r.effects.every(e => e.kind === 'act-first')) {
				if (!r.state?.applied) markRuleApplied(r);
				continue;
			}
			this.pendingRules.push({ creatureId: c.id, ruleId: r.id, reason: 'trigger' });
		}
	}

	private expireCreatureRules(enc: Encounter, c: EncounterCreature, at: 'round-start' | 'turn-end'): void {
		if (!this.s.creatureRules || !c.rules?.length) return;
		const gone = expiredRules(c.rules, at);
		if (!gone.length) return;
		const goneIds = new Set(gone.map(r => r.id));
		for (const r of gone) {
			const undid = undoNimbleRule(c, r);
			this.log(enc, `${shownLabel(c, enc.creatures)}: ${r.name} ended${undid ? ` (${undid})` : ''}`, false);
		}
		c.rules = c.rules.filter(r => !goneIds.has(r.id));
	}

	private flushRules(enc: Encounter): void {
		const events = this.pendingRules;
		this.pendingRules = [];
		if (events.length && this.s.creatureRules) this.trigger('rules', enc.id, events);
		const traps = this.pendingTraps;
		this.pendingTraps = [];
		if (traps.length && this.s.creatureRules) this.trigger('trap-ready', enc.id, traps);
	}

	/** Save, then hand what conditions ask to whoever listens ('effects': the encounter's id and the prompts). */
	private commitTurn(enc: Encounter): void {
		const prompts = this.pendingEffects;
		this.pendingEffects = [];
		this.commit();
		if (prompts.length) this.trigger('effects', enc.id, prompts);
		this.flushRules(enc);
	}

	// ------------------------------------------------------------------------
	// Creature rules (opt-in via settings.creatureRules)

	/** Insert summoned creatures immediately after `afterId` (minions join or create their group). */
	private summonAfter(enc: Encounter, afterId: string, monster: NimbleMonster, sourceFile: string | undefined, count: number): void {
		const idx = enc.creatures.findIndex(x => x.id === afterId);
		this.insertMonsters(enc, monster, sourceFile, count, idx >= 0 ? idx + 1 : enc.creatures.length);
	}

	/** Apply a fired rule's effects, record its use/duration, and remove it if spent. */
	applyRule(
		encId: string,
		creatureId: string,
		ruleId: string,
		opts: {
			amounts?: Record<number, number>;
			heroId?: string;
			hitAmount?: number;
			resolveMonster?: (name: string) => { monster: NimbleMonster; sourceFile?: string } | undefined;
		} = {},
	): string | null {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		const rule = c?.rules?.find(r => r.id === ruleId);
		if (!enc || !c || !rule) return null;
		const hero = opts.heroId ? enc.creatures.find(x => x.id === opts.heroId) : undefined;
		if (rule.effects.length > 0 && rule.effects.every(e => e.target === 'hero' || e.kind === 'reflect') && !hero) return null;
		const changes = applyNimbleRuleEffects(c, rule, {
			amounts: opts.amounts,
			hero,
			heroLabel: hero ? shownLabel(hero, enc.creatures) : undefined,
			hitAmount: opts.hitAmount,
		});
		this.runSummons(enc, c, rule, opts.amounts, opts.resolveMonster, changes);
		const spent = markRuleApplied(rule);
		if (spent) c.rules = c.rules?.filter(r => r.id !== ruleId);
		const msg = `${shownLabel(c, enc.creatures)} — ${rule.name}${changes.length ? `: ${changes.join(', ')}` : ''}${spent ? ' (spent)' : ''}`;
		this.log(enc, msg, false);
		this.commit();
		return msg;
	}

	private runSummons(
		enc: Encounter,
		c: EncounterCreature,
		rule: CreatureRule,
		amounts: Record<number, number> | undefined,
		resolveMonster: ((name: string) => { monster: NimbleMonster; sourceFile?: string } | undefined) | undefined,
		changes: string[],
	): void {
		for (const [i, eff] of rule.effects.entries()) {
			if (eff.kind !== 'summon') continue;
			const name = eff.text?.trim();
			if (!name) continue;
			const n = amounts?.[i] !== undefined
				? Math.max(0, Math.round(amounts[i]))
				: Math.max(1, eff.amount ?? 1) * (eff.perHero ? this.partySize(enc) : 1);
			if (!Number.isFinite(n) || n <= 0) continue;
			const found = resolveMonster?.(name);
			const monster: NimbleMonster = found?.monster ?? { name, hp: 10, armor: 'none', movement: '6' };
			this.summonAfter(enc, c.id, monster, found?.sourceFile, n);
			changes.push(`summoned ${n} × ${monster.name}`);
		}
	}

	/** Trigger an armed trap: apply optional damage and any trap rules to the picked hero, then spend or re-arm it. */
	triggerTrap(
		encId: string,
		creatureId: string,
		opts: {
			heroId?: string;
			damage?: number;
			resolveMonster?: (name: string) => { monster: NimbleMonster; sourceFile?: string } | undefined;
		} = {},
	): string | null {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c || !isTrapCreature(c)) return null;
		const hero = opts.heroId ? enc.creatures.find(x => x.id === opts.heroId) : undefined;
		const heroLabel = hero ? shownLabel(hero, enc.creatures) : undefined;
		const changes: string[] = [];
		if (hero && opts.damage && opts.damage > 0) {
			this.applyHp(encId, hero.id, { kind: 'damage', amount: opts.damage });
			changes.push(`${opts.damage} damage to ${heroLabel}`);
		}
		for (const rule of [...(c.rules ?? [])]) {
			const rChanges = applyNimbleRuleEffects(c, rule, { hero, heroLabel });
			this.runSummons(enc, c, rule, undefined, opts.resolveMonster, rChanges);
			changes.push(...rChanges);
			if (markRuleApplied(rule)) c.rules = c.rules?.filter(r => r.id !== rule.id);
		}
		if (c.monster.trapReset === 'rearm') {
			c.trapSpent = false;
			c.trapDisarmed = false;
			if (c.monster.trapTimer && c.monster.trapTimer > 0) c.trapTimerLeft = c.monster.trapTimer;
		} else {
			c.trapSpent = true;
			delete c.trapTimerLeft;
		}
		const msg = `${shownLabel(c, enc.creatures)} triggered${heroLabel ? ` on ${heroLabel}` : ''}${changes.length ? `: ${changes.join(', ')}` : ''}`;
		this.log(enc, msg, false);
		this.commit();
		return msg;
	}

	/** Re-arm a spent or disarmed trap and restore its round timer (if any). */
	rearmTrap(encId: string, creatureId: string): void {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c || !isTrapCreature(c)) return;
		c.trapSpent = false;
		c.trapDisarmed = false;
		if (c.monster.trapTimer && c.monster.trapTimer > 0) c.trapTimerLeft = c.monster.trapTimer;
		this.log(enc, `${shownLabel(c, enc.creatures)} re-armed`, false);
		this.commit();
	}

	/** Disarm an armed trap. */
	disarmTrap(encId: string, creatureId: string): void {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c || !isTrapCreature(c)) return;
		c.trapDisarmed = true;
		c.trapSpent = true;
		delete c.trapTimerLeft;
		this.log(enc, `${shownLabel(c, enc.creatures)} disarmed`, false);
		this.commit();
	}

	/** Fire all `forced-move` rules on a creature (when the GM marks forced movement). */
	triggerForcedMove(encId: string, creatureId: string): void {
		if (!this.s.creatureRules) return;
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c) return;
		this.queueRules(enc, c, 'forced-move');
		this.flushRules(enc);
	}

	/** Fire a manual rule (or any rule on demand) to prompt the GM. */
	fireRule(encId: string, creatureId: string, ruleId: string): void {
		if (!this.s.creatureRules) return;
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c?.rules?.some(r => r.id === ruleId)) return;
		this.trigger('rules', enc.id, [{ creatureId, ruleId, reason: 'trigger' } satisfies RulePromptEvent]);
	}

	/** End an active rule (save passed or removed), restoring any temporary armor change. */
	endRule(encId: string, creatureId: string, ruleId: string): void {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		const rule = c?.rules?.find(r => r.id === ruleId);
		if (!enc || !c || !rule) return;
		const undid = undoNimbleRule(c, rule);
		c.rules = c.rules?.filter(r => r.id !== ruleId);
		this.log(enc, `${shownLabel(c, enc.creatures)}: ${rule.name} ended${undid ? ` (${undid})` : ''}`, false);
		this.commit();
	}

	addCreatureRule(encId: string, creatureId: string, rule: CreatureRule): void {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c) return;
		const copy = JSON.parse(JSON.stringify(rule)) as CreatureRule;
		delete copy.state;
		c.rules = [...(c.rules ?? []), copy];
		this.commit();
	}

	updateCreatureRule(encId: string, creatureId: string, rule: CreatureRule): void {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c?.rules) return;
		const i = c.rules.findIndex(r => r.id === rule.id);
		if (i < 0) return;
		const cur = c.rules[i];
		const nextRule = JSON.parse(JSON.stringify(rule)) as CreatureRule;
		if (cur.state) {
			const state = { ...cur.state };
			if (cur.lasts?.kind !== nextRule.lasts?.kind || cur.lasts?.n !== nextRule.lasts?.n) delete state.left;
			if (Object.keys(state).length) nextRule.state = state;
		}
		c.rules[i] = nextRule;
		this.commit();
	}

	removeCreatureRule(encId: string, creatureId: string, ruleId: string): void {
		this.endRule(encId, creatureId, ruleId);
	}

	/** Compatibility helper: on/off with no duration. */
	toggleCondition(encId: string, creatureId: string, name: string, on: boolean): void {
		const conds = this.creature(encId, creatureId)?.conditions;
		const has = !!conds && !!findCondition(conds, name);
		if (on === has) return;
		if (on) this.addCondition(encId, creatureId, name);
		else this.removeCondition(encId, creatureId, name);
	}

	// ------------------------------------------------------------------------
	// Turns and rounds (Nimble: heroes act first, in any order; then the monsters)

	// The card and the queue: who's on the card, Done / Next, and Back.

	private steps: FlowStep[] = [];
	private recording: TurnEventResult[] | null = null;

	/** Run a turn step, keeping what it changed so Back can put it back. */
	private step(enc: Encounter, fn: () => void): void {
		const prev: FlowStep['prev'] = {
			round: enc.round, phase: enc.phase, acting: enc.acting, beat: enc.beat ? { ...enc.beat } : undefined,
			done: Object.fromEntries(enc.creatures.map(c => [c.id, !!c.done])),
			actions: Object.fromEntries(enc.creatures.map(c => [c.id, c.actions])),
			rules: Object.fromEntries(enc.creatures.map(c => [c.id, c.rules ? JSON.parse(JSON.stringify(c.rules)) as CreatureRule[] : undefined])),
			armor: Object.fromEntries(enc.creatures.map(c => [c.id, { armor: c.monster.armor, defense: c.monster.defense }])),
		};
		const outer = this.recording;
		const results: TurnEventResult[] = [];
		this.recording = results;
		try { fn(); } finally {
			this.recording = outer;
			if (outer) outer.push(...results);
			else {
				this.steps.push({ encId: enc.id, prev, results });
				if (this.steps.length > 40) this.steps.shift();
			}
		}
	}

	/** Whether Back has a step to undo in this encounter. */
	canGoBack(encId: string): boolean {
		return this.steps.some(s => s.encId === encId);
	}

	/**
	 * Back: undo the last turn step (Done, Next, a side or a round changing): who was on the card,
	 * who had gone, heroes' actions, and what conditions did at those turn boundaries. HP stays.
	 */
	back(encId: string): boolean {
		const enc = this.find(encId);
		let i = -1;
		for (let k = this.steps.length - 1; k >= 0; k--) if (this.steps[k].encId === encId) { i = k; break; }
		if (!enc || i < 0) return false;
		const [st] = this.steps.splice(i, 1);
		enc.round = st.prev.round;
		enc.phase = st.prev.phase;
		if (st.prev.acting) enc.acting = st.prev.acting; else delete enc.acting;
		if (st.prev.beat) enc.beat = st.prev.beat; else delete enc.beat;
		for (const c of enc.creatures) {
			if (c.id in st.prev.done) c.done = st.prev.done[c.id];
			if (c.id in st.prev.actions) c.actions = st.prev.actions[c.id];
			if (c.id in st.prev.rules) {
				if (st.prev.rules[c.id]) c.rules = st.prev.rules[c.id];
				else delete c.rules;
			}
			if (c.id in st.prev.armor) {
				c.monster.armor = st.prev.armor[c.id].armor;
				if (st.prev.armor[c.id].defense !== undefined) c.monster.defense = st.prev.armor[c.id].defense;
				else delete c.monster.defense;
			}
		}
		const bearers: EffectBearer[] = enc.creatures.map(c => ({ id: c.id, conditions: c.conditions }));
		for (const r of [...st.results].reverse()) undoTurnEvent(bearers, r);
		bearers.forEach((b, k) => { enc.creatures[k].conditions = b.conditions; });
		this.log(enc, 'Back a step', false);
		this.commit();
		return true;
	}

	private forgetSteps(encId: string): void {
		this.steps = this.steps.filter(s => s.encId !== encId);
	}

	/** Put someone on the card (a tap on their row). Nothing is enforced: any creature can act at any time. */
	setActing(encId: string, creatureId: string | null): void {
		const enc = this.find(encId);
		if (!enc) return;
		const c = creatureId ? enc.creatures.find(x => x.id === creatureId) : undefined;
		if (c) enc.acting = c.id; else delete enc.acting;
		delete enc.beat;
		this.commit();
	}

	/**
	 * Done / Next, the tracker's main button. The one on the card is done (their conditions count down,
	 * a hero's actions come back), then: after a hero, a legendary monster's beat (if one is up and the
	 * setting is on), else whoever speaks up next (nobody is assumed); after the beat, back to the heroes;
	 * on the monsters' side, the next monster; after the last, the next round. With nobody on the card it
	 * moves on to the monsters' side (or the next round).
	 */
	next(encId: string): string[] {
		const enc = this.find(encId);
		if (!enc || !enc.phase || enc.phase === 'setup') return [];
		// What wore off, as the tracker says it: "Goblin-1: Dazed wore off", "Wore off: Goblin-2: Prone".
		const said: string[] = [];
		this.step(enc, () => {
			const cur = actingCreature(enc);
			if (enc.beat) {
				delete enc.beat;
				delete enc.acting;
				if (enc.phase === 'heroes' && !heroesToAct(enc).length) this.monstersStart(enc);
				return;
			}
			if (cur && !cur.done) {
				const expired = this.markDone(enc, cur);
				if (expired.length) said.push(`${shownLabel(cur, enc.creatures)}: ${expired.join(', ')} wore off`);
			}
			if (enc.phase === 'heroes') {
				if (cur && isHero(cur)) {
					const boss = this.s.legendaryBeat !== false ? legendaryUp(enc) : undefined;
					if (boss) {
						enc.acting = boss.id;
						enc.beat = { after: cur.id };
						return;
					}
				} else if (cur && !isHero(cur) && this.s.creatureRules) {
					const nextFirst = nextActFirst(enc);
					if (nextFirst) {
						enc.acting = nextFirst.id;
						this.boundary(enc, nextFirst.id, 'start');
						return;
					}
				}
				delete enc.acting;
				// Nobody was on the card: the GM is moving on to the monsters, heroes left or not.
				if (!cur || !heroesToAct(enc).length) this.monstersStart(enc);
				return;
			}
			const nxt = nextMonster(enc);
			if (nxt) enc.acting = nxt.id;
			else {
				const expired = this.newRound(enc);
				if (expired.length) said.push(`Wore off: ${expired.join(', ')}`);
			}
		});
		this.commitTurn(enc);
		return said;
	}

	/** The legendary beat: the action the boss used (the next beat suggests the other). */
	useBeatAction(encId: string, creatureId: string, action: string): void {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c) return;
		c.lastAction = action;
		const after = enc.beat ? enc.creatures.find(x => x.id === enc.beat?.after) : undefined;
		this.log(enc, `${shownLabel(c, enc.creatures)}: ${action}${after ? ` after ${after.label}'s turn` : ''}`, false);
		this.commit();
	}

	/** Initiative typed before the fight: it sets the hero's first-turn actions (Nimble: 1–9 one, 10–19 two, 20+ three). */
	setInitiative(encId: string, creatureId: string, roll: number | null): void {
		const c = this.creature(encId, creatureId);
		if (!c || !isHero(c)) return;
		if (roll === null || !Number.isFinite(roll)) { delete c.init; c.actions = 3; }
		else { c.init = Math.round(roll); c.actions = initiativeActions(c.init); }
		this.commit();
	}

	/** A turn ends: conditions count down, a hero's actions come back. */
	private markDone(enc: Encounter, c: EncounterCreature): string[] {
		c.done = true;
		const expired = this.boundary(enc, c.id, 'end').expired.filter(e => e.bearerId === c.id).map(e => e.condition.name);
		if (isHero(c)) c.actions = 3; // heroes regain all 3 actions at the end of their turn
		this.log(enc, `${shownLabel(c, enc.creatures)} ${isMinionGroup(c) ? 'have' : 'has'} gone${expired.length ? `; ${expired.join(', ')} wore off` : ''}`, false);
		return expired;
	}

	/** The monsters' side begins: their conditions' starts, and the first monster on the card. */
	private monstersStart(enc: Encounter): void {
		enc.phase = 'monsters';
		delete enc.beat;
		this.log(enc, `Round ${enc.round ?? 1}: monsters' turn`, false);
		this.sideStarts(enc, 'monsters');
		const first = nextMonster(enc);
		if (first) enc.acting = first.id; else delete enc.acting;
	}

	/** A new round: whoever didn't mark their turn still ticks; everyone is ready again; heroes' side, nobody picked. */
	private newRound(enc: Encounter): string[] {
		const round = enc.round ?? 1;
		const expiredAll: string[] = [];
		for (const c of [...enc.creatures]) {
			// Its turn ends with the round, marked or not (once a round either way).
			if (!c.done) {
				const r = this.boundary(enc, c.id, 'end');
				expiredAll.push(...r.expired.filter(e => e.bearerId === c.id).map(e => `${shownLabel(c, enc.creatures)}: ${e.condition.name}`));
			}
		}
		for (const c of enc.creatures) c.done = false;
		enc.round = round + 1;
		enc.phase = 'heroes';
		delete enc.acting;
		delete enc.beat;
		for (const c of enc.creatures) {
			if (isTrapCreature(c)) {
				if (this.s.creatureRules && !c.trapSpent && !c.trapDisarmed && !isDown(c) && c.trapTimerLeft !== undefined && c.trapTimerLeft > 0) {
					c.trapTimerLeft -= 1;
					if (c.trapTimerLeft === 0) {
						this.log(enc, `Trap ready: ${shownLabel(c, enc.creatures)}`, false);
						this.pendingTraps.push(c.id);
					}
				}
				continue;
			}
			if (!isHero(c) && !isDown(c)) {
				this.expireCreatureRules(enc, c, 'round-start');
				this.queueRules(enc, c, 'round-start');
			}
		}
		const first = this.s.creatureRules ? nextActFirst(enc) : undefined;
		if (first) {
			enc.acting = first.id;
			this.log(enc, `Round ${enc.round} begins: ${shownLabel(first, enc.creatures)} acts before the heroes${expiredAll.length ? `; wore off: ${expiredAll.join(', ')}` : ''}`, false);
			this.boundary(enc, first.id, 'start');
		} else {
			this.log(enc, `Round ${enc.round} begins${expiredAll.length ? `; wore off: ${expiredAll.join(', ')}` : ''}`, false);
		}
		this.sideStarts(enc, 'heroes');
		return expiredAll;
	}

	setPhase(encId: string, phase: EncounterPhase): void {
		const enc = this.find(encId);
		if (!enc || enc.phase === phase) return;
		this.step(enc, () => {
			enc.phase = phase;
			delete enc.beat;
			if (phase === 'heroes') {
				this.log(enc, `Round ${enc.round ?? 1}: heroes' turn`, false);
				this.sideStarts(enc, phase);
				const cur = actingCreature(enc);
				if (cur && !isHero(cur)) delete enc.acting;
			}
			if (phase === 'monsters') {
				this.log(enc, `Round ${enc.round ?? 1}: monsters' turn`, false);
				this.sideStarts(enc, phase);
				const cur = actingCreature(enc);
				if (!cur || isHero(cur) || cur.done) { const first = nextMonster(enc); if (first) enc.acting = first.id; else delete enc.acting; }
			}
		});
		this.commitTurn(enc);
	}


	/** Pick an ended fight back up at the round and turn it stopped on. */
	resume(encId: string): boolean {
		const enc = this.find(encId);
		if (!enc?.paused) return false;
		enc.round = enc.paused.round;
		enc.phase = enc.paused.phase;
		delete enc.paused;
		delete enc.acting;
		delete enc.beat;
		if (enc.phase === 'monsters') { const first = nextMonster(enc); if (first) enc.acting = first.id; }
		this.log(enc, `Combat resumes. Round ${enc.round}: ${enc.phase === 'heroes' ? 'heroes\'' : 'monsters\''} turn`, false);
		this.commit();
		return true;
	}

	/**
	 * Put a saved fight back in the tracker exactly as it was: a new encounter
	 * in multi mode, or the active one in single mode.
	 */
	restore(snapshot: Encounter): Encounter | null {
		const copy = JSON.parse(JSON.stringify(snapshot)) as Encounter;
		let enc: Encounter | null;
		if (this.s.multipleEncounters) {
			enc = { ...copy, id: uid() };
			this.s.encounters.push(enc);
			this.s.activeEncounterId = enc.id;
		} else {
			enc = this.ensureActive();
			if (!enc) return null;
			Object.assign(enc, copy, { id: enc.id });
			if (!copy.paused) delete enc.paused;
		}
		enc.creatures = enc.creatures || [];
		enc.log = enc.log || [];
		this.log(enc, `Fight restored from a saved note (round ${enc.round ?? 1})`, false);
		this.commit();
		return enc;
	}

	/** Start combat: round 1, heroes first. */
	start(encId: string): void {
		const enc = this.find(encId);
		if (!enc) return;
		delete enc.paused;
		delete enc.acting;
		delete enc.beat;
		this.forgetSteps(enc.id);
		enc.round = 1;
		for (const c of enc.creatures) {
			c.done = false;
			if (isTrapCreature(c)) {
				c.trapSpent = false;
				c.trapDisarmed = false;
				if (c.monster.trapTimer && c.monster.trapTimer > 0) c.trapTimerLeft = c.monster.trapTimer;
				else delete c.trapTimerLeft;
			}
		}
		enc.phase = 'heroes';
		const first = this.s.creatureRules ? nextActFirst(enc) : undefined;
		if (first) {
			enc.acting = first.id;
			this.log(enc, `Combat starts. Round 1: ${shownLabel(first, enc.creatures)} acts before the heroes`, false);
		} else {
			this.log(enc, 'Combat starts. Round 1: heroes\' turn', false);
		}
		for (const c of enc.creatures) {
			if (!isHero(c) && !isTrapCreature(c) && !isDown(c)) {
				this.queueRules(enc, c, 'fight-start');
				this.queueRules(enc, c, 'round-start');
			}
		}
		if (first) this.boundary(enc, first.id, 'start');
		this.sideStarts(enc, 'heroes');
		this.commitTurn(enc);
	}

	/** End combat: back to setup. Combatants, HP and the log stay. Returns the rounds fought. */
	end(encId: string): number {
		const enc = this.find(encId);
		if (!enc || !enc.phase || enc.phase === 'setup') return 0;
		const rounds = enc.round ?? 1;
		enc.paused = { round: rounds, phase: enc.phase };
		enc.phase = 'setup';
		delete enc.acting;
		delete enc.beat;
		this.forgetSteps(enc.id);
		for (const c of enc.creatures) {
			c.done = false;
			if (isTrapCreature(c)) {
				c.trapSpent = false;
				c.trapDisarmed = false;
				if (c.monster.trapTimer && c.monster.trapTimer > 0) c.trapTimerLeft = c.monster.trapTimer;
				else delete c.trapTimerLeft;
			}
		}
		this.log(enc, `Combat ends after ${rounds} round${rounds === 1 ? '' : 's'}`, false);
		this.commit();
		return rounds;
	}

	/** Mark a combatant's turn done (or undo it). Ending a turn counts its conditions down. Returns expired condition names. */
	setDone(encId: string, creatureId: string, done: boolean): string[] {
		const enc = this.find(encId);
		const c = enc?.creatures.find(x => x.id === creatureId);
		if (!enc || !c) return [];
		let expired: string[] = [];
		this.step(enc, () => {
			if (!done) { c.done = false; return; }
			// Marking a turn done is its end: conditions count down, and end-of-turn effects are asked.
			expired = this.markDone(enc, c);
			if (enc.acting === c.id) { delete enc.acting; delete enc.beat; }
			// Once every hero has gone, it's the monsters' turn.
			const heroes = enc.creatures.filter(isHero).filter(h => !isDown(h));
			if (enc.phase === 'heroes' && heroes.length && heroes.every(h => h.done)) this.monstersStart(enc);
			else if (enc.phase === 'monsters' && !enc.acting) { const nxt = nextMonster(enc); if (nxt) enc.acting = nxt.id; }
		});
		this.commitTurn(enc);
		return expired;
	}

	/** Next round: anyone who didn't mark their turn still ticks conditions; everyone is ready again. */
	nextRound(encId: string): string[] {
		const enc = this.find(encId);
		if (!enc) return [];
		let expired: string[] = [];
		this.step(enc, () => { expired = this.newRound(enc); });
		this.commitTurn(enc);
		return expired;
	}

	setRound(encId: string, round: number): void {
		const enc = this.find(encId);
		if (!enc) return;
		enc.round = Math.max(1, round);
		this.commit();
	}

	reorder(encId: string, draggedId: string, targetId: string): void {
		const enc = this.find(encId);
		if (!enc) return;
		const from = enc.creatures.findIndex(c => c.id === draggedId);
		const to = enc.creatures.findIndex(c => c.id === targetId);
		if (from === -1 || to === -1 || from === to) return;
		const [moved] = enc.creatures.splice(from, 1);
		enc.creatures.splice(to, 0, moved);
		this.commit();
	}

	/**
	 * Put these combatants in this order, in the places they hold among everyone (a list dragged into
	 * a new order: core/tracker/sortable.ts). Anyone not named stays where they are.
	 */
	reorderWithin(encId: string, ids: string[]): void {
		const enc = this.find(encId);
		if (!enc) return;
		const want = new Set(ids);
		const moving = ids.map(id => enc.creatures.find(c => c.id === id)).filter((c): c is EncounterCreature => !!c);
		if (moving.length !== want.size) return;
		let k = 0;
		const next = enc.creatures.map(c => want.has(c.id) ? moving[k++] : c);
		if (next.every((c, i) => c === enc.creatures[i])) return;
		enc.creatures = next;
		this.commit();
	}

	// ------------------------------------------------------------------------
	// Log and summary

	log(enc: Encounter, text: string, save = true): void {
		enc.log = prependLogLine(enc.log, { round: enc.round ?? 1, text, time: Date.now() });
		if (save) this.commit();
	}

	/** One paragraph a GM can paste into session notes. */
	summary(encId: string): string {
		const enc = this.find(encId);
		if (!enc) return '';
		const monsters = enc.creatures.filter(c => !isHero(c));
		const down: string[] = [];
		const standing: string[] = [];
		for (const c of monsters) {
			if (isMinionGroup(c)) {
				const dead = (c.count ?? 0) - (c.alive ?? 0);
				if (dead) down.push(`${dead} ${c.monster.name}${dead === 1 ? '' : 's'}`);
				if (c.alive) standing.push(`${c.alive} ${c.monster.name}${c.alive === 1 ? '' : 's'}`);
			} else if (c.currentHp <= 0) down.push(shownLabel(c, enc.creatures));
			else standing.push(`${shownLabel(c, enc.creatures)} (${c.currentHp}/${c.maxHp})`);
		}
		const heroes = enc.creatures.filter(isHero).filter(h => (h.wounds ?? 0) > 0).map(h => `${h.label} ${h.wounds} Wound${h.wounds === 1 ? '' : 's'}`);
		const parts = [`**${enc.name}**: ${enc.round ?? 1} round${(enc.round ?? 1) === 1 ? '' : 's'}.`];
		if (down.length) parts.push(`Defeated: ${down.join(', ')}.`);
		if (standing.length) parts.push(`Still standing: ${standing.join(', ')}.`);
		if (heroes.length) parts.push(`Hero Wounds: ${heroes.join(', ')}.`);
		return parts.join(' ');
	}

	/** Sides in display order: heroes, then monsters. */
	static sides(enc: Encounter): { side: Side; creatures: EncounterCreature[] }[] {
		return [
			{ side: 'hero', creatures: enc.creatures.filter(isHero) },
			{ side: 'monster', creatures: enc.creatures.filter(c => !isHero(c)) },
		];
	}
}
