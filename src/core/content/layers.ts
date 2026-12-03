// What a note's campaign adds through content packs, for every game: the packs
// its home note's `packs:` turns on (store.ts `enabled`, the Homebrew pack
// last), made into the game's content by a function the game gives. A note
// outside any campaign (or no note) sees the active campaign's. Kept per
// campaign, and campaigns that use the same packs share one, so a game can
// cache what it builds from it by identity. Everything is made again when a
// pack, a note in the content folder or a `packs:` changes.

import type EmberVaultPlugin from '../../../main';
import type { LoadedPack } from './packs';

/** Where a layer reads campaigns and packs from (the plugin, or a test's stand-in). */
export interface LayerSource {
	/** The campaign a note is in, else the active one: its folder ('' for none) and home note. */
	campaign(path?: string): { folder: string; home?: string };
	/** The game's packs a campaign uses, by its home note (none: the active campaign's), Homebrew last. */
	packs(home?: string): readonly LoadedPack[];
}

export class ContentLayers<T> {
	/** Campaign folder → its content. */
	private byCampaign = new Map<string, T | null>();
	/** The set of packs (their paths) → its content, so campaigns using the same packs share one. */
	private byPacks = new Map<string, T | null>();

	constructor(private source: LayerSource, private make: (packs: readonly LoadedPack[]) => T | null) {}

	/** What a note's campaign (else the active one) adds; null when it uses no packs or they add nothing. */
	for(path?: string): T | null {
		const camp = this.source.campaign(path);
		if (this.byCampaign.has(camp.folder)) return this.byCampaign.get(camp.folder) ?? null;
		const packs = this.source.packs(camp.home);
		const key = packs.map(p => p.path).join('|');
		let out = this.byPacks.get(key);
		if (out === undefined) {
			out = packs.length ? this.make(packs) : null;
			this.byPacks.set(key, out);
		}
		this.byCampaign.set(camp.folder, out);
		return out;
	}

	/** Forget everything: the next lookup reads the packs again. */
	reset(): void {
		this.byCampaign.clear();
		this.byPacks.clear();
	}
}

/**
 * A game's per-campaign layer over the plugin's packs, reset whenever they change (a pack, a content note, a
 * campaign's `packs:`), then `changed` runs so the game can redraw what it built from it.
 */
export function campaignLayers<T>(plugin: EmberVaultPlugin, system: string, make: (packs: readonly LoadedPack[]) => T | null, changed?: () => void): ContentLayers<T> {
	const layers = new ContentLayers<T>({
		campaign: (path) => {
			const c = (path ? plugin.campaigns.of(path) : undefined) ?? plugin.campaigns.active;
			return { folder: c?.folder ?? '', home: c?.home.path };
		},
		packs: (home) => plugin.content.enabled(system, home),
	}, make);
	plugin.registerEvent(plugin.content.on('changed', () => { layers.reset(); changed?.(); }));
	return layers;
}
