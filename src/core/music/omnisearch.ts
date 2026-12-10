// The campaign's sound in Omnisearch: playlists, tracks, loops and effects.
// Enter plays one; Cmd/Ctrl+Enter plays it and keeps Omnisearch open.

import type EmberVaultPlugin from '../../../main';
import type { OmnisearchRow } from '../omnisearch-source';

/** After the game's things, people, places, rules and the compendium; before commands. */
const ORDER = 4.5;

export function musicRows(plugin: EmberVaultPlugin): OmnisearchRow[] {
	const p = plugin.music;
	if (!p.musicRoot()) return [];
	const lib = p.library();
	const rows: OmnisearchRow[] = [];
	for (const l of p.playlists()) {
		const play = () => void p.playPlaylist(l.path);
		rows.push({ look: { kind: 'music', icon: 'list-music', title: l.name, meta: 'Play the playlist', tag: 'Playlist' }, names: [l.name], order: ORDER, open: play, alt: play });
	}
	for (const t of lib.music) {
		const play = () => { p.playOn('music', t, { toggle: false }); };
		rows.push({ look: { kind: 'music', icon: 'music', title: t.name, meta: t.group || plugin.settings.music.folder, tag: 'Music' }, names: [t.name], others: [t.group], order: ORDER, open: play, alt: play });
	}
	for (const t of lib.ambience) {
		const play = () => p.playAmbience(t, { toggle: false });
		rows.push({ look: { kind: 'music', icon: 'waves', title: t.name, meta: 'Loops under the music', tag: 'Ambience' }, names: [t.name], order: ORDER, open: play, alt: play });
	}
	for (const t of lib.effects) {
		const play = () => p.fire(t);
		rows.push({ look: { kind: 'music', icon: 'zap', title: t.name, meta: 'Plays once', tag: 'Effect' }, names: [t.name], order: ORDER, open: play, alt: play });
	}
	return rows;
}
