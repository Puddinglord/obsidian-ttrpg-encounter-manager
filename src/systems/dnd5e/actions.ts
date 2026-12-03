// 5e's part of what every game does from the command palette, Omnisearch and the
// "/" menu: search the compendium in a dialog.

import { insertReference } from '../../core/compendium/refs';
import { Compendium5eModal, openCompendium5eModal } from './compendium-modal';
import { entryReference5e, SEGMENTS_5E } from './compendium-entries';
import type { Dnd5eRuntime } from './runtime';

/**
 * The search-everything dialog (Search the compendium…, Omnisearch's "Search the compendium for …"), as
 * Nimble's: every tab, Enter opens the entry (a monster's quick look, anything else's card),
 * Cmd/Ctrl+Enter inserts its reference in the note. For the active campaign's edition.
 */
export function searchCompendium5e(rt: Dnd5eRuntime, query = ''): Compendium5eModal {
	const path = rt.plugin.campaigns.active?.home.path;
	return openCompendium5eModal(rt, {
		title: 'Compendium',
		segment: 'all',
		segments: SEGMENTS_5E.map(s => s.id),
		query,
		path,
		pickLabel: 'Open',
		pick: (e) => { if (e.monster) rt.quickLook(e.monster, path ?? ''); else if (e.hit) rt.openCard(e.hit, path ?? ''); },
		keep: { label: 'Insert reference', run: (e) => insertReference(rt.plugin.app, entryReference5e(e), e.name) },
	});
}
