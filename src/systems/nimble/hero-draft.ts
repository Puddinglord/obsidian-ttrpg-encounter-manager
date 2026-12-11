// What Nimble's character wizard keeps while it's open, and the rules it follows:
// New character (who, the stat array placed, then each level's steps for a hero
// who starts above level 1) and Level up (one level). What each level asks for
// comes from level-plan.ts; the steps to show, which are done, the HP gained,
// the skill points left, and the choices that no longer apply are worked out
// here. Nothing is written: new-character.ts makes a new hero's frontmatter, and
// applyLevelChoices a level up's. Pure: no Obsidian imports, so the wizard's
// rules are tested in plain Node (tests/hero-draft.test.ts).

import { Compendium, ResolvedFeature, STATS, StatKey } from './compendium';
import { nameKey } from '../../core/compendium/query';
import {
	assignStats, CharacterSheet, Frontmatter, isPlacementOf, keyStatsShort, levelOneFrontmatter, NewCharacterOptions, readCharacter, statArray,
} from './character-def';
import {
	applyLevelChoices, gainedLevels, increaseKey, LevelChoices, LevelPlan, levelPlans, noChoices, PickGroup, pickGroups, skillPointsFor, SpellSlot, spellSlots,
} from './level-plan';
import { heroPlans, NewHero } from './new-character';

export type HeroStepKind = 'hero' | 'stats' | 'overview' | 'hp' | 'subclass' | 'pick' | 'spells' | 'increase' | 'boon' | 'skill' | 'review';
/** A step of the wizard; `icon` is one of our icon names (core/icons.ts), `group` the pick list a `pick` step is for. */
export interface HeroStep { kind: HeroStepKind; label: string; icon: string; group?: string }

/** Heroic Skills (Core Rules 3.3, optional): up to this many extra skill points at level 1. */
export const HEROIC_MAX = 4;

export interface HpDraft { how: 'roll' | 'average' | 'manual' | null; rolls: number[][]; manual: string }

/** The sheet being levelled up: as read, and its frontmatter. */
export interface LevelBase { s: CharacterSheet; fm: Frontmatter }

/** A step's id: its kind, and its pick list for a `pick` step ("pick|Savage Arsenal"). */
export const heroStepId = (st: HeroStep | undefined): string => (st ? `${st.kind}|${st.group ?? ''}` : '');

export class HeroDraft {
	hero: NewHero = { name: '', array: 'Standard', mine: true };
	/** Heroic Skills (Core Rules 3.3, optional): extra skill points at level 1. */
	heroic = 0;
	plans: LevelPlan[] = [];
	groups: PickGroup[] = [];
	slots: SpellSlot[] = [];
	granted: string[] = [];
	hp: HpDraft = { how: null, rolls: [], manual: '' };
	choices: LevelChoices = noChoices();
	/** Steps that have been on show (a step with nothing to decide is done once it's been seen). */
	seen = new Set<string>();

	/**
	 * `level`: the sheet a level up starts from; none for a new hero. `comp` is everything a hero can be made of,
	 * looked up once (heroCompendium: the books, the campaign's packs, the vault's homebrew).
	 */
	constructor(readonly comp: Compendium, readonly level: LevelBase | null, initial: Partial<NewCharacterOptions> = {}) {
		Object.assign(this.hero, initial);
		this.replan();
		// A hero made above level 1 takes the flat HP bonus unless the player rolls.
		if (!level) this.hp.how = 'average';
	}

	get isNew(): boolean { return !this.level; }
	get cls() { return this.comp.classByName(this.isNew ? this.hero.className : this.level?.s.className); }
	get nextLevel(): number { return (this.level?.s.level ?? 0) + 1; }
	get gained(): LevelPlan[] { return gainedLevels(this.plans); }
	/** The hero's name, as the wizard shows it. */
	get who(): string { return this.level?.s.name ?? (this.hero.name || 'New hero'); }

	/** The note before this run: the sheet's, or the new hero at level 1. */
	baseFm(): Frontmatter {
		return this.level ? structuredClone(this.level.fm) : levelOneFrontmatter({ ...this.hero, stats: this.placement() }, this.comp);
	}

	baseSheet(): CharacterSheet {
		return this.level ? this.level.s : readCharacter(this.baseFm(), this.comp, this.hero.name || 'New hero');
	}

	/** The hero as they'll be, with everything chosen so far but the skill points. */
	previewSheet(): CharacterSheet {
		const fm = this.baseFm();
		applyLevelChoices(fm, this.comp, this.plans, { ...this.choices, hp: this.gains(), skills: {} });
		return readCharacter(fm, this.comp, this.who);
	}

	/** Work out the levels again (a class, level, background, school or subclass changed), and drop what no longer applies. */
	replan(): void {
		if (this.isNew) {
			this.plans = heroPlans(this.hero, this.comp, this.choices.subclass);
		} else {
			const s = this.level!.s;
			this.plans = levelPlans(this.comp, { className: s.className, subclass: s.subclass, from: s.level + 1, to: s.level + 1, hitDie: s.hitDie, chosen: this.choices.subclass });
		}
		this.groups = pickGroups(this.plans);
		const sp = spellSlots(this.comp, this.plans, this.baseSheet().schools, this.choices);
		this.slots = sp.slots;
		this.granted = sp.granted;
		this.prune();
	}

	/** Drop choices the run no longer asks for (another class, a lower level, another subclass). */
	prune(): void {
		const c = this.choices;
		if (c.subclass && !this.plans.some(p => p.subclasses.some(sc => sc.name === c.subclass))) c.subclass = undefined;
		for (const k of Object.keys(c.picks)) {
			const g = this.groups.find(x => x.name === k);
			if (!g) delete c.picks[k];
			else c.picks[k] = c.picks[k].filter(n => g.group.options.some(o => o.name === n)).slice(0, g.count);
		}
		const incs = new Set(this.plans.flatMap(p => p.stats.map(inc => increaseKey(p.level, inc))));
		for (const k of Object.keys(c.stats)) if (!incs.has(k)) delete c.stats[k];
		for (const k of Object.keys(c.spells)) {
			const slot = this.slots.find(x => x.key === k);
			if (!slot) delete c.spells[k];
			else c.spells[k] = c.spells[k].filter(n => slot.options.includes(n)).slice(0, slot.count);
		}
		if (c.boon && !this.plans.some(p => p.boons.some(b => b.name === c.boon))) c.boon = undefined;
		if (this.hp.how === 'roll' && this.hp.rolls.length !== this.gained.length) this.hp = { how: this.isNew ? 'average' : null, rolls: [], manual: '' };
		if (this.skillBudget() < 0) c.skills = {};
	}

	/** Another class: the array goes back to the class's placement, and nothing chosen for the old one is kept. */
	setClass(name: string | undefined): void {
		this.hero.className = name;
		this.hero.stats = undefined;
		this.choices = noChoices();
		this.hp = { how: 'average', rolls: [], manual: '' };
		this.replan();
	}

	/** HP gained at each level, once decided (empty: not yet). */
	gains(): number[] {
		const n = this.gained.length;
		if (this.hp.how === 'roll' && this.hp.rolls.length === n) return this.hp.rolls.map(r => Math.max(...r));
		if (this.hp.how === 'average') return this.gained.map(p => p.average);
		if (this.hp.how === 'manual') {
			const total = this.manualTotal();
			if (total !== null) return [total, ...Array<number>(Math.max(0, n - 1)).fill(0)];
		}
		return [];
	}

	/** HP gained over the run, once decided (null: not yet). */
	gain(): number | null {
		if (!this.gained.length) return 0;
		const g = this.gains();
		return g.length === this.gained.length ? g.reduce((a, b) => a + b, 0) : null;
	}

	/** What the player typed as rolled at the table, when it's a total the dice could show. */
	manualTotal(): number | null {
		const n = this.gained.length;
		const die = this.gained[0]?.hitDie ?? 8;
		const v = Math.floor(Number(this.hp.manual));
		return this.hp.manual.trim() !== '' && Number.isFinite(v) && v >= n && v <= n * die ? v : null;
	}

	/** Max HP before this run: the class's starting HP, or the sheet's. */
	hpBefore(): number {
		return this.isNew ? (this.cls?.startingHp ?? 10) : this.level!.s.hpMax;
	}

	/** Where the array's numbers are: the player's swaps, or the class's suggestion. */
	placement(): Record<StatKey, number> {
		const values = statArray(this.comp, this.hero.array).values;
		return isPlacementOf(this.hero.stats, values) ? { ...this.hero.stats } : assignStats(values, this.comp.classByName(this.hero.className));
	}

	/** Skill points still to place: the run's (and Heroic Skills'), plus any moved off a skill, minus those placed. */
	skillBudget(): number {
		const v = Object.values(this.choices.skills);
		return skillPointsFor(this.plans, this.isNew ? this.heroic : 0) + v.filter(n => n < 0).reduce((a, n) => a - n, 0) - v.filter(n => n > 0).reduce((a, n) => a + n, 0);
	}

	/** Points that can still move off a skill: one a level gained (Core Rules 3.3, More Skilled), for a new hero made above level 1 too. */
	movesLeft(): number {
		const moved = Object.values(this.choices.skills).filter(n => n < 0).reduce((a, n) => a - n, 0);
		return Math.max(0, this.gained.length - moved);
	}

	/**
	 * Can − take a point off this skill? A point placed this run comes back; otherwise it's a move
	 * (Core Rules 3.3: "move 1 point from one skill to another, as long as the skill isn't already negative").
	 * `total` is the skill before this run's points, `delta` what's been placed on or moved off it so far.
	 */
	canTakeFrom(total: number, delta: number): boolean {
		return delta > 0 || (this.movesLeft() > 0 && total + delta >= 0);
	}

	/** Heroic Skills up or down; points placed past what's left go back. */
	setHeroic(n: number): void {
		this.heroic = Math.max(0, Math.min(HEROIC_MAX, n));
		if (this.skillBudget() < 0) this.choices.skills = {};
	}

	/** A background's requirement ("Req. 0 or negative INT at character creation"), and whether the stats meet it. */
	backgroundNote(): { text: string; unmet: boolean } | null {
		const bg = this.comp.background(this.hero.background);
		if (!bg?.requirement) return null;
		const m = bg.requirement.match(/0 or negative (STR|DEX|INT|WIL)/i);
		const unmet = !!m && this.placement()[m[1].toUpperCase() as StatKey] > 0;
		return { text: bg.requirement.replace(/^Req\.\s*/i, 'Needs '), unmet };
	}

	/** Features at the new level(s), the chosen subclass's included (and Skilled Hero only when it's on). */
	featuresNow(): ResolvedFeature[] {
		const noSkilled = this.isNew && this.hero.skilledHero === false;
		return this.plans.flatMap(p => p.features).filter(f => !(f.from === 'class' && (/^(?:\w+ )?subclass$/i.test(f.name.trim()) || (noSkilled && /^skilled hero$/i.test(f.name.trim())))));
	}

	/** The steps, in order: who and the stats (new) or what the level brings, then one decision each, then the review. */
	steps(): HeroStep[] {
		const steps: HeroStep[] = [];
		if (this.isNew) {
			steps.push({ kind: 'hero', label: 'Hero', icon: 'ev-user' }, { kind: 'stats', label: 'Stats', icon: 'ev-chart' });
		} else steps.push({ kind: 'overview', label: 'Overview', icon: 'ev-sparkle' });
		if (this.gained.length) steps.push({ kind: 'hp', label: 'Hit points', icon: 'ev-heart' });
		if (this.plans.some(p => p.subclasses.length)) steps.push({ kind: 'subclass', label: 'Subclass', icon: 'ev-path' });
		for (const g of this.groups) steps.push({ kind: 'pick', label: g.name, icon: 'ev-list', group: g.name });
		if (this.slots.length) steps.push({ kind: 'spells', label: 'Spells', icon: 'ev-spell' });
		if (this.plans.some(p => p.stats.length)) steps.push({ kind: 'increase', label: 'Increases', icon: 'ev-trend-up' });
		if (this.plans.some(p => p.boons.length)) steps.push({ kind: 'boon', label: 'Epic Boon', icon: 'ev-gem' });
		steps.push({ kind: 'skill', label: 'Skills', icon: 'ev-target' });
		steps.push({ kind: 'review', label: 'Review', icon: 'ev-check-check' });
		return steps;
	}

	/** Is a step's decision made? `current` is the step on show (a step with nothing to decide isn't done while you're on it). */
	done(st: HeroStep, current?: string): boolean {
		const c = this.choices;
		const id = heroStepId(st);
		switch (st.kind) {
			case 'hero': return !!this.hero.name.trim() && !!this.cls;
			case 'stats': return this.seen.has(id) && !keyStatsShort(this.placement(), this.cls).length;
			case 'hp': return this.gain() !== null;
			case 'subclass': return !!c.subclass;
			case 'pick': { const g = this.groups.find(x => x.name === st.group); return !!g && (c.picks[g.name]?.length ?? 0) >= g.count; }
			case 'spells': return this.slots.every(s => (c.spells[s.key]?.length ?? 0) >= Math.min(s.count, s.options.length));
			case 'increase': return this.plans.every(p => p.stats.every(inc => (c.stats[increaseKey(p.level, inc)]?.length ?? 0) >= inc.count));
			case 'boon': return !!c.boon;
			case 'skill': return this.skillBudget() === 0 && (this.seen.has(id) || Object.keys(c.skills).length > 0);
			default: return this.seen.has(id) && id !== current;
		}
	}

	/** Why it can't be finished yet (no name, hit points not chosen), and the step that needs it. */
	missing(): { why: string; step: HeroStepKind } | null {
		if (this.isNew && !this.hero.name.trim()) return { why: 'Give your character a name first.', step: 'hero' };
		if (this.gained.length && this.gains().length !== this.gained.length) return { why: 'Choose how many hit points to take.', step: 'hp' };
		return null;
	}

	/** Everything chosen, with the hit points gained at each level. */
	finalChoices(): LevelChoices {
		return { ...this.choices, hp: this.gains() };
	}

	/** The new hero as createCharacterNote takes it: the stats as placed, and every choice. */
	newHero(): NewHero {
		return { ...this.hero, stats: this.placement(), choices: this.finalChoices() };
	}

	/** Write a level up's choices into the sheet's frontmatter. */
	applyLevelUp(fm: Frontmatter): void {
		applyLevelChoices(fm, this.comp, this.plans, this.finalChoices());
	}

	/** Which spells and features the hero already has (a known option can't be picked again). */
	knownFeatures(): Set<string> { return new Set(this.baseSheet().features.map(f => nameKey(f.name))); }

	/** Stats a review line lists: each as placed, or raised by this run's increases. */
	statLine(after: CharacterSheet): { base: Record<StatKey, number>; raised: StatKey[] } {
		const base = this.isNew ? this.placement() : this.level!.s.stats;
		return { base, raised: STATS.filter(k => after.stats[k] !== base[k]) };
	}
}
