// 5e in Omnisearch (app/omnisearch.ts): the campaign's monsters (your ```5e notes,
// then the edition's SRD ones) with their CR, the edition's compendium (spells,
// items, classes, rules), and the 5e compendium's search language for typed
// filters ("school:evocation", "cr:1-4"). The Nimble bestiary and compendium stay out.
// Like Nimble's: Cmd/Ctrl+Enter adds a monster to the fight and keeps searching, and
// "3 goblin" adds three.

import type EmberVaultPlugin from '../../../main';
import { rankNames } from '../../core/name-search';
import { addingRows, compendiumFilters, entryRow as coreEntryRow, monsterRow as coreMonsterRow, OmnisearchLook, OmnisearchRow, OmnisearchSource } from '../../core/omnisearch-source';
import { Hit5e, KIND5E } from './compendium';
import { Entry5e, KIND_LABEL_5E, QUERY_5E } from './compendium-entries';
import { source5e } from './compendium-view';
import { fightRating5e, foeAlone5e } from './fight-rating';
import { dnd5e } from './runtime';
import { searchCompendium5e } from './actions';
import { MONSTER_TEXTS_5E } from './suggest';
import type { Dnd5eEntry } from './types';

export function dnd5eOmnisearch(plugin: EmberVaultPlugin): OmnisearchSource {
	const rt = dnd5e();
	const path = () => plugin.campaigns.active?.home.path;
	const edition = () => rt.edition(path());

	const monsterLook = (entry: Dnd5eEntry, kind: string, badge?: string): OmnisearchLook => {
		const m = entry.monster;
		if (plugin.hideStats(entry.filePath)) return { kind, icon: 'ev-paw-print', title: entry.name, meta: [m.size, m.type].filter(Boolean).join(' '), tag: 'Creature' };
		return {
			kind, iconClass: ['ev-spot-level'], badge: badge ?? m.cr, title: entry.name, tag: 'Adversary',
			alone: player() ? undefined : foeAlone5e(rt, m, edition()) ?? undefined,
			meta: [`CR ${m.cr}`, [m.size, m.type].filter(Boolean).join(' '), entry.bundled ? m.source : 'your note'].filter(Boolean).join(' · '),
		};
	};
	const hitLook = (hit: Hit5e, kind: string): OmnisearchLook => ({ kind, iconClass: [`cmp-${hit.kind}`], icon: KIND5E[hit.kind].glyph, title: hit.name, meta: hit.detail, tag: KIND5E[hit.kind].label });
	const quickLook = (entry: Dnd5eEntry) => rt.quickLook(entry, path() ?? '');
	const player = () => plugin.playerView(path());
	const add = (entry: Dnd5eEntry, count = 1) => { void rt.addToFight(entry, count); };
	/** A monster: core's row (core/omnisearch-source.ts) in 5e's look. */
	const monsterRow = (entry: Dnd5eEntry, adding?: number): OmnisearchRow => coreMonsterRow({
		name: entry.name, others: MONSTER_TEXTS_5E.others!(entry), look: monsterLook(entry, 'dnd5e'), player: player(),
		adding: adding === undefined ? undefined : { count: adding, tag: 'Add to fight', rating: fightRating5e(rt, [{ monster: entry.monster, count: adding }]) ?? undefined },
		quickLook: () => quickLook(entry),
		add: (count) => add(entry, count),
	});
	const card = (hit: Hit5e) => rt.openCard(hit, path() ?? '');

	/** An entry of the compendium's search (with filters): core's row in 5e's look. */
	const entryRow = (e: Entry5e): OmnisearchRow => {
		const look = e.monster ? monsterLook(e.monster, 'entry', e.badge ?? '–') : hitLook(e.hit!, 'entry');
		const monster = e.monster;
		return coreEntryRow({
			name: e.name, look: { ...look, title: e.name, meta: e.detail, tag: KIND_LABEL_5E(e.kind) },
			open: () => (monster ? quickLook(monster) : card(e.hit!)),
			monster: monster && { player: player(), add: () => add(monster) },
		});
	};
	const entries = source5e(rt, edition, () => path() ?? '');

	return {
		results(q) {
			const at = path();
			const ed = edition();
			const monsters = rankNames(rt.index.all(ed, at), q.text, MONSTER_TEXTS_5E, 10, true).map(x => x.item);
			// Spells, items, classes, rules…: the edition's compendium (its conditions are Omnisearch's own rows).
			const hits = rankNames(rt.hits(ed, at).filter(h => h.kind !== 'condition'), q.text, h => [h.name], 8, true).map(x => x.item);
			return {
				rows: [
					...monsters.map(entry => monsterRow(entry)),
					...hits.map((hit): OmnisearchRow => ({ look: hitLook(hit, 'dnd5eHit'), names: [hit.name], others: [hit.detail], order: 4, open: () => card(hit) })),
				],
			};
		},
		adding: (q) => addingRows({ q, player: player(), monsters: rt.index.all(edition(), path()), texts: MONSTER_TEXTS_5E, row: monsterRow }),
		filters: compendiumFilters({ query: QUERY_5E, all: 'all', entries: () => entries.entries(plugin.hideStats()), row: entryRow }),
		lookup: (query) => searchCompendium5e(rt, query),
	};
}
