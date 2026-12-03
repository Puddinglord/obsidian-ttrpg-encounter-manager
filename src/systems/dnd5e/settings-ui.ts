// 5e's sections on the settings page (the contract's `settingsSections`), also shown
// from the tracker's Encounter settings… Its fields are in settings.ts.

import type EmberVaultPlugin from '../../../main';
import { SettingsSection, settingToggle } from '../../core/settings-ui';

export function settingsSections5e(plugin: EmberVaultPlugin): SettingsSection[] {
	const s = plugin.settings;
	return [{ heading: '5e encounters', topic: 'encounter', rows: [
		{
			name: 'Roll monsters\' initiative when combat starts',
			desc: 'Monsters with no initiative get one when you press Start combat.',
			render: settingToggle(plugin, () => s.dnd5eRollMonsters, v => { s.dnd5eRollMonsters = v; }),
		},
		{
			name: 'Roll heroes\' initiative when combat starts',
			desc: 'Off: type in what your players roll. Heroes with no initiative go last until you do.',
			render: settingToggle(plugin, () => s.dnd5eRollHeroes, v => { s.dnd5eRollHeroes = v; }),
		},
	] }];
}
