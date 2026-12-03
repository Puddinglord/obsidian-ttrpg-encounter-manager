// ```nimble-spell and ```nimble-item blocks: a homebrew spell or item shown as
// the compendium's own card, in reading view and Live Preview.

import type EmberVaultPlugin from '../../../main';
import { Compendium, CompendiumHit } from './compendium';
import { pluginCardOptions, renderHitCard } from './compendium-card';
import { addEditButton } from './builder-register';
import { ITEM_LANG, itemForCompendium, parseItemBlock, parseSpellBlock, SPELL_LANG, unreadLines } from './homebrew-def';
import { applyLook } from '../../core/look';
import { needsName } from '../../core/block-error';

/** The card the compendium would show for one homebrew entry. */
export function homebrewHit(kind: 'spell' | 'item', body: string): CompendiumHit | null {
	if (kind === 'spell') {
		const s = parseSpellBlock(body);
		return s ? new Compendium({ spells: [s] }).all()[0] ?? null : null;
	}
	const it = parseItemBlock(body);
	return it ? new Compendium({ items: [itemForCompendium(it)] }).all()[0] ?? null : null;
}

export function registerHomebrewBlocks(plugin: EmberVaultPlugin): void {
	for (const [lang, kind] of [[SPELL_LANG, 'spell'], [ITEM_LANG, 'item']] as const) {
		plugin.registerMarkdownCodeBlockProcessor(lang, (source, el, ctx) => {
			const hit = homebrewHit(kind, source);
			if (!hit) {
				needsName(el, kind, kind === 'spell' ? 'Ember Lash' : 'Lantern of Echoes');
				return;
			}
			// The compendium's card for it, on Nimble's paper as a card in the note.
			const wrap = el.createDiv({ cls: `nimble-homebrew is-${kind}` });
			applyLook(wrap, 'nimble');
			renderHitCard(wrap, hit, pluginCardOptions(plugin, hit.name));
			const seed = kind === 'spell' ? { spell: parseSpellBlock(source), editing: true } : { item: parseItemBlock(source), editing: true };
			// The GM's only, as every block's Edit (core's addEditButton).
			addEditButton(plugin, el, ctx, { kind, lang, source, seed, unread: unreadLines(source, kind) });
		});
	}
}
