// The compendium as a dialog, already set to what the caller needs: monsters
// for "Add to the encounter" and /monster, spells for /spell and the sheet's
// Add spell, and so on. The same browser as the Compendium tab (smart search,
// typed filters, sorting, the page of the selected entry beside the list),
// with the search box focused the moment it opens and Enter doing the job.

import { Component, Modal, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { CompendiumBrowser, insertReference, NimbleDetailOptions, renderEntryDetail } from './compendium-browser';
import type { Entry, Segment } from './compendium-entries';
import { CompendiumCardModal } from './compendium-card';
import { openRecord } from './record-modal';
import { applyLook } from '../../core/look';
import { CompendiumPickerModal, PickOptions as CorePickOptions } from '../../core/compendium/modal';

/** What a Nimble picker takes: core's (core/compendium/modal.ts) over Nimble's entries. */
export type PickOptions = CorePickOptions<Entry, Segment>;

/** Core's picker with Nimble's compendium and look; `path` decides whether creatures are lore. */
export class CompendiumModal extends CompendiumPickerModal<Entry, Segment, NimbleDetailOptions> {
	constructor(plugin: EmberVaultPlugin, o: PickOptions) {
		super(plugin.app, o, () => ({
			system: 'nimble',
			lore: plugin.hideStats('', o.path),
			browser: (parent, opts) => new CompendiumBrowser(plugin, parent, opts),
			detail: {},
		}));
	}
}

export function openCompendiumModal(plugin: EmberVaultPlugin, o: PickOptions): CompendiumModal {
	const m = new CompendiumModal(plugin, o);
	m.open();
	return m;
}

/** An entry in a window of its own: a monster's quick look, an NPC's note, a compendium card, a rule. */
export function openEntry(plugin: EmberVaultPlugin, e: Entry): Modal | undefined {
	if (e.monster) return openRecord(plugin, { kind: 'monster', entry: e.monster });
	if (e.npc) {
		const f = plugin.app.vault.getAbstractFileByPath(e.npc.path);
		return f instanceof TFile ? openRecord(plugin, { kind: 'note', file: f, subtitle: e.npc.role }) : undefined;
	}
	plugin.hover.hide();
	const m = e.hit || e.condition ? new CompendiumCardModal(plugin.app, plugin, (e.hit ?? e.condition)!) : new EntryModal(plugin, e);
	m.open();
	return m;
}

/** Anything else (a rule) as a card in a dialog. */
class EntryModal extends Modal {
	private component = new Component();

	constructor(private plugin: EmberVaultPlugin, private entry: Entry) {
		super(plugin.app);
	}

	onOpen(): void {
		this.modalEl.addClass('nimble-cmp-modal');
		applyLook(this.modalEl, 'nimble');
		this.component.load();
		renderEntryDetail(this.contentEl, this.entry, { plugin: this.plugin, component: this.component, lore: this.plugin.hideStats() });
	}

	onClose(): void {
		this.component.unload();
		this.contentEl.empty();
	}
}

/** The search-everything dialog (the "Search the compendium" command): Enter opens the page, Cmd/Ctrl+Enter inserts a reference. */
export function openCompendiumSearch(plugin: EmberVaultPlugin, query = '', segment: Segment = 'all'): CompendiumModal {
	return openCompendiumModal(plugin, {
		title: 'Compendium',
		segment,
		segments: ['all', 'adversaries', 'npcs', 'companions', 'spells', 'items', 'features', 'classes', 'origins', 'rules'],
		query,
		pickLabel: 'Open',
		pick: (e) => openEntry(plugin, e),
		keep: { label: 'Insert reference', run: (e) => insertReference(plugin, e) },
	});
}
