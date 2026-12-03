// A ```nimble-encounter block in a 5e campaign: its monsters with CR and XP, the difficulty against
// the party (the edition's rules), and Run / Add to fight. Players see battle notes: who was fought
// and how it went, not the numbers. Core's frame (core/encounter-block.ts) does what every game's
// block does: redraws, the buttons, battle notes, what Run and Add say. This file is 5e's card and
// how Run and Add load 5e's tracker.

import { MarkdownPostProcessorContext } from 'obsidian';
import type { EncounterDef } from '../../core/encounter-def';
import { addHero, addMonster, Fight5e, heldFight5e } from './combat';
import { confirmReplaceFight } from '../../core/tracker/replace';
import type { Dnd5eRuntime, Fighter5e } from './runtime';
import { ratingCls, ratingNote } from '../../core/difficulty';
import { fightRating5e, partyText5e } from './fight-rating';
import { rateEncounter5e, xpOf } from './rules';
import type { BattleEditOptions } from '../../core/battle-notes';
import { renderEncounterNotes } from '../../core/encounter-builder/notes';
import { rankByName } from '../../core/omnisearch-def';
import { addFromBlock, blockCard, EncounterBlockChild, EncounterBlockGame, EncounterBlockLook, runFromBlock } from '../../core/encounter-block';
import { splitFound } from '../../core/encounter-block-def';

/** The battle notes dialog in 5e's look, the monsters a note can see suggested as you type a foe. */
export const battleEdit5e = (rt: Dnd5eRuntime, path?: string): BattleEditOptions => ({
	system: 'dnd5e',
	suggest: (q) => rankByName(rt.index.all(rt.edition(path), path), q, e => [e.name], 20).map(e => e.name),
});

/** 5e's classes for the parts every game's block has. */
const DND5E_LOOK: EncounterBlockLook = {
	game: 'dnd5e', card: 'ev-encounter-block dnd5e-encounter', head: 'dnd5e-encounter-head', icon: 'dnd5e-encounter-icon', name: 'dnd5e-encounter-name',
	list: 'dnd5e-encounter-monsters', foe: 'dnd5e-encounter-row', foeCount: 'dnd5e-encounter-count', empty: 'dnd5e-encounter-empty', ref: 'dnd5e-encounter-ref',
	notes: 'dnd5e-encounter-notes', actions: 'dnd5e-encounter-actions', button: '', battle: 'dnd5e-battle-notes',
};

/** 5e's part of the block, for core's frame. */
function blockGame5e(rt: Dnd5eRuntime): EncounterBlockGame {
	return {
		look: DND5E_LOOK,
		// Monsters fill in once the index is built.
		events: (again) => [rt.index.vault.on('changed', again)],
		draw: (el, def, path) => drawEncounter5e(rt, el, def, path),
		run: (def, path) => runEncounter5e(rt, def, path, true),
		add: { label: 'Add to fight', title: 'Add these monsters to the fight already in the tracker', run: (def, path) => runEncounter5e(rt, def, path, false) },
		foeRef: (name, path) => rt.get(name, path) ? rt.createRef(name, path) : null,
		battleEdit: (path) => battleEdit5e(rt, path),
	};
}

/** The block in a note of a 5e campaign (dnd5e().encounterBlock adds it). */
export class Dnd5eEncounterBlock extends EncounterBlockChild {
	constructor(rt: Dnd5eRuntime, el: HTMLElement, def: EncounterDef, ctx: MarkdownPostProcessorContext, source: string) {
		super(rt.plugin, el, def, ctx, source, blockGame5e(rt));
	}
}

/** The block's card: the name and difficulty, the roster, the budget, the notes. The builder shows it as it will look. */
export function drawEncounter5e(rt: Dnd5eRuntime, el: HTMLElement, def: EncounterDef, path: string): HTMLElement {
	const { card, head } = blockCard(el, DND5E_LOOK, def.name);
	// Monsters, and the campaign's NPCs with stats (as Add to fight on their card makes them).
	const groups = def.monsters.map(m => ({ m, fighter: rt.fighter(m, path) })).map(g => ({ ...g, entry: g.fighter?.entry }));
	const known = groups.filter(g => g.entry).map(g => ({ monster: g.entry!.monster, count: g.m.count }));
	const levels = rt.partyLevels();
	const edition = rt.edition(path);
	const r = rateEncounter5e(known, levels, edition);
	const party = partyText5e(levels);
	const xp = (n: number) => `${n.toLocaleString('en-US')} XP`;

	const chip = head.createSpan({ cls: `ev-difficulty ${ratingCls(r)}`, text: r.label });
	chip.setAttr('title', [
		`${xp(r.xp)}${r.multiplier !== 1 ? ` × ${r.multiplier} = ${r.adjusted.toLocaleString('en-US')}` : ''}`,
		`Party: ${party}`,
		...r.thresholds.map(t => `${t.label}: ${xp(t.xp)}`),
		edition === '2014' ? '2014 rules (DMG thresholds and multipliers)' : '2024 rules (XP budget per character)',
	].join('\n'));

	// The roster: how many, the monster (its reference, with CR), AC and HP, and the XP they're worth.
	const list = card.createDiv({ cls: 'dnd5e-encounter-monsters' });
	for (const { m, entry, fighter } of groups) {
		const row = list.createDiv({ cls: 'dnd5e-encounter-row' });
		row.createSpan({ cls: 'dnd5e-encounter-count', text: `${m.count}×` });
		// An NPC under their own name; their AC, HP and XP below are their own.
		row.appendChild(fighter?.npc ? rt.createNpcRef(fighter, path) : rt.createRef(m.name, path)).addClass('dnd5e-encounter-ref');
		if (entry) {
			const stats = row.createSpan({ cls: 'dnd5e-encounter-stats' });
			stats.createSpan({ text: `AC ${entry.monster.ac}` });
			stats.createSpan({ text: `HP ${entry.monster.hp}` });
			row.createSpan({ cls: 'dnd5e-encounter-xp', text: xp(xpOf(entry.monster) * m.count) });
		}
	}

	// The budget: the total, and where it sits against the party's thresholds.
	if (known.length) {
		const total = card.createDiv({ cls: 'dnd5e-encounter-total' });
		total.createSpan({ cls: 'dnd5e-encounter-party', text: party });
		total.createSpan({ cls: 'dnd5e-encounter-sum', text: r.multiplier !== 1 ? `${r.xp.toLocaleString('en-US')} × ${r.multiplier} = ${xp(r.adjusted)}` : xp(r.xp) });
		// The top threshold sits near the end; a fight past the scale fills it and says so.
		const top = r.thresholds[r.thresholds.length - 1]?.xp || 1;
		const scale = top * 1.2;
		const over = r.adjusted > scale;
		const meter = card.createDiv({ cls: `dnd5e-encounter-budget diff-${r.label.toLowerCase()}${over ? ' is-over' : ''}`, attr: { 'aria-hidden': 'true' } });
		meter.createDiv({ cls: 'dnd5e-encounter-budget-fill' }).setCssStyles({ width: `${Math.min(100, (100 * r.adjusted) / scale)}%` });
		for (const t of r.thresholds) {
			const tick = meter.createDiv({ cls: 'dnd5e-encounter-budget-tick' });
			tick.setCssStyles({ left: `${(100 * t.xp) / scale}%` });
			tick.createSpan({ cls: 'dnd5e-encounter-budget-label', text: t.label });
		}
	}
	renderEncounterNotes(card, rt.plugin.app, def.notes, path, 'dnd5e-encounter-notes');

	const missing = groups.filter(g => !g.entry).map(g => g.m.name);
	if (missing.length) card.createDiv({ cls: 'dnd5e-encounter-missing', text: `Not found: ${missing.join(', ')}` });
	return card;
}

/** Run: a new fight with these monsters (and the party, if the block asks), after asking when that would lose a
 *  fight in progress. Add: into the current one. False when nothing happened (none found, or the GM kept the fight). */
export async function runEncounter5e(rt: Dnd5eRuntime, def: EncounterDef, path: string | undefined, fresh: boolean): Promise<boolean> {
	const store = rt.fights;
	const { found, missing } = splitFound(def.monsters, m => rt.fighter(m, path));
	if (!fresh) return addFromBlock({
		name: def.name, into: 'the fight', missing,
		add: () => found.length ? store.change(f => addFound(f, found)) : 0,
		show: () => rt.showTracker(),
		rating: () => ratingNote(fightRating5e(rt)),
	});
	return runFromBlock(def.name, found.length, missing, async () => {
		if (!await confirmReplaceFight(rt.plugin.app, heldFight5e(store.fight), def.name)) return false;
		store.reset(def.name, rt.edition(path), path);
		store.change(f => {
			addFound(f, found);
			if (def.party) for (const h of rt.plugin.settings.party) addHero(f, { name: h.name, maxHp: h.maxHp, ac: h.defense });
		});
		await rt.showTracker();
		return true;
	});
}

/** The block's monsters into a fight; how many went in. */
function addFound(f: Fight5e, found: { m: { count: number }; fighter: Fighter5e }[]): number {
	let n = 0;
	for (const { m, fighter } of found) {
		const added = addMonster(f, fighter.entry.monster, m.count, { sourceFile: fighter.entry.filePath || undefined });
		// An NPC starts from what their note says is left, as from their card.
		if (fighter.hpNow !== undefined) for (const c of added) c.hp = fighter.hpNow;
		n += added.length;
	}
	return n;
}
