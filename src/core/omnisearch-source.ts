// What a game system puts in Omnisearch (app/omnisearch.ts), through the contract's
// `omnisearch` member. Omnisearch keeps what every game has (NPCs, the campaign's
// notes, conditions, commands, dice); the system gives its own things (monsters,
// its compendium), how each row looks and what choosing it does, adding several
// ("3 goblin"), and its compendium's search language for typed filters with chips
// ("school:fire").
//
// No Obsidian at runtime (types only), so the pieces here are unit-tested.

import type { FightRating } from './difficulty';
import type { Modal } from 'obsidian';
import type { FilterQuery } from './compendium/filter-field';
import type { CompendiumEntry, CompendiumQuery, Suggestion } from './compendium/query';
import type { OmnisearchQuery } from './omnisearch-def';
import { rankNames, type NameTexts } from './name-search';

/** How a row looks. Omnisearch draws it with its own classes. */
export interface OmnisearchLook {
	/** The row's kind, as its class (`spot-<kind>`): "monster", "compendium", "entry". */
	kind: string;
	/** A Lucide icon on the left. */
	icon?: string;
	/** Text in the icon's place instead (a level, a CR). */
	badge?: string;
	/** More classes for the icon slot ("ev-spot-level", "role-solo", "cmp-spell"). */
	iconClass?: string[];
	title: string;
	/** A "Draft" mark after the title (homebrew still being written). */
	draft?: boolean;
	/** The line under the title. */
	meta?: string;
	/** The tag on the right ("Adversary", "Spell"). */
	tag?: string;
	/** How hard the fight gets with this added, on the second line. */
	rating?: FightRating;
	/** How hard it is for the party on its own, before the line under the title, and what that's of. */
	alone?: { rating: FightRating; what: string };
}

/** One of the system's results. */
export interface OmnisearchRow {
	look: OmnisearchLook;
	/** Names to rank by, the main one first. */
	names: string[];
	/** Secondary text (a monster's group or type, a spell's detail): matches here rank below name matches. */
	others?: string[];
	/** Ties go to the lower group: monsters 0, the compendium 4 (Omnisearch's own: people 1, places 2, conditions 3, commands 5). */
	order: number;
	/** Enter (and a click). Return the dialog it opened: closing that with Escape comes back to Omnisearch. */
	open(): Modal | void;
	/** Cmd/Ctrl+Enter, keeping Omnisearch open with its box cleared (Nimble adds the monster to the fight). Without it, Enter's action. */
	alt?(): void;
}

/** The system's results for a typed name. */
export interface OmnisearchResults {
	rows: OmnisearchRow[];
	/** The text was a search in the compendium's language ("in:spells fire"): show just these rows, in this order, and the lookup. */
	only?: boolean;
}

/** Typed filters with chips: the system's compendium search language over its entries. */
export interface OmnisearchFilters {
	/** The words the chips understand (a bound compendium query). */
	query: FilterQuery;
	/** Is this a whole value for the key? A space after one finishes the chip. */
	isValue(key: string, value: string): boolean;
	/** Filter suggestions for the token being typed, counted against the rest of the query. */
	suggest(token: string, rest: string, o: { applied: string[]; limit: number }): Suggestion[];
	/** Every entry that matches a whole query (chips and all), as rows. */
	search(query: string, limit: number): OmnisearchRow[];
}

export interface OmnisearchSource {
	/** Its things matching a typed name (`q.text`; `input` is the whole box). Omnisearch ranks them with its own. */
	results(q: OmnisearchQuery, input: string): OmnisearchResults;
	/** "3 goblin": rows that add that many, or nothing when adding isn't what this means here (players, a game without fights). */
	adding?(q: OmnisearchQuery): OmnisearchRow[] | undefined;
	filters?: OmnisearchFilters;
	/** "Search the compendium for …": open the system's compendium with this query (filters as typed). */
	lookup?(query: string): Modal | void;
}

/** Typed filters from a compendium bound with createCompendiumQuery: suggestions and results over `entries()` in the "all" tab. */
export function compendiumFilters<E extends CompendiumEntry, S extends string>(o: {
	query: CompendiumQuery<E, S>;
	/** The tab that holds everything. */
	all: S;
	entries(): E[];
	row(e: E): OmnisearchRow;
}): OmnisearchFilters {
	const q = o.query;
	return {
		query: q,
		isValue: (key, value) => q.isCompleteValue(o.entries(), key, value),
		suggest(token, rest, s) {
			const pool = q.search(o.entries(), rest, { segment: o.all }).entries;
			return q.suggest(token, pool, o.all, { applied: s.applied, segments: true, limit: s.limit });
		},
		search: (query, limit) => q.search(o.entries(), query, { segment: o.all, limit }).entries.map(e => o.row(e)),
	};
}

/**
 * A monster's row, the same in every game: Enter opens its quick look (or, in "3 goblin", adds that
 * many), Cmd/Ctrl+Enter adds it and keeps searching (not for players). `look` is how the game draws
 * it; adding, the title says what Enter does and the tag is the game's word ("Add to fight").
 */
export function monsterRow(o: {
	name: string;
	/** Secondary text it's found by (its group, its type). */
	others: string[];
	look: OmnisearchLook;
	/** A "3 goblin" row: how many, the game's tag, and how hard the fight gets with them. */
	adding?: { count: number; tag: string; rating?: FightRating };
	player: boolean;
	quickLook(): Modal | void;
	add(count: number): void;
}): OmnisearchRow {
	const a = o.adding;
	return {
		look: a ? { ...o.look, title: `Add ${a.count} × ${o.name}`, tag: a.tag, alone: undefined, rating: a.rating } : o.look,
		names: [o.name], others: o.others, order: 0,
		open: () => (a ? o.add(a.count) : o.quickLook()),
		alt: o.player ? undefined : () => o.add(a?.count ?? 1),
	};
}

/**
 * A row of the compendium's search with typed filters ("level:3", "school:fire"), the same in every game: Enter
 * opens it (a monster's quick look, an entry's card), and on a monster Cmd/Ctrl+Enter adds one to the fight and
 * keeps searching (not for players), as on a monster's own row. `look` is how the game draws the entry.
 */
export function entryRow(o: {
	name: string;
	look: OmnisearchLook;
	open(): Modal | void;
	/** The entry is a monster: whether a player is looking, and adding one. */
	monster?: { player: boolean; add(): void };
}): OmnisearchRow {
	const m = o.monster;
	return {
		look: { ...o.look, kind: 'entry' }, names: [o.name], order: m ? 0 : 4,
		open: () => o.open(),
		alt: m && !m.player ? () => m.add() : undefined,
	};
}

/**
 * "3 goblin": the monsters whose names match what was typed, else the five closest typos, as rows that
 * add that many (`row(monster, count)`). Nothing for players: they don't add monsters to fights.
 */
export function addingRows<T>(o: { q: OmnisearchQuery; player: boolean; monsters: T[]; texts: NameTexts<T>; row(monster: T, count: number): OmnisearchRow }): OmnisearchRow[] | undefined {
	if (o.player) return undefined;
	const ranked = rankNames(o.monsters, o.q.text, o.texts, 20, true);
	const named = ranked.filter(x => !x.fuzzy).map(x => x.item);
	return (named.length ? named : ranked.map(x => x.item).slice(0, 5)).map(m => o.row(m, o.q.count));
}
