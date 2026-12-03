// The 5e compendium: SRD spells, magic items, equipment, classes, species,
// backgrounds, feats and rules for each edition (data/compendium-*.json, built
// by scripts/dnd5e/build.py, read on first use), and one flat list of "hits"
// to search, show as cards and reference (`5e:spell:Fireball`).
// Pure: no Obsidian imports.

import c2014 from './data/compendium-2014.json?gz';
import c2024 from './data/compendium-2024.json?gz';
import { conditionsFor } from './conditions';
import { Content5e, content5e, mergeCompendium5e } from './content';
import { HOMEBREW } from '../../core/content/blocks';
import { onTop } from '../../core/content/merge';
import type { Dnd5eEdition } from './editions';
import type { Feature5e } from './types';

export interface Spell5e extends Origin5e {
	name: string; level: number; school: string; castingTime: string; range: string; components: string; duration: string;
	desc: string; higherLevel?: string; classes: string[]; concentration?: boolean; ritual?: boolean;
}
export interface Item5e extends Origin5e { name: string; rarity: string; type: string; line?: string; desc: string; attunement?: boolean }
export interface Equipment5e extends Origin5e {
	name: string; category: string; tags?: string[]; cost?: string; weight?: number; weaponCategory?: string; weaponRange?: string;
	damage?: string; versatile?: string; range?: string; properties?: string[]; mastery?: string;
	armorCategory?: string; ac?: { base: number; dex: boolean; max?: number }; strMin?: number; stealthDisadvantage?: boolean; desc?: string;
}
/**
 * `group`: this feature is one choice of the feature of that name (an option not named "Group: Option").
 * On a feature with options: `choose`, how many it gives when gained (each later level naming it in the table
 * gives one more), or `known`, the table's column with how many are known at each level ("invocations_known").
 * `unarmored`: without armor, AC is `base` (10) + Dex + the `add` abilities' modifiers, a Shield allowed unless `shield` is false.
 */
export interface ClassFeature5e {
	level: number; name: string; desc: string; group?: string; choose?: number; known?: string;
	unarmored?: { base?: number; add?: string[]; shield?: boolean };
}
/**
 * A limited-use feature the class table doesn't count: how many uses (a number, or a formula of ability modifiers,
 * PB and level: "CHA", "Charisma modifier", "PB", "2 + WIS"), at least `min`, from class `level`, back on a `reset`
 * (long unless it says short; from level `shortFrom` on a short rest), `shortOne`: a short rest brings back one.
 */
export interface ClassResource5e { name: string; uses: number | string; min?: number; level?: number; reset?: 'short' | 'long'; shortFrom?: number; shortOne?: boolean }
/** Starting equipment as a class or background writes it: a choice of options, each items ("2 Javelin"), picks from a list, gold. */
export interface StartingEquipment5e { label?: string; options: { label: string; items?: string[]; picks?: { label?: string; count?: number; from: string[] }[]; gold?: number }[] }
/**
 * Where it's from (a content pack's name, Homebrew, Imported) and, for yours, the note it's written in. An imported
 * entry also says where it was imported from (`imported`: "D&D Beyond") and that app's id for it (`ddbId`), so
 * importing again updates it.
 */
interface Origin5e { source?: string; note?: string; imported?: string; ddbId?: number }
/** A class table's row. `prepared`: spells known or prepared (a pack's column; the SRD's come from creation.json). `extra`: the class's own numbers. */
export interface ClassLevel5e { level: number; pb: number; features: string[]; slots?: number[]; cantrips?: number; prepared?: number; extra?: Record<string, unknown> }
/** Spells a subclass always has prepared from a class level (domain or oath spells). */
export interface SubclassSpells5e { level: number; spells: string[] }
export interface Subclass5e extends Origin5e { name: string; flavor: string; desc: string; features: ClassFeature5e[]; resources?: ClassResource5e[]; spells?: SubclassSpells5e[] }
export interface Class5e extends Origin5e {
	name: string; hitDie: number; primary?: string; saves: string[]; proficiencies: string[]; skillChoice: string; spellcasting?: string;
	/** Limited-use features its table doesn't count (Bardic Inspiration's Charisma modifier). */
	resources?: ClassResource5e[];
	/** What a new character of the class starts with, and the tools they choose (the SRD's are in creation.json). */
	startingEquipment?: StartingEquipment5e[];
	toolChoices?: { count: number; from: string[] };
	/** Casts from another class's spell list ("Paladin"); else its own name's. */
	spellList?: string;
	/** What its subclasses are called ("Warden Circle"), and the levels the subclass gives features (the first: when it's chosen). */
	subclassTitle?: string;
	subclassLevels?: number[];
	features: ClassFeature5e[]; levels: ClassLevel5e[]; subclasses: Subclass5e[];
}
/** A choice of a few from a list (skills, languages, tools, cantrips); `from` left out: any. */
export interface Pick5e { count: number; from?: string[] }
/** What a species, subspecies or lineage gives a new character and what they choose (the SRD's are in creation.json). */
export interface OriginChoices5e { languages?: string[]; languageChoices?: Pick5e; skills?: string[]; skillChoices?: Pick5e; toolChoices?: Pick5e; cantripChoices?: Pick5e }
export interface Subspecies5e extends OriginChoices5e { name: string; desc?: string; traits: Feature5e[]; abilityBonuses?: string }
export interface Species5e extends Origin5e, OriginChoices5e {
	name: string; size: string; speed: number; type?: string; abilityBonuses?: string; desc?: string; traits: Feature5e[]; subspecies: Subspecies5e[];
	/** 2014: abilities to choose for a bonus (a half-elf's two +1s). */
	abilityChoices?: { count: number; bonus: number; from?: string[] };
}
export interface Background5e extends Origin5e {
	name: string; proficiencies: string[]; abilityScores?: string[]; feat?: string; feature?: Feature5e; equipment?: string;
	/** What a new character with it starts with, its tools, and the tools they choose (the SRD's are in creation.json). */
	startingEquipment?: StartingEquipment5e[]; tools?: string[]; toolChoices?: { count: number; from: string[] };
	/** Languages it gives, and to choose. */
	languages?: string[]; languageChoices?: Pick5e;
}
/** `increase`: its Ability Score Increase, +1 to one of these abilities. */
export interface Feat5e extends Origin5e { name: string; desc: string; prerequisite?: string; type?: string; repeatable?: boolean; increase?: string[] }
/** A rules section (2014) or a Rules Glossary entry (2024, `tag`: Condition, Action, Hazard…). */
export interface Rule5e { name: string; desc: string; topic?: string; tag?: string }
export interface Ability5e { abbr: string; name: string; desc: string; skills: string[] }
export interface Skill5e { name: string; ability: string; desc: string }
/** 2014: who speaks it and its script. 2024: Standard or Rare, nothing more. */
export interface Language5e { name: string; type?: string; speakers?: string; script?: string; desc?: string; note?: string }

export interface Compendium5e {
	spells: Spell5e[];
	items: Item5e[];
	equipment: Equipment5e[];
	weaponProperties: Record<string, string>;
	classes: Class5e[];
	species: Species5e[];
	backgrounds: Background5e[];
	feats: Feat5e[];
	rules: Rule5e[];
	abilities?: Ability5e[];
	skills?: Skill5e[];
	languages?: Language5e[];
}

// ----------------------------------------------------------------------------
// Content packs on top: each note sees its campaign's packs (the runtime sets the layer, core/content/layers.ts)

/** What the packs a note's campaign (else the active one) uses add for an edition; null for none. */
export type ContentLayer5e = (edition: Dnd5eEdition, path?: string) => Content5e | null;
let layer: ContentLayer5e | null = null;
let version = 0;
/** Built from each pack content, by edition: campaigns that share packs share these. */
let merged = new WeakMap<Content5e, Map<Dnd5eEdition, Compendium5e>>();
const ids = new WeakMap<Content5e, number>();
let nextId = 1;

/** Put content packs' entries on top of the SRD (null: none). Everything built from the compendium is rebuilt. */
export function setContentLayer5e(fn: ContentLayer5e | null): void {
	layer = fn;
	version++;
	merged = new WeakMap();
	cache = new WeakMap();
}

/** Names what a note's compendium holds for an edition: changes with its campaign's packs (for caches built from the compendium). */
export function contentKey5e(edition: Dnd5eEdition, path?: string): string {
	const add = packContent5e(edition, path);
	let id = add ? ids.get(add) : 0;
	if (id === undefined) ids.set(add!, id = nextId++);
	return `${edition}:${version}:${id}`;
}

/** What the packs a note's campaign (else the active one) uses add for an edition. */
export function packContent5e(edition: Dnd5eEdition, path?: string): Content5e | null {
	return layer?.(edition, path) ?? null;
}

// ----------------------------------------------------------------------------
// Your ```5e-spell blocks, for the wizards' spell picks (the runtime sets where they come from)

let spellLibrary: ((path?: string) => Spell5e[]) | null = null;

/** Where your own spells come from (```5e-spell blocks: homebrew, imported) as a note sees them, or null for none. */
export function setSpellLibrary5e(fn: ((path?: string) => Spell5e[]) | null): void {
	spellLibrary = fn;
}

/**
 * An edition's spells to pick from: the compendium's (the SRD's and the note's campaign's packs'), with your ```5e-spell
 * blocks on top, as any content is (core's onTop): one replaces the SRD's or a pack's of the same name.
 */
export function spellsFor5e(edition: Dnd5eEdition, path?: string): Spell5e[] {
	return onTop((spellLibrary?.(path) ?? []).filter(s => s?.name), compendium5e(edition, path).spells);
}

/** An edition's compendium: the SRD, with the content packs a note's campaign (else the active one) uses on top. */
export function compendium5e(edition: Dnd5eEdition, path?: string): Compendium5e {
	const base = (edition === '2014' ? c2014 : c2024)() as Compendium5e;
	const add = packContent5e(edition, path);
	if (!add) return base;
	let byEdition = merged.get(add);
	if (!byEdition) merged.set(add, byEdition = new Map<Dnd5eEdition, Compendium5e>());
	let m = byEdition.get(edition);
	if (!m) byEdition.set(edition, m = mergeCompendium5e(base, add));
	return m;
}

export type Kind5e = 'spell' | 'item' | 'equipment' | 'class' | 'subclass' | 'species' | 'background' | 'feat' | 'rule' | 'condition';

/** What `5e:<kind>:Name` may say, and each kind's words. */
/** Each kind's words; `icon` for the editor's chrome (references, the slash menu), `glyph` for the game's own surfaces (the compendium, Omnisearch). */
export const KIND5E: Record<Kind5e, { label: string; plural: string; icon: string; glyph: string; words: string[] }> = {
	spell: { label: 'Spell', plural: 'Spells', icon: 'wand-2', glyph: 'ev-spell', words: ['spell', 'spells'] },
	item: { label: 'Magic item', plural: 'Magic items', icon: 'gem', glyph: 'ev-diamond', words: ['item', 'items', 'magic'] },
	equipment: { label: 'Equipment', plural: 'Equipment', icon: 'sword', glyph: 'ev-sword', words: ['equipment', 'gear', 'weapon', 'armor', 'armour'] },
	class: { label: 'Class', plural: 'Classes', icon: 'graduation-cap', glyph: 'ev-shield-star', words: ['class', 'classes'] },
	subclass: { label: 'Subclass', plural: 'Subclasses', icon: 'git-branch', glyph: 'ev-path', words: ['subclass', 'subclasses'] },
	species: { label: 'Species', plural: 'Species', icon: 'users', glyph: 'ev-users-three', words: ['species', 'race', 'races', 'ancestry'] },
	background: { label: 'Background', plural: 'Backgrounds', icon: 'scroll', glyph: 'ev-scroll', words: ['background', 'backgrounds'] },
	feat: { label: 'Feat', plural: 'Feats', icon: 'award', glyph: 'ev-medal', words: ['feat', 'feats'] },
	rule: { label: 'Rule', plural: 'Rules', icon: 'scale', glyph: 'ev-scales', words: ['rule', 'rules'] },
	condition: { label: 'Condition', plural: 'Conditions', icon: 'activity', glyph: 'ev-condition', words: ['condition', 'conditions'] },
};

/** "spell" → 'spell', "race" → 'species'… */
export function kindFromWord(word: string): Kind5e | undefined {
	const w = word.trim().toLowerCase();
	return (Object.keys(KIND5E) as Kind5e[]).find(k => KIND5E[k].words.includes(w));
}

export type Hit5e =
	| { kind: 'spell'; name: string; edition: Dnd5eEdition; detail: string; spell: Spell5e }
	| { kind: 'item'; name: string; edition: Dnd5eEdition; detail: string; item: Item5e }
	| { kind: 'equipment'; name: string; edition: Dnd5eEdition; detail: string; equipment: Equipment5e }
	| { kind: 'class'; name: string; edition: Dnd5eEdition; detail: string; cls: Class5e }
	| { kind: 'subclass'; name: string; edition: Dnd5eEdition; detail: string; cls: Class5e; subclass: Subclass5e }
	| { kind: 'species'; name: string; edition: Dnd5eEdition; detail: string; species: Species5e }
	| { kind: 'background'; name: string; edition: Dnd5eEdition; detail: string; background: Background5e }
	| { kind: 'feat'; name: string; edition: Dnd5eEdition; detail: string; feat: Feat5e }
	| { kind: 'rule'; name: string; edition: Dnd5eEdition; detail: string; rule: Rule5e }
	| { kind: 'condition'; name: string; edition: Dnd5eEdition; detail: string; desc: string };

const ORDINAL = ['Cantrip', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/** "Level 3 Evocation", "Evocation cantrip", with (ritual) and concentration. */
export function spellLine(s: Spell5e, edition: Dnd5eEdition): string {
	const base = s.level === 0
		? `${s.school} cantrip`
		: edition === '2014' ? `${ORDINAL[s.level]}-level ${s.school.toLowerCase()}` : `Level ${s.level} ${s.school}`;
	return `${base}${s.ritual ? ' (ritual)' : ''}`;
}

/** "Wondrous item, uncommon (requires attunement)". */
export function itemLine(i: Item5e): string {
	if (i.line) return i.line;
	return `${i.type.replace(/s$/, '')}, ${i.rarity.toLowerCase()}${i.attunement ? ' (requires attunement)' : ''}`;
}

/** "Martial Melee · 1d8 slashing · 15 gp", "Heavy armor · AC 16 · 75 gp". */
export function equipmentLine(e: Equipment5e): string {
	const kind = e.weaponCategory ? `${e.weaponCategory} ${e.weaponRange ?? ''}`.trim() : e.armorCategory ? `${e.armorCategory} armor` : e.category;
	const ac = e.ac ? `AC ${e.ac.base}${e.ac.dex ? (e.ac.max !== undefined ? ` + Dex (max ${e.ac.max})` : ' + Dex') : ''}` : '';
	return [kind, e.damage, ac, e.cost].filter(Boolean).join(' · ');
}

/** Hits by the compendium they're from (each is one edition's). */
let cache = new WeakMap<Compendium5e, Hit5e[]>();

/** Everything in an edition's compendium as a note's campaign (else the active one) sees it, by kind then name. */
export function allHits(edition: Dnd5eEdition, path?: string): Hit5e[] {
	const c = compendium5e(edition, path);
	let list = cache.get(c);
	if (list) return list;
	list = [
		...compendiumHits(c, edition),
		...conditionsFor(edition).map((cond): Hit5e => ({ kind: 'condition', name: cond.name, edition, detail: 'Condition', desc: cond.description })),
	];
	cache.set(c, list);
	return list;
}

/** What a compendium holds, as hits (allHits adds the edition's conditions). */
export function compendiumHits(c: Compendium5e, edition: Dnd5eEdition): Hit5e[] {
	return [
		...c.spells.map((spell): Hit5e => ({ kind: 'spell', name: spell.name, edition, detail: `${spellLine(spell, edition)}${spell.concentration ? ' · concentration' : ''}`, spell })),
		...c.items.map((item): Hit5e => ({ kind: 'item', name: item.name, edition, detail: itemLine(item), item })),
		...c.equipment.map((equipment): Hit5e => ({ kind: 'equipment', name: equipment.name, edition, detail: equipmentLine(equipment), equipment })),
		...c.classes.map((cls): Hit5e => ({ kind: 'class', name: cls.name, edition, detail: [cls.hitDie ? `d${cls.hitDie} hit die` : '', cls.primary ?? ''].filter(Boolean).join(' · '), cls })),
		...c.classes.flatMap(cls => cls.subclasses.map((subclass): Hit5e => ({ kind: 'subclass', name: subclass.name, edition, detail: `${cls.name} subclass${subclass.flavor ? ` · ${subclass.flavor}` : ''}`, cls, subclass }))),
		...c.species.map((species): Hit5e => ({ kind: 'species', name: species.name, edition, detail: [edition === '2014' ? 'Race' : 'Species', species.size, species.speed !== undefined ? `${species.speed} ft.` : ''].filter(Boolean).join(' · '), species })),
		...c.backgrounds.map((background): Hit5e => ({ kind: 'background', name: background.name, edition, detail: background.feat ? `Background · ${background.feat}` : 'Background', background })),
		...c.feats.map((feat): Hit5e => ({ kind: 'feat', name: feat.name, edition, detail: [feat.type ? `${feat.type} feat` : 'Feat', feat.prerequisite ? `needs ${feat.prerequisite}` : ''].filter(Boolean).join(' · '), feat })),
		// Glossary entries for conditions are the condition hits.
		...[...c.rules.filter(r => r.tag !== 'Condition'), ...extraRules(c)].map((rule): Hit5e => ({ kind: 'rule', name: rule.name, edition, detail: ruleDetail(rule), rule })),
	];
}

/**
 * A ```5e-<kind> block's entry (maybe only the fields that checked out) as the hit its card draws, made the way a
 * pack's entry is: a subclass in its class (a stand-in, when the class is only named). Null when there's nothing to draw.
 */
export function contentHit5e(kind: Kind5e, value: Record<string, unknown>, edition: Dnd5eEdition, label: string): Hit5e | null {
	const said = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : `New ${label.toLowerCase()}`;
	const add = content5e([{ kind, name: said, value: { ...value, name: said }, pack: HOMEBREW }]);
	const owner = typeof value.class === 'string' ? value.class.trim() : '';
	const stub: Class5e = { name: owner, hitDie: 0, saves: [], proficiencies: [], skillChoice: '', features: [], levels: [], subclasses: [] };
	// A subclass before its block names its class: on its own.
	const sub = add.subclasses[0]?.subclass;
	if (kind === 'subclass' && !owner) return sub ? { kind: 'subclass', name: said, edition, detail: ['Subclass', sub.flavor].filter(Boolean).join(' · '), cls: stub, subclass: { ...sub, features: sub.features ?? [] } } : null;
	const base: Compendium5e = { spells: [], items: [], equipment: [], weaponProperties: {}, classes: kind === 'subclass' && owner ? [stub] : [], species: [], backgrounds: [], feats: [], rules: [] };
	// A field the block hasn't got right yet is an empty one here, so the card draws what's there.
	const m = mergeCompendium5e(base, add);
	const safe: Compendium5e = {
		...m,
		classes: m.classes.map(c => ({ ...c, saves: c.saves ?? [], features: c.features ?? [], levels: (c.levels ?? []).map(l => ({ ...l, features: l.features ?? [] })), subclasses: (c.subclasses ?? []).map(sc => ({ ...sc, features: sc.features ?? [] })) })),
		species: m.species.map(x => ({ ...x, traits: x.traits ?? [], subspecies: (x.subspecies ?? []).map(y => ({ ...y, traits: y.traits ?? [] })) })),
	};
	return compendiumHits(safe, edition).find(h => h.kind === kind && h.name.toLowerCase() === said.toLowerCase()) ?? null;
}

function ruleDetail(rule: Rule5e): string {
	if (rule.tag) return `Rule · ${rule.tag}`;
	return rule.topic && rule.topic !== rule.name ? `Rule · ${rule.topic}` : 'Rule';
}

/** The abilities, skills and languages as rules pages (so a stat block's "Str" or "Giant" has one to open). */
export function extraRules(c: Compendium5e): Rule5e[] {
	const taken = new Set(c.rules.map(r => r.name.toLowerCase()));
	const out: Rule5e[] = [];
	const add = (r: Rule5e) => { if (!taken.has(r.name.toLowerCase())) { taken.add(r.name.toLowerCase()); out.push(r); } };
	for (const a of c.abilities ?? []) add({ name: a.name, topic: 'Abilities', desc: abilityText(a) });
	for (const k of c.skills ?? []) add({ name: k.name, topic: 'Skills', desc: skillText(k, c) });
	for (const l of c.languages ?? []) add({ name: l.name, topic: 'Languages', desc: languageText(l) });
	return out;
}

const fullAbility = (abbr: string, c: Compendium5e) => c.abilities?.find(a => a.abbr.toLowerCase() === abbr.toLowerCase())?.name ?? abbr;

export function abilityText(a: Ability5e): string {
	const what = /[.!?]$/.test(a.desc) ? a.desc : `${a.name} measures: ${a.desc.charAt(0).toLowerCase()}${a.desc.slice(1)}.`;
	return [what, a.skills.length ? `**Skills.** ${a.skills.join(', ')}.` : ''].filter(Boolean).join('\n');
}

export function skillText(k: Skill5e, c: Compendium5e): string {
	return `${k.desc}\n**Ability.** ${fullAbility(k.ability, c)} (${k.name}) checks.`;
}

export function languageText(l: Language5e): string {
	const lines = [l.desc ?? `${l.type === 'Rare' ? 'A rare language: secret, or from another plane of existence.' : 'A standard language, widespread in the world.'}`];
	if (l.speakers) lines.push(`**Typical speakers.** ${l.speakers}.`);
	if (l.script) lines.push(`**Script.** ${l.script}.`);
	if (l.note) lines.push(l.note);
	return lines.join('\n');
}

/** A hit by name (and kind, when given), in an edition, else the other one, as a note's campaign sees them. */
export function findHit(edition: Dnd5eEdition, name: string, kind?: Kind5e, path?: string): Hit5e | undefined {
	const key = name.trim().toLowerCase();
	const match = (h: Hit5e) => h.name.toLowerCase() === key && (!kind || h.kind === kind);
	return allHits(edition, path).find(match) ?? allHits(edition === '2014' ? '2024' : '2014', path).find(match);
}
