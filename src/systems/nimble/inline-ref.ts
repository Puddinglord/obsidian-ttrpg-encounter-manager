// `nimble:Monster Name` inline references and their hover previews. Used by
// both Reading view (post processor) and Live Preview (editor widget).

import { setIcon } from 'obsidian';
import { openRecord } from './record-modal';
import type EmberVaultPlugin from '../../../main';
import { MonsterIndexEntry } from './types';
import { CompendiumHit, KIND_LABEL } from './compendium';
import { CardTarget, CompendiumCardModal, compendiumIcon, CONDITION_ICON, isHit, pluginCardOptions, renderCard } from './compendium-card';
import { bundledCompendium } from './compendium-data';
import { parseCompendiumRef, resolveCompendiumRef } from './compendium-ref';
import { formatLevel, monsterRole } from './rules';
import type { HoverContent } from '../../core/hover-preview';
import { monsterCard, npcRefPill, refPill, refreshRefPills, unknownMonster, wireRef, type InlineRefProvider } from '../../core/inline-refs';
import { parseRef, resolveRef } from '../../core/inline-ref-def';
import { nimble } from './runtime';
import { evIcon } from '../../core/icons';

export const INLINE_PREFIX = 'nimble:';

/** Where a Nimble pill keeps its reference (`data-nimble-ref`), for refreshInlineRefs. */
const REF_KEY = 'nimbleRef';

export function parseInlineRef(text: string): string | null {
	return text.startsWith(INLINE_PREFIX) ? parseRef(text, INLINE_PREFIX) : null;
}

/** What the text after `nimble:` points at. */
export type InlineTarget =
	| { kind: 'monster'; entry: MonsterIndexEntry }
	| { kind: 'compendium'; target: CardTarget };

/**
 * `spell:Name`, `feature:Name@Class`, `condition:Name`… name a compendium entry
 * of that kind. A bare name is a monster first (vault or bestiary), then any
 * compendium entry, then a condition (core's order, core/inline-ref-def.ts).
 */
export function resolveInlineRef(plugin: EmberVaultPlugin, text: string, sourcePath: string): InlineTarget | undefined {
	const ref = parseCompendiumRef(text);
	if (!ref) return undefined;
	const condition = (name: string): CardTarget | undefined => {
		const c = nimble().condition(name);
		return c ? { name: c.name, description: c.description } : undefined;
	};
	const found = resolveRef<MonsterIndexEntry, CardTarget>({
		kinded: !!ref.kind,
		monster: () => nimble().index.get(text, sourcePath || undefined),
		hit: () => (ref.kind === 'condition' ? condition(ref.name)
			: resolveCompendiumRef(bundledCompendium(sourcePath || undefined), ref) ?? (ref.kind ? undefined : condition(ref.name))),
		ready: nimble().index.ready,
	});
	if (!found) return undefined;
	return 'monster' in found ? { kind: 'monster', entry: found.monster } : { kind: 'compendium', target: found.hit };
}

/** Open a compendium entry or condition in its card modal. */
export function openCompendiumCard(plugin: EmberVaultPlugin, target: CardTarget): void {
	plugin.hover.hide();
	new CompendiumCardModal(plugin.app, plugin, target).open();
}

export function createInlineRef(plugin: EmberVaultPlugin, monsterName: string, sourcePath: string): HTMLElement {
	const found = resolveInlineRef(plugin, monsterName, sourcePath);
	if (found?.kind === 'compendium') return createCompendiumRef(plugin, monsterName, sourcePath, found.target);
	const ref = parseCompendiumRef(monsterName);
	if (ref?.kind) return unresolvedRef(monsterName, sourcePath, ref.name, ref.kind === 'condition' ? 'condition' : KIND_LABEL[ref.kind].toLowerCase());
	return createMonsterRef(plugin, monsterName, sourcePath, found?.entry);
}

/** A reference that names nothing: the name, dashed, with a "?". */
function unresolvedRef(text: string, sourcePath: string, shown: string, what: string): HTMLElement {
	return refPill({ system: 'nimble', name: shown, unknown: { title: 'Not found', label: `Unknown ${what}` }, ref: { key: REF_KEY, text, sourcePath } }).el;
}

/** A spell, item, feature, class… or condition: [icon | name], a card on hover, the card modal on click. */
function createCompendiumRef(plugin: EmberVaultPlugin, text: string, sourcePath: string, target: CardTarget): HTMLElement {
	const hit: CompendiumHit | undefined = isHit(target) ? target : undefined;
	const kind = hit ? hit.kind : 'condition';
	const label = hit ? KIND_LABEL[hit.kind] : 'Condition';
	const owner = hit?.kind === 'feature' ? hit.subclass ?? hit.className : hit?.kind === 'subclass' ? hit.className : undefined;
	const { el, name } = refPill({
		system: 'nimble',
		cls: `is-compendium kind-${kind}`,
		icon: { name: hit ? compendiumIcon(hit) : CONDITION_ICON, label },
		name: target.name,
		nameAttr: { 'aria-label': `${label}: ${target.name}`, title: owner ? `${label} · ${owner}` : label },
		ref: { key: REF_KEY, text, sourcePath },
	});
	wireRef(plugin, name, { look: () => openCompendiumCard(plugin, target), hover: () => hitHover(plugin, target) });
	return el;
}

function createMonsterRef(plugin: EmberVaultPlugin, monsterName: string, sourcePath: string, entry: MonsterIndexEntry | undefined): HTMLElement {
	const ref = { key: REF_KEY, text: monsterName, sourcePath };
	if (!entry) return refPill({ system: 'nimble', name: monsterName, unknown: unknownMonster(nimble().index.ready), ref }).el;

	// Player view: a name and a lore card, no level, no "add to encounter".
	const lore = plugin.hideStats(entry.filePath, sourcePath || undefined);
	const role = monsterRole(entry.monster);
	const lvl = formatLevel(entry.monster.level);
	const { el: container, name } = refPill({
		system: 'nimble',
		cls: `${entry.bundled ? 'is-bundled ' : ''}${lore ? 'is-lore' : `role-${role}`}`,
		badge: !lore && (lvl || role === 'minion')
			? { text: lvl || 'min', title: role === 'legendary' ? `Level ${lvl} ${entry.monster.roleLabel || 'Legendary'}` : role === 'minion' ? 'Minion' : `Level ${lvl}` }
			: undefined,
		name: entry.name,
		ref,
	});
	wireRef(plugin, name, {
		look: () => openRecord(plugin, { kind: 'monster', entry, sourcePath }),
		page: () => nimble().openMonster(entry, sourcePath, true),
		hover: (a) => monsterHover(plugin, entry, a),
	});
	if (lore) return container;

	const add = container.createEl('button', {
		cls: 'nimble-inline-add-btn',
		attr: { 'aria-label': `Add ${entry.name}`, title: 'Add to encounter' },
	});
	setIcon(add, evIcon('plus'));
	add.addEventListener('mousedown', (e) => e.preventDefault()); // keep editor cursor where it is
	add.addEventListener('click', (e) => {
		e.preventDefault();
		e.stopPropagation();
		void nimble().addToEncounter(entry.monster, entry.filePath, e.shiftKey ? 2 : 1);
	});

	return container;
}

/**
 * An NPC in a fight (an encounter block's line): core's NPC pill with Nimble's level and
 * quick look. `entry` is the NPC as a monster, its `filePath` the NPC's note.
 */
export function createNpcRef(plugin: EmberVaultPlugin, entry: MonsterIndexEntry, sourcePath: string, subtitle?: string): HTMLElement {
	const lvl = formatLevel(entry.monster.level);
	return npcRefPill(plugin, {
		pill: { system: 'nimble', cls: `is-npc role-${monsterRole(entry.monster)}`, badge: lvl ? { text: lvl, title: `Level ${lvl}` } : undefined, name: entry.name },
		filePath: entry.filePath,
		look: (file) => openRecord(plugin, { kind: 'note', file, sourcePath, subtitle }),
		hover: (a) => monsterHover(plugin, entry, a),
	});
}

/** Re-render every inline reference on screen, e.g. after the index changes. */
export function refreshInlineRefs(plugin: EmberVaultPlugin, root?: ParentNode): void {
	refreshRefPills(plugin, root, REF_KEY, (ref, sourcePath) => createInlineRef(plugin, ref, sourcePath));
}

// ----------------------------------------------------------------------------
// What Nimble shows in the preview card (core/hover-preview.ts owns the card).

/** A monster's stat block (or lore card for players), for the preview card. */
export function monsterHover(plugin: EmberVaultPlugin, entry: MonsterIndexEntry, anchor?: HTMLElement): HoverContent {
	const viewPath = anchor?.closest<HTMLElement>('[data-source-path]')?.dataset.sourcePath || undefined;
	return monsterCard({
		name: entry.name,
		page: () => nimble().openMonster(entry, viewPath ?? ''),
		render: (body) => nimble().renderStatblock(body, entry.monster, entry.filePath, 'hover', undefined, {
			actions: nimble().monsterActions(entry, { viewPath }),
			lore: plugin.hideStats(entry.filePath, viewPath),
		}),
	});
}

/** A compendium entry (spell, item, feature, class page…) or a condition, as its card. Dice roll, conditions open, links go to the card modal. */
export function hitHover(plugin: EmberVaultPlugin, target: CardTarget): HoverContent {
	const label = isHit(target) ? KIND_LABEL[target.kind] : 'Condition';
	return {
		name: target.name,
		label: `${target.name} (${label.toLowerCase()})`,
		cls: 'is-compendium',
		open: () => new CompendiumCardModal(plugin.app, plugin, target).open(),
		render: (body) => renderCard(body, target, pluginCardOptions(plugin, target.name, (hit) => openCompendiumCard(plugin, hit))),
	};
}

/** Preview a monster after a short hover. `entry` may be a function so callers can resolve late. */
export function attachMonsterHover(plugin: EmberVaultPlugin, anchor: HTMLElement, entry: MonsterIndexEntry | (() => MonsterIndexEntry | undefined)): void {
	plugin.hover.attach(anchor, (a) => {
		const e = typeof entry === 'function' ? entry() : entry;
		return e ? monsterHover(plugin, e, a) : undefined;
	});
}

/** The same for a compendium entry or a condition. */
export function attachHitHover(plugin: EmberVaultPlugin, anchor: HTMLElement, target: CardTarget | (() => CardTarget | undefined)): void {
	plugin.hover.attach(anchor, () => {
		const t = typeof target === 'function' ? target() : target;
		return t ? hitHover(plugin, t) : undefined;
	});
}

/** `nimble:Name` references, for core's inline-ref finder (Reading view and Live Preview). */
export function nimbleRefProvider(plugin: EmberVaultPlugin): InlineRefProvider {
	return {
		id: 'nimble',
		prefix: INLINE_PREFIX,
		parse: parseInlineRef,
		create: (ref, sourcePath) => createInlineRef(plugin, ref, sourcePath),
		resolves: (ref, sourcePath) => !!resolveInlineRef(plugin, ref, sourcePath),
		refresh: (root) => refreshInlineRefs(plugin, root),
	};
}
