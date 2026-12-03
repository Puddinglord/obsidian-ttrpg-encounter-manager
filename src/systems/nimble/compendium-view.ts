// The Compendium tab: everything in Nimble (and your vault) in one place.
// Adversaries, NPCs, companions, spells, items, class features, classes,
// ancestries and backgrounds, conditions and rules, behind a segmented
// control, with the smart search bar and the selected entry's page beside
// the list (or instead of it, in a narrow pane). It replaces the bestiary and
// keeps its view id, so tabs people already had open come back as this.
// The tab itself (narrow layout, refresh, history, saved place) is core's
// CompendiumTabView; this file is Nimble's browser and its actions.

import { openImport } from '../../core/import/dialog';
import type EmberVaultPlugin from '../../../main';
import { openBuilder } from './entity-builder';
import type { Item, Spell } from './compendium';
import { NIMBLE_ATTRIBUTION, NIMBLE_STORE_URL, NIMBLE_SUPPORT_NOTICE } from './bestiary';
import { ALL_SEGMENTS, CompendiumBrowser, copyReference, entryReference, insertReference, invalidateCompendium, NimbleDetailOptions } from './compendium-browser';
import type { Entry, Segment } from './compendium-entries';
import { openEntry } from './compendium-modal';
import { nimble } from './runtime';
import { evIcon } from '../../core/icons';
import { CompendiumTabView, TabBrowserOptions } from '../../core/compendium/view';
import { newButtonLabel, newContent } from '../../core/content/new-entry';

export { COMPENDIUM_VIEW_TYPE } from './view-types';
import { COMPENDIUM_VIEW_TYPE } from './view-types';

/** What New makes on each tab: monsters, spells and items in their builders, the rest as a note in the content folder. */
const NEW_KINDS: Record<Segment, string[]> = {
	all: ['monster', 'spell', 'item', 'class', 'subclass', 'option', 'ancestry', 'background', 'boon', 'rule', 'condition', 'property', 'language'],
	adversaries: ['monster'], npcs: [], companions: ['monster'], spells: ['spell'], items: ['item'],
	features: ['option', 'boon'], classes: ['class', 'subclass'], origins: ['ancestry', 'background'],
	rules: ['rule', 'condition', 'property', 'language'],
};

/** The kinds New offers on a tab; players make heroes' things, not monsters. */
export function newKindsNimble(seg: Segment, lore: boolean): string[] {
	return NEW_KINDS[seg].filter(k => !(lore && k === 'monster'));
}

export class CompendiumView extends CompendiumTabView<Entry, Segment, NimbleDetailOptions> {
	protected readonly look = 'nimble';
	protected readonly defaultSegment: Segment = 'adversaries';

	getViewType(): string { return COMPENDIUM_VIEW_TYPE; }
	getDisplayText(): string { return 'Nimble Compendium'; }
	getIcon(): string { return 'book-open'; }

	protected invalidate(): void { invalidateCompendium(); }

	protected watch(refresh: () => void): void {
		this.registerEvent(nimble().index.on('changed', refresh));
		// Your notes on a creature: its Notes pill and the notes under its lore follow edits.
		this.registerEvent(this.app.metadataCache.on('changed', (_f, _d, cache) => { if (this.lore && String(cache.frontmatter?.nimble ?? '').toLowerCase() === 'creature') refresh(); }));
	}

	protected createBrowser(layout: HTMLElement, o: TabBrowserOptions<Segment>): CompendiumBrowser {
		const plugin = this.plugin;
		const lore = o.lore;
		return new CompendiumBrowser(plugin, layout, {
			...o,
			segments: ALL_SEGMENTS,
			primary: (e) => {
				if (e.monster && !lore) return { label: 'Add to encounter', run: (x, _ev, n) => void nimble().addToEncounter(x.monster!.monster, x.monster!.filePath || undefined, n) };
				if (entryReference(e)) return { label: 'Insert reference', run: (x) => insertReference(plugin, x) };
				return { label: 'Quick look', run: (x) => openEntry(plugin, x) };
			},
			secondary: (e) => (e.monster && !lore && entryReference(e)
				? { label: 'Insert reference', run: (x) => insertReference(plugin, x) }
				: { label: 'Quick look', run: (x) => openEntry(plugin, x) }),
			rowButton: (e) => {
				if (e.monster && !lore) return { icon: evIcon('plus'), label: `Add ${e.name} to the encounter`, run: (ev) => void nimble().addToEncounter(e.monster!.monster, e.monster!.filePath || undefined, ev.shiftKey ? 2 : 1) };
				if (entryReference(e)) return { icon: evIcon('copy'), label: `Copy a reference to ${e.name}`, run: () => copyReference(e) };
				return undefined;
			},
			onNew: (seg, ev) => newContent(plugin, 'nimble', newKindsNimble(seg, lore), ev),
			// Import… where people look for more content: the compendium.
			more: (m) => m.addItem(i => i.setTitle('Import…').setIcon(evIcon('tray-arrow-down')).onClick(() => openImport(plugin))),
			newLabel: (seg) => newButtonLabel(plugin, 'nimble', newKindsNimble(seg, lore)),
			detail: {
				monsterActions: (e) => [
					{ label: 'Copy reference', icon: 'copy', title: 'Copy `nimble:Name` to paste into any note', onClick: () => copyReference(e) },
					{ label: 'Insert in note', icon: 'at-sign', title: 'Insert `nimble:Name` into the note you were editing (copies it when no note is open)', onClick: () => insertReference(plugin, e) },
					...(lore || !e.monster ? [] : [{ label: 'Use as a template', icon: 'copy-plus', title: 'Make a new monster from this one in the builder', onClick: () => { openBuilder(plugin, { kind: 'monster', seed: { monster: e.monster!.monster } }); } }]),
				],
				actions: (e) => detailActions(plugin, e),
			},
		});
	}

	/** The books' attribution under the list. */
	protected drawAfter(layout: HTMLElement): void {
		const notice = layout.querySelector('.ev-cmpx-side')?.createEl('details', { cls: 'bestiary-attribution' });
		if (!notice) return;
		const summary = notice.createEl('summary');
		summary.createSpan({ text: 'Nimble TTRPG © Nimble Co. · ' });
		summary.createEl('a', { text: 'Get the books', href: NIMBLE_STORE_URL, cls: 'external-link', attr: { target: '_blank', rel: 'noopener' } });
		notice.createDiv({ text: NIMBLE_ATTRIBUTION });
		notice.createDiv({ text: NIMBLE_SUPPORT_NOTICE });
	}
}

/** Buttons under a non-monster entry's page. */
export function detailActions(plugin: EmberVaultPlugin, e: Entry): { label: string; icon: string; run: () => void; cta?: boolean }[] {
	const out: { label: string; icon: string; run: () => void; cta?: boolean }[] = [];
	if (e.npc) out.push({ label: 'Open note', icon: 'file-symlink', cta: true, run: () => void plugin.app.workspace.openLinkText(e.npc!.path, '', false) });
	// Yours: the note it's written in, to change it.
	const note = e.hit?.note ?? e.rule?.note;
	if (note) out.push({ label: 'Open note', icon: 'file-symlink', run: () => void plugin.app.workspace.openLinkText(note, '', 'tab') });
	if (entryReference(e)) {
		out.push({ label: 'Copy reference', icon: 'copy', run: () => copyReference(e) });
		out.push({ label: 'Insert in note', icon: 'at-sign', run: () => insertReference(plugin, e) });
	}
	if (e.hit || e.condition || e.rule) out.push({ label: 'Quick look', icon: 'maximize-2', run: () => openEntry(plugin, e) });
	if (e.hit?.kind === 'spell') out.push({ label: 'Use as a template', icon: 'copy-plus', run: () => { openBuilder(plugin, { kind: 'spell', seed: { spell: { ...(e.hit!.entry as Spell), name: `${e.hit!.name} (variant)` } } }); } });
	if (e.hit?.kind === 'item') out.push({ label: 'Use as a template', icon: 'copy-plus', run: () => { openBuilder(plugin, { kind: 'item', seed: { item: { ...(e.hit!.entry as Item), name: `${e.hit!.name} (variant)` } } }); } });
	return out;
}
