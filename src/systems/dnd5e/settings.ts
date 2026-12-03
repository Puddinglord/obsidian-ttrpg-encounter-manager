// 5e's part of the plugin's settings: its fields (added to core's
// EmberVaultSettings, so plugin.settings has them), their defaults, and how
// an older or damaged save is read, the same way as Nimble's (nimble/settings.ts).
// Pure: no Obsidian imports. The settings page's rows are in settings-ui.ts.
//
// Up to 2.3, 5e kept these under `systemData.dnd5e` ({ fight, options }). A save
// from then is read into the fields below once; `systemData.dnd5e` is left as it
// was, so going back to an older release still finds the fight and options it had.

import type { EmberVaultSettings, SettingsPart } from '../../core/settings';
import { type Fight5e, normalizeFight, type StartRolls } from './combat';

declare module '../../core/settings' {
	interface EmberVaultSettings {
		/** The current 5e fight (the active campaign's; others are in `campaigns[folder].games.dnd5e`). Change it through dnd5e().fights. */
		dnd5eFight: Fight5e | null;
		/** Start combat rolls initiative for monsters that have none. */
		dnd5eRollMonsters: boolean;
		/** Start combat rolls initiative for heroes that have none (off: players say what they rolled). */
		dnd5eRollHeroes: boolean;
	}
}

export const DND5E_DEFAULTS = {
	dnd5eFight: null as Fight5e | null,
	dnd5eRollMonsters: true,
	dnd5eRollHeroes: true,
};

/** The settings version that moved 5e out of `systemData.dnd5e` (core/settings.ts CORE_DEFAULTS.settingsVersion). */
const FIELDS_VERSION = 3;

const record = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : undefined);

export const DND5E_SETTINGS: SettingsPart = {
	defaults: DND5E_DEFAULTS,
	migrate(saved, s) {
		// Saved before these fields existed (or by an older release since, which keeps systemData.dnd5e up to date and
		// writes its own settings version): systemData.dnd5e holds the latest. Anything missing there meant no fight
		// and the default, as the older release read it.
		const version = typeof saved.settingsVersion === 'number' ? saved.settingsVersion : 0;
		let from = { fight: saved.dnd5eFight, rollMonsters: saved.dnd5eRollMonsters, rollHeroes: saved.dnd5eRollHeroes };
		if (version < FIELDS_VERSION) {
			const old = record(record(saved.systemData)?.dnd5e) ?? {};
			const options = record(old.options) ?? {};
			from = { fight: old.fight, rollMonsters: options.rollMonsters, rollHeroes: options.rollHeroes };
		}
		const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
		s.dnd5eFight = normalizeFight(from.fight);
		s.dnd5eRollMonsters = flag(from.rollMonsters, DND5E_DEFAULTS.dnd5eRollMonsters);
		s.dnd5eRollHeroes = flag(from.rollHeroes, DND5E_DEFAULTS.dnd5eRollHeroes);
	},
};

/** What Start combat rolls for, from the settings. */
export function startRolls5e(plugin: { settings: EmberVaultSettings }): StartRolls {
	return { monsters: plugin.settings.dnd5eRollMonsters, heroes: plugin.settings.dnd5eRollHeroes };
}
