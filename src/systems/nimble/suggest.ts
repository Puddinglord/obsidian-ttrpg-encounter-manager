// Autocomplete for `nimble:` references: monsters, spells, items, features…

import { App, EditorSuggestContext } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { MonsterIndexEntry } from './types';
import { formatLevel, monsterRole } from './rules';
import { compendiumEntries, entryReference } from './compendium-browser';
import { Entry, ENTRY_KIND_LABEL } from './compendium-entries';
import { search } from './compendium-query';
import { NameTexts, rankByName } from '../../core/name-search';
import { TYPED_FILTER } from '../../core/slash';
import { REF_KINDS } from './compendium-ref';
import { RefSuggest } from '../../core/ref-suggest';
import { INLINE_PREFIX } from './inline-ref';

export function describeMonster(entry: MonsterIndexEntry): string {
	const m = entry.monster;
	const parts: string[] = [];
	const lvl = formatLevel(m.level);
	if (lvl) parts.push(`Lvl ${lvl}`);
	const role = monsterRole(m);
	if (role === 'legendary') parts.push(m.roleLabel || 'Legendary');
	if (role === 'minion') parts.push('Minion');
	if (m.type) parts.push(m.type);
	if (role !== 'minion') parts.push(m.hpPerHero ? `${m.hpPerHero} HP/hero` : `${m.hp} HP`);
	if (m.armor !== 'none') parts.push(m.armor === 'medium' ? 'Armor M' : 'Armor H');
	return parts.join(' · ');
}

/** `nimble:` autocomplete: core's (core/ref-suggest.ts) with Nimble's monsters and compendium. */
export class InlineRefSuggest extends RefSuggest<Entry> {
	constructor(app: App, private plugin: EmberVaultPlugin) {
		super(app, INLINE_PREFIX, { kinds: 'only spells (item:, feature:, class:…)' });
	}

	/**
	 * Monsters and everything else in the compendium, ranked by name as every monster
	 * search is (core/name-search.ts). `spell:fire` searches spells only; typed
	 * filters (`level:3`) and an empty query go through the compendium's search.
	 */
	getSuggestions(ctx: EditorSuggestContext): Entry[] {
		const lore = this.plugin.hideStats('', ctx.file?.path);
		const all = compendiumEntries(this.plugin, lore, ctx.file?.path);
		const typed = ctx.query.trim();
		const kinded = typed.match(/^([a-z]+):(.*)$/i);
		const kind = kinded && (REF_KINDS as string[]).includes(kinded[1].toLowerCase()) ? kinded[1].toLowerCase() : null;
		const query = kind ? kinded![2] : typed;
		const only = (e: Entry) => !e.npc && !!entryReference(e) && (!kind || e.kind === kind);
		if (!query.trim() || TYPED_FILTER.test(query)) return search(all, query, { segment: 'all', only, lore, limit: 50 }).entries;
		return rankByName(all.filter(only), query, ENTRY_TEXTS, 50);
	}

	protected describe(e: Entry): { name: string; note: string } {
		const where = e.monster ? (e.monster.pack ?? (e.monster.bundled ? e.monster.monster.source || 'Bestiary' : e.monster.filePath)) : e.hit?.pack ?? ENTRY_KIND_LABEL[e.kind];
		return { name: e.name, note: [e.detail, where].filter(Boolean).join(' · ') };
	}

	protected refOf(e: Entry): string {
		return (entryReference(e) ?? '').replace(/^`nimble:|`$/g, '');
	}
}

/** What a Nimble monster is found by: its name, then (ranked below names) its group and type. */
export const MONSTER_TEXTS: NameTexts<MonsterIndexEntry> = { names: e => [e.name], others: e => [e.monster.group ?? '', e.monster.type ?? ''] };

/** A compendium entry by name: a monster as above, anything else by its name, then its detail line. */
const ENTRY_TEXTS: NameTexts<Entry> = { names: e => [e.name], others: e => (e.monster ? [e.monster.monster.group ?? '', e.monster.monster.type ?? ''] : [e.detail]) };

/**
 * Monsters for what was typed, ranked as every monster search is (core/name-search.ts):
 * the exact name, then names starting with it, a word, anywhere, then typos; group and
 * type after names. With nothing typed, A to Z. Pass what the note can see: `nimble().index.all(path)`.
 */
export function searchMonsters(all: MonsterIndexEntry[], query: string, limit = 60): MonsterIndexEntry[] {
	if (!query.trim()) return [...all].sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
	return rankByName(all, query, MONSTER_TEXTS, limit);
}
