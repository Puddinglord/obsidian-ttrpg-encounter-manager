// Music, wired in at load: the player (plugin.music), the panel in the right
// sidebar, its ribbon button and hotkeys, the status bar item, and the library
// kept current as files come and go. Cards, playlists and encounters register
// their own parts (card.ts, playlist-card.ts, encounter-sound.ts).

import { debounce, Platform, setIcon, TAbstractFile, TFile, TFolder, WorkspaceLeaf } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { isAudioPath } from './library';
import { MusicPlayer } from './player';
import { MUSIC_VIEW_TYPE, MusicView } from './view';
import { evIcon } from '../icons';
import { newPlaylist } from './actions';
import { registerPlaylistNotes } from './playlist-card';
import { registerMusicCards } from './card';
import { followRenamedSound, registerSoundRefs } from './sound-refs';

export function registerMusic(plugin: EmberVaultPlugin): MusicPlayer {
	const player = new MusicPlayer(plugin);
	plugin.register(() => player.destroy());

	plugin.registerView(MUSIC_VIEW_TYPE, (leaf) => new MusicView(leaf, plugin));
	registerPlaylistNotes(plugin);
	registerMusicCards(plugin);
	// `sound:Door creak` and the rest, inline in any text.
	registerSoundRefs(plugin);
	plugin.addRibbonIcon('music', 'Music', () => void plugin.openMusic());

	// The library follows the vault: audio files and playlist notes coming, going and moving.
	const touched = (f: TAbstractFile) => {
		if (f instanceof TFolder || isAudioPath(f.path) || (f instanceof TFile && f.extension === 'md')) {
			player.invalidate(f instanceof TFile && f.extension === 'md' ? f.path : undefined);
			libraryChanged();
		}
	};
	const libraryChanged = debounce(() => player.trigger('library'), 200, true);
	plugin.app.workspace.onLayoutReady(() => {
		plugin.registerEvent(plugin.app.vault.on('create', touched));
		plugin.registerEvent(plugin.app.vault.on('delete', touched));
		plugin.registerEvent(plugin.app.vault.on('rename', (f, old) => { player.invalidate(old); touched(f); void followRenamedSound(plugin, f, old); }));
		plugin.registerEvent(plugin.app.vault.on('modify', (f) => { if (f instanceof TFile && f.extension === 'md') player.invalidate(f.path); }));
		plugin.registerEvent(plugin.app.metadataCache.on('changed', (f) => { if (player.isPlaylist(f)) { player.invalidate(f.path); libraryChanged(); } }));
		void player.restoreLast();
	});
	// Another campaign: another library (the sound keeps playing).
	plugin.registerEvent(plugin.campaigns.on('changed', () => { player.invalidate(); player.trigger('library'); }));

	// Hotkeys (none set by default).
	plugin.addCommand({ id: 'music-play-pause', name: 'Play or pause music', icon: 'play', callback: () => void player.toggle() });
	plugin.addCommand({ id: 'music-next', name: 'Next track', icon: 'skip-forward', callback: () => void player.next() });
	plugin.addCommand({ id: 'music-previous', name: 'Previous track', icon: 'skip-back', callback: () => player.previous() });
	plugin.addCommand({ id: 'music-stop-all', name: 'Stop all sound', icon: 'square', callback: () => player.stopAll() });
	plugin.addCommand({ id: 'music-open', name: 'Open music', icon: 'music', callback: () => void plugin.openMusic() });
	plugin.addCommand({ id: 'music-new-playlist', name: 'New playlist…', icon: 'list-plus', callback: () => void newPlaylist(plugin) });

	// The status bar (desktop): the music and the ambience; a click pauses or plays.
	if (!Platform.isMobile) {
		const bar = plugin.addStatusBarItem();
		bar.addClass('ev-mu-status', 'mod-clickable');
		bar.setAttr('aria-label', 'Music: click to pause or play');
		bar.addEventListener('click', () => void player.toggle());
		const draw = () => {
			const now = player.nowPlaying();
			const amb = player.ambienceTrack();
			bar.toggle(!!now || !!amb);
			bar.empty();
			if (!now && !amb) return;
			const i = bar.createSpan({ cls: 'ev-mu-status-i' });
			setIcon(i, evIcon(player.isPlaying() || player.ambiencePlaying() ? 'music-notes' : 'pause-fill'));
			if (now) bar.createSpan({ text: now.track.name });
			if (now && amb) bar.createSpan({ cls: 'ev-mu-sep', text: '·' });
			if (amb) { setIcon(bar.createSpan({ cls: 'ev-mu-status-i' }), evIcon('wave-sine')); bar.createSpan({ text: amb.name }); }
		};
		plugin.registerEvent(player.on('changed', draw));
		draw();
	}

	// Sound stays paused at its place while Obsidian is in the background on a phone.
	if (Platform.isMobile) {
		plugin.registerDomEvent(activeDocument, 'visibilitychange', () => {
			if (activeDocument.visibilityState !== 'hidden') return;
			if (player.isPlaying()) player.mixer.pause('music');
			if (player.ambiencePlaying()) player.mixer.pause('ambience');
			player.stopEffects();
		});
	}
	return player;
}

/** Show the Music panel in the right sidebar, opening it if needed. */
export async function openMusicView(plugin: EmberVaultPlugin): Promise<MusicView | null> {
	const ws = plugin.app.workspace;
	let leaf: WorkspaceLeaf | null = ws.getLeavesOfType(MUSIC_VIEW_TYPE)[0] ?? null;
	if (!leaf) {
		leaf = ws.getRightLeaf(false);
		if (!leaf) return null;
		await leaf.setViewState({ type: MUSIC_VIEW_TYPE, active: true });
	}
	await ws.revealLeaf(leaf);
	return leaf.view instanceof MusicView ? leaf.view : null;
}
