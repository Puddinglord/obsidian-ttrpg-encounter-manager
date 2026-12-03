// The 5e compendium as a dialog, already set to what the caller needs: a monster for an NPC's stat
// block or the tracker's Add monster, a spell or an item for a sheet's Add buttons. The same browser
// as the Compendium tab (core's, over 5e's entries: typed filters, sorting, the page beside the
// list), for the note's campaign and edition, the search focused the moment it opens and Enter (or a
// click on a row) doing the job. See "The compendium is the picker" in CLAUDE_CODE_GUIDE.md.

import { CompendiumBrowser } from '../../core/compendium/browser';
import { CompendiumPickerModal, PickOptions } from '../../core/compendium/modal';
import type { Entry5e, Segment5e } from './compendium-entries';
import { source5e } from './compendium-view';
import type { Dnd5eEdition } from './editions';
import type { Dnd5eRuntime } from './runtime';

/** What a 5e picker takes: core's (core/compendium/modal.ts), and the edition when it isn't the note's (`path`). */
export interface Pick5eOptions extends PickOptions<Entry5e, Segment5e> {
	edition?: Dnd5eEdition;
}

/** Core's picker with 5e's compendium for the note's campaign and edition, in 5e's look. */
export class Compendium5eModal extends CompendiumPickerModal<Entry5e, Segment5e, object> {
	constructor(rt: Dnd5eRuntime, o: Pick5eOptions) {
		super(rt.plugin.app, o, () => {
			const edition = o.edition ?? rt.edition(o.path);
			const path = o.path ?? '';
			return {
				system: 'dnd5e',
				cls: ['dnd5e-cmpx-modal'],
				lore: rt.plugin.hideStats('', o.path),
				browser: (parent, opts) => new CompendiumBrowser<Entry5e, Segment5e, object>(parent, source5e(rt, () => edition, () => path), opts),
				detail: {},
			};
		});
	}
}

/** Open the 5e compendium as a picker. */
export function openCompendium5eModal(rt: Dnd5eRuntime, o: Pick5eOptions): Compendium5eModal {
	const m = new Compendium5eModal(rt, o);
	m.open();
	return m;
}

/** Pick a 5e monster (an NPC's stat block, a fight's next monster): the Monsters tab, its page beside the list. */
export function pickMonster5e(rt: Dnd5eRuntime, o: Pick<Pick5eOptions, 'title' | 'pickLabel' | 'pick' | 'path' | 'edition' | 'counts' | 'keep' | 'placeholder' | 'query' | 'status' | 'decorate'>): Compendium5eModal {
	return openCompendium5eModal(rt, {
		segment: 'monsters', only: (e) => !!e.monster, placeholder: o.placeholder ?? 'Search monsters… try type:undead cr:1-4', ...o,
	});
}
