// Autocomplete for `5e:` references: type `5e:gob` and pick a monster.

import { App, EditorSuggestContext } from 'obsidian';
import { NameTexts, rankByName } from '../../core/name-search';
import { RefSuggest } from '../../core/ref-suggest';
import type { Dnd5eRuntime } from './runtime';
import type { Dnd5eEntry } from './types';
import { Hit5e, KIND5E, kindFromWord } from './compendium';

/** What a 5e monster is found by: its name, then (ranked below names) its type. */
export const MONSTER_TEXTS_5E: NameTexts<Dnd5eEntry> = { names: e => [e.name], others: e => [e.monster.type ?? ''] };

/**
 * A monster's line under its name, wherever 5e lists one (autocomplete, the slash menu, Omnisearch): its CR, size
 * and type, and where it's from: its SRD source, or the note it's written in (`yours` says that in fewer words).
 */
export function describeMonster5e(e: Dnd5eEntry, o: { yours?: string } = {}): string {
	const m = e.monster;
	return [`CR ${m.cr}`, [m.size, m.type].filter(Boolean).join(' '), e.bundled ? m.source : o.yours ?? e.filePath].filter(Boolean).join(' · ');
}

/**
 * The monsters the note can see (its edition's), ranked as every monster search is
 * (core/name-search.ts): the exact name, then names starting with it, a word,
 * anywhere, then typos; type after names.
 */
export function searchMonsters5e(rt: Dnd5eRuntime, query: string, path: string | undefined, limit = 30): Dnd5eEntry[] {
	return rankByName(rt.index.all(rt.edition(path), path), query, MONSTER_TEXTS_5E, limit);
}

/** A monster, or a compendium entry (inserted as `5e:spell:Name`). */
type Pick = { monster: Dnd5eEntry } | { hit: Hit5e };

/** A monster as MONSTER_TEXTS_5E finds it; anything else by its name. */
const PICK_TEXTS: NameTexts<Pick> = { names: p => ['hit' in p ? p.hit.name : p.monster.name], others: p => ('hit' in p ? [] : MONSTER_TEXTS_5E.others!(p.monster)) };

/** `5e:` autocomplete: core's (core/ref-suggest.ts) with the edition's monsters and compendium. */
export class Dnd5eRefSuggest extends RefSuggest<Pick> {
	/** `prefix` is the runtime's REF_PREFIX ("5e:"). */
	constructor(app: App, private rt: Dnd5eRuntime, prefix: string) {
		super(app, prefix, { ignoreCase: true, kinds: 'only spells (item:, feat:, class:…)' });
	}

	/**
	 * Monsters and the compendium in one list, ranked by name as Nimble's is (core/name-search.ts):
	 * the exact name first, whatever it is. `5e:spell:fire` searches spells only. With nothing typed,
	 * monsters first.
	 */
	getSuggestions(ctx: EditorSuggestContext): Pick[] {
		const path = ctx.file?.path;
		const edition = this.rt.edition(path);
		const typed = /^([a-z]+):(.*)$/i.exec(ctx.query);
		const kind = typed ? kindFromWord(typed[1]) : undefined;
		const query = kind ? typed![2] : ctx.query;
		const monsters = kind ? [] : this.rt.index.all(edition, path).map((monster): Pick => ({ monster }));
		const hits = this.rt.hits(edition, path).filter(h => !kind || h.kind === kind).map((hit): Pick => ({ hit }));
		return rankByName([...monsters, ...hits], query, PICK_TEXTS, 50);
	}

	protected describe(p: Pick): { name: string; note: string } {
		if ('hit' in p) return { name: p.hit.name, note: `${KIND5E[p.hit.kind].label} · ${p.hit.detail}` };
		const e = p.monster;
		return { name: e.name, note: describeMonster5e(e) };
	}

	/** A monster by its name; anything else with its kind, so it can't be taken for a monster. */
	protected refOf(p: Pick): string {
		return 'hit' in p ? `${p.hit.kind}:${p.hit.name}` : p.monster.name;
	}
}
