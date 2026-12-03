// The current 5e fight, saved in the plugin's data (settings.dnd5eFight, see settings.ts).
// Views never change the fight directly: they call change(), which saves and
// fires 'changed' so every open tracker redraws.

import { Events } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import type { EffectHandlers } from '../../core/tracker/effect-prompts';
import { effectDamage, Fight5e, find, logFight, newFight, normalizeFight, removeCondition, saveBonus5e, TurnStep5e } from './combat';
import { asEdition, type Dnd5eEdition } from './editions';

/**
 * How the prompts reach fight `fightId`: damage by 5e's HP rules and the stat block's resistances, a monster's
 * saves, the log. A fight replaced while the dialog was open is left alone.
 */
export function effectHandlers5e(store: FightStore, fightId: string): EffectHandlers {
	const change = <T>(fn: (f: Fight5e) => T): T | undefined => store.fight.id === fightId ? store.change(fn) : undefined;
	return {
		system: 'dnd5e',
		words: { save: 'save' },
		label: (id) => find(store.fight, id)?.label ?? '?',
		damage: (id, amount, type) => change(f => effectDamage(f, id, amount, type)),
		saveBonus: (id, ability) => saveBonus5e(store.fight, id, ability),
		endCondition: (id, name) => { change(f => removeCondition(f, id, name)); },
		log: (text) => { change(f => logFight(f, text)); },
	};
}

export class FightStore extends Events {
	private cached: Fight5e | null = null;
	/** The saved object the cache was read from: when settings are re-read from disk (sync), it changes. */
	private source: unknown = undefined;

	constructor(private plugin: EmberVaultPlugin) {
		super();
	}

	private get saved(): Fight5e | null {
		return this.plugin.settings.dnd5eFight;
	}

	private set saved(fight: Fight5e | null) {
		this.plugin.settings.dnd5eFight = fight;
	}

	get fight(): Fight5e {
		const saved = this.saved;
		// Re-read when the saved fight was replaced or removed under us (settings reloaded after a sync).
		if (!this.cached || (saved !== this.source && saved !== this.cached)) {
			// No fight yet: an empty one in the rules the active campaign plays by.
			this.cached = normalizeFight(saved) ?? newFight('Encounter', asEdition(this.plugin.edition(this.plugin.campaigns?.active?.home.path)));
			this.source = saved;
		}
		return this.cached;
	}

	/** Change the fight, save it, and redraw every tracker. */
	change<T>(fn: (f: Fight5e) => T): T {
		const result = fn(this.fight);
		this.saved = this.source = this.fight;
		void this.plugin.saveSettings();
		this.trigger('changed');
		this.plugin.events.trigger('combat-changed');
		return result;
	}

	/**
	 * A turn changes (Start, Next, a creature made active): change the fight, then hand what its conditions ask
	 * (damage, saves, reminders) to whoever listens ('effects': the fight's id and the prompts; effectHandlers5e).
	 */
	turn(step: (f: Fight5e) => TurnStep5e): TurnStep5e {
		const r = this.change(step);
		if (r.prompts.length) this.trigger('effects', this.fight.id, r.prompts);
		return r;
	}

	/** The saved fight, for putting away with its campaign (core/campaigns.ts). */
	take(): unknown {
		return this.saved ?? undefined;
	}

	/** Swap in another campaign's saved fight (undefined: a fresh one), and redraw. */
	put(saved: unknown): void {
		this.saved = normalizeFight(saved);
		this.cached = null;
		this.source = undefined;
		this.trigger('changed');
		this.plugin.events.trigger('combat-changed');
	}

	/** A fresh fight (the old one is dropped). */
	reset(name: string, edition: Dnd5eEdition, sourcePath?: string): Fight5e {
		// Saved and cached together, so a fight re-read from disk can't come back in its place.
		const fight = { ...newFight(name, edition), sourcePath };
		this.cached = fight;
		this.saved = this.source = fight;
		return this.change(f => f);
	}

}
