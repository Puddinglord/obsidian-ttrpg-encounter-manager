// Nimble's "/" commands, added to core's (core/slash.ts) in Nimble campaigns:
//   /monster            → the compendium, set to adversaries; Enter writes `nimble:Goblin`
//   /spell, /item, /feature, /class, /compendium   → the same for the rest of the compendium
//   /monster gob        → `nimble:Goblin`, picked from the menu
//   /add 3 goblin       → three goblins straight into the tracker
//   /encounter 3 goblin, 2 wolf  → an encounter block, rated against the party
//   /statblock krogg    → the full stat block, editable in the note
//   /roll 2d6+3         → plain or Nimble attack roll

import { Notice } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { EncounterDef, parseEncounterArg } from '../../core/encounter-def';
import { addRows, battleNotesRows, encounterRows, monsterRow, rollItems as coreRollItems, SlashCommand, SlashItem, SlashWriter, TYPED_FILTER, writeAt } from '../../core/slash';
import { nimbleBattleEdit } from './battle-notes';
import type { Segment } from './compendium-entries';
import { compendiumEntries, entryReference } from './compendium-browser';
import { insertFromCompendium, InsertMode, openAddMonsterPicker } from './compendium-pickers';
import { search as searchCompendium } from './compendium-query';
import { ratingBadge } from '../../core/difficulty';
import { fightRating } from './fight-rating';
import { partyLevels } from '../../core/party-levels';
import { runEncounter } from './encounter-block';
import { EntityKind, openBuilder } from './entity-builder';
import { toStatblockSource } from './parser';
import { formatLevel, rateEncounter } from './rules';
import { describeMonster, searchMonsters } from './suggest';
import type { MonsterIndexEntry } from './types';
import { nimble } from './runtime';

/** Commands that open the compendium dialog when chosen without an argument. */
interface Picker { segment: Segment; segments?: Segment[]; mode?: InsertMode; title: string }

const LEGENDARY = `\`\`\`nimble
name: Legendary Monster
level: 3
role: legendary
size: Large
hp: 40/hero
saves: STR+
actionText: After each hero's turn, choose one:
attacks:
- **Rend.** Move 8. 2d6+5.
- **Roar.** (Reach 6, AoE) DC 12 WIL save or Frightened 1 round.
bloodied: Its damage dice become d8s.
lastStand: Regains 10 HP per hero and moves after every hero's turn.
\`\`\``;

const MINION = `\`\`\`nimble
name: Minion
role: minion
size: Small
attacks:
- **Stab.** 1d6 (follows minion rules).
\`\`\``;

const PICKERS: Record<string, Picker> = {
	monster: { segment: 'adversaries', segments: ['adversaries', 'companions'], title: 'Insert a monster' },
	statblock: { segment: 'adversaries', segments: ['adversaries', 'companions'], mode: 'statblock', title: 'Insert a stat block' },
	spell: { segment: 'spells', title: 'Insert a spell' },
	item: { segment: 'items', title: 'Insert an item' },
	feature: { segment: 'features', title: 'Insert a feature' },
	class: { segment: 'classes', title: 'Insert a class' },
	companion: { segment: 'companions', title: 'Insert a companion' },
	compendium: { segment: 'all', segments: ['all', 'adversaries', 'npcs', 'companions', 'spells', 'items', 'features', 'classes', 'origins', 'rules'], title: 'Insert a reference' },
};

export function nimbleSlashCommands(plugin: EmberVaultPlugin): SlashCommand[] {
	const p = plugin;
	/** The compendium dialog, ready to type in; the pick lands where the slash was. */
	const picker = (name: string) => (w: SlashWriter) => { w.clear(); insertFromCompendium(p, w.editor, w.start, PICKERS[name]); };
	const compendium = (name: string, icon: string, desc: string, aliases: string[], hint?: string): SlashCommand => ({
		name, aliases, icon, desc, hint, run: picker(name), items: (arg, q) => compendiumItems(p, arg, PICKERS[name], icon, q.path),
	});
	const build = (kind: EntityKind) => (w: SlashWriter) => {
		w.clear();
		const at = { ...w.start };
		openBuilder(p, { kind, sourcePath: w.path, insert: (block) => writeAt(w.editor, at, at, block, true) });
	};
	return [
		{ name: 'monster', aliases: ['m', 'adversary'], icon: 'skull', desc: 'Monster reference', hint: '/monster goblin', run: picker('monster'), items: (arg, q) => monsterItems(p, arg, 'ref', q.path) },
		compendium('spell', 'wand-2', 'Spell reference', ['sp'], '/spell school:fire'),
		compendium('item', 'backpack', 'Item reference', ['gear', 'weapon'], '/item stat:str'),
		compendium('feature', 'sparkles', 'Class feature or ability', ['ability', 'abilities', 'feat'], '/feature lay on hands'),
		compendium('class', 'graduation-cap', 'Class or subclass reference', ['subclass'], '/class oathsworn'),
		compendium('companion', 'paw-print', 'Companion reference', ['pet']),
		compendium('compendium', 'library', 'Reference anything in the compendium', ['ref', 'lookup', 'cmp'], '/compendium lay on hands'),
		{ name: 'fought', aliases: ['battle', 'fight-notes', 'encounter'], icon: 'swords', desc: 'Battle notes: who we fought', hint: '/fought 4 goblin, goblin shaman', side: 'player', items: (arg, q) => foughtItems(p, arg, q.path) },
		{ name: 'add', side: 'gm', aliases: ['fight'], icon: 'swords', desc: 'Add to the tracker', hint: '/add 3 goblin', run: (w) => { w.clear(); openAddMonsterPicker(p); }, items: (arg, q) => addItems(p, arg, q.path) },
		{ name: 'encounter', side: 'gm', aliases: ['enc'], icon: 'shield-alert', desc: 'Encounter block', hint: '/encounter 3 goblin, 2 wolf', items: (arg, q) => encounterItems(p, arg, q.path) },
		{ name: 'statblock', side: 'gm', aliases: ['sb', 'block'], icon: 'scroll-text', desc: 'Full stat block', hint: '/statblock krogg', run: picker('statblock'), items: (arg, q) => monsterItems(p, arg, 'statblock', q.path) },
		{ name: 'legendary', side: 'gm', aliases: ['boss', 'solo'], icon: 'crown', desc: 'Legendary monster template', run: (w) => w.write(LEGENDARY, { block: true }) },
		{ name: 'minion', side: 'gm', icon: 'users', desc: 'Minion template', run: (w) => w.write(MINION, { block: true }) },
		{ name: 'new-monster', side: 'gm', aliases: ['template', 'build-monster'], icon: 'skull', desc: 'Build a monster here, with the GM Guide\'s numbers', run: build('monster') },
		{ name: 'new-spell', aliases: ['build-spell', 'homebrew-spell'], icon: 'wand-2', desc: 'Build a homebrew spell here', run: build('spell') },
		{ name: 'new-item', aliases: ['build-item', 'homebrew-item'], icon: 'backpack', desc: 'Build a homebrew item here', run: build('item') },
		{
			name: 'summary', side: 'gm', icon: 'clipboard-list', desc: 'Write the current encounter\'s summary',
			run: (w) => {
				const enc = nimble().encounters.active;
				if (!enc || !enc.creatures.length) { new Notice('No encounter in the tracker'); w.clear(); return; }
				w.write(nimble().encounters.summary(enc.id));
			},
		},
		{ name: 'roll', aliases: ['r', 'dice'], icon: 'dices', desc: 'Roll and write the result', hint: '/roll 2d6+3', items: (arg) => rollItems(p, arg) },
	];
}

/** /roll: a plain roll, or a Nimble attack (a 1 on the primary die misses, its max explodes). */
function rollItems(plugin: EmberVaultPlugin, arg: string): SlashItem[] {
	return coreRollItems(plugin, arg, {
		more: (expr) => [{
			icon: 'swords', title: `Attack roll ${expr}`, detail: '',
			run: (w) => {
				const r = plugin.rollDice(expr, `Attack ${expr}`, 'attack');
				w.write(r ? `🎲 ${r.expression} → **${r.outcome === 'miss' ? 'MISS' : r.total}**${r.outcome === 'crit' ? ' (crit!)' : ''} (${r.detail})` : '');
			},
		}],
	});
}

/** The monsters the note can see, best match first (core/name-search.ts). */
const findMonsters = (q: string, path: string | undefined, limit = 30): MonsterIndexEntry[] => searchMonsters(nimble().index.all(path), q, limit);

/** A typed name: the monster of that name, else the best match. */
const findMonster = (name: string, path: string | undefined): MonsterIndexEntry | undefined => nimble().index.get(name, path) ?? findMonsters(name, path, 1)[0];

function monsterBadge(e: MonsterIndexEntry) {
	const lvl = formatLevel(e.monster.level);
	return { text: e.pack ?? (e.bundled ? (e.monster.source?.startsWith('GM') ? 'GMG' : 'M&M') : 'note'), cls: lvl ? '' : 'is-muted' };
}

/** /spell fire, /feature lay on hands: the compendium's search, inline; the last row opens the full dialog. */
function compendiumItems(plugin: EmberVaultPlugin, arg: string, picker: Picker, icon: string, path?: string): SlashItem[] {
	const lore = plugin.hideStats('', path);
	const res = searchCompendium(compendiumEntries(plugin, lore, path), arg, { segment: picker.segment, only: e => !!entryReference(e), lore, limit: 30 });
	const items: SlashItem[] = res.entries.map(e => ({
		icon: e.monster ? 'skull' : e.npc ? 'user-round' : icon,
		title: e.name,
		detail: e.detail,
		badge: e.badge ? { text: e.badge, cls: 'is-muted' } : undefined,
		run: (w: SlashWriter) => w.write(`${entryReference(e)} `),
	}));
	items.push(moreItem(plugin, arg, picker));
	return items;
}

function moreItem(plugin: EmberVaultPlugin, arg: string, picker: Picker): SlashItem {
	return {
		icon: 'library', title: 'Search the compendium…', detail: 'Filters, sorting and the full page of each entry',
		run: (w) => { w.clear(); insertFromCompendium(plugin, w.editor, w.start, { ...picker, query: arg }); },
	};
}

function monsterItems(plugin: EmberVaultPlugin, q: string, mode: 'ref' | 'statblock', path?: string): SlashItem[] {
	const lore = plugin.hideStats('', path);
	const picker = PICKERS[mode === 'ref' ? 'monster' : 'statblock'];
	// Typed filters ("type:goblin level:3") go through the compendium's search.
	const found = TYPED_FILTER.test(q)
		? searchCompendium(compendiumEntries(plugin, lore, path), q, { segment: 'adversaries', only: e => !!e.monster, lore, limit: 30 }).entries.map(x => x.monster!)
		: findMonsters(q, path);
	return [...found.map(e => monsterRow(mode, {
		title: e.name,
		detail: lore ? [e.monster.group, e.monster.type].filter(Boolean).join(' · ') : describeMonster(e),
		badge: lore ? undefined : monsterBadge(e),
		ref: `\`nimble:${e.name}\``,
		block: () => `\`\`\`nimble\n${toStatblockSource(e.monster)}\n\`\`\``,
	})), moreItem(plugin, q, picker)];
}

function addItems(plugin: EmberVaultPlugin, arg: string, path?: string): SlashItem[] {
	return addRows<MonsterIndexEntry>(arg, {
		search: (q, limit) => findMonsters(q, path, limit),
		name: e => e.name,
		detail: describeMonster,
		badge: (e, count) => ratingBadge(fightRating(plugin, [{ monster: e.monster, count }])!),
		add: (e, count) => { void nimble().addToEncounter(e.monster, e.filePath || undefined, count); },
	});
}

/** Player battle notes: the foes by name, matched to the monsters the note can see when they're there, kept as typed when not. */
function foughtItems(plugin: EmberVaultPlugin, arg: string, path?: string): SlashItem[] {
	const { monsters } = parseEncounterArg(arg, n => findMonster(n, path)?.name, true);
	const def: EncounterDef = { name: 'Battle', party: false, monsters, extra: ['outcome: won'] };
	return battleNotesRows(plugin, def, nimbleBattleEdit(path));
}

function encounterItems(plugin: EmberVaultPlugin, arg: string, path?: string): SlashItem[] {
	const { monsters, missing } = parseEncounterArg(arg, n => findMonster(n, path)?.name);
	const def: EncounterDef = { name: 'New encounter', party: plugin.settings.party.length > 0, monsters };
	const r = rateEncounter(monsters.map(x => ({ monster: findMonster(x.name, path)!.monster, count: x.count })), partyLevels(plugin));
	return encounterRows(plugin, def, {
		measure: `${r.value.toFixed(1)} of ${r.budget} budget`,
		badge: ratingBadge(r),
		missing,
		run: (d, at) => { void runEncounter(plugin, d, at); },
	});
}
