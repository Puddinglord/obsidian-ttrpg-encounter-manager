// The one player every surface drives (plugin.music): the panel, the mini
// player, music cards, encounter blocks, Omnisearch, hotkeys. It keeps what's
// playing on each channel and the music queue, reads the campaign's library and
// its playlists, and hands the sound to the mixer. Views listen to its 'changed'.

import { debounce, Events, Notice, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { buildLibrary, Channel, findTrack, isAudioPath, Library, linkTarget, looseTrack, Track } from './library';
import { current, currentIndex, jumpTo, makeQueue, next as nextIn, nextRepeat, previous, Queue, Repeat, setShuffle } from './queue';
import { PlaylistMode, playlistItems, playlistModeIn } from './playlist-def';
import type { MusicLine } from './music-def';
import { Mixer } from './mixer';

export const PLAYLIST_KIND = 'playlist';

/** A playlist note, read. */
export interface Playlist {
	path: string;
	name: string;
	mode: PlaylistMode;
	/** Its links in order, each with its track when the file is there. */
	items: { link: string; track?: Track }[];
}

/** What a link in a card, a property or an encounter names. */
export type Resolved =
	| { kind: 'playlist'; path: string; name: string }
	| { kind: 'track'; track: Track };

export interface NowPlaying {
	track: Track;
	/** The playlist it plays from; none when a track plays alone. */
	playlist?: { path: string; name: string };
}

/** What a channel was doing, so an encounter can put it back. */
export interface ChannelMemory {
	path?: string;
	playlist?: string;
	position?: number;
	playing?: boolean;
}

/** The fight's sound and what it replaced (saved with the settings, so it survives a reload). */
export interface FightSound {
	campaign?: string;
	music?: { playlist?: string; track?: string; name: string };
	ambience?: { track: string; name: string };
	replaced: { music?: ChannelMemory; ambience?: ChannelMemory };
}

export class MusicPlayer extends Events {
	readonly mixer: Mixer;
	private queue: Queue | null = null;
	private now: NowPlaying | null = null;
	private ambience: Track | null = null;
	private libCache = new Map<string, Library>();
	private playlistCache = new Map<string, { mtime: number; list: Playlist }>();
	private durations = new Map<string, number>();
	private probing = new Set<string>();
	private probeQueue: string[] = [];
	/** Effects that loop until tapped again. */
	private fight: FightSound | null = null;
	private saveSoon = debounce(() => this.remember(), 800, true);

	constructor(private plugin: EmberVaultPlugin) {
		super();
		this.mixer = new Mixer((path) => this.url(path), {
			ended: () => void this.next({ auto: true }),
			changed: () => this.changed(),
			failed: (path, why) => this.failed(path, why),
		});
		this.mixer.setVolumes(plugin.settings.music.volume);
		this.fight = (plugin.settings.music as { fight?: FightSound }).fight ?? null;
	}

	private get s() { return this.plugin.settings.music; }

	private url(path: string): string {
		const f = this.plugin.app.vault.getAbstractFileByPath(path);
		return f instanceof TFile ? this.plugin.app.vault.getResourcePath(f) : '';
	}

	private changed(): void {
		this.trigger('changed');
		this.saveSoon();
	}

	private failed(path: string, why: string): void {
		new Notice(`Couldn't play ${path.split('/').pop()}: ${why}`);
		this.changed();
	}

	// ---- The library

	/** The Music folder of a campaign (the active one by default), '' when there's none. */
	musicRoot(campaign?: string): string {
		const folder = campaign ?? this.plugin.campaigns?.active?.folder;
		return folder ? `${folder}/${this.s.folder}` : '';
	}

	/** The campaign's library, with the shared folder's. */
	library(campaign?: string): Library {
		const root = this.musicRoot(campaign);
		const key = `${root}|${this.s.sharedFolder}|${this.s.ambienceFolder}|${this.s.effectsFolder}`;
		let lib = this.libCache.get(key);
		if (!lib) {
			const paths = this.plugin.app.vault.getFiles().filter(f => isAudioPath(f.path)).map(f => f.path);
			lib = buildLibrary(paths, [root, this.s.sharedFolder], { music: this.s.folder, ambience: this.s.ambienceFolder, effects: this.s.effectsFolder });
			this.libCache.set(key, lib);
		}
		return lib;
	}

	/** The playlist notes the campaign (and the shared folder) can see, by name. */
	playlists(campaign?: string): { path: string; name: string }[] {
		const folder = campaign ?? this.plugin.campaigns?.active?.folder;
		const shared = this.s.sharedFolder;
		const out: { path: string; name: string }[] = [];
		for (const f of this.plugin.app.vault.getMarkdownFiles()) {
			if (!(folder && f.path.startsWith(`${folder}/`)) && !(shared && f.path.startsWith(`${shared}/`))) continue;
			if (this.isPlaylist(f)) out.push({ path: f.path, name: f.basename });
		}
		return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
	}

	isPlaylist(f: TFile): boolean {
		const fm = this.plugin.app.metadataCache.getFileCache(f)?.frontmatter;
		return String(fm?.nimble ?? '').trim().toLowerCase() === PLAYLIST_KIND;
	}

	/** Forget what was read: a file came, went or changed. */
	invalidate(path?: string): void {
		if (!path || isAudioPath(path) || path.endsWith('/')) this.libCache.clear();
		if (path) this.playlistCache.delete(path);
		else { this.libCache.clear(); this.playlistCache.clear(); }
	}

	/** What a link means, seen from the note `from`: a playlist note, or an audio file (in the library or anywhere). */
	resolve(link: string, from = ''): Resolved | null {
		const target = linkTarget(link);
		if (!target) return null;
		const app = this.plugin.app;
		const lib = this.library(this.plugin.campaigns?.of(from)?.folder);
		const dest = app.metadataCache.getFirstLinkpathDest(target, from);
		if (dest instanceof TFile) {
			if (dest.extension === 'md') return this.isPlaylist(dest) ? { kind: 'playlist', path: dest.path, name: dest.basename } : null;
			if (isAudioPath(dest.path)) return { kind: 'track', track: lib.tracks.find(t => t.path === dest.path) ?? looseTrack(dest.path) };
		}
		const t = findTrack(link, lib.tracks);
		return t ? { kind: 'track', track: t } : null;
	}

	/** A playlist note read (cached by its modified time). */
	async readPlaylist(path: string): Promise<Playlist | null> {
		const app = this.plugin.app;
		const f = app.vault.getAbstractFileByPath(path);
		if (!(f instanceof TFile)) return null;
		const hit = this.playlistCache.get(path);
		if (hit && hit.mtime === f.stat.mtime) return hit.list;
		const text = await app.vault.cachedRead(f);
		const mode = playlistModeIn(text);
		const items = playlistItems(text).map(({ link }) => {
			const r = this.resolve(link, path);
			return { link, track: r?.kind === 'track' ? r.track : undefined };
		});
		const list: Playlist = { path, name: f.basename, mode, items };
		this.playlistCache.set(path, { mtime: f.stat.mtime, list });
		return list;
	}

	/** A playlist already read, without waiting (null until readPlaylist has run). */
	cachedPlaylist(path: string): Playlist | null {
		return this.playlistCache.get(path)?.list ?? null;
	}

	// ---- Durations: from each file's metadata, when a view first needs them

	duration(path: string): number | undefined {
		const d = this.durations.get(path);
		if (d !== undefined) return d;
		if (!this.probing.has(path)) { this.probing.add(path); this.probeQueue.push(path); this.probeNext(); }
		return undefined;
	}

	private probes = 0;
	private probeNext(): void {
		while (this.probes < 3 && this.probeQueue.length) {
			const path = this.probeQueue.shift()!;
			const url = this.url(path);
			if (!url) { this.durations.set(path, 0); continue; }
			this.probes++;
			const a = new Audio();
			a.preload = 'metadata';
			const done = (d: number) => {
				a.removeAttribute('src');
				this.durations.set(path, d);
				this.probes--;
				this.durationsChanged();
				this.probeNext();
			};
			a.addEventListener('loadedmetadata', () => done(Number.isFinite(a.duration) ? a.duration : 0), { once: true });
			a.addEventListener('error', () => done(0), { once: true });
			a.src = url;
		}
	}

	private durationsChanged = debounce(() => this.trigger('durations'), 250, false);

	// ---- Music

	nowPlaying(): NowPlaying | null {
		return this.now && this.mixer.path('music') ? this.now : null;
	}

	isPlaying(): boolean {
		return this.mixer.playing('music');
	}

	get shuffle(): boolean { return this.s.shuffle; }
	get repeat(): Repeat { return this.s.repeat; }
	queueItems(): string[] { return this.queue?.items ?? []; }
	queueIndex(): number { return this.queue ? currentIndex(this.queue) : -1; }

	/** Play a playlist from the top (or from item `start`), on the music channel. */
	async playPlaylist(path: string, start?: number): Promise<boolean> {
		const list = await this.readPlaylist(path);
		if (!list) return false;
		const playable = list.items.flatMap((it, i) => (it.track ? [{ path: it.track.path, i }] : []));
		if (!playable.length) { new Notice(`${list.name} has no tracks that can be found.`); return false; }
		const startAt = start === undefined ? undefined : Math.max(0, playable.findIndex(p => p.i >= start));
		const shuffle = list.mode === 'shuffle' || this.s.shuffle;
		this.queue = makeQueue(playable.map(p => p.path), { shuffle, repeat: this.s.repeat, start: startAt });
		this.startCurrent({ path: list.path, name: list.name });
		return true;
	}

	/** Play one track on the music channel, alone. */
	playTrack(track: Track): void {
		this.queue = makeQueue([track.path], { repeat: this.s.repeat === 'off' ? 'off' : this.s.repeat });
		this.startCurrent(undefined, track);
	}

	private startCurrent(playlist?: { path: string; name: string }, track?: Track, o: { at?: number; paused?: boolean } = {}): void {
		const path = current(this.queue);
		if (!path) return;
		const t = track?.path === path ? track : (this.library().tracks.find(x => x.path === path) ?? looseTrack(path));
		this.now = { track: t, playlist: playlist ?? this.now?.playlist };
		if (!playlist && track) this.now = { track: t };
		this.mixer.play('music', path, { fade: this.s.crossfade, at: o.at, paused: o.paused });
		this.changed();
	}

	/** Play or pause the music (with nothing loaded: the last playlist, else the first one, else the first track). */
	async toggle(): Promise<void> {
		if (this.mixer.path('music')) {
			if (this.mixer.playing('music')) this.mixer.pause('music');
			else this.mixer.resume('music');
			this.changed();
			return;
		}
		const lists = this.playlists();
		const last = this.s.last?.playlist;
		const pick = lists.find(l => l.path === last) ?? lists[0];
		if (pick) { await this.playPlaylist(pick.path); return; }
		const first = this.library().music[0];
		if (first) this.playTrack(first);
		else new Notice('No music in this campaign yet.');
	}

	async next(o: { auto?: boolean } = {}): Promise<void> {
		if (!this.queue) return;
		const n = nextIn(this.queue, o);
		if (!n) { this.mixer.stop('music', 0); this.changed(); return; }
		this.queue = n;
		this.startCurrent(this.now?.playlist);
	}

	previous(): void {
		if (!this.queue) return;
		const { queue, restart } = previous(this.queue, this.mixer.position('music'));
		if (restart) { this.mixer.seek('music', 0); this.changed(); return; }
		this.queue = queue;
		this.startCurrent(this.now?.playlist);
	}

	/** Play item `index` of the queue's list (a row in the open playlist). */
	jump(index: number): void {
		if (!this.queue) return;
		this.queue = jumpTo(this.queue, index);
		this.startCurrent(this.now?.playlist);
	}

	seek(secs: number): void {
		this.mixer.seek('music', secs);
		this.changed();
	}

	position(): number { return this.mixer.position('music'); }
	length(): number { return this.mixer.duration('music') || (this.now ? this.durations.get(this.now.track.path) ?? 0 : 0); }

	setShuffle(on: boolean): void {
		this.s.shuffle = on;
		if (this.queue) this.queue = setShuffle(this.queue, on);
		this.changed();
	}

	cycleRepeat(): void {
		this.setRepeat(nextRepeat(this.s.repeat));
	}

	setRepeat(r: Repeat): void {
		this.s.repeat = r;
		if (this.queue) this.queue = { ...this.queue, repeat: r };
		this.changed();
	}

	/** Loop this track: Repeat one, on the track playing now (or play it, looping). */
	loopTrack(track: Track): void {
		if (this.now?.track.path !== track.path) this.playTrack(track);
		this.setRepeat('one');
	}

	// ---- Ambience: one loop at a time

	ambienceTrack(): Track | null {
		return this.ambience && this.mixer.path('ambience') ? this.ambience : null;
	}

	ambiencePlaying(): boolean {
		return this.mixer.playing('ambience');
	}

	/** Crossfade to a loop; the one already on pauses or resumes. */
	playAmbience(track: Track, o: { toggle?: boolean } = {}): void {
		if (this.ambience?.path === track.path && this.mixer.path('ambience')) {
			if (o.toggle === false) { if (!this.mixer.playing('ambience')) this.mixer.resume('ambience'); }
			else if (this.mixer.playing('ambience')) this.mixer.pause('ambience');
			else this.mixer.resume('ambience');
			this.changed();
			return;
		}
		this.ambience = track;
		this.mixer.play('ambience', track.path, { fade: this.s.crossfade, loop: true });
		this.changed();
	}

	toggleAmbience(): void {
		if (!this.ambience || !this.mixer.path('ambience')) return;
		if (this.mixer.playing('ambience')) this.mixer.pause('ambience');
		else this.mixer.resume('ambience');
		this.changed();
	}

	stopAmbience(): void {
		this.mixer.stop('ambience', this.s.crossfade);
		this.ambience = null;
		this.changed();
	}

	// ---- Effects: they overlap

	/**
	 * Fire an effect, always from its beginning. Other effects overlap it, but it never plays over itself: a tap while
	 * it plays stops it (or, with effectTapStops off, starts it again). A looping one always stops on the next tap.
	 */
	fire(track: Track, o: { loop?: boolean } = {}): void {
		const playing = this.mixer.effects().filter(f => f.path === track.path);
		if (playing.some(f => f.loop)) { this.mixer.stopEffect(track.path); return; }
		if (playing.length) {
			this.mixer.stopEffect(track.path);
			if (this.s.effectTapStops && !o.loop) return;
		}
		this.mixer.fire(track.path, o);
	}

	effects(): { path: string; loop: boolean; started: number; duration: number }[] {
		return this.mixer.effects();
	}

	stopEffects(): void { this.mixer.stopEffects(); }

	/** Stop all sound: every channel. */
	stopAll(): void {
		this.mixer.stopAll(0.3);
		this.ambience = null;
		this.changed();
	}

	// ---- Volume

	volume(ch: Channel | 'master'): number {
		return this.s.volume[ch];
	}

	setVolume(ch: Channel | 'master', v: number): void {
		this.s.volume[ch] = Math.max(0, Math.min(1, v));
		this.mixer.setVolumes({ [ch]: this.s.volume[ch] });
		this.trigger('volume');
		this.saveSoon();
	}

	// ---- Playing a line from a card, a property or an encounter

	/** Play what a card line names on its channel (its prefix, else its file's folder). */
	async playLine(line: MusicLine, from: string): Promise<boolean> {
		const r = this.resolve(line.link, from);
		if (!r) { new Notice(`Can't find ${linkTarget(line.link)}`); return false; }
		if (r.kind === 'playlist') {
			if (this.now?.playlist?.path === r.path && this.mixer.path('music')) { await this.toggle(); return true; }
			return this.playPlaylist(r.path);
		}
		const ch = line.channel ?? r.track.channel;
		return this.playOn(ch, r.track);
	}

	/** Play a track on a channel. Music: a tap on what's playing pauses it. */
	playOn(ch: Channel, track: Track, o: { toggle?: boolean } = {}): boolean {
		if (ch === 'ambience') { this.playAmbience({ ...track, channel: 'ambience' }, o); return true; }
		if (ch === 'effects') { this.fire(track); return true; }
		if (this.now?.track.path === track.path && !this.now.playlist && this.mixer.path('music') && o.toggle !== false) { void this.toggle(); return true; }
		this.playTrack(track);
		return true;
	}

	/** Is this line what a channel is playing now? */
	lineState(line: MusicLine, from: string): { on: boolean; playing: boolean; channel: Channel; resolved: Resolved | null } {
		const r = this.resolve(line.link, from);
		if (!r) return { on: false, playing: false, channel: line.channel ?? 'music', resolved: null };
		if (r.kind === 'playlist') {
			const on = this.now?.playlist?.path === r.path && !!this.mixer.path('music');
			return { on, playing: on && this.mixer.playing('music'), channel: 'music', resolved: r };
		}
		const ch = line.channel ?? r.track.channel;
		if (ch === 'ambience') {
			const on = this.ambience?.path === r.track.path && !!this.mixer.path('ambience');
			return { on, playing: on && this.mixer.playing('ambience'), channel: ch, resolved: r };
		}
		if (ch === 'effects') {
			const on = this.mixer.effects().some(f => f.path === r.track.path);
			return { on, playing: on, channel: ch, resolved: r };
		}
		const on = this.now?.track.path === r.track.path && !this.now.playlist && !!this.mixer.path('music');
		return { on, playing: on && this.mixer.playing('music'), channel: ch, resolved: r };
	}

	// ---- Encounters

	/** What the fight brought (null when no fight's sound is on). */
	fightSound(): FightSound | null { return this.fight; }

	private memory(ch: 'music' | 'ambience'): ChannelMemory | undefined {
		const path = this.mixer.path(ch);
		if (!path) return undefined;
		const m: ChannelMemory = { path, position: this.mixer.position(ch), playing: this.mixer.playing(ch) };
		if (ch === 'music' && this.now?.playlist) m.playlist = this.now.playlist.path;
		return m;
	}

	/**
	 * Run: each channel the encounter names crossfades to it, remembering what it
	 * replaced. Returns what it started, for the toast, or null when it started nothing.
	 */
	async startFight(lines: { music?: string; ambience?: string }, from: string): Promise<FightSound | null> {
		if (!this.s.encounterMusic || this.plugin.playerView(from)) return null;
		const fight: FightSound = { campaign: this.plugin.campaigns?.of(from)?.folder, replaced: {} };
		if (lines.music) {
			const r = this.resolve(lines.music, from);
			if (r) {
				fight.replaced.music = this.memory('music');
				if (r.kind === 'playlist') { if (await this.playPlaylist(r.path)) fight.music = { playlist: r.path, name: r.name }; }
				else { this.playTrack(r.track); fight.music = { track: r.track.path, name: r.track.name }; }
			} else new Notice(`Can't find the encounter's music, ${linkTarget(lines.music)}`);
		}
		if (lines.ambience) {
			const r = this.resolve(lines.ambience, from);
			if (r?.kind === 'track') {
				fight.replaced.ambience = this.memory('ambience');
				this.playAmbience({ ...r.track, channel: 'ambience' }, { toggle: false });
				fight.ambience = { track: r.track.path, name: r.track.name };
			} else new Notice(`Can't find the encounter's ambience, ${linkTarget(lines.ambience)}`);
		}
		if (!fight.music && !fight.ambience) return null;
		this.fight = fight;
		this.rememberFight();
		this.changed();
		return fight;
	}

	/** Is a channel still playing the fight's sound? */
	private stillFight(ch: 'music' | 'ambience', f: FightSound | null = this.fight): boolean {
		if (!f) return false;
		if (ch === 'music') {
			if (!f.music || !this.mixer.path('music')) return false;
			return f.music.playlist ? this.now?.playlist?.path === f.music.playlist : this.now?.track.path === f.music.track && !this.now?.playlist;
		}
		return !!f.ambience && this.ambience?.path === f.ambience.track && !!this.mixer.path('ambience');
	}

	/** End combat: each channel still on the fight's sound goes back to what it replaced. A channel changed since is left alone. */
	async endFight(): Promise<FightSound | null> {
		const f = this.fight;
		if (!f) return null;
		this.fight = null;
		this.rememberFight();
		if (!this.s.comeBack) { this.changed(); return null; }
		let back = false;
		if (this.stillFight('music', f) || (f.music && !this.mixer.path('music'))) { await this.restore('music', f.replaced.music); back = true; }
		if (this.stillFight('ambience', f)) { await this.restore('ambience', f.replaced.ambience); back = true; }
		this.changed();
		return back ? f : null;
	}

	/** Put a channel back as it was (nothing: fade it out). */
	async restore(ch: 'music' | 'ambience', m: ChannelMemory | undefined): Promise<void> {
		if (!m?.path) {
			if (ch === 'music') this.mixer.stop('music', this.s.crossfade);
			else { this.mixer.stop('ambience', this.s.crossfade); this.ambience = null; }
			return;
		}
		if (ch === 'ambience') {
			const t = this.library().tracks.find(x => x.path === m.path) ?? looseTrack(m.path, 'ambience');
			this.ambience = t;
			this.mixer.play('ambience', m.path, { fade: this.s.crossfade, loop: true, at: m.position, paused: !m.playing });
			return;
		}
		if (m.playlist) {
			const list = await this.readPlaylist(m.playlist);
			const items = list?.items.flatMap(it => (it.track ? [it.track.path] : [])) ?? [];
			const at = items.indexOf(m.path);
			if (list && at >= 0) {
				this.queue = makeQueue(items, { shuffle: this.s.shuffle || list.mode === 'shuffle', repeat: this.s.repeat, start: at });
				this.now = { track: this.library().tracks.find(x => x.path === m.path) ?? looseTrack(m.path), playlist: { path: list.path, name: list.name } };
				this.mixer.play('music', m.path, { fade: this.s.crossfade, at: m.position, paused: !m.playing });
				return;
			}
		}
		const t = this.library().tracks.find(x => x.path === m.path) ?? looseTrack(m.path);
		this.queue = makeQueue([m.path], { repeat: this.s.repeat });
		this.now = { track: t };
		this.mixer.play('music', m.path, { fade: this.s.crossfade, at: m.position, paused: !m.playing });
	}

	/** Undo Run's switch: what the fight replaced comes back, and the fight forgets its sound. */
	async undoFight(f: FightSound): Promise<void> {
		if (f.music) await this.restore('music', f.replaced.music);
		if (f.ambience) await this.restore('ambience', f.replaced.ambience);
		if (this.fight === f) { this.fight = null; this.rememberFight(); }
		this.changed();
	}

	/** Keep the fight's sound after End combat brought the old back. */
	async keepFight(f: FightSound): Promise<void> {
		if (f.music?.playlist) await this.playPlaylist(f.music.playlist);
		else if (f.music?.track) this.playTrack(this.library().tracks.find(x => x.path === f.music!.track) ?? looseTrack(f.music.track));
		if (f.ambience) this.playAmbience(this.library().tracks.find(x => x.path === f.ambience!.track) ?? looseTrack(f.ambience.track, 'ambience'), { toggle: false });
		this.changed();
	}

	private rememberFight(): void {
		const m = this.s as typeof this.s & { fight?: FightSound };
		if (this.fight) m.fight = this.fight;
		else delete m.fight;
		void this.plugin.saveSettings();
	}

	// ---- Coming back after a reload, paused

	private remember(): void {
		const last: NonNullable<typeof this.s.last> = {};
		const music = this.mixer.path('music');
		if (music) { last.music = music; last.position = Math.round(this.mixer.position('music')); }
		if (this.now?.playlist) last.playlist = this.now.playlist.path;
		const amb = this.mixer.path('ambience');
		if (amb) last.ambience = amb;
		last.campaign = this.plugin.campaigns?.active?.folder;
		const prev = JSON.stringify(this.s.last ?? {});
		if (prev === JSON.stringify(last)) return;
		this.s.last = last;
		void this.plugin.saveSettings();
	}

	/** After a reload: what was playing comes back, paused at its place. Nothing sounds until a tap. */
	async restoreLast(): Promise<void> {
		const last = this.s.last;
		if (!last) return;
		if (last.music && this.plugin.app.vault.getAbstractFileByPath(last.music)) {
			await this.restore('music', { path: last.music, playlist: last.playlist, position: last.position, playing: false });
		}
		if (last.ambience && this.plugin.app.vault.getAbstractFileByPath(last.ambience)) {
			this.ambience = this.library().tracks.find(x => x.path === last.ambience) ?? looseTrack(last.ambience, 'ambience');
			this.mixer.play('ambience', last.ambience, { loop: true, paused: true });
		}
		this.trigger('changed');
	}

	destroy(): void {
		this.saveSoon.run();
		this.mixer.destroy();
	}
}
