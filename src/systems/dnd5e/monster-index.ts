// Every 5e monster a note can see: those written in ```5e blocks in the vault
// (a vault note with a book monster's name replaces it), then the SRD monsters
// for the note's edition, then the other edition's (2024 tables use 2014
// monsters all the time).

import type { App, TFile } from 'obsidian';
import { BlockIndex } from '../../core/block-index';
import { byName, layered, nearest } from '../../core/name-layers';
import { bundledMonsters } from './bestiary';
import { packContent5e } from './compendium';
import type { Content5e } from './content';
import type { Dnd5eEdition } from './editions';
import { extract5eBlocks, parseStatblock5e } from './parser';
import type { Dnd5eEntry, Dnd5eMonster } from './types';

export class Dnd5eIndex {
	readonly vault: BlockIndex<Dnd5eMonster>;

	constructor(app: App) {
		this.vault = new BlockIndex<Dnd5eMonster>(app, { mentions: /(`{3,}|~{3,})\s*5e\b/, extract: extract5eBlocks, parse: parseStatblock5e });
	}

	get ready(): boolean { return this.vault.ready; }
	build(): Promise<void> { return this.vault.build(); }
	update(file: TFile): Promise<void> { return this.vault.update(file); }
	remove(path: string): void { this.vault.remove(path); }

	/** A monster by name, as seen from a note in a campaign using `edition`: a note, its campaign's packs, the edition's books, then the other edition's. */
	get(name: string, edition: Dnd5eEdition, from?: string): Dnd5eEntry | undefined {
		const other: Dnd5eEdition = edition === '2014' ? '2024' : '2014';
		const inBooks = (ed: Dnd5eEdition) => (key: string) => bundledMonsters(ed).find(e => e.name.toLowerCase() === key);
		return nearest(name, [
			key => { const v = this.vault.get(key, from); return v && { name: v.name, filePath: v.filePath, monster: v.item }; },
			key => packMonsters(edition, from).get(key),
			inBooks(edition),
			inBooks(other),
		]);
	}

	/** A bundled monster by its stable id ("2024:goblin-warrior"). */
	getBundled(id: string): Dnd5eEntry | undefined {
		const edition = id.startsWith('2014:') ? '2014' : '2024';
		return bundledMonsters(edition).find(e => e.monster.bundledId === id);
	}

	/** Everything a note can see: its vault monsters, then its campaign's content packs', then the edition's SRD monsters they don't replace. */
	all(edition: Dnd5eEdition, from?: string): Dnd5eEntry[] {
		const vault = this.vault.all(from).map((v): Dnd5eEntry => ({ name: v.name, filePath: v.filePath, monster: v.item }));
		return layered([vault, packMonsters(edition, from).values(), bundledMonsters(edition)]);
	}
}

const NONE = new Map<string, Dnd5eEntry>();
/** Built once per pack content (campaigns that share packs share it). */
const fromPacks = new WeakMap<Content5e, Map<string, Dnd5eEntry>>();

/** The content packs' monsters a note's campaign (else the active one) uses, for an edition, by name (a later pack wins a name). */
function packMonsters(edition: Dnd5eEdition, from?: string): Map<string, Dnd5eEntry> {
	const add = packContent5e(edition, from);
	if (!add) return NONE;
	let out = fromPacks.get(add);
	if (!out) fromPacks.set(add, out = byName(add.monsters.map(m => ({ name: m.monster.name, filePath: '', monster: m.monster, pack: m.pack }))));
	return out;
}
