// A playlist's controls and tracks, drawn the same in the Music panel (a playlist
// opened there) and on the playlist note itself, in reading view.

import { MarkdownPostProcessorContext, MarkdownRenderChild, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { applyLook } from '../look';
import { noteKind } from '../campaign-model';
import { formatLong } from './library';
import { playlistItems } from './playlist-def';
import type { MusicPlayer, Playlist } from './player';
import { fillDurations, icon, iconButton, musicPill, rowText, trackRow } from './ui';
import { addTracks, trackMenu } from './actions';
import { glideSegment } from '../segmented';

/** "12 tracks · 41 min · shuffled": what a playlist row and a playlist's title say under the name. */
export function playlistSub(player: MusicPlayer, l: Playlist): string {
	const n = l.items.filter(i => i.track).length;
	const secs = l.items.reduce((s, i) => s + (i.track ? player.duration(i.track.path) ?? 0 : 0), 0);
	return [`${n} ${n === 1 ? 'track' : 'tracks'}`, secs ? formatLong(secs) : '', l.mode === 'shuffle' ? 'shuffled' : ''].filter(Boolean).join(' · ');
}

/** Play or pause it (when it's the one on), or start it. */
export function playOrToggle(player: MusicPlayer, path: string): void {
	if (player.nowPlaying()?.playlist?.path === path) void player.toggle();
	else void player.playPlaylist(path);
}

/** Write `mode:` (In order drops it) and read the playlist again. */
export async function setPlaylistMode(plugin: EmberVaultPlugin, path: string, mode: 'order' | 'shuffle'): Promise<void> {
	const f = plugin.app.vault.getAbstractFileByPath(path);
	if (!(f instanceof TFile)) return;
	await plugin.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
		if (mode === 'shuffle') fm.mode = 'shuffle';
		else delete fm.mode;
	});
	plugin.music.invalidate(path);
	await plugin.music.readPlaylist(path);
	plugin.music.trigger('changed');
}

/** Play (or Pause) and the In order / Shuffle switch. */
export function playlistActions(plugin: EmberVaultPlugin, parent: HTMLElement, l: Playlist, redraw: () => void): HTMLElement {
	const p = plugin.music;
	const acts = parent.createDiv({ cls: 'ev-mu-pl-acts' });
	const on = p.nowPlaying()?.playlist?.path === l.path && p.isPlaying();
	musicPill(acts, on ? 'pause-fill' : 'play-fill', on ? 'Pause' : 'Play', () => playOrToggle(p, l.path), { cta: true });
	const seg = acts.createDiv({ cls: 'ev-mu-seg' });
	for (const [mode, label] of [['order', 'In order'], ['shuffle', 'Shuffle']] as const) {
		const b = seg.createEl('button', { cls: l.mode === mode ? 'is-on' : '', text: label, attr: { type: 'button', 'aria-pressed': String(l.mode === mode) } });
		b.addEventListener('click', () => { if (l.mode !== mode) void setPlaylistMode(plugin, l.path, mode).then(redraw); });
	}
	glideSegment(seg, { key: `music-mode:${l.path}` });
	return acts;
}

/** The playlist's tracks, numbered; tapping one plays the playlist from it. */
export function playlistTracks(plugin: EmberVaultPlugin, body: HTMLElement, l: Playlist, redraw: () => void): void {
	const p = plugin.music;
	const now = p.nowPlaying();
	l.items.forEach((it, i) => {
		if (!it.track) {
			const r = body.createDiv({ cls: 'ev-mu-row is-missing' });
			r.createSpan({ cls: 'ev-mu-n', text: String(i + 1) });
			rowText(r, it.link.replace(/^\[\[|\]\]$/g, ''), 'Not found: skipped');
			return;
		}
		const track = it.track;
		const isOn = now?.playlist?.path === l.path && now.track.path === track.path;
		trackRow(body, p, track, {
			on: isOn, playing: isOn && p.isPlaying(), n: i + 1,
			onTap: () => {
				if (isOn) { void p.toggle(); return; }
				if (now?.playlist?.path === l.path) p.jump(p.queueItems().indexOf(track.path));
				else void p.playPlaylist(l.path, i);
			},
			menu: (m) => trackMenu(plugin, m, track),
		});
	});
	if (!l.items.length) {
		body.createEl('p', { cls: 'ev-mu-hint', text: 'No tracks yet.' });
		const foot = body.createDiv({ cls: 'ev-mu-foot' });
		musicPill(foot, 'plus', 'Add tracks', () => void addTracks(plugin, l.path, [], redraw));
	}
}

/** The card a playlist note shows in place of its list of links. */
class PlaylistNoteCard extends MarkdownRenderChild {
	constructor(el: HTMLElement, private plugin: EmberVaultPlugin, private path: string) {
		super(el);
	}

	onload(): void {
		const redraw = () => this.draw();
		this.registerEvent(this.plugin.music.on('changed', redraw));
		this.registerEvent(this.plugin.music.on('library', redraw));
		this.registerEvent(this.plugin.music.on('durations', () => fillDurations(this.containerEl, this.plugin.music)));
		this.registerEvent(this.plugin.app.vault.on('modify', (f) => { if (f.path === this.path) { this.plugin.music.invalidate(f.path); redraw(); } }));
		this.draw();
	}

	private draw(): void {
		const p = this.plugin.music;
		const el = this.containerEl;
		const l = p.cachedPlaylist(this.path);
		if (!l) { void p.readPlaylist(this.path).then((x) => { if (x) this.draw(); }); return; }
		el.empty();
		const c = this.plugin.campaigns.of(this.path);
		applyLook(el, this.plugin.system(c?.home.path ?? this.path).id);
		const head = el.createDiv({ cls: 'ev-mu-card-h' });
		icon(head, 'playlist');
		head.createSpan({ cls: 'ev-mu-card-t', text: l.name });
		head.createSpan({ cls: 'ev-mu-card-sub', text: playlistSub(p, l) });
		iconButton(head, 'edit', 'Edit in the Music panel', () => void this.plugin.openMusic().then(v => v?.showPlaylist(this.path, true)), { cls: 'is-sm' });
		playlistActions(this.plugin, el, l, () => this.draw());
		const body = el.createDiv({ cls: 'ev-mu-card-b' });
		playlistTracks(this.plugin, body, l, () => this.draw());
	}
}

/**
 * Reading view of a `nimble: playlist` note: the section holding the first link
 * of the list becomes the playlist's card; other sections with its links are
 * hidden (the card lists them). Text around the list stays as written.
 */
export function registerPlaylistNotes(plugin: EmberVaultPlugin): void {
	plugin.registerMarkdownPostProcessor((el: HTMLElement, ctx: MarkdownPostProcessorContext) => {
		const fm = ctx.frontmatter as Record<string, unknown> | undefined;
		if (noteKind(fm ?? {}) !== 'playlist') return;
		const list = el.querySelector(':scope > ul');
		if (!list) return;
		const info = ctx.getSectionInfo(el);
		if (info) {
			const items = playlistItems(info.text).map(i => i.line);
			const mine = items.filter(n => n >= info.lineStart && n <= info.lineEnd);
			if (!mine.length) return;
			if (mine[0] !== items[0]) { el.addClass('ev-mu-taken'); return; }
		} else if (!list.querySelector('a.internal-link')) return;
		const card = createDiv({ cls: 'ev-mu ev-mu-card ev-mu-note' });
		list.replaceWith(card);
		ctx.addChild(new PlaylistNoteCard(card, plugin, ctx.sourcePath));
	});
}
