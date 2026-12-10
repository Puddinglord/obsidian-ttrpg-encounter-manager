// A ```nimble-encounter block, as every game draws it. The frame is the same in each game: it redraws
// when the campaign, the party or the game's own data changes (held back while a finger is down in it
// or one of its editors is open), the GM gets the game's card with Run, Add and Edit under it, and a
// player gets battle notes. A game supplies only what's its own through an EncounterBlockGame: its
// look, its card's body, a foe's reference, and how Run and Add load its tracker.
// What Run and Add say afterwards is the same in every game (encounter-block-def.ts).

import { debounce, EventRef, MarkdownPostProcessorContext, MarkdownRenderChild, Notice, setIcon } from 'obsidian';
import type EmberVaultPlugin from '../../main';
import type { EncounterDef } from './encounter-def';
import { addedNotice, NOTHING_FOUND, nothingAddedNotice, ranNotice, redrawGate } from './encounter-block-def';
import { BattleEditOptions, battleEditButton, battleFacts, battleNotesText, outcomePill, writeEncounterBlock } from './battle-notes';
import { holdRedraws } from './hold-redraws';
import { applyLook } from './look';
import { evIcon } from './icons';
import { pill } from './pill';
import { appendRichText } from './markdown';
import { wireWikiLinks } from './wiki-links';
import { drawEncounterSound, startEncounterSound } from './music/encounter';

/** A game's classes for the parts of the block every game has. */
export interface EncounterBlockLook {
	/** The game's look (core/look.ts): 'nimble', 'dnd5e'. */
	game: string;
	/** The card, the head under it, its swords icon and the encounter's name. */
	card: string;
	head: string;
	icon: string;
	name: string;
	/** The list of foes, a foe's row and its count in battle notes, "No foes yet". */
	list: string;
	foe: string;
	foeCount: string;
	empty: string;
	/** Added to a foe's reference in battle notes. */
	ref?: string;
	/** The notes under the roster, the bar of buttons, and a class on each of its buttons. */
	notes: string;
	actions: string;
	button: string;
	/** The battle notes card's own class. */
	battle: string;
}

/** One button in the block's bar. */
export interface BlockButton {
	text: string;
	icon: string;
	/** More classes ('mod-cta'). */
	cls?: string;
	/** Its tooltip; the label when missing. */
	title?: string;
	onClick: () => void;
}

/** What a game puts into the frame (GameSystem.encounterBlock builds one and hands it to EncounterBlockChild). */
export interface EncounterBlockGame {
	look: EncounterBlockLook;
	/** What else changes the GM's card, besides the campaign and the party: the game's monsters, its fight. */
	events?(redraw: () => void): EventRef[];
	/** Controls in the card whose focus holds redraws (an editor opened from them is in use), as a selector. */
	holdWhileFocused?: string;
	/** The GM's card: blockCard, then its rating, roster, budget and notes. Returns the card; the frame adds the buttons. */
	draw(el: HTMLElement, def: EncounterDef, path: string, save: (next: EncounterDef) => void): HTMLElement;
	/** Run: a new fight in the game's tracker (runFromBlock). False when nothing was loaded. */
	run(def: EncounterDef, path: string): Promise<boolean>;
	/** Add: into the fight already in the tracker (addFromBlock), under the game's word for it. */
	add: { label: string; title: string; run(def: EncounterDef, path: string): Promise<boolean> };
	/** More buttons after Edit (Nimble's Resume round N). */
	more?(button: (b: BlockButton) => HTMLElement, def: EncounterDef, path: string): void;
	/** A foe a player can know about, as the game's lore reference; null draws the name as written. */
	foeRef(name: string, path: string): HTMLElement | null;
	/** The battle notes dialog in the game's look. */
	battleEdit(path: string): BattleEditOptions;
}

/** The card and its head: the swords and the encounter's name, in the game's look. */
export function blockCard(el: HTMLElement, look: EncounterBlockLook, name: string, cls = ''): { card: HTMLElement; head: HTMLElement } {
	const card = el.createDiv({ cls: [look.card, cls].filter(Boolean).join(' ') });
	applyLook(card, look.game);
	const head = card.createDiv({ cls: look.head });
	setIcon(head.createSpan({ cls: look.icon }), evIcon('swords'));
	head.createSpan({ cls: look.name, text: name });
	return { card, head };
}

/** A button for the block's bar, as a pill; its click stays in the block (Live Preview doesn't open the source). */
export function blockButton(bar: HTMLElement, look: EncounterBlockLook, b: BlockButton): HTMLElement {
	const el = pill(bar, { tag: 'button', icon: b.icon, text: b.text, cls: [look.button, b.cls].filter(Boolean).join(' '), attr: { 'aria-label': b.title || b.text } });
	el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); b.onClick(); });
	return el;
}

/**
 * A player's battle notes in the game's look: the name with how it went, who you fought (a foe you can
 * know about is the game's lore reference, anything else as you wrote it), where, when, loot, the notes,
 * and Edit. Core's parts (core/battle-notes.ts) draw everything but the foes' references.
 */
export function renderBattleCard(plugin: EmberVaultPlugin, el: HTMLElement, def: EncounterDef, path: string, game: EncounterBlockGame, save: (next: EncounterDef) => void): HTMLElement {
	const app = plugin.app;
	const look = game.look;
	const { card, head } = blockCard(el, look, def.name, `${look.battle} ev-battle-notes`);
	outcomePill(head, def, save);
	const list = card.createDiv({ cls: look.list });
	for (const m of def.monsters) {
		const row = list.createDiv({ cls: `${look.foe} battle-foe` });
		row.createSpan({ cls: look.foeCount, text: `${m.count}×` });
		const ref = game.foeRef(m.name, path);
		if (ref) {
			row.appendChild(ref);
			if (look.ref) ref.addClass(look.ref);
		} else appendRichText(row.createSpan({ cls: 'battle-foe-name' }), m.written ?? m.name);
	}
	if (!def.monsters.length) list.createDiv({ cls: look.empty, text: 'No foes yet' });
	wireWikiLinks(list, app, path);
	battleFacts(card, app, def, path);
	battleNotesText(card, app, def, path, look.notes);
	const bar = card.createDiv({ cls: look.actions });
	battleEditButton(bar, app, def, save, game.battleEdit(path), look.button);
	return card;
}

/**
 * The block in a note. The GM gets the game's card with Run, Add and Edit (and the game's own buttons);
 * a player in the campaign gets battle notes. Redraws when the campaign, the party or the game's data
 * changes, a moment after the last change, and never under a finger or an open editor: those redraws wait.
 */
export class EncounterBlockChild extends MarkdownRenderChild {
	constructor(protected plugin: EmberVaultPlugin, el: HTMLElement, protected def: EncounterDef, protected ctx: MarkdownPostProcessorContext, protected source: string, protected game: EncounterBlockGame) {
		super(el);
	}

	onload(): void {
		const gate = redrawGate(() => this.render(), () => this.held());
		const again = debounce(holdRedraws(this, this.containerEl, () => gate.request()), 150, true);
		this.register(() => again.cancel());
		this.registerEvent(this.plugin.campaigns.on('changed', again));
		this.registerEvent(this.plugin.events.on('party-changed', again));
		// Its sound lines show what plays.
		this.registerEvent(this.plugin.music.on('changed', again));
		this.registerEvent(this.plugin.music.on('library', again));
		for (const ref of this.game.events?.(again) ?? []) this.registerEvent(ref);
		// A redraw held for an editor runs once focus has left it.
		this.registerDomEvent(this.containerEl, 'focusout', () => { window.setTimeout(() => gate.release(), 0); });
		this.render();
	}

	/** An editor opened from the card is in use: its control has focus. */
	private held(): boolean {
		const sel = this.game.holdWhileFocused;
		const active = this.containerEl.ownerDocument.activeElement;
		return !!sel && !!active && this.containerEl.contains(active) && active.matches(sel);
	}

	private render(): void {
		const { plugin, def, ctx, game } = this;
		const el = this.containerEl;
		const path = ctx.sourcePath;
		el.empty();
		const save = (next: EncounterDef) => void writeEncounterBlock(plugin.app, el, ctx, this.source, next);
		// In a campaign you play in, the same block is your battle notes.
		if (plugin.playerView(path)) { renderBattleCard(plugin, el, def, path, game, save); return; }
		const card = game.draw(el, def, path, save);
		drawEncounterSound(plugin, card, def, path, save);
		const bar = card.createDiv({ cls: game.look.actions });
		const button = (b: BlockButton) => blockButton(bar, game.look, b);
		button({ text: 'Run', icon: evIcon('play'), cls: 'mod-cta', title: 'Load this encounter into the tracker', onClick: () => void game.run(def, path).then((ok) => { if (ok) void startEncounterSound(plugin, def, path); }) });
		button({ text: game.add.label, icon: evIcon('plus'), title: game.add.title, onClick: () => void game.add.run(def, path) });
		button({ text: 'Edit', icon: evIcon('edit'), title: 'Edit in the encounter builder', onClick: () => plugin.buildEncounter({ def, path, save }) });
		game.more?.(button, def, path);
	}
}

/**
 * Run a block's encounter, the same way in every game: none of its monsters found says so and loads
 * nothing; `load` asks before replacing a fight and loads it (false: the GM kept theirs); then the
 * notice says it's in the tracker and names what wasn't found.
 */
export async function runFromBlock(name: string, found: number, missing: readonly string[], load: () => Promise<boolean>): Promise<boolean> {
	if (!found) { new Notice(NOTHING_FOUND); return false; }
	if (!await load()) return false;
	new Notice(ranNotice(name, missing));
	return true;
}

/**
 * Add a block's monsters to the fight in the tracker, the same way in every game: `add` puts them in
 * and returns how many went. None: the notice says why. Otherwise `show` opens the tracker and the
 * notice says how hard the fight is now (`rating`, difficulty.ts ratingNote) and names what wasn't found.
 */
export async function addFromBlock(o: { name: string; into: string; missing: readonly string[]; add: () => number; show: () => Promise<unknown>; rating: () => string }): Promise<boolean> {
	if (!o.add()) { new Notice(nothingAddedNotice(o.missing)); return false; }
	await o.show();
	new Notice(addedNotice(o.name, o.into, o.rating(), o.missing));
	return true;
}
