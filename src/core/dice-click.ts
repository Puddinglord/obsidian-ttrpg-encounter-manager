// Clickable dice, in every game: a dice expression in a stat block, a card, a
// homebrew block or the tracker becomes a button that rolls it. One way to wire
// one (click, Enter or Space, focusable, labelled), and one place that honours
// the "Clickable dice" setting and rolls through the plugin (3D dice, the log).

import type EmberVaultPlugin from '../../main';
import type { DiceKind } from './dice-attack';
import type { RollLogEntry } from './types';

/** Roll an expression, labelled with what it's for, the game's way for `kind` ('attack' follows the game's attack rules). */
export type DiceRoller = (expression: string, label: string, kind?: DiceKind) => void;

/** Wire a dice span (`appendRichText`'s `onDice`), with what it's for and how it rolls. */
export type DiceHandler = (el: HTMLElement, expression: string, label: string, kind: DiceKind) => void;

/** Make `el` a button that runs `roll`: a click, or Enter or Space with it focused. */
export function wireDice(el: HTMLElement, expression: string, roll: () => void): void {
	el.addClass('is-clickable');
	el.setAttr('role', 'button');
	el.setAttr('tabindex', '0');
	el.setAttr('aria-label', `Roll ${expression}`);
	const go = (e: Event) => { e.preventDefault(); e.stopPropagation(); roll(); };
	el.addEventListener('click', go);
	el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
}

type Roller = Pick<EmberVaultPlugin, 'settings' | 'rollDice'>;

/** Rolls through the plugin; undefined when "Clickable dice" is off, so dice stay plain text. */
export function diceRoller(plugin: Roller): DiceRoller | undefined {
	if (!plugin.settings.clickableDice) return undefined;
	return (expression, label, kind = 'effect') => { plugin.rollDice(expression, label, kind); };
}

/** `diceRoller` as a span wirer; `after` runs with each roll, `landed` once its dice have landed. Undefined when the setting is off. */
export function diceHandler(plugin: Roller, after?: () => void, landed?: (entry: RollLogEntry, el: HTMLElement) => void): DiceHandler | undefined {
	if (!plugin.settings.clickableDice) return undefined;
	return (el, expression, label, kind) => wireDice(el, expression, () => {
		plugin.rollDice(expression, label, kind, undefined, landed ? (entry) => landed(entry, el) : undefined);
		after?.();
	});
}

/** What a roll is called in the roll log and its notice, in every game: "Thorga: STR save", "Goblin: Spear". */
export function rollLabel(who: string, what: string): string {
	return what ? `${who}: ${what}` : who;
}
