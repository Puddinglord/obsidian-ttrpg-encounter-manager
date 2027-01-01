// Types every game system shares: conditions, the party, the roll log, ids.
// Nothing here may import 'obsidian' or a system, so core and every system can
// use it, and the pure modules stay testable in plain Node.

/** A start or end of a turn: when a condition ends or counts down, and when its effects happen. */
export type TurnBoundary = 'start' | 'end';

/**
 * Something a condition does at the start or end of its bearer's turn
 * (core/tracker/effects.ts): damage ("1d4" Fire), a save (the game's word for
 * the ability, a DC, and whether a success ends it), or a reminder.
 */
export interface EffectTrigger {
	kind: 'damage' | 'save' | 'reminder';
	/** At the start or the end of the bearer's turn. */
	at: TurnBoundary;
	/** Damage: a dice expression ("1d4", "2d6+1") or a number. */
	dice?: string;
	/** Damage: "Fire". */
	damageType?: string;
	/** Save: the ability as the game names it ("Wisdom", "STR"). */
	ability?: string;
	dc?: number;
	/** Save: a success ends the condition. */
	endsOnSave?: boolean;
	/** Reminder: the text ("Can't take reactions"). */
	text?: string;
}

/**
 * How long a condition lasts and what it does each turn. Every field is
 * optional, and missing means the old meaning: until removed, counting down
 * (when `rounds` is set) at the end of the bearer's own turn.
 */
export interface ConditionTiming {
	/** Rounds left; counts down once a round at `ends` of `whose` turn, and ends at 0. */
	rounds?: number;
	/** Counts down (and ends) at the start or the end of a turn. Missing: the end. */
	ends?: TurnBoundary;
	/** Whose turn it counts on: its bearer's (missing) or the creature that caused it (`sourceId`). */
	whose?: 'self' | 'source';
	triggers?: EffectTrigger[];
}

/** A condition on a combatant. `rounds` counts down at the end of that combatant's turn (or as `ends` and `whose` say). */
export interface AppliedCondition extends ConditionTiming {
	name: string;
	/** For "X" conditions: Empowered 2, Weakened 3. */
	value?: number;
	/** Round in which it last ticked, so a turn and the round change never both tick it. */
	tickedRound?: number;
	/** The combatant that caused it, for `whose: 'source'`. */
	sourceId?: string;
	/** That combatant's name when it was applied, to show. */
	sourceLabel?: string;
	/** The round its start and end effects last fired in, so Back and Next never fire them twice. */
	fired?: { start?: number; end?: number };
}

/** A condition a system defines (or the GM adds in settings). */
export interface ConditionDef {
	name: string;
	description: string;
	/** Set by the tracker itself (Bloodied, Dying); not in the picker. */
	auto?: boolean;
	/** Takes a number: Empowered X, Weakened X. */
	hasValue?: boolean;
	/** Minor status: does nothing on its own. */
	minor?: boolean;
	/** What it does when applied, unless the GM changes it: how long it lasts, damage, saves, reminders. */
	timing?: ConditionTiming;
}

/** Older saves kept conditions as plain names. */
export function normalizeConditions(list: unknown): AppliedCondition[] {
	if (!Array.isArray(list)) return [];
	return list
		.map((c): AppliedCondition | null => {
			if (typeof c === 'string') return { name: c };
			if (c && typeof c === 'object' && typeof (c as AppliedCondition).name === 'string') return c as AppliedCondition;
			return null;
		})
		.filter((c): c is AppliedCondition => !!c);
}

/** When a creature rule fires (core/tracker/rules.ts). */
export const RULE_WHEN = ['bloodied', 'zero-hp', 'turn-start', 'turn-end', 'round-start', 'fight-start', 'hit', 'crit', 'forced-move', 'manual'] as const;
export type RuleWhen = typeof RULE_WHEN[number];

/** Optional filter for `hit` / `crit` rules: which incoming hits trigger or modify this rule. */
export interface RuleHitMatch {
	/** Trigger on the Nth hit (1-based). Counts across the fight unless `perRound` is true. */
	hitNumber?: number;
	/** Count hits per round instead of across the whole fight. */
	perRound?: boolean;
	/** Match even or odd hit numbers (or Primary Die rolls when `parityOf` is `'die'`). */
	parity?: 'even' | 'odd';
	/** Whether `parity` checks the hit count (default) or the Primary Die roll. */
	parityOf?: 'hit' | 'die';
	/** Minimum raw damage to match (e.g. 5+ breaks a tentacle). */
	minDamage?: number;
	/** Exact raw damage to match. */
	exactDamage?: number;
	/** Exact Primary Die roll to match (e.g. 3 for Rule of Three). */
	primaryDie?: number;
	/** Case-insensitive damage type substring (e.g. "fire"). */
	damageType?: string;
	/** Case-insensitive weapon substring (e.g. "silver"). */
	weapon?: string;
	/** Invert `damageType` / `weapon` check (matches when the hit is NOT that type/weapon). */
	notMatch?: boolean;
}

/** Runtime details of an incoming hit from the HP pad (never saved to a note). */
export interface HitDetails {
	amount: number;
	crit?: boolean;
	damageType?: string;
	weapon?: string;
	primaryDie?: number;
	attackerId?: string;
	/** Rule IDs the GM explicitly turned off (overrode) on the HP pad for this hit. */
	overriddenRuleIds?: string[];
}

/** One thing a rule does. The game says what each `kind` means; unknown kinds read as a reminder. */
export interface RuleEffect {
	kind: string;
	/** HP and temp HP: a number (negative loses HP). A condition: its rounds. Summon: count. */
	amount?: number;
	/** Armor, condition, summon or reminder: the armor type, condition/monster name, or text. */
	text?: string;
	/** A condition: on the creature itself, or on a hero the GM picks. */
	target?: 'self' | 'hero';
	/** Summon: multiply `amount` by the party size. */
	perHero?: boolean;
}

export const RULE_LASTS = ['removed', 'rounds', 'next-turn', 'round', 'uses', 'save', 'permanent'] as const;

/** How long a rule stays once it has been applied: until the GM removes it, N rounds, and so on. */
export interface RuleLasts {
	kind: typeof RULE_LASTS[number];
	/** Rounds, or uses. */
	n?: number;
	/** `save`: the ability and DC that end it. */
	ability?: string;
	dc?: number;
}

/** A custom rule on a monster: when it fires, what it does, how long it lasts. */
export interface CreatureRule {
	id: string;
	name: string;
	description?: string;
	when: RuleWhen;
	/** Optional filter for `hit` / `crit` triggers. */
	match?: RuleHitMatch;
	effects: RuleEffect[];
	lasts?: RuleLasts;
	/** Only in a fight (a creature's own copy of the monster); never written to a note. */
	state?: { fired?: string; left?: number; applied?: boolean; undo?: { armor?: string; defense?: number }; layers?: number; lastDamageType?: string };
}

/** Rules as read from a note or a save: junk dropped, missing ids made, a `when` this build doesn't know becomes manual. */
export function normalizeRules(list: unknown): CreatureRule[] {
	if (!Array.isArray(list)) return [];
	const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
	return list.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object').map((r): CreatureRule => {
		const l = r.lasts && typeof r.lasts === 'object' ? r.lasts as Record<string, unknown> : null;
		const lasts = l && (RULE_LASTS as readonly unknown[]).includes(l.kind)
			? { kind: l.kind as RuleLasts['kind'], n: num(l.n), ability: typeof l.ability === 'string' ? l.ability : undefined, dc: num(l.dc) } : undefined;
		if (lasts) for (const k of Object.keys(lasts) as (keyof RuleLasts)[]) if (lasts[k] === undefined) delete lasts[k];
		const m = r.match && typeof r.match === 'object' ? r.match as Record<string, unknown> : null;
		const match: RuleHitMatch | undefined = m ? {
			...(num(m.hitNumber) !== undefined ? { hitNumber: num(m.hitNumber) } : {}),
			...(m.perRound === true ? { perRound: true } : {}),
			...(m.parity === 'even' || m.parity === 'odd' ? { parity: m.parity } : {}),
			...(m.parityOf === 'hit' || m.parityOf === 'die' ? { parityOf: m.parityOf } : {}),
			...(num(m.minDamage) !== undefined ? { minDamage: num(m.minDamage) } : {}),
			...(num(m.exactDamage) !== undefined ? { exactDamage: num(m.exactDamage) } : {}),
			...(num(m.primaryDie) !== undefined ? { primaryDie: num(m.primaryDie) } : {}),
			...(typeof m.damageType === 'string' && m.damageType.trim() ? { damageType: m.damageType.trim() } : {}),
			...(typeof m.weapon === 'string' && m.weapon.trim() ? { weapon: m.weapon.trim() } : {}),
			...(m.notMatch === true ? { notMatch: true } : {}),
		} : undefined;
		const hasMatch = match && Object.keys(match).length > 0;
		const state = r.state && typeof r.state === 'object' ? r.state as CreatureRule['state'] : undefined;
		return {
			id: typeof r.id === 'string' && r.id ? r.id : uid(),
			name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Rule',
			...(typeof r.description === 'string' && r.description ? { description: r.description } : {}),
			when: (RULE_WHEN as readonly unknown[]).includes(r.when) ? r.when as RuleWhen : 'manual',
			...(hasMatch ? { match } : {}),
			effects: (Array.isArray(r.effects) ? (r.effects as unknown[]) : [])
				.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && typeof (e as Record<string, unknown>).kind === 'string')
				.map((e): RuleEffect => ({
					kind: e.kind as string,
					...(num(e.amount) !== undefined ? { amount: num(e.amount) } : {}),
					...(typeof e.text === 'string' ? { text: e.text } : {}),
					...(e.target === 'self' || e.target === 'hero' ? { target: e.target } : {}),
					...(e.perHero === true ? { perHero: true } : {}),
				})),
			...(lasts ? { lasts } : {}),
			...(state ? { state } : {}),
		};
	});
}

export interface PartyMember {
	id: string;
	name: string;
	level: number;
	maxHp: number;
	defense?: number;
	maxWounds?: number;
	className?: string;
}

/** A party member read from a character sheet: its id is `sheet:<path>`. The rest were entered by hand. */
export function isSheetMember(m: PartyMember): boolean {
	return m.id.startsWith('sheet:');
}

/** Heroes entered by hand that no character sheet has replaced yet (matched by name, ignoring case). */
export function handEnteredLeft(party: PartyMember[], sheetNames: string[]): PartyMember[] {
	const taken = new Set(sheetNames.map(n => n.trim().toLowerCase()));
	return party.filter(m => !isSheetMember(m) && !taken.has(m.name.trim().toLowerCase()));
}

/**
 * The encounter party of a campaign you run: a hero for each character sheet,
 * then the heroes entered by hand that no sheet has replaced yet, so adding the
 * first sheet never loses the rest of a party typed in before.
 */
export function mergeParty(fromSheets: PartyMember[], current: PartyMember[]): PartyMember[] {
	return [...fromSheets, ...handEnteredLeft(current, fromSheets.map(m => m.name))];
}

export interface RollLogEntry {
	id: string;
	time: number;
	label: string;
	expression: string;
	total: number;
	detail: string;
	outcome?: 'miss' | 'crit';
}

let idCounter = 0;
/** Collision-free id, even for many calls in the same millisecond. */
export function uid(): string {
	idCounter = (idCounter + 1) % 1679616;
	return Date.now().toString(36) + idCounter.toString(36).padStart(4, '0') + Math.random().toString(36).slice(2, 6);
}
