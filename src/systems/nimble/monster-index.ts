// Index of every monster: those defined in ```nimble blocks across the vault,
// those in the content packs a campaign uses, and the Nimble bestiary bundled
// with the plugin. A vault note with the same name as a pack's or a bundled
// monster replaces it (that's how GMs customise one), and a pack's replaces the book's.
//
// Campaigns don't share monsters: a lookup from a note (or, with no note, the
// active campaign) only sees vault monsters its campaign may see (see `setScope`).
// The bundled bestiary is seen everywhere.
//
// The vault's blocks (monsters, and the homebrew ```nimble-spell and ```nimble-item
// blocks) are kept by core's BlockIndex, as 5e's are.

import { App, Events, TFile } from 'obsidian';
import { BlockEntry, BlockIndex } from '../../core/block-index';
import { countNames, layered, nearest } from '../../core/name-layers';
import { MonsterIndexEntry, NimbleMonster } from './types';
import { extractNimbleBlocks, parseStatblock } from './parser';
import { HomebrewItem, HomebrewSpell, ITEM_LANG, parseItemBlock, parseSpellBlock, SPELL_LANG } from './homebrew-def';

const NONE: ReadonlyMap<string, MonsterIndexEntry> = new Map();
const MENTIONS = /nimble/i;

export class MonsterIndex extends Events {
	private readonly vault: BlockIndex<NimbleMonster>;
	private readonly spells: BlockIndex<HomebrewSpell>;
	private readonly items: BlockIndex<HomebrewItem>;
	/** Each vault entry as the rest of Nimble sees it, made once (so the same monster is the same object). */
	private entries = new WeakMap<BlockEntry<NimbleMonster>, MonsterIndexEntry>();
	/** Bundled monsters, by lowercase name. */
	private bundled = new Map<string, MonsterIndexEntry>();
	private bundledById = new Map<string, MonsterIndexEntry>();
	/** Old names of renamed bundled monsters, looked up after every real name. */
	private bundledAliases = new Map<string, MonsterIndexEntry>();
	/** The content packs' monsters a lookup from `from` sees (its campaign's packs), by lowercase name. */
	private packs: (from?: string) => ReadonlyMap<string, MonsterIndexEntry> = () => NONE;
	/** Set while one change to all three indexes is under way, so listeners hear about it once. */
	private quiet = false;

	constructor(app: App) {
		super();
		this.vault = new BlockIndex<NimbleMonster>(app, { mentions: MENTIONS, extract: c => extractNimbleBlocks(c), parse: parseStatblock });
		this.spells = new BlockIndex<HomebrewSpell>(app, { mentions: MENTIONS, extract: c => extractNimbleBlocks(c, SPELL_LANG), parse: parseSpellBlock });
		this.items = new BlockIndex<HomebrewItem>(app, { mentions: MENTIONS, extract: c => extractNimbleBlocks(c, ITEM_LANG), parse: parseItemBlock });
		for (const ix of [this.vault, this.spells, this.items]) ix.on('changed', () => { if (!this.quiet) this.trigger('changed'); });
	}

	get ready(): boolean { return this.vault.ready && this.spells.ready && this.items.ready; }

	/** Which vault monsters each lookup can see (the plugin keeps campaigns apart with this). */
	setScope(fn: (filePath: string, from?: string) => boolean): void {
		this.vault.setScope(fn);
	}

	/** The content packs' monsters each lookup sees (null: none). */
	setPacks(fn: ((from?: string) => ReadonlyMap<string, MonsterIndexEntry>) | null): void {
		this.packs = fn ?? (() => NONE);
		this.trigger('changed');
	}

	setBundled(entries: MonsterIndexEntry[]): void {
		this.bundled.clear();
		this.bundledById.clear();
		this.bundledAliases.clear();
		for (const e of entries) {
			const key = e.name.toLowerCase();
			if (!this.bundled.has(key)) this.bundled.set(key, e);
			if (e.monster.bundledId) this.bundledById.set(e.monster.bundledId, e);
		}
		// A renamed monster still answers to its old name (`nimble:Hallway Mimic`), unless that name is taken.
		for (const e of entries) {
			for (const a of e.aliases ?? []) if (!this.bundled.has(a.toLowerCase())) this.bundledAliases.set(a.toLowerCase(), e);
		}
		this.trigger('changed');
	}

	/** A bundled monster by its stable id (even if a vault note overrides its name). */
	getBundled(id: string): MonsterIndexEntry | undefined {
		return this.bundledById.get(id);
	}

	get bundledCount(): number {
		return this.bundled.size;
	}

	/** Every homebrew spell and item in the vault, by name then note path (so the first note wins a name clash). */
	homebrew(): { spells: HomebrewSpell[]; items: HomebrewItem[] } {
		return {
			spells: this.spells.every().map(e => ({ ...e.item, filePath: e.filePath })),
			items: this.items.every().map(e => ({ ...e.item, filePath: e.filePath })),
		};
	}

	async build(): Promise<void> {
		this.quiet = true;
		try { await Promise.all([this.vault.build(), this.spells.build(), this.items.build()]); }
		finally { this.quiet = false; }
		this.trigger('changed');
	}

	/** A monster by name, as seen from the note `from` (or the active campaign): a note, then a pack, then the books. */
	get(name: string, from?: string): MonsterIndexEntry | undefined {
		return nearest(name, [
			key => { const v = this.vault.get(key, from); return v && this.entry(v); },
			key => this.packs(from).get(key),
			key => this.bundled.get(key),
			key => this.bundledAliases.get(key),
		]);
	}

	/** Every monster `from` can see: vault notes first-class; then packs' and bundled ones unless something closer has the name. */
	all(from?: string): MonsterIndexEntry[] {
		return layered([this.vaultOnly(from), this.packs(from).values(), this.bundled.values()]);
	}

	/** Only monsters written in vault notes (that `from` can see). */
	vaultOnly(from?: string): MonsterIndexEntry[] {
		return this.vault.all(from).map(e => this.entry(e));
	}

	get size(): number {
		return countNames([this.vault.every(), this.packs().values(), this.bundled.values()]);
	}

	async update(file: TFile): Promise<void> {
		await Promise.all([this.vault.update(file), this.spells.update(file), this.items.update(file)]);
	}

	remove(path: string, notify = true): void {
		const before = this.written(path);
		this.quiet = true;
		// With notify, each index also drops any update of this note still being read.
		for (const ix of [this.vault, this.spells, this.items]) ix.remove(path, notify);
		this.quiet = false;
		if (notify && before) this.trigger('changed');
	}

	/** Whether the note at `path` defines anything here. */
	private written(path: string): boolean {
		return [this.vault, this.spells, this.items].some(ix => ix.has(path));
	}

	private entry(e: BlockEntry<NimbleMonster>): MonsterIndexEntry {
		let out = this.entries.get(e);
		if (!out) this.entries.set(e, out = { name: e.name, filePath: e.filePath, monster: e.item });
		return out;
	}
}
