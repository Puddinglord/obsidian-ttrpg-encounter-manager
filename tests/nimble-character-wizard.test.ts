// Nimble's character wizard on core's builder. First its rules (hero-draft.ts):
// the steps a run asks for, when each is done, hit points, skill points and moves,
// what a new class or level drops, and what stops it finishing. Then the note it
// writes: every bundled class, New character at every level and Level up from
// every level, with the choices a player in a hurry makes (the first of each, a
// different ancestry, background, array, swap, HP method and Heroic Skills each
// time), written exactly as the wizard before the builder wrote it: the old
// wizard's notes, run side by side with the new one before it was removed, are
// kept as one hash per run in fixtures/nimble-wizard-golden.json.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type EmberVaultPlugin from '../main';
import { Compendium, STATS, StatKey } from '../src/systems/nimble/compendium';
import { Frontmatter, keyStatsOf, readCharacter, SKILLS, statArrays } from '../src/systems/nimble/character-def';
import { increaseKey, LevelPlan, PickGroup, RepeatableOption, SpellSlot } from '../src/systems/nimble/level-plan';
import { newCharacterFrontmatter, NewHero } from '../src/systems/nimble/new-character';
import { HeroDraft, HeroStep, heroStepId, HpDraft } from '../src/systems/nimble/hero-draft';
import { HeroWizard } from '../src/systems/nimble/character-wizard';
import BUNDLED from '../src/systems/nimble/data/compendium.json';

const comp = new Compendium(BUNDLED, { drafts: true });
const GOLDEN = join(process.cwd(), 'tests/fixtures/nimble-wizard-golden.json');

// ----------------------------------------------------------------------------
// The rules

const kinds = (d: HeroDraft) => d.steps().map(s => s.kind === 'pick' ? `pick:${s.group}` : s.kind);
const step = (d: HeroDraft, kind: HeroStep['kind']) => d.steps().find(s => s.kind === kind)!;

describe('hero-draft: the steps a run asks for', () => {
	it('a new hero at level 1: who, stats, skills, review; a Mage adds nothing more', () => {
		const d = new HeroDraft(comp, null, { name: 'Wren', className: 'Mage' });
		expect(kinds(d)).toEqual(['hero', 'stats', 'skill', 'review']);
	});

	it('a Berserker made at level 4 takes each level’s steps on the way', () => {
		const d = new HeroDraft(comp, null, { name: 'Brakka', className: 'Berserker', level: 4 });
		expect(kinds(d)).toEqual(['hero', 'stats', 'hp', 'subclass', 'pick:Savage Arsenal', 'increase', 'skill', 'review']);
		expect(d.hp.how, 'a new hero takes the flat bonus unless they roll').toBe('average');
		expect(d.gain()).toBe(18);
	});

	it('every class at every level: the steps are unique, start with who and end with the review', () => {
		for (const cls of comp.classes) for (let level = 1; level <= 20; level++) {
			const d = new HeroDraft(comp, null, { name: 'X', className: cls.name, level });
			const ids = d.steps().map(heroStepId);
			expect(new Set(ids).size, `${cls.name} ${level}`).toBe(ids.length);
			expect(ids[0]).toBe('hero|');
			expect(ids[ids.length - 1]).toBe('review|');
			expect(d.steps().some(s => s.kind === 'hp'), `${cls.name} ${level}`).toBe(level > 1);
		}
	});

	it('a level up starts with what the level brings, and holds on hit points until they’re chosen', () => {
		const fm = newCharacterFrontmatter({ name: 'Orin', className: 'Songweaver', level: 2, array: 'Standard', mine: true }, comp);
		const d = new HeroDraft(comp, { s: readCharacter(fm, comp, 'Orin'), fm });
		expect(kinds(d)[0]).toBe('overview');
		expect(d.steps().map(s => s.kind)).toContain('subclass');
		expect(d.gain(), 'nothing chosen yet').toBeNull();
		expect(d.missing()).toEqual({ why: 'Choose how many hit points to take.', step: 'hp' });
		d.hp.how = 'average';
		expect(d.gain()).toBe(d.gained[0].average);
		expect(d.missing()).toBeNull();
	});
});

describe('hero-draft: done, hit points, skills, and what a change drops', () => {
	it('a step with nothing to decide is done once seen and left; stats once seen with the key stats high', () => {
		const d = new HeroDraft(comp, null, { name: 'Wren', className: 'Mage' });
		const stats = step(d, 'stats');
		expect(d.done(stats)).toBe(false);
		d.seen.add(heroStepId(stats));
		expect(d.done(stats)).toBe(true);
		// The key stats swapped low: not done.
		const keys = keyStatsOf(d.cls);
		const low = STATS.find(k => !keys.includes(k))!;
		const p = d.placement();
		d.hero.stats = { ...p, [keys[0]]: p[low], [low]: p[keys[0]] };
		expect(d.done(stats)).toBe(false);
		const review = step(d, 'review');
		d.seen.add(heroStepId(review));
		expect(d.done(review, heroStepId(review)), 'not while it’s on show').toBe(false);
		expect(d.done(review, heroStepId(stats))).toBe(true);
	});

	it('hit points: rolled, the flat bonus, or a total the dice could show', () => {
		const d = new HeroDraft(comp, null, { name: 'B', className: 'Berserker', level: 3 });
		expect(d.gains()).toEqual(d.gained.map(p => p.average));
		d.hp = { how: 'roll', rolls: [[3, 9], [12, 1]], manual: '' };
		expect(d.gains()).toEqual([9, 12]);
		d.hp = { how: 'manual', rolls: [], manual: '30' };
		expect(d.manualTotal(), 'more than 2d12 can show').toBeNull();
		expect(d.gain()).toBeNull();
		d.hp.manual = '17';
		expect(d.gains()).toEqual([17, 0]);
		expect(d.hpBefore()).toBe(d.cls!.startingHp);
	});

	it('skill points: the run’s and Heroic Skills’, and points placed past what’s left go back', () => {
		const d = new HeroDraft(comp, null, { name: 'B', className: 'Berserker', level: 1 });
		const budget = d.skillBudget();
		d.setHeroic(9);
		expect(d.heroic).toBe(4);
		expect(d.skillBudget()).toBe(budget + 4);
		d.choices.skills = { might: budget + 4 };
		expect(d.skillBudget()).toBe(0);
		d.setHeroic(0);
		expect(d.choices.skills, 'too many placed: they go back').toEqual({});
		expect(d.movesLeft(), 'a new hero at level 1 has nothing to move').toBe(0);
	});

	it('Skilled Hero off: the preview drops its bonuses and its feature, and the new hero is written without it', () => {
		const d = new HeroDraft(comp, null, { name: 'B', className: 'Berserker', level: 1 });
		const might = () => d.previewSheet().skills.find(k => k.key === 'might')?.total;
		expect(might()).toBe(4);
		expect(d.featuresNow().some(f => f.name === 'Skilled Hero')).toBe(true);
		d.hero.skilledHero = false;
		expect(might()).toBe(2);
		expect(d.featuresNow().some(f => f.name === 'Skilled Hero')).toBe(false);
		expect(newCharacterFrontmatter(d.newHero(), comp).skilled_hero).toBe(false);
	});

	it('levelling up, one point a level can move off a skill', () => {
		const fm = { ...newCharacterFrontmatter({ name: 'L', className: 'Berserker', level: 3, array: 'Standard', mine: true }, comp), skills: { might: 2 } };
		const d = new HeroDraft(comp, { s: readCharacter(fm, comp, 'L'), fm });
		expect(d.movesLeft()).toBe(1);
		d.choices.skills = { might: -1, stealth: 2 };
		expect(d.movesLeft()).toBe(0);
		expect(d.skillBudget()).toBe(1 + 1 - 2);
	});

	it('Core Rules 3.3: a point moves off any skill that isn\'t already negative, placed there or not', () => {
		// Standard array as the Berserker places it: STR 2, DEX 2, INT −1, WIL 0. No points placed.
		const fm = newCharacterFrontmatter({ name: 'L', className: 'Berserker', level: 2, array: 'Standard', mine: true }, comp);
		const d = new HeroDraft(comp, { s: readCharacter(fm, comp, 'L'), fm });
		const total = (k: string) => d.previewSheet().skills.find(x => x.key === k)!.total;
		expect(total('influence'), 'WIL 0, Skilled Hero −1').toBe(-1);
		expect(total('insight')).toBe(0);
		expect(d.canTakeFrom(total('influence'), 0), 'already negative').toBe(false);
		expect(d.canTakeFrom(total('insight'), 0), '+0 can give a point and go to −1').toBe(true);
		d.choices.skills = { insight: -1, might: 2 };
		expect(d.skillBudget()).toBe(0);
		expect(d.canTakeFrom(total('might'), 2), 'a point placed this run comes back').toBe(true);
		expect(d.canTakeFrom(total('stealth'), 0), 'one move a level, used').toBe(false);
	});

	it('a new hero made above level 1 has a move for each level gained', () => {
		expect(new HeroDraft(comp, null, { name: 'B', className: 'Berserker', level: 1 }).movesLeft()).toBe(0);
		expect(new HeroDraft(comp, null, { name: 'B', className: 'Berserker', level: 4 }).movesLeft()).toBe(3);
	});

	it('another class drops what was chosen for the last one, and the array goes back to its placement', () => {
		const d = new HeroDraft(comp, null, { name: 'B', className: 'Berserker', level: 4 });
		d.choices.subclass = d.plans.find(p => p.subclasses.length)!.subclasses[0].name;
		d.hero.stats = { STR: -1, DEX: 0, INT: 2, WIL: 2 };
		d.setClass('Mage');
		expect(d.choices.subclass).toBeUndefined();
		expect(d.hero.stats).toBeUndefined();
		expect(d.hp.how).toBe('average');
		// A lower level: the increase it no longer reaches is dropped.
		d.setClass('Berserker');
		const inc = d.plans.flatMap(p => p.stats.map(x => increaseKey(p.level, x)))[0];
		d.choices.stats[inc] = ['DEX'];
		d.hero.level = 2;
		d.replan();
		expect(d.choices.stats[inc]).toBeUndefined();
	});

	it('no name: it says so, on the Hero step', () => {
		const d = new HeroDraft(comp, null, { className: 'Mage' });
		expect(d.missing()).toEqual({ why: 'Give your character a name first.', step: 'hero' });
	});
});

// ----------------------------------------------------------------------------
// The note it writes, the same as before

/** What both wizards share: the state the steps set, and working the run out again. */
interface WizardState {
	hero: NewHero; heroic: number; hp: HpDraft; choices: HeroDraft['choices'];
	plans: LevelPlan[]; groups: PickGroup[]; slots: SpellSlot[];
	replan(): void; skillBudget(): number; movesLeft(): number;
}

interface Written { path?: string; body?: string; fm?: Frontmatter }

/**
 * A note written in one go, split back into what the golden file hashes: the body under the properties (which the
 * old wizard created first) and the properties (which it then wrote with processFrontMatter). The properties come
 * from the test stub's stringifyYaml (a key per line, the value bare or as JSON), read back the same way; a bare
 * value that reads as JSON reads as JSON, so a string like "12" would come back a number and fail, never pass.
 */
function splitNote(text: string): { body: string; fm?: Frontmatter } {
	const m = /^---\n([\s\S]*?)---\n/.exec(text);
	if (!m) return { body: text };
	const fm: Frontmatter = {};
	for (const line of m[1].split('\n').filter(Boolean)) {
		const i = line.indexOf(': ');
		const v = line.slice(i + 2);
		try { fm[line.slice(0, i)] = JSON.parse(v) as Frontmatter[string]; } catch { fm[line.slice(0, i)] = v; }
	}
	return { body: text.slice(m[0].length), fm };
}

/** A plugin with just enough vault for the wizards to write a note, and to level a sheet up. */
function fakePlugin(out: Written): EmberVaultPlugin {
	return {
		app: {
			vault: {
				getFolderByPath: () => ({}),
				createFolder: async () => undefined,
				create: async (path: string, text: string) => { out.path = path; Object.assign(out, splitNote(text)); return { path, basename: path.split('/').pop()!.replace(/\.md$/, '') }; },
			},
			fileManager: { processFrontMatter: async (_f: unknown, fn: (fm: Frontmatter) => void) => { const fm: Frontmatter = {}; fn(fm); out.fm = fm; } },
			workspace: { getLeaf: () => ({ openFile: async () => undefined }), getActiveFile: () => null },
		},
		campaigns: { available: (p: string) => p, active: undefined, ensureFolder: async () => undefined },
		warmDice: () => undefined,
	} as unknown as EmberVaultPlugin;
}

interface Run { id: string; cls: string; level: number; k: number; from?: Frontmatter }

/** The choices a player in a hurry makes, varied by `k`: the same calls on either wizard's state. */
function choose(w: WizardState, r: Run): void {
	const arrays = statArrays(comp);
	if (!r.from) {
		w.hero.name = `Hero ${r.k}`;
		w.hero.className = r.cls;
		w.hero.level = r.level;
		w.hero.ancestry = comp.ancestries[r.k % comp.ancestries.length].name;
		w.hero.background = comp.backgrounds[r.k % comp.backgrounds.length].name;
		w.hero.array = arrays[r.k % arrays.length].name;
		w.hero.gold = r.k % 3 === 0;
		w.hero.mine = r.k % 4 !== 0;
		if (r.k % 2) w.hero.player = 'Sam';
		w.replan();
		// A swap of the first and last stats, now and then.
		if (r.k % 5 === 1) {
			const values = arrays[r.k % arrays.length].values;
			const st = Object.fromEntries(STATS.map((s, i) => [s, values[i]])) as Record<StatKey, number>;
			w.hero.stats = st;
		}
		w.heroic = r.k % 5;
	}
	const subs = w.plans.find(p => p.subclasses.length)?.subclasses ?? [];
	if (subs.length) { w.choices.subclass = subs[r.k % subs.length].name; w.replan(); }
	for (const g of w.groups) {
		const opts = g.group.options as RepeatableOption[];
		const take = opts.filter(o => !o.repeatable).slice(0, g.count).map(o => o.name);
		while (take.length < g.count && opts.length) take.push(opts[take.length % opts.length].name);
		w.choices.picks[g.name] = take;
	}
	// Spells slot by slot: a school chosen first changes what the later slots offer.
	for (let i = 0; i < 3; i++) { for (const slot of w.slots) w.choices.spells[slot.key] = slot.options.slice(0, slot.count); w.replan(); }
	for (const p of w.plans) for (const inc of p.stats) w.choices.stats[increaseKey(p.level, inc)] = [...inc.options.slice(r.k % inc.options.length), ...inc.options].slice(0, inc.count);
	const boons = w.plans.flatMap(p => p.boons);
	if (boons.length) w.choices.boon = boons[r.k % boons.length].name;
	// Hit points: the flat bonus, dice rolled, or a total rolled at the table.
	const gained = w.plans.filter(p => p.level > (r.from ? 0 : 1));
	const n = r.from ? w.plans.length : gained.length;
	const die = (r.from ? w.plans[0] : gained[0])?.hitDie ?? 8;
	if (r.k % 3 === 0) w.hp = { how: 'average', rolls: [], manual: '' };
	else if (r.k % 3 === 1) w.hp = { how: 'roll', rolls: Array.from({ length: n }, (_, i) => [1 + (i + r.k) % die, 1 + (i * 7 + r.k * 3) % die]), manual: '' };
	else w.hp = { how: 'manual', rolls: [], manual: String(Math.max(n, Math.min(n * die, n * 3 + r.k % 5))) };
	if (!n) w.hp = { how: r.from ? null : 'average', rolls: [], manual: '' };
	// Skills: move one off where there is one to move, then place every point.
	const fmSkills = (r.from?.skills ?? {}) as Record<string, number>;
	const off = Object.keys(fmSkills).find(k => fmSkills[k] > 0);
	if (off && w.movesLeft() > 0 && r.k % 2) w.choices.skills[off] = -1;
	let left = w.skillBudget();
	for (let i = 0; left > 0; i++, left--) {
		const key = SKILLS[(i + r.k) % SKILLS.length].key;
		w.choices.skills[key] = (w.choices.skills[key] ?? 0) + 1;
	}
}

const RUNS: Run[] = [];
{
	let k = 0;
	for (const cls of comp.classes) for (let level = 1; level <= 20; level++) RUNS.push({ id: `new ${cls.name} ${level}`, cls: cls.name, level, k: k++ });
	for (const cls of comp.classes) for (let level = 1; level < 20; level++) {
		const r: Run = { id: `up ${cls.name} ${level}`, cls: cls.name, level, k: k++ };
		const d = new HeroDraft(comp, null, {});
		choose(d as unknown as WizardState, r);
		r.from = newCharacterFrontmatter(d.newHero(), comp);
		RUNS.push(r);
	}
}

/** One run through the new wizard (the builder kind), finished: the note and its properties as written. */
async function runNew(r: Run): Promise<Written> {
	const out: Written = {};
	const plugin = fakePlugin(out);
	if (r.from) {
		const fm = structuredClone(r.from);
		const s = readCharacter(fm, comp, 'Hero');
		const w = new HeroWizard(plugin, { comp, level: { s, fm, mutate: async (fn) => { const f = structuredClone(r.from!); fn(f, s); out.fm = f; } } });
		choose((w as unknown as { d: WizardState }).d, r);
		await w.finish();
	} else {
		const w = new HeroWizard(plugin, { comp, make: { folder: 'Party', onCreated: () => undefined } });
		choose((w as unknown as { d: WizardState }).d, r);
		await w.finish();
	}
	return out;
}

const hash = (w: Written) => createHash('sha256').update(JSON.stringify([w.path ?? '', w.body ?? '', w.fm ?? null])).digest('hex').slice(0, 20);

describe('the note it writes', () => {
	it(`${RUNS.length} runs, every class and level, new and levelled up: written as the wizard before the builder wrote them`, async () => {
		const golden: Record<string, string> = existsSync(GOLDEN) ? JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, string> : {};
		const now: Record<string, string> = {};
		const fails: string[] = [];
		// What the runs exercised, so a comparison of empty notes can't pass.
		const seen = { subclass: 0, features: 0, spells: 0, skills: 0, schools: 0, gold: 0 };
		for (const r of RUNS) {
			const w = await runNew(r);
			expect(w.fm, r.id).toBeTruthy();
			const fm = w.fm!;
			if (fm.subclass) seen.subclass++;
			if (Array.isArray(fm.features) && fm.features.length) seen.features++;
			if (Array.isArray(fm.spells) && fm.spells.length) seen.spells++;
			if (fm.skills && Object.keys(fm.skills).length) seen.skills++;
			if (fm.schools) seen.schools++;
			if (fm.gp) seen.gold++;
			now[r.id] = hash(w);
			if (golden[r.id] !== now[r.id]) fails.push(r.id);
		}
		for (const [what, n] of Object.entries(seen)) expect(n, `runs with ${what}`).toBeGreaterThan(10);
		expect(Object.keys(golden).length, 'the golden file has every run').toBe(RUNS.length);
		expect(fails.slice(0, 8), `${fails.length} of ${RUNS.length} differ`).toEqual([]);
	}, 180_000);
});
