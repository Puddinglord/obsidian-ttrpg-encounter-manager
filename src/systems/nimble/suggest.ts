// Autocomplete for `nimble:` references: monsters, spells, items, features…

import {
	App, Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo, TFile,
} from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { MonsterIndexEntry } from './types';
import { formatLevel, monsterRole } from './rules';
import { compendiumEntries, entryReference } from './compendium-browser';
import { Entry, ENTRY_KIND_LABEL } from './compendium-entries';
import { search } from './compendium-query';
import { NameTexts, rankByName } from '../../core/name-search';
import { TYPED_FILTER } from '../../core/slash';
import { REF_KINDS } from './compendium-ref';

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

export class InlineRefSuggest extends EditorSuggest<Entry> {
	constructor(app: App, private plugin: EmberVaultPlugin) {
		super(app);
		this.limit = 50;
		this.setInstructions([
			{ command: '↑↓', purpose: 'to navigate' },
			{ command: '↵', purpose: 'to insert' },
			{ command: 'spell:', purpose: 'only spells (item:, feature:, class:…)' },
		]);
	}

	onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null): EditorSuggestTriggerInfo | null {
		const before = editor.getLine(cursor.line).slice(0, cursor.ch);
		const m = before.match(/`nimble:([^`]*)$/);
		if (!m) return null;
		return {
			start: { line: cursor.line, ch: cursor.ch - m[1].length },
			end: cursor,
			query: m[1],
		};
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

	renderSuggestion(e: Entry, el: HTMLElement): void {
		el.addClass('ev-suggestion');
		el.createDiv({ text: e.name, cls: 'ev-suggestion-name' });
		const where = e.monster ? (e.monster.pack ?? (e.monster.bundled ? e.monster.monster.source || 'Bestiary' : e.monster.filePath)) : e.hit?.pack ?? ENTRY_KIND_LABEL[e.kind];
		el.createDiv({ text: [e.detail, where].filter(Boolean).join(' · '), cls: 'ev-suggestion-note' });
	}

	selectSuggestion(e: Entry): void {
		const ctx = this.context;
		if (!ctx) return;
		const { editor, start, end } = ctx;
		const ref = (entryReference(e) ?? '').replace(/^`nimble:|`$/g, '');
		if (!ref) return;
		const after = editor.getLine(end.line).slice(end.ch);
		// Consume any partial name typed after the cursor up to the closing backtick.
		const tail = after.match(/^[^`\s]*`?/)?.[0] ?? '';
		const closes = tail.endsWith('`');
		editor.replaceRange(`${ref}\``, start, { line: end.line, ch: end.ch + (closes ? tail.length : 0) });
		editor.setCursor({ line: start.line, ch: start.ch + ref.length + 1 });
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
