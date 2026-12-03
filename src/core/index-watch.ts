// Keeping a game's indexes of the vault (its stat blocks, its homebrew) current, the same way in every
// game: what each lookup may see follows the campaigns, references redraw when an index changes, and
// once the workspace is ready the indexes are built and follow every note made, changed, deleted or
// renamed.

import { Events, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../main';

/** An index of the vault that can be watched (core's BlockIndex, Nimble's MonsterIndex). */
export interface WatchedIndex extends Events {
	setScope(fn: (filePath: string, from?: string) => boolean): void;
	build(): Promise<void>;
	update(file: TFile): Promise<void>;
	remove(path: string, notify?: boolean): void;
}

/** What a lookup sees depends on these: the active campaign, and each campaign's folder, side, game and edition. */
export function scopeKey(active: string | null, campaigns: readonly { folder: string; role?: string; system?: string; edition?: string }[]): string {
	return JSON.stringify([active, campaigns.map(c => [c.folder, c.role ?? null, c.system ?? null, c.edition ?? null])]);
}

/**
 * Watch `indexes` for the rest of the plugin's life. `renamed` runs after a rename has been indexed (a game
 * whose fights remember the note a monster came from follows it there).
 */
export function watchIndexes(plugin: EmberVaultPlugin, indexes: readonly WatchedIndex[], o: { renamed?: (oldPath: string, path: string) => void } = {}): void {
	for (const index of indexes) {
		// A monster written in a campaign's notes is seen only from that campaign; one in a loose note, from
		// campaigns you run (and notes outside any).
		index.setScope((filePath, from) => plugin.canSee(filePath, from));
		plugin.registerEvent(index.on('changed', () => plugin.refsChanged()));
	}
	// What a lookup sees changes when the campaigns do: only then do the indexes say they changed.
	let scope = '';
	plugin.registerEvent(plugin.campaigns.on('changed', () => {
		const next = scopeKey(plugin.campaigns.active?.folder ?? null, plugin.campaigns.campaigns);
		if (next === scope) return;
		scope = next;
		for (const index of indexes) index.trigger('changed');
	}));
	plugin.app.workspace.onLayoutReady(async () => {
		await Promise.all(indexes.map(i => i.build()));
		const { vault } = plugin.app;
		plugin.registerEvent(vault.on('modify', f => { if (f instanceof TFile) for (const i of indexes) void i.update(f); }));
		plugin.registerEvent(vault.on('create', f => { if (f instanceof TFile) for (const i of indexes) void i.update(f); }));
		plugin.registerEvent(vault.on('delete', f => { for (const i of indexes) i.remove(f.path); }));
		plugin.registerEvent(vault.on('rename', (f, oldPath) => {
			for (const i of indexes) {
				i.remove(oldPath, false);
				if (f instanceof TFile) void i.update(f);
			}
			o.renamed?.(oldPath, f.path);
		}));
	});
}
