// ```nimble-encounter blocks in a Nimble campaign: a prepared encounter in a note, with live
// difficulty against the party and one click to run it in the tracker. Core's frame
// (core/encounter-block.ts) does what every game's block does: redraws, the buttons, battle notes,
// what Run and Add say. This file is Nimble's card: the Balance chip, the counts and their editor,
// the budget, and how Run and Add load Nimble's tracker.

import { confirmReplaceFight, resumeSavedFight, savedFightsFor } from './saved-fight';
import { MarkdownPostProcessorContext, Notice, setIcon } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { EncounterDef } from '../../core/encounter-def';
import { budgetPhrase, monsterRole, rateEncounter, shiftLabel, shiftMonster } from './rules';
import { createInlineRef, createNpcRef } from './inline-ref';
import { fighterFor } from './fighters';
import { partyLevels } from '../../core/party-levels';
import { renderEncounterNotes } from '../../core/encounter-builder/notes';
import { EncounterTemplate } from './encounters';
import { renderBalance } from './balance-ui';
import { closePopover, isPopoverOpenFor, openPopover } from '../../core/popover';
import { nimbleBattleEdit } from './battle-notes';
import { nimble } from './runtime';
import { evIcon } from '../../core/icons';
import { ratingCls, ratingNote } from '../../core/difficulty';
import { fightRating, partyText } from './fight-rating';
import { addFromBlock, blockCard, EncounterBlockChild, EncounterBlockGame, EncounterBlockLook, runFromBlock } from '../../core/encounter-block';
import { splitFound } from '../../core/encounter-block-def';

/** Resolve a definition against the index: what can be run, and what's unknown. */
export function resolveDef(plugin: EmberVaultPlugin, def: EncounterDef, from?: string) {
	const { found, missing } = splitFound(def.monsters, m => fighterFor(plugin, m, from)?.entry);
	const monsters: EncounterTemplate['monsters'] = found.map(({ m, fighter: e }) => ({ monster: shiftMonster(e.monster, m.shift ?? 0), count: m.count, sourceFile: e.filePath || undefined }));
	return { found: monsters, missing };
}

/** Load an encounter into the tracker. False when nothing was loaded (no monsters found, or the GM kept the fight in progress). */
export async function runEncounter(plugin: EmberVaultPlugin, def: EncounterDef, sourcePath?: string): Promise<boolean> {
	const { found, missing } = resolveDef(plugin, def, sourcePath);
	return runFromBlock(def.name, found.length, missing, async () => {
		if (!await confirmReplaceFight(plugin, def.name)) return false;
		nimble().encounters.loadTemplate({ name: def.name, monsters: found, withParty: def.party && plugin.settings.party.length > 0 }, sourcePath);
		await nimble().activateEncounterView(false);
		await nimble().showTracker();
		return true;
	});
}

/** Add an encounter's monsters to the one in the tracker. False when nothing was added. */
export async function addEncounter(plugin: EmberVaultPlugin, def: EncounterDef, sourcePath?: string): Promise<boolean> {
	if (plugin.settings.multipleEncounters && !nimble().encounters.active) {
		new Notice('Create or select an encounter first');
		await nimble().activateEncounterView();
		return false;
	}
	const { found, missing } = resolveDef(plugin, def, sourcePath);
	return addFromBlock({
		name: def.name, into: 'the current encounter', missing,
		add: () => found.reduce((n, f) => n + nimble().encounters.add(f.monster, f.sourceFile, f.count).length, 0),
		show: () => nimble().showTracker(),
		rating: () => ratingNote(fightRating(plugin)),
	});
}

/** Nimble's classes for the parts every game's block has. */
const NIMBLE_LOOK: EncounterBlockLook = {
	game: 'nimble', card: 'ev-encounter-block', head: 'encounter-block-head', icon: 'encounter-block-icon', name: 'encounter-block-name',
	list: 'encounter-block-monsters', foe: 'encounter-chip', foeCount: 'encounter-count-n battle-foe-count', empty: 'encounter-block-empty',
	notes: 'encounter-block-notes', actions: 'encounter-block-actions', button: 'encounter-block-btn', battle: 'nimble-battle-notes',
};

/** Nimble's part of the block, for core's frame. */
function nimbleBlockGame(plugin: EmberVaultPlugin): EncounterBlockGame {
	return {
		look: NIMBLE_LOOK,
		// Monsters fill in once the vault is indexed; the fight changes what Add makes of it.
		events: (again) => [nimble().index.on('changed', again), nimble().encounters.on('changed', again)],
		// Don't yank the block out from under an open count editor or balance popover.
		holdWhileFocused: '.encounter-count, .ev-difficulty',
		draw: (el, def, path, save) => drawNimbleCard(plugin, el, def, path, save),
		run: (def, path) => runEncounter(plugin, def, path),
		add: { label: 'Add to current', title: 'Add these monsters to the encounter already in the tracker', run: (def, path) => addEncounter(plugin, def, path) },
		// A fight saved from this block can be picked up where it stopped.
		more: (button, def, path) => {
			const saved = savedFightsFor(plugin.app, path, def.name)[0];
			if (saved) button({ text: `Resume round ${saved.round}`, icon: evIcon('undo'), cls: 'encounter-resume mod-warning', title: `Saved ${saved.saved.replace('T', ' ')}`, onClick: () => void resumeSavedFight(plugin, saved.file, path) });
		},
		// In the bestiary or the player's notes: a lore card on hover.
		foeRef: (name, path) => nimble().index.get(name, path) ? createInlineRef(plugin, name, path) : null,
		battleEdit: (path) => nimbleBattleEdit(path),
	};
}

/** A ```nimble-encounter block in a Nimble campaign (app/encounter-blocks.ts picks the system). */
export function nimbleEncounterBlock(plugin: EmberVaultPlugin, def: EncounterDef, el: HTMLElement, ctx: MarkdownPostProcessorContext, source: string): void {
	ctx.addChild(new EncounterBlockChild(plugin, el, def, ctx, source, nimbleBlockGame(plugin)));
}

/** The block as it will look, for the builder: what's in it, with nothing to press. */
export function previewEncounterBlock(plugin: EmberVaultPlugin, el: HTMLElement, def: EncounterDef, sourcePath: string): void {
	drawNimbleCard(plugin, el, def, sourcePath, () => {}, true);
}

/** Nimble's card: the name and its Balance chip, the counts (each opens its editor), the budget against the party, warnings, notes. */
function drawNimbleCard(plugin: EmberVaultPlugin, el: HTMLElement, def: EncounterDef, path: string, save: (next: EncounterDef) => void, preview = false): HTMLElement {
	const { card, head } = blockCard(el, NIMBLE_LOOK, def.name);

	const { found, missing } = resolveDef(plugin, def, path);
	const levels = partyLevels(plugin);
	const rating = rateEncounter(found.map(f => ({ monster: f.monster, count: f.count })), levels);
	if (found.length && preview) {
		head.createSpan({ cls: `ev-difficulty ${ratingCls(rating)}` }).createSpan({ text: rating.label });
	} else if (found.length) {
		const chip = head.createEl('button', {
			cls: `ev-difficulty ${ratingCls(rating)} is-button`,
			attr: { 'aria-label': 'Balance', title: 'Balance' },
		});
		chip.createSpan({ text: rating.label });
		setIcon(chip.createSpan({ cls: 'diff-chevron' }), evIcon('sliders'));
		chip.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			if (isPopoverOpenFor(chip)) { closePopover(); return; }
			openPopover(chip, (pop, close) => renderBalance(pop, plugin, def, (next) => { close(); save(next); }, { from: path }), { width: 340, cls: 'balance-popover ev-sys-nimble' });
		});
	}

	const list = card.createDiv({ cls: 'encounter-block-monsters' });
	def.monsters.forEach((m, i) => {
		const fighter = fighterFor(plugin, m, path);
		const entry = fighter?.entry;
		const chip = list.createDiv({ cls: `encounter-chip role-${entry ? monsterRole(entry.monster) : 'unknown'}` });
		// The count is a button: click it to change how many, make them tougher or weaker, or remove them.
		const count = chip.createEl(preview ? 'span' : 'button', { cls: 'encounter-count', attr: preview ? {} : { 'aria-label': `${m.count} ${m.name}${m.shift ? `, ${shiftLabel(m.shift)} level` : ''}` } });
		count.createSpan({ cls: 'encounter-count-n', text: `${m.count}×` });
		if (m.shift) count.createSpan({ cls: `encounter-shift ${m.shift > 0 ? 'is-up' : 'is-down'}`, text: shiftLabel(m.shift) });
		if (!preview) count.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			if (isPopoverOpenFor(count)) { closePopover(); return; }
			const minion = entry ? monsterRole(entry.monster) === 'minion' : false;
			const draft = { count: m.count, shift: m.shift ?? 0 };
			openPopover(count, (pop) => {
				pop.addClass('encounter-count-editor');
				pop.createDiv({ cls: 'popover-title', text: m.name });
				const row = pop.createDiv({ cls: 'ece-row' });
				row.createSpan({ cls: 'ece-label', text: 'How many' });
				const stepper = row.createDiv({ cls: 'ece-stepper' });
				const minus = stepper.createEl('button', { cls: 'ece-step', attr: { 'aria-label': 'One fewer' } });
				setIcon(minus, 'minus');
				const n = stepper.createSpan({ cls: 'ece-n' });
				const plus = stepper.createEl('button', { cls: 'ece-step', attr: { 'aria-label': 'One more' } });
				setIcon(plus, 'plus');
				const lvl = pop.createDiv({ cls: 'ece-row' });
				lvl.createSpan({ cls: 'ece-label', text: 'Level' });
				const seg = lvl.createDiv({ cls: 'ece-shift' });
				const hint = pop.createDiv({ cls: 'ece-hint' });
				const opts: [number, string][] = [[-1, 'Weaker'], [0, 'As written'], [1, 'Tougher']];
				const buttons = opts.map(([v, label]) => {
					const b = seg.createEl('button', { cls: 'ece-shift-btn', text: label, attr: { 'data-shift': String(v) } });
					b.disabled = minion && v !== 0;
					b.addEventListener('click', () => { draft.shift = v; refresh(); });
					return b;
				});
				const remove = pop.createEl('button', { cls: 'ece-remove', text: `Remove ${m.name}` });
				remove.addEventListener('click', () => { draft.count = 0; closePopover(); });
				minus.addEventListener('click', () => { draft.count = Math.max(1, draft.count - 1); refresh(); });
				plus.addEventListener('click', () => { draft.count += 1; refresh(); });
				const refresh = () => {
					n.setText(String(draft.count));
					minus.disabled = draft.count <= 1;
					buttons.forEach(b => b.toggleClass('is-active', Number(b.dataset.shift) === draft.shift));
					hint.setText(minion ? 'Minions don\'t scale by level.'
						: draft.shift > 0 ? '+1 level: its HP and attack damage move up to the next level\'s in the GM Guide\'s monster tables.'
							: draft.shift < 0 ? '−1 level: its HP and attack damage move down to the level below\'s in the GM Guide\'s monster tables.'
								: 'Its stat block as written.');
					count.querySelector('.encounter-count-n')?.setText(`${draft.count}×`);
				};
				refresh();
			}, {
				width: 284,
				// Saved once, when the editor closes, so you can click + a few times.
				onClose: () => {
					if (draft.count === m.count && draft.shift === (m.shift ?? 0)) return;
					const next: EncounterDef = { ...def, monsters: def.monsters.map(x => ({ ...x })) };
					if (draft.count <= 0) next.monsters.splice(i, 1);
					else next.monsters[i] = { ...next.monsters[i], count: draft.count, shift: draft.shift || undefined };
					save(next);
				},
			});
		});
		// An NPC under their own name, with their level; a click is their quick look.
		chip.appendChild(fighter?.npc ? createNpcRef(plugin, fighter.entry, path, fighter.npc.role) : createInlineRef(plugin, m.name, path));
	});
	if (!def.monsters.length) list.createDiv({ cls: 'encounter-block-empty', text: 'No monsters yet.' });

	const meta = card.createDiv({ cls: 'encounter-block-meta' });
	if (found.length) meta.createSpan({ text: `${rating.value.toFixed(1)} of ${budgetPhrase(rating.budget)} · ` });
	if (preview) meta.createSpan({ text: partyText(plugin) });
	const party = preview ? null : meta.createEl('a', { cls: 'encounter-party-link', text: partyText(plugin), attr: { href: '#' } });
	party?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); plugin.openParty(); });
	for (const w of rating.warnings) card.createDiv({ cls: 'encounter-block-warning', text: w });
	if (missing.length) card.createDiv({ cls: 'encounter-block-warning', text: `Not found: ${missing.join(', ')}` });
	renderEncounterNotes(card, plugin.app, def.notes, path, 'encounter-block-notes');

	return card;
}
