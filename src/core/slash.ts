// "/" commands in the editor, for every game system. Core owns the menu
// (matching, the GM/player split, writing text and blocks where the slash was)
// and the commands every game shares: boxes, NPCs, quests, maps, the party,
// dice, conditions. Each game system adds its own through the contract
// (`slashCommands`); a system command with a base command's name replaces it.
//
//   /npc kevori       → [[Kevori]], or a new NPC
//   /quest caravan    → [[The Caravan]]
//   /read-aloud       → a read-aloud box, ready to type in
//   /roll 2d6+3       → rolls and writes the result

import { App, Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo, Notice, setIcon, TFile } from 'obsidian';
import { gameIcon } from './icons';
import type EmberVaultPlugin from '../../main';
import { EncounterDef, encounterFence, splitCount } from './encounter-def';
import { BattleEditOptions, BattleNotesModal } from './battle-notes';
import { BOX_PRESETS, boxColor, newBox } from './box-def';
import { Campaign, fmText, homeFolderFor, NoteRef, questsIn, questState, safeName } from './campaign-model';
import { DiceExpression, parseDice } from './dice';
import { insideCodeFence, placeBlock, slashQuery } from './markdown';
import { NPC_CARD_BLOCK } from './npc-card-def';
import { kindsOf, openBuilder } from './builder/frame';
import { applyLook } from './look';
import { openImport } from './import/dialog';
import { linkTo, newPlaylist } from './music/actions';
import { pickCardLines } from './music/card';
import { musicFence } from './music/music-def';

/** One row in the menu. */
export interface SlashItem {
	icon: string;
	title: string;
	detail?: string;
	/** `inline`: on the second line, before the detail (a fight's rating). */
	badge?: { text: string; cls?: string; color?: string; inline?: boolean; title?: string };
	/** Choosing it completes the line to this ("/spell "), to type an argument. */
	complete?: string;
	run?: (w: SlashWriter) => void;
}

/** Where a chosen item writes: the slash text and what was typed after it. */
export interface SlashWriter {
	editor: Editor;
	start: EditorPosition;
	end: EditorPosition;
	/** The note the slash was typed in. */
	path?: string;
	/** Replace the slash text with `text`. A block goes on its own lines; `inside` puts the cursor in a fenced box's body. */
	write(text: string, o?: { block?: boolean; inside?: boolean }): void;
	/** Remove the slash text (before opening a dialog). */
	clear(): void;
}

export interface SlashCommand {
	name: string;
	aliases?: string[];
	icon: string;
	desc: string;
	/** Example shown next to commands that take an argument. */
	hint?: string;
	/** Only offered on one side of the table. */
	side?: 'gm' | 'player';
	/** Position in the bare "/" menu, if SLASH_ORDER doesn't list the name (lower first). */
	order?: number;
	/** Takes an argument: the rows for what's typed after the name ("" right after the space). */
	items?: (arg: string, ctx: SlashQuery) => SlashItem[];
	/** Chosen on its own (no argument typed yet). Unset with `items`: completes to "/name ". */
	run?: (w: SlashWriter) => void;
}

export interface SlashQuery {
	plugin: EmberVaultPlugin;
	/** The note being edited. */
	path?: string;
	file: TFile | null;
}

/** The commands for a note: the base ones, then its system's (which win a name). */
export function commandsFor(plugin: EmberVaultPlugin, path: string | undefined): SlashCommand[] {
	const side = plugin.playerView(path) ? 'player' : 'gm';
	const system = plugin.system(path).slashCommands?.(plugin) ?? [];
	const names = new Set(system.flatMap(c => [c.name, ...(c.aliases ?? [])]));
	const base = baseCommands(plugin, path).filter(c => !names.has(c.name));
	return [...system, ...base].filter(c => !c.side || c.side === side);
}

export function commandMatches(c: SlashCommand, q: string): number {
	const names = [c.name, ...(c.aliases || [])];
	if (!q) return 1;
	if (names.some(n => n === q)) return 0;
	if (names.some(n => n.startsWith(q))) return 1;
	if (names.some(n => n.includes(q)) || c.desc.toLowerCase().includes(q)) return 2;
	return -1;
}

/**
 * Menu order for a bare "/": what a GM reaches for at the table first. Names, so
 * every system's /monster or /spell lands in the same place. Unlisted commands
 * follow, in the order they're defined (the system's, then core's).
 */
export const SLASH_ORDER = ['monster', 'spell', 'item', 'feature', 'class', 'compendium', 'fought', 'add', 'encounter', 'read-aloud', 'look', 'treasure', 'npc', 'quest', 'npc-card', 'statblock', 'builder', 'party', 'tracker', 'bestiary', 'condition', 'roll', 'trap', 'secret', 'clue', 'checks', 'exits', 'box', 'map', 'music', 'sound', 'playlist', 'legendary', 'minion', 'new-monster', 'summary', 'party-table', 'settings', 'import'];
const rank = (c: SlashCommand) => { const i = SLASH_ORDER.indexOf(c.name); return i !== -1 ? i : c.order ?? SLASH_ORDER.length; };

/** Rows for a query: the matching commands, or (after a space) the command's own rows. */
export function slashItems(plugin: EmberVaultPlugin, query: string, path: string | undefined, file: TFile | null): SlashItem[] {
	const space = query.indexOf(' ');
	const head = (space === -1 ? query : query.slice(0, space)).toLowerCase();
	const arg = space === -1 ? null : query.slice(space + 1);
	const commands = commandsFor(plugin, path);
	if (arg === null) {
		return commands
			.map(c => ({ c, score: commandMatches(c, head) }))
			.filter(x => x.score >= 0)
			.sort((a, b) => a.score - b.score || rank(a.c) - rank(b.c))
			.map(({ c }) => commandItem(c));
	}
	const cmd = commands.find(c => c.name === head || c.aliases?.includes(head));
	if (!cmd) return [];
	return cmd.items ? cmd.items(arg, { plugin, path, file }) : [commandItem(cmd)];
}

function commandItem(c: SlashCommand): SlashItem {
	const item: SlashItem = { icon: c.icon, title: `/${c.name}`, detail: c.hint ? `${c.desc} · ${c.hint}` : c.desc };
	if (c.run) item.run = c.run;
	else if (c.items) item.complete = `/${c.name} `;
	return item;
}

/** Replace the slash text; blocks go on their own lines. The cursor lands at the end (or inside a box). */
export function writeAt(editor: Editor, start: EditorPosition, end: EditorPosition, text: string, block = false, inside = false): void {
	// A block typed in a callout, a list item or an indented line keeps that line's
	// prefix on every line, and goes below any text already on the line.
	const out = block ? placeBlock(editor.getLine(start.line).slice(0, start.ch), text) : text;
	const lines = out.split('\n');
	if (block) lines.pop(); // the line that follows the block
	let cursor = { line: start.line + lines.length - 1, ch: (lines.length === 1 ? start.ch : 0) + lines[lines.length - 1].length };
	if (block) {
		const fenced = /(?:^|\n)(```|~~~)[^\n]*$/.test(text);
		if (fenced && inside && lines.length >= 3) cursor = { line: cursor.line - 1, ch: lines[lines.length - 2].length };
		else if (fenced) cursor = { line: cursor.line + 1, ch: out.length - out.lastIndexOf('\n') - 1 };
	}
	editor.replaceRange(out, start, end);
	editor.setCursor(cursor);
}

export class SlashSuggest extends EditorSuggest<SlashItem> {
	constructor(app: App, private plugin: EmberVaultPlugin) {
		super(app);
		this.limit = 60; // every command fits the bare menu (it scrolls)
		this.setInstructions([
			{ command: '↑↓', purpose: 'navigate' },
			{ command: '↵', purpose: 'choose' },
			{ command: 'esc', purpose: 'dismiss' },
		]);
	}

	onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
		if (!this.plugin.settings.slashCommands) return null;
		const before = editor.getLine(cursor.line).slice(0, cursor.ch);
		// Only keep the menu open for things that are (or could become) our commands.
		const commands = commandsFor(this.plugin, this.app.workspace.getActiveFile()?.path);
		const query = slashQuery(before, (cmd, hasArg) => hasArg
			? commands.some(c => c.name === cmd || !!c.aliases?.includes(cmd))
			: commands.some(c => commandMatches(c, cmd) >= 0));
		if (query === null) return null;
		if (insideCodeFence(i => editor.getLine(i), cursor.line)) return null;
		return { start: { line: cursor.line, ch: cursor.ch - query.length - 1 }, end: cursor, query };
	}

	getSuggestions(ctx: EditorSuggestContext): SlashItem[] {
		return slashItems(this.plugin, ctx.query, ctx.file?.path, ctx.file);
	}

	renderSuggestion(item: SlashItem, el: HTMLElement): void {
		el.addClass('ev-slash-item');
		// Each row in the note's game look (its type, its accent on the chosen row); the menu itself stays Obsidian's.
		applyLook(el, this.plugin.system(this.context?.file?.path).id);
		setIcon(el.createDiv({ cls: 'ev-slash-icon' }), gameIcon(item.icon));
		const text = el.createDiv({ cls: 'ev-slash-text' });
		text.createDiv({ cls: `ev-slash-title${item.title.startsWith('/') ? ' is-command' : ''}`, text: item.title });
		// A rating leads the second line, so the name (a whole list of monsters, in /encounter) keeps the row's width.
		const rated = item.badge?.inline ? item.badge : undefined;
		if (rated) {
			text.addClass('is-rated');
			const line = text.createDiv({ cls: 'ev-slash-rated' });
			line.createSpan({ cls: `ev-slash-badge ${rated.cls || ''}`, text: rated.text, attr: rated.title ? { title: rated.title } : {} });
			if (item.detail) line.createSpan({ cls: 'ev-slash-detail', text: item.detail });
		} else if (item.detail) text.createDiv({ cls: 'ev-slash-detail', text: item.detail });
		if (item.badge?.color) el.createDiv({ cls: 'ev-slash-swatch', attr: { style: `background: ${item.badge.color}` } });
		else if (item.badge && !rated) el.createDiv({ cls: `ev-slash-badge ${item.badge.cls || ''}`, text: item.badge.text });
	}

	selectSuggestion(item: SlashItem): void {
		const ctx = this.context;
		if (!ctx) return;
		const { editor } = ctx;
		// Obsidian updates the context a moment after each keystroke, so a quick "/spell⏎" would still
		// hold the range of "/spel" and leave the last letter behind. Measure the range again.
		const fresh = this.onTrigger(editor.getCursor(), editor);
		const same = fresh && fresh.start.line === ctx.start.line && fresh.start.ch === ctx.start.ch;
		const { start, end } = same ? fresh : ctx;
		if (item.complete !== undefined) {
			editor.replaceRange(item.complete, start, end);
			editor.setCursor({ line: start.line, ch: start.ch + item.complete.length });
			return;
		}
		item.run?.({
			editor, start, end, path: ctx.file?.path,
			write: (text, o = {}) => writeAt(editor, start, end, text, o.block, o.inside),
			clear: () => editor.replaceRange('', start, end),
		});
	}
}

// ----------------------------------------------------------------------------
// The commands every game shares.

/** Insert a fixed text (no argument). */
const insert = (text: string | ((p: EmberVaultPlugin, w: SlashWriter) => string | null), o: { block?: boolean; inside?: boolean } = {}) =>
	(plugin: EmberVaultPlugin) => (w: SlashWriter) => {
		const t = typeof text === 'string' ? text : text(plugin, w);
		if (t === null) { w.clear(); return; }
		w.write(t, o);
	};

/** The last row of /encounter: the encounter builder, with what's been typed so far in it. */
export function builderItem(plugin: EmberVaultPlugin, def?: EncounterDef): SlashItem {
	return {
		icon: 'swords', title: 'Open the encounter builder…', detail: '',
		run: (w) => { w.clear(); const at = { ...w.start }; plugin.buildEncounter({ def, path: w.path, insert: (block) => writeAt(w.editor, at, at, block, true) }); },
	};
}

// ----------------------------------------------------------------------------
// Rows both games' monster commands build the same way.

/** "type:undead", "level:3": typed filters, which go to the game's compendium search instead of the name search. */
export const TYPED_FILTER = /\b[a-z]+:\S/i;

/** The foes of an encounter as one line: "3 Goblin, 2 Wolf". */
export const foesLine = (def: EncounterDef): string => def.monsters.map(x => `${x.count} ${x.name}`).join(', ');

/** /monster and /statblock rows: a reference (`nimble:Goblin`) or the whole stat block, written where the slash was. */
export function monsterRow(mode: 'ref' | 'statblock', o: { title: string; detail: string; badge?: SlashItem['badge']; ref: string; block: () => string }): SlashItem {
	return {
		icon: mode === 'ref' ? 'skull' : 'scroll-text',
		title: o.title,
		detail: o.detail,
		badge: o.badge,
		run: (w) => {
			if (mode === 'ref') w.write(`${o.ref} `);
			else w.write(o.block(), { block: true });
		},
	};
}

/** What a game tells /add about its monsters. */
export interface AddRows<T> {
	/** The monsters the note can see that match, best first (core/name-search.ts). */
	search: (query: string, limit: number) => T[];
	name: (e: T) => string;
	detail: (e: T) => string;
	/** How hard the fight gets with them in it. */
	badge: (e: T, count: number) => SlashItem['badge'];
	add: (e: T, count: number) => void;
}

/** /add 3 goblin: a row per matching monster, each adding that many (MAX_COUNT at most) to the tracker. */
export function addRows<T>(arg: string, o: AddRows<T>): SlashItem[] {
	const { count, rest } = splitCount(arg);
	return o.search(rest, 20).map(e => ({
		icon: 'swords',
		title: `Add ${count} × ${o.name(e)}`,
		detail: o.detail(e),
		badge: o.badge(e, count),
		run: (w: SlashWriter) => { w.clear(); o.add(e, count); },
	}));
}

/**
 * /encounter rows: the block (with the game's measure of it, "4.5 of 6 budget" or
 * "450 XP", and its rating), the same run straight away, and the encounter
 * builder. With no foes found: an empty block.
 */
export function encounterRows(plugin: EmberVaultPlugin, def: EncounterDef, o: { measure: string; missing: string[]; badge: SlashItem['badge']; run: (def: EncounterDef, path: string | undefined) => void }): SlashItem[] {
	if (!def.monsters.length) {
		return [{ icon: 'shield-alert', title: 'Empty encounter block', detail: 'e.g. 3 goblin, 2 wolf', run: (w) => w.write(encounterFence(def), { block: true }) }, builderItem(plugin)];
	}
	return [
		{
			icon: 'shield-alert',
			title: foesLine(def),
			detail: `Insert encounter block · ${o.measure}${o.missing.length ? ` · not found: ${o.missing.join(', ')}` : ''}`,
			badge: o.badge,
			run: (w) => w.write(encounterFence(def), { block: true }),
		},
		{
			icon: 'play', title: 'Insert and run it now', detail: '',
			run: (w) => {
				w.write(encounterFence(def), { block: true });
				// The same as pressing Run on the block: asks before replacing a fight in progress, adds the party, opens the tracker.
				o.run(def, w.path);
			},
		},
		builderItem(plugin, def),
	];
}

/** /fought, players' battle notes: the foes as typed, and the dialog for the rest (who, how it went, what you found). */
export function battleNotesRows(plugin: EmberVaultPlugin, def: EncounterDef, edit: BattleEditOptions): SlashItem[] {
	const items: SlashItem[] = [];
	if (def.monsters.length) items.push({ icon: 'swords', title: foesLine(def), detail: 'Insert battle notes', run: (w) => w.write(encounterFence(def), { block: true }) });
	items.push({
		icon: 'pencil', title: def.monsters.length ? 'Fill in the rest…' : 'Battle notes…', detail: 'Pick who you fought, how it went, and what you found',
		run: (w) => {
			w.clear();
			// Written where the cursor is when the dialog is saved (the note may have changed meanwhile), on lines of its own.
			new BattleNotesModal(plugin.app, def, (d) => {
				const at = w.editor.getCursor();
				writeAt(w.editor, at, at, encounterFence(d), true);
			}, edit).open();
		},
	});
	return items;
}

function baseCommands(plugin: EmberVaultPlugin, path?: string): SlashCommand[] {
	const p = plugin;
	return [
		// What the note's system can build (core/builder): /new-monster, /new-spell… The block lands where the slash was.
		...kindsOf(p.system(path).id).map((k): SlashCommand => ({
			name: `new-${k.kind}`, aliases: [`build-${k.kind}`, ...(k.slash?.aliases ?? [])], icon: k.icon,
			desc: k.slash?.desc ?? `Build a ${k.label.toLowerCase()} here`, side: k.kind === 'monster' ? 'gm' : undefined,
			run: (w) => {
				w.clear();
				const at = { ...w.start };
				openBuilder(p, { kind: k.kind, sourcePath: w.path, insert: (block) => writeAt(w.editor, at, at, block, true) });
			},
		})),
		{ name: 'npc', aliases: ['who'], icon: 'user-round', desc: 'Link an NPC, or create one', hint: '/npc kevori', items: (arg, q) => npcItems(p, arg, q.path) },
		{ name: 'quest', aliases: ['quests'], icon: 'flag', desc: 'Link a quest', hint: '/quest caravan', items: (arg, q) => questItems(p, arg, q.path) },
		{
			name: 'npc-card', aliases: ['portrait', 'character'], icon: 'contact-round', desc: 'NPC card with portrait',
			run: insert((pl, w) => {
				// In the NPC's own note the card takes the note's name. Anywhere else (a minor character in a scene) it needs its own.
				const own = !!w.path && pl.campaigns.npcs.some(n => n.path === w.path);
				return own ? NPC_CARD_BLOCK : NPC_CARD_BLOCK.replace('\n', '\nname: \n');
			}, { block: true })(p),
		},
		// /quest links a quest note, so the quest box goes by /hook (and /objective). /box quest still finds it.
		...Object.entries(BOX_PRESETS).filter(([id]) => id !== 'npc' && id !== 'note').map(([id, b]): SlashCommand => ({
			...(id === 'quest' ? { name: 'hook', aliases: (b.aliases ?? []).filter(a => a !== 'hook'), desc: 'A quest hook or objective box' } : { name: id, aliases: b.aliases, desc: b.desc }),
			icon: b.icon,
			run: insert(newBox(id), { block: true, inside: true })(p),
		})),
		{ name: 'box', aliases: ['callout'], icon: 'square-dashed', desc: 'Any box type', hint: '/box treasure', items: (arg) => boxItems(arg) },
		{ name: 'map', icon: 'map', desc: 'GM map with pins', hint: '/map hideout', items: (arg) => imageItems(p, arg) },
		{
			name: 'music', aliases: ['ambience'], icon: 'music', desc: 'A music card: playlists, ambience and effects to play from the note',
			run: (w) => void pickCardLines(p, w.path ?? '', []).then((lines) => { if (lines?.length) w.write(musicFence({ entries: lines.map(line => ({ kind: 'link', line })) }), { block: true }); }),
		},
		{ name: 'sound', aliases: ['sfx', 'one-shot', 'oneshot'], icon: 'volume-2', desc: 'A sound in the text: tap it to play', hint: '/sound door', items: (arg, q) => soundItems(p, arg, q.path) },
		{ name: 'playlist', aliases: ['playlists'], icon: 'list-music', desc: 'Link a playlist, or make one', hint: '/playlist tavern', items: (arg, q) => playlistItems(p, arg, q.path) },
		{ name: 'roll', aliases: ['r', 'dice'], icon: 'dices', desc: 'Roll and write the result', hint: '/roll 2d6+3', items: (arg) => rollItems(p, arg) },
		{ name: 'condition', aliases: ['cond', 'status'], icon: 'activity', desc: 'Condition rules', hint: '/condition prone', items: (arg, q) => conditionItems(p, arg, q.path) },
		{ name: 'party', aliases: ['heroes', 'pc'], icon: 'user-cog', desc: 'Edit the party', run: (w) => { w.clear(); p.openParty(); } },
		{ name: 'builder', side: 'gm', aliases: ['build-encounter'], icon: 'swords', desc: 'Open the encounter builder', run: builderItem(p).run },
		{ name: 'tracker', side: 'gm', aliases: ['combat', 'initiative'], icon: 'swords', desc: 'Open the encounter tracker', run: (w) => { w.clear(); void p.openTracker(); } },
		{ name: 'bestiary', aliases: ['monsters', 'b', 'open-compendium'], icon: 'book-open', desc: 'Open the compendium tab', run: (w) => { w.clear(); void p.openSystemCompendium(); } },
		{ name: 'settings', aliases: ['options'], icon: 'settings', desc: 'Ember Vault settings', run: (w) => { w.clear(); p.openSettings(); } },
		{ name: 'import', icon: 'package-plus', desc: 'Import from a file, text or a link', run: (w) => { w.clear(); openImport(p); } },
		{
			name: 'party-table', side: 'gm', icon: 'users-round', desc: 'Table of your heroes',
			run: insert((pl) => {
				if (!pl.settings.party.length) { new Notice('Set up your party first (/party)'); return null; }
				const def = pl.system().vocabulary?.defense ?? 'Defense';
				const rows = pl.settings.party.map(h => `| ${h.name} | ${h.className ?? ''} | ${h.level} | ${h.maxHp} | ${h.defense ?? ''} |`);
				return ['| Hero | Class | Level | HP | ' + def + ' |', '| --- | --- | --- | --- | --- |', ...rows].join('\n');
			}, { block: true })(p),
		},
	];
}

/** The campaign's sounds matching what's typed, each written as an inline sound (`sound:Door creak`). */
function soundItems(plugin: EmberVaultPlugin, q: string, path?: string): SlashItem[] {
	const query = q.trim().toLowerCase();
	const folder = path ? plugin.campaigns.of(path)?.folder : undefined;
	const kind = { music: 'Music', ambience: 'Ambience', effects: 'Effect' } as const;
	const all = [
		...plugin.music.library(folder).tracks.map(t => ({ name: t.name, icon: t.channel === 'effects' ? 'zap' : t.channel === 'ambience' ? 'waves' : 'music', detail: kind[t.channel], first: t.channel === 'effects' })),
		...plugin.music.playlists(folder).map(l => ({ name: l.name, icon: 'list-music', detail: 'Playlist', first: false })),
	];
	const rows = all
		.filter(s => !query || s.name.toLowerCase().includes(query))
		.sort((a, b) => Number(b.first) - Number(a.first) || a.name.localeCompare(b.name))
		.slice(0, 20)
		.map((s): SlashItem => ({ icon: s.icon, title: s.name, detail: s.detail, run: (w) => w.write(`\`sound:${s.name}\``) }));
	if (!rows.length) rows.push({ icon: 'music', title: all.length ? 'No sound by that name' : 'No sounds in this campaign yet', detail: 'Audio files go in the Music folder', run: (w) => w.clear() });
	return rows;
}

/** The campaign's playlists matching what's typed, as links; then New playlist. */
function playlistItems(plugin: EmberVaultPlugin, q: string, path?: string): SlashItem[] {
	const query = q.trim().toLowerCase();
	const folder = path ? plugin.campaigns.of(path)?.folder : undefined;
	const rows: SlashItem[] = plugin.music.playlists(folder)
		.filter(l => !query || l.name.toLowerCase().includes(query))
		.slice(0, 20)
		.map(l => ({ icon: 'list-music', title: l.name, detail: 'Link the playlist', run: (w) => w.write(linkTo(plugin, l.path, path ?? '')) }));
	rows.push({
		icon: 'plus', title: q.trim() ? `New playlist: ${q.trim()}` : 'New playlist', detail: 'Make it, link it here and pick its tracks',
		run: (w) => void newPlaylist(plugin, [], q.trim() || undefined).then((made) => { if (made) w.write(linkTo(plugin, made, path ?? '')); }),
	});
	return rows;
}

/** The note's system's conditions (and the GM's own), as a callout with the rules text. */
function conditionItems(plugin: EmberVaultPlugin, q: string, path?: string): SlashItem[] {
	const query = q.trim().toLowerCase();
	const list = [...plugin.system(path).conditions(plugin.edition(path)), ...plugin.settings.customConditions];
	return list
		.filter(c => !c.auto && (!query || c.name.toLowerCase().includes(query)))
		.map(c => ({
			icon: 'activity',
			title: c.name,
			detail: c.description,
			run: (w: SlashWriter) => w.write(`> [!nimble-condition] ${c.name}${c.hasValue ? ' X' : ''}\n> ${c.description.replace(/\n/g, '\n> ')}`, { block: true }),
		}));
}

/**
 * /roll: a plain roll, and what the game adds to it (Nimble's attack roll, 5e's
 * advantage). `expr` is the game's reading of what was typed ("+5" is 1d20+5 in 5e).
 */
export function rollItems(plugin: EmberVaultPlugin, arg: string, o: { expr?: string; hint?: string; more?: (expr: string, dice: DiceExpression) => SlashItem[] } = {}): SlashItem[] {
	const expr = o.expr ?? (arg.trim().replace(/\s+/g, '') || '1d20');
	const dice = parseDice(expr);
	if (!dice) return [{ icon: 'dices', title: `Can't roll "${arg.trim()}"`, detail: o.hint ?? 'Try 2d6+3, d20, 4d4-1' }];
	return [plainRoll(plugin, expr), ...(o.more?.(expr, dice) ?? [])];
}

export function plainRoll(plugin: EmberVaultPlugin, expr: string, label = `Roll ${expr}`, title = `Roll ${expr}`): SlashItem {
	return {
		icon: 'dices', title, detail: '',
		run: (w) => {
			const r = plugin.rollDice(expr, label, 'effect');
			w.write(r ? `🎲 ${r.expression} → **${r.total}** (${r.detail})` : '');
		},
	};
}

function boxItems(q: string): SlashItem[] {
	const query = q.trim().toLowerCase();
	return Object.entries(BOX_PRESETS)
		.filter(([id, p]) => !query || id.includes(query) || p.label.toLowerCase().includes(query) || p.aliases?.some(a => a.includes(query)))
		.map(([id, p]) => ({
			icon: p.icon,
			title: p.label,
			detail: p.desc,
			badge: { text: '', color: boxColor(p.color) },
			run: (w: SlashWriter) => w.write(newBox(id), { block: true, inside: true }),
		}));
}

/** NPCs in the note's campaign (or anywhere), plus "create one". */
function npcItems(plugin: EmberVaultPlugin, q: string, here?: string): SlashItem[] {
	const query = q.trim().toLowerCase();
	const store = plugin.campaigns;
	const camp = here ? store.of(here) : store.active;
	const pool = store.npcs.filter(n => !camp || n.campaign === camp.folder || !n.campaign);
	const hits = pool
		.filter(n => !query || n.name.toLowerCase().includes(query) || n.aliases.some(a => a.toLowerCase().includes(query)))
		.sort((a, b) => a.name.localeCompare(b.name))
		.slice(0, 30);
	const items: SlashItem[] = hits.map(n => ({
		icon: 'user-round',
		title: n.name,
		detail: [n.role, n.aliases.length ? `aka ${n.aliases.join(', ')}` : ''].filter(Boolean).join(' · ') || 'NPC',
		run: (w: SlashWriter) => w.write(`[[${n.name}]]`),
	}));
	const name = q.trim();
	if (name && camp && !hits.some(n => n.name.toLowerCase() === query)) {
		items.push({
			icon: 'user-plus',
			title: `New NPC "${name}"`,
			detail: `Creates ${homeFolderFor(camp, 'npc', camp.folder).replace(/^.*\//, '')}/${safeName(name)} in ${camp.name} and links it`,
			run: (w: SlashWriter) => {
				w.write(`[[${safeName(name)}]]`);
				void store.createInSection(camp, 'npc', name).then(() => new Notice(`Created NPC ${name}`));
			},
		});
	}
	items.push({ icon: 'id-card', title: 'NPC card', detail: '', run: (w: SlashWriter) => w.write(newBox('npc'), { block: true, inside: true }) });
	return items;
}

/** Quests in this note's campaign (or the active one), open ones first, as links. */
function questItems(plugin: EmberVaultPlugin, q: string, here = ''): SlashItem[] {
	const query = q.trim().toLowerCase();
	const store = plugin.campaigns;
	const app = plugin.app;
	const camp = (here && store.of(here)) || store.active;
	const pool: { n: NoteRef; c: Campaign }[] = camp ? questsIn(camp).map(n => ({ n, c: camp })) : store.campaigns.flatMap(c => questsIn(c).map(n => ({ n, c })));
	const name = (p: string) => p.replace(/^.*\//, '').replace(/\.md$/i, '');
	const plain = (v: unknown) => fmText(v).replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').trim();
	const hits = pool.filter(({ n }) => !query || n.title.toLowerCase().includes(query) || name(n.path).toLowerCase().includes(query)).slice(0, 30);
	if (!hits.length) {
		return [{ icon: 'flag', title: query ? `No quest matches "${q.trim()}"` : 'No quests yet', detail: 'Make one with the + on the Quests folder in the Campaign panel' }];
	}
	return hits.map(({ n, c }) => {
		const file = app.vault.getFileByPath(n.path);
		const fm = (file && app.metadataCache.getFileCache(file)?.frontmatter) ?? {};
		const state = questState(n.status);
		const giver = plain(fm.giver);
		const link = file ? app.metadataCache.fileToLinktext(file, here) : name(n.path);
		return {
			icon: state === 'done' ? 'circle-check' : state === 'failed' ? 'circle-x' : 'flag',
			title: n.title,
			detail: [n.status, plain(fm.type), giver && `from ${giver}`, camp ? '' : c.name].filter(Boolean).join(' · ') || 'Quest',
			run: (w: SlashWriter) => w.write(n.title !== name(n.path) ? `[[${link}|${n.title}]]` : `[[${link}]]`),
		};
	});
}

function imageItems(plugin: EmberVaultPlugin, q: string): SlashItem[] {
	const query = q.trim().toLowerCase();
	const images = plugin.app.vault.getFiles().filter((f: TFile) => /^(png|jpe?g|webp|gif|avif|svg)$/i.test(f.extension) && (!query || f.path.toLowerCase().includes(query)));
	const items: SlashItem[] = images.slice(0, 30).map(f => ({
		icon: 'map',
		title: f.name,
		detail: f.parent?.path && f.parent.path !== '/' ? f.parent.path : 'Vault root',
		run: (w: SlashWriter) => w.write(`\`\`\`nimble-map\nimage: [[${f.name}]]\npins:\n\`\`\``, { block: true }),
	}));
	if (!items.length) items.push({ icon: 'map', title: 'Map block', detail: 'No image found', run: (w) => w.write('```nimble-map\nimage: [[map.png]]\npins:\n```', { block: true }) });
	return items;
}
