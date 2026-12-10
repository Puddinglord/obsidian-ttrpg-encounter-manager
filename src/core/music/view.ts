// The Music panel (right sidebar): Now playing, the mixer (ambience and effects),
// then the library in four tabs (Music, Ambience, Effects, This note), or a
// playlist opened from it, in Edit or not. As the music study draws it.

import { debounce, ItemView, Menu, Notice, TFile, WorkspaceLeaf } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { applyLook } from '../look';
import { holdRedraws } from '../hold-redraws';
import { Channel, formatLong, Track } from './library';
import { musicLines, parseMusicBlock, propertyLines } from './music-def';
import type { MusicPlayer, Playlist } from './player';
import { ambienceRow, cover, eq, fillDurations, groupIcon, icon, iconButton, musicPill, pad, playlistRow, progress, range, rowText, tickProgress, trackRow } from './ui';
import { addTracks, editPlaylist, makeMusicFolder, newPlaylist, trackMenu, writePlaylistNote } from './actions';
import { onLongPress } from '../touch';

export const MUSIC_VIEW_TYPE = 'ember-music';

type Tab = 'music' | 'ambience' | 'effects' | 'note';

export class MusicView extends ItemView {
	private tab: Tab = 'music';
	/** A playlist opened in the panel, and its tracks while it's being edited. */
	private openList: string | null = null;
	private editing: string[] | null = null;
	private notePath = '';

	constructor(leaf: WorkspaceLeaf, private plugin: EmberVaultPlugin) {
		super(leaf);
	}

	getViewType(): string { return MUSIC_VIEW_TYPE; }
	getDisplayText(): string { return 'Music'; }
	getIcon(): string { return 'music'; }

	private get player(): MusicPlayer { return this.plugin.music; }

	async onOpen(): Promise<void> {
		const redraw = debounce(holdRedraws(this, this.contentEl, () => this.render()), 60, true);
		this.registerEvent(this.player.on('changed', redraw));
		this.registerEvent(this.player.on('library', redraw));
		this.registerEvent(this.player.on('durations', () => { fillDurations(this.contentEl, this.player); redraw(); }));
		this.registerEvent(this.plugin.campaigns.on('changed', redraw));
		this.registerEvent(this.app.workspace.on('file-open', (f) => {
			if (!f || f.path === this.notePath) return;
			this.notePath = f.path;
			if (this.tab === 'note') redraw();
		}));
		this.registerEvent(this.app.metadataCache.on('changed', (f) => { if (f.path === this.notePath && this.tab === 'note') redraw(); if (f.path === this.openList) redraw(); }));
		this.registerInterval(window.setInterval(() => { tickProgress(this.contentEl, this.player); this.tickPads(); }, 250));
		this.notePath = this.app.workspace.getActiveFile()?.path ?? '';
		this.render();
	}

	/** Pads whose effect ended stop looking busy, without a redraw. */
	private tickPads(): void {
		const firing = new Set(this.player.effects().map(f => f.path));
		this.contentEl.querySelectorAll<HTMLElement>('.ev-mu-pad.is-on').forEach(p => { if (!firing.has(p.dataset.path ?? '')) { p.removeClass('is-on'); p.removeClass('is-loop'); } });
	}

	/** Open a playlist in the panel (from a card, Omnisearch or New playlist). */
	showPlaylist(path: string, edit = false): void {
		this.openList = path;
		this.editing = null;
		if (edit) void this.player.readPlaylist(path).then(l => { this.editing = l ? l.items.map(i => i.link) : []; this.render(); });
		this.render();
	}

	render(): void {
		const root = this.contentEl;
		const scroll = root.scrollTop;
		root.empty();
		root.addClass('ev-mu-view', 'ev-mu');
		const c = this.plugin.campaigns.active;
		applyLook(root, this.plugin.system(c?.home.path).id);
		const panel = root.createDiv({ cls: 'ev-mu-panel' });

		const head = panel.createDiv({ cls: 'ev-mu-head' });
		head.createSpan({ cls: 'ev-mu-title', text: 'Music' });
		const scope = head.createSpan({ cls: 'ev-mu-scope' });
		if (c) { icon(scope, c.role === 'player' ? 'shield' : 'crown'); scope.appendText(c.name); }
		iconButton(head, 'search', 'Search the sounds', () => this.plugin.openOmnisearch());
		iconButton(head, 'more', 'More', (e) => this.moreMenu(e));

		const lib = this.player.library();
		const lists = this.player.playlists();
		if (!lib.tracks.length && !lists.length && !this.player.nowPlaying()) {
			this.empty(panel, !!c);
			root.scrollTop = scroll;
			return;
		}
		this.nowPlaying(panel);
		this.mixer(panel);
		if (this.openList) this.playlist(panel, this.openList);
		else {
			this.tabs(panel);
			const body = panel.createDiv({ cls: 'ev-mu-lib' });
			if (this.tab === 'music') this.musicTab(body);
			else if (this.tab === 'ambience') this.ambienceTab(body);
			else if (this.tab === 'effects') this.effectsTab(body);
			else this.noteTab(body);
		}
		tickProgress(root, this.player);
		root.scrollTop = scroll;
	}

	private empty(panel: HTMLElement, inCampaign: boolean): void {
		const e = panel.createDiv({ cls: 'ev-mu-empty' });
		icon(e.createSpan({ cls: 'ev-mu-empty-i' }), 'music-notes');
		if (!inCampaign) {
			e.createEl('b', { text: 'No campaign open' });
			e.createEl('p', { text: 'Open a note in a campaign to play its music.' });
			return;
		}
		e.createEl('b', { text: 'No music in this campaign yet' });
		e.createEl('p', { text: `Put audio files in a ${this.plugin.settings.music.folder} folder inside the campaign. Its ${this.plugin.settings.music.ambienceFolder} and ${this.plugin.settings.music.effectsFolder} folders play on their own channels.` });
		musicPill(e, 'folder-simple', `Make the ${this.plugin.settings.music.folder} folder`, () => void makeMusicFolder(this.plugin), { cta: true });
		e.createEl('small', { text: 'mp3, m4a, ogg, wav, flac, webm' });
	}

	private moreMenu(e: MouseEvent): void {
		const m = new Menu();
		m.addItem(i => i.setTitle('Stop all sound').setIcon('square').onClick(() => this.player.stopAll()));
		m.addItem(i => i.setTitle('New playlist…').setIcon('list-plus').onClick(() => void newPlaylist(this.plugin)));
		m.addSeparator();
		m.addItem(i => i.setTitle(`Master volume: ${Math.round(this.player.volume('master') * 100)}%`).setIcon('volume-2').setDisabled(true));
		for (const v of [1, 0.75, 0.5, 0.25]) m.addItem(i => i.setTitle(`${v * 100}%`).setChecked(Math.abs(this.player.volume('master') - v) < 0.01).onClick(() => this.player.setVolume('master', v)));
		m.addSeparator();
		m.addItem(i => i.setTitle('Music settings').setIcon('settings').onClick(() => this.plugin.openSettings()));
		m.showAtMouseEvent(e);
	}

	// ---- Now playing (the music channel)

	private nowPlaying(panel: HTMLElement): void {
		const p = this.player;
		const now = p.nowPlaying();
		const playing = p.isPlaying();
		const box = panel.createDiv({ cls: `ev-mu-now${playing ? ' is-playing' : ''}` });
		const top = box.createDiv({ cls: 'ev-mu-now-top' });
		cover(top, now ? groupIcon(now.track.group) : 'music-notes', 52);
		const t = top.createDiv({ cls: 'ev-mu-now-t' });
		t.createEl('b', { text: now?.track.name ?? 'Nothing playing' });
		const sub = t.createEl('small');
		if (now?.playlist) { icon(sub, 'playlist'); sub.appendText(now.playlist.name); }
		else if (now) { icon(sub, 'folder-simple'); sub.appendText(now.track.group ? `${this.plugin.settings.music.folder}/${now.track.group}` : this.plugin.settings.music.folder); }
		else sub.appendText('Tap a playlist or a track');
		if (now && p.repeat === 'one') top.createSpan({ cls: 'ev-mu-tag', text: 'Looping' });
		progress(box, p);
		const ctl = box.createDiv({ cls: 'ev-mu-controls' });
		iconButton(ctl, 'shuffle', p.shuffle ? 'Shuffle: on' : 'Shuffle: off', () => p.setShuffle(!p.shuffle), { on: p.shuffle });
		iconButton(ctl, 'skip-back', 'Previous', () => p.previous());
		iconButton(ctl, playing ? 'pause-fill' : 'play-fill', playing ? 'Pause' : 'Play', () => void p.toggle(), { cls: 'ev-mu-play' });
		iconButton(ctl, 'skip-forward', 'Next', () => void p.next());
		const rep = { off: 'Repeat: off', all: 'Repeat: the playlist', one: 'Repeat: this track' }[p.repeat];
		iconButton(ctl, p.repeat === 'one' ? 'repeat-once' : 'repeat', rep, () => p.cycleRepeat(), { on: p.repeat !== 'off' });
		this.volume(box, 'music', 'Music volume');
	}

	private volume(parent: HTMLElement, ch: Channel, label: string): void {
		const p = this.player;
		const v = parent.createDiv({ cls: 'ev-mu-vol' });
		const vol = p.volume(ch);
		let last = vol || 0.7;
		const btn = iconButton(v, vol === 0 ? 'speaker-x' : vol < 0.4 ? 'speaker-low' : 'speaker-high', vol === 0 ? 'Unmute' : 'Mute', () => {
			if (p.volume(ch) === 0) p.setVolume(ch, last);
			else { last = p.volume(ch); p.setVolume(ch, 0); }
			this.render();
		});
		btn.addClass('is-sm');
		range(v, vol, label, (x) => p.setVolume(ch, x));
	}

	// ---- The mixer: ambience and effects

	private mixer(panel: HTMLElement): void {
		const p = this.player;
		const mix = panel.createDiv({ cls: 'ev-mu-mix' });
		const amb = p.ambienceTrack();
		const ambOn = !!amb && p.ambiencePlaying();
		const lane = (ic: 'wave-sine' | 'lightning', name: string, on: boolean, fill: (small: HTMLElement) => void) => {
			const l = mix.createDiv({ cls: `ev-mu-lane${on ? ' is-on' : ''}` });
			const i = l.createSpan({ cls: 'ev-mu-lane-i' });
			icon(i, ic);
			const t = rowText(l, name);
			fill(t.createEl('small'));
			return { l, i };
		};
		const a = lane('wave-sine', 'Ambience', ambOn, (s) => { if (amb) { if (ambOn) eq(s, true); s.appendText(amb.name); } else s.appendText('Off'); });
		this.laneMute(a.i, 'ambience');
		range(a.l, p.volume('ambience'), 'Ambience volume', (x) => p.setVolume('ambience', x));
		iconButton(a.l, ambOn ? 'pause-fill' : 'play-fill', ambOn ? 'Pause the ambience' : 'Play the ambience', () => p.toggleAmbience(), { cls: `is-sm${amb ? '' : ' is-quiet'}` });
		const firing = p.effects();
		const names = [...new Set(firing.map(f => f.path.split('/').pop()!.replace(/\.[^.]+$/, '')))];
		const fx = lane('lightning', 'Effects', firing.length > 0, (s) => { if (names.length) { eq(s, true); s.appendText(names.join(', ')); } else s.appendText('Ready'); });
		this.laneMute(fx.i, 'effects');
		range(fx.l, p.volume('effects'), 'Effects volume', (x) => p.setVolume('effects', x));
		iconButton(fx.l, 'stop-fill', 'Stop every effect', () => p.stopEffects(), { cls: `is-sm${firing.length ? '' : ' is-quiet'}` });
	}

	/** A long-press (or right-click) on a lane's icon mutes it. */
	private laneMute(el: HTMLElement, ch: Channel): void {
		const p = this.player;
		if (p.volume(ch) === 0) el.addClass('is-muted');
		el.setAttr('aria-label', p.volume(ch) === 0 ? 'Muted: long-press to unmute' : 'Long-press to mute');
		const toggle = () => { p.setVolume(ch, p.volume(ch) === 0 ? 0.6 : 0); this.render(); };
		el.addEventListener('contextmenu', (e) => { e.preventDefault(); toggle(); });
		onLongPress(el, toggle);
	}

	// ---- The library

	private tabs(panel: HTMLElement): void {
		const bar = panel.createDiv({ cls: 'ev-mu-tabs', attr: { role: 'tablist' } });
		for (const [id, label] of [['music', 'Music'], ['ambience', 'Ambience'], ['effects', 'Effects'], ['note', 'This note']] as [Tab, string][]) {
			const b = bar.createEl('button', { cls: `ev-mu-tab${id === this.tab ? ' is-on' : ''}`, text: label, attr: { role: 'tab', 'aria-selected': String(id === this.tab), type: 'button' } });
			b.addEventListener('click', () => { this.tab = id; this.render(); });
		}
	}

	private listSub(path: string): string {
		const l = this.player.cachedPlaylist(path);
		if (!l) { void this.player.readPlaylist(path).then(() => this.render()); return ''; }
		const n = l.items.filter(i => i.track).length;
		const secs = l.items.reduce((s, i) => s + (i.track ? this.player.duration(i.track.path) ?? 0 : 0), 0);
		return [`${n} ${n === 1 ? 'track' : 'tracks'}`, secs ? formatLong(secs) : '', l.mode === 'shuffle' ? 'shuffled' : ''].filter(Boolean).join(' · ');
	}

	private playlistRow(parent: HTMLElement, l: { path: string; name: string }, tapPlays = false): void {
		const p = this.player;
		const on = p.nowPlaying()?.playlist?.path === l.path;
		const playing = on && p.isPlaying();
		playlistRow(parent, {
			name: l.name, sub: this.listSub(l.path), on, playing,
			onTap: () => (tapPlays ? this.playOrToggle(l.path, on) : this.showPlaylist(l.path)),
			onPlay: () => this.playOrToggle(l.path, on),
			menu: (m) => {
				m.addItem(i => i.setTitle('Play').setIcon('play').onClick(() => void p.playPlaylist(l.path)));
				m.addItem(i => i.setTitle('Open in the panel').setIcon('list-music').onClick(() => this.showPlaylist(l.path)));
				m.addItem(i => i.setTitle('Edit').setIcon('pencil').onClick(() => this.showPlaylist(l.path, true)));
				m.addItem(i => i.setTitle('Open the note').setIcon('file-text').onClick(() => void this.app.workspace.openLinkText(l.path, '', false)));
			},
		});
	}

	private playOrToggle(path: string, on: boolean): void {
		if (on) void this.player.toggle();
		else void this.player.playPlaylist(path);
	}

	private musicTab(body: HTMLElement): void {
		const p = this.player;
		const lists = p.playlists();
		const sec = body.createDiv({ cls: 'ev-mu-sec' });
		icon(sec, 'playlist');
		sec.appendText('Playlists');
		for (const l of lists) this.playlistRow(body, l);
		const foot = body.createDiv({ cls: 'ev-mu-foot' });
		musicPill(foot, 'plus', 'New playlist', () => void newPlaylist(this.plugin));
		const now = p.nowPlaying();
		for (const g of p.library().groups) {
			const s = body.createDiv({ cls: 'ev-mu-sec' });
			icon(s, groupIcon(g.name));
			s.appendText(g.name || this.plugin.settings.music.folder);
			for (const t of g.tracks) {
				const on = now?.track.path === t.path && !now.playlist;
				trackRow(body, p, t, { on, playing: on && p.isPlaying(), onTap: () => p.playOn('music', t), menu: (m) => trackMenu(this.plugin, m, t) });
			}
		}
		if (!p.library().music.length) body.createEl('p', { cls: 'ev-mu-hint', text: `No music tracks yet: put audio files in ${p.musicRoot()}.` });
	}

	private ambienceTab(body: HTMLElement): void {
		const p = this.player;
		const cur = p.ambienceTrack();
		for (const t of p.library().ambience) {
			const on = cur?.path === t.path;
			ambienceRow(body, p, t, { on, playing: on && p.ambiencePlaying(), onTap: () => p.playAmbience(t), menu: (m) => trackMenu(this.plugin, m, t) });
		}
		body.createEl('p', { cls: 'ev-mu-hint', text: p.library().ambience.length ? 'One at a time, looping, under the music. Tap another to crossfade to it.' : `No ambience yet: put loops in ${p.musicRoot()}/${this.plugin.settings.music.ambienceFolder}.` });
	}

	private effectsTab(body: HTMLElement): void {
		const p = this.player;
		const pads = body.createDiv({ cls: 'ev-mu-pads' });
		for (const t of p.library().effects) pad(pads, p, t, { fire: (loop) => p.fire(t, { loop }) });
		body.createEl('p', { cls: 'ev-mu-hint', text: p.library().effects.length ? 'Tap to play; they overlap. Long-press (or right-click) to loop one.' : `No effects yet: put sounds in ${p.musicRoot()}/${this.plugin.settings.music.effectsFolder}.` });
	}

	/** What the open note names: its cards' lines and its music property, every channel. */
	private noteTab(body: HTMLElement): void {
		const p = this.player;
		const f = this.app.vault.getAbstractFileByPath(this.notePath);
		if (!(f instanceof TFile) || f.extension !== 'md') { body.createEl('p', { cls: 'ev-mu-hint', text: 'Open a note to see the music it names.' }); return; }
		const sec = body.createDiv({ cls: 'ev-mu-sec' });
		icon(sec, 'note');
		sec.appendText(f.basename);
		const holder = body.createDiv();
		void this.app.vault.cachedRead(f).then((text) => {
			const lines = [...propertyLines(this.app.metadataCache.getFileCache(f)?.frontmatter?.music)];
			for (const m of text.matchAll(/^[ \t>]*(`{3,}|~{3,})[ \t]*music[ \t]*\r?\n([\s\S]*?)\r?\n[ \t>]*\1/gm)) lines.push(...musicLines(parseMusicBlock(m[2].replace(/^[ \t>]*/gm, ''))));
			const seen = new Set<string>();
			const uniq = lines.filter(l => { const k = `${l.channel ?? ''}${l.link.toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true; });
			if (!uniq.length) { holder.createEl('p', { cls: 'ev-mu-hint', text: 'This note names no music. Add a music card (/music) or a music property.' }); return; }
			const pads: { t: Track }[] = [];
			for (const l of uniq) {
				const st = p.lineState(l, f.path);
				const r = st.resolved;
				if (!r) { holder.createDiv({ cls: 'ev-mu-row is-missing', text: `${l.link.replace(/^\[\[|\]\]$/g, '')} (not found)` }); continue; }
				if (r.kind === 'playlist') { this.playlistRow(holder, { path: r.path, name: r.name }, true); continue; }
				if (st.channel === 'effects') { pads.push({ t: r.track }); continue; }
				if (st.channel === 'ambience') ambienceRow(holder, p, r.track, { on: st.on, playing: st.playing, onTap: () => p.playAmbience({ ...r.track, channel: 'ambience' }) });
				else trackRow(holder, p, r.track, { on: st.on, playing: st.playing, onTap: () => p.playOn('music', r.track), menu: (m) => trackMenu(this.plugin, m, r.track) });
			}
			if (pads.length) {
				const grid = holder.createDiv({ cls: 'ev-mu-pads is-small' });
				for (const { t } of pads) pad(grid, p, t, { small: true, fire: (loop) => p.fire(t, { loop }) });
			}
		});
	}

	// ---- A playlist, open

	private playlist(panel: HTMLElement, path: string): void {
		const p = this.player;
		const l = p.cachedPlaylist(path);
		if (!l) { void p.readPlaylist(path).then((x) => { if (!x) { this.openList = null; } this.render(); }); return; }
		const top = panel.createDiv({ cls: 'ev-mu-pl-top' });
		iconButton(top, 'chevron-left', 'Back to the library', () => { this.openList = null; this.editing = null; this.render(); });
		const t = top.createDiv({ cls: 'ev-mu-pl-t' });
		t.createEl('b', { text: l.name });
		t.createEl('small', { text: this.listSub(path) });
		if (this.editing) iconButton(top, 'check', 'Done', () => void this.finishEdit(l));
		else iconButton(top, 'edit', 'Edit the playlist', () => { this.editing = l.items.map(i => i.link); this.render(); });

		const acts = panel.createDiv({ cls: 'ev-mu-pl-acts' });
		const on = p.nowPlaying()?.playlist?.path === path;
		musicPill(acts, on && p.isPlaying() ? 'pause-fill' : 'play-fill', on && p.isPlaying() ? 'Pause' : 'Play', () => this.playOrToggle(path, on), { cta: true });
		const seg = acts.createDiv({ cls: 'ev-mu-seg' });
		for (const [mode, label] of [['order', 'In order'], ['shuffle', 'Shuffle']] as const) {
			const b = seg.createEl('button', { cls: l.mode === mode ? 'is-on' : '', text: label, attr: { type: 'button', 'aria-pressed': String(l.mode === mode) } });
			b.addEventListener('click', () => void this.setMode(path, mode));
		}

		const body = panel.createDiv({ cls: 'ev-mu-lib' });
		if (this.editing) { editPlaylist(this.plugin, body, this.editing, path, () => this.render()); return; }
		const now = p.nowPlaying();
		l.items.forEach((it, i) => {
			if (!it.track) { const r = body.createDiv({ cls: 'ev-mu-row is-missing' }); r.createSpan({ cls: 'ev-mu-n', text: String(i + 1) }); rowText(r, it.link.replace(/^\[\[|\]\]$/g, ''), 'Not found: skipped'); return; }
			const track = it.track;
			const isOn = now?.playlist?.path === path && now.track.path === track.path;
			trackRow(body, p, track, {
				on: isOn, playing: isOn && p.isPlaying(), n: i + 1,
				onTap: () => {
					if (isOn) { void p.toggle(); return; }
					if (now?.playlist?.path === path) p.jump(p.queueItems().indexOf(track.path));
					else void p.playPlaylist(path, i);
				},
				menu: (m) => trackMenu(this.plugin, m, track),
			});
		});
		if (!l.items.length) {
			body.createEl('p', { cls: 'ev-mu-hint', text: 'No tracks yet.' });
			const foot = body.createDiv({ cls: 'ev-mu-foot' });
			musicPill(foot, 'plus', 'Add tracks', () => void addTracks(this.plugin, path, [], () => this.render()));
		}
	}

	private async setMode(path: string, mode: 'order' | 'shuffle'): Promise<void> {
		const f = this.app.vault.getAbstractFileByPath(path);
		if (!(f instanceof TFile)) return;
		await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
			if (mode === 'shuffle') fm.mode = 'shuffle';
			else delete fm.mode;
		});
		this.player.invalidate(path);
		await this.player.readPlaylist(path);
		this.render();
	}

	private async finishEdit(l: Playlist): Promise<void> {
		const links = this.editing ?? [];
		this.editing = null;
		if (!await writePlaylistNote(this.plugin, l.path, links)) new Notice(`Couldn't save ${l.name}.`);
		this.render();
	}
}
