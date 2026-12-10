// The music card: a ```music block in any note, and the `music:` property drawn
// as a row on NPC and location cards. Each line plays on its channel (its
// prefix, or its file's folder): playlists and tracks are music rows, loops are
// ambience rows, effects are pads. A card with music and ambience gets a Play
// that starts both. The pencil opens the picker and writes the block back.

import { MarkdownPostProcessorContext, MarkdownRenderChild, Menu } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { applyLook } from '../look';
import { rewriteBlock } from '../builder/commands';
import { linkTarget } from './library';
import { MusicDef, MusicLine, musicBlockSource, musicLines, parseMusicBlock, propertyLines, withLines } from './music-def';
import type { MusicPlayer } from './player';
import { ambienceRow, effectRow, fillDurations, icon, iconButton, musicPill, playlistRow, trackRow } from './ui';
import { pickSounds, trackMenu } from './actions';
import { playlistSub } from './playlist-card';

/** A line's name as written, for a link that doesn't resolve. */
const shown = (link: string) => (linkTarget(link).split('/').pop() ?? link).replace(/\.[^.]+$/, '');

/** The card's lines in the order it draws them: music first, then ambience, then the effect pads. */
function sorted(player: MusicPlayer, lines: readonly MusicLine[], from: string): MusicLine[] {
	const rank = (l: MusicLine) => { const c = player.lineState(l, from).channel; return c === 'music' ? 0 : c === 'ambience' ? 1 : 2; };
	return lines.map((l, i) => ({ l, i, r: rank(l) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.l);
}

/**
 * Draw `lines` as rows and pads into `body`. Shared by the card, the property row and the panel's This note tab.
 * `menuExtra` adds items to every row's menu (the card's Edit, on a card with no header).
 */
export function drawMusicLines(plugin: EmberVaultPlugin, body: HTMLElement, lines: readonly MusicLine[], from: string, menuExtra?: (m: Menu) => void): void {
	const p = plugin.music;
	const withExtra = (base?: (m: Menu) => void) => (m: Menu) => { base?.(m); if (menuExtra) { m.addSeparator(); menuExtra(m); } };
	for (const l of sorted(p, lines, from)) {
		const st = p.lineState(l, from);
		const r = st.resolved;
		if (!r) {
			const row = body.createDiv({ cls: 'ev-mu-row is-missing' });
			icon(row.createSpan({ cls: 'ev-mu-lcover' }), 'x-circle');
			const t = row.createSpan({ cls: 'ev-mu-row-t' });
			t.createEl('b', { cls: 'ev-mu-name', text: shown(l.link) });
			t.createEl('small', { text: 'Not found' });
			continue;
		}
		if (r.kind === 'playlist') {
			const list = p.cachedPlaylist(r.path);
			if (!list) void p.readPlaylist(r.path).then(x => { if (x) p.trigger('changed'); });
			playlistRow(body, {
				name: r.name, sub: list ? playlistSub(p, list) : 'Playlist', on: st.on, playing: st.playing,
				onTap: () => void p.playLine(l, from), onPlay: () => void p.playLine(l, from),
				menu: withExtra((m) => {
					m.addItem(i => i.setTitle('Open in the panel').setIcon('list-music').onClick(() => void plugin.openMusic().then(v => v?.showPlaylist(r.path))));
					m.addItem(i => i.setTitle('Open the note').setIcon('file-text').onClick(() => void plugin.app.workspace.openLinkText(r.path, from, false)));
				}),
			});
			continue;
		}
		if (st.channel === 'effects') {
			const t = r.track;
			const looping = () => p.effects().some(f => f.path === t.path && f.loop);
			effectRow(body, p, t, {
				onTap: () => p.fire(t),
				menu: withExtra((m) => {
					m.addItem(i => i.setTitle(looping() ? 'Stop the loop' : 'Play on a loop').setIcon('repeat').onClick(() => p.fire(t, { loop: true })));
					m.addSeparator();
					trackMenu(plugin, m, t);
				}),
			});
			continue;
		}
		if (st.channel === 'ambience') ambienceRow(body, p, r.track, { on: st.on, playing: st.playing, onTap: () => void p.playLine(l, from), menu: withExtra((m) => trackMenu(plugin, m, r.track)) });
		else trackRow(body, p, r.track, { on: st.on, playing: st.playing, sub: st.on ? (st.playing ? 'Music · playing' : 'Music · paused') : 'Music', onTap: () => void p.playLine(l, from), menu: withExtra((m) => trackMenu(plugin, m, r.track)) });
	}
}

/** Play the card's first music line and first ambience line together: the scene in one tap. */
function playScene(plugin: EmberVaultPlugin, lines: readonly MusicLine[], from: string): void {
	const p = plugin.music;
	const music = lines.find(l => p.lineState(l, from).channel === 'music' && p.resolve(l.link, from));
	const amb = lines.find(l => p.lineState(l, from).channel === 'ambience' && p.resolve(l.link, from));
	const musicOn = music && p.lineState(music, from).playing;
	const ambOn = amb && p.lineState(amb, from).playing;
	// Both already playing: pause both.
	if (musicOn && ambOn) { void p.toggle(); p.toggleAmbience(); return; }
	if (music && !musicOn) void p.playLine(music, from);
	if (amb && !ambOn) void p.playLine(amb, from);
}

/** Does every channel the card's Play starts play now? */
function sceneOn(p: MusicPlayer, lines: readonly MusicLine[], from: string): boolean {
	const music = lines.find(l => p.lineState(l, from).channel === 'music' && p.resolve(l.link, from));
	const amb = lines.find(l => p.lineState(l, from).channel === 'ambience' && p.resolve(l.link, from));
	return !!music && !!amb && p.lineState(music, from).playing && p.lineState(amb, from).playing;
}

/** The picker, for a card: playlists first, then every channel. Lines kept keep their prefix and place. */
export async function pickCardLines(plugin: EmberVaultPlugin, from: string, current: readonly MusicLine[], title = 'Music for this card'): Promise<MusicLine[] | null> {
	const p = plugin.music;
	const keyOf = (l: MusicLine) => { const r = p.resolve(l.link, from); return r ? (r.kind === 'playlist' ? r.path : r.track.path) : null; };
	const picked = current.map(keyOf).filter((k): k is string => !!k);
	const got = await pickSounds(plugin, {
		title, from, channels: ['music', 'ambience', 'effects'], playlists: true, picked,
		cta: (n) => (n ? `Use ${n} ${n === 1 ? 'sound' : 'sounds'}` : 'Use none'),
	});
	if (!got) return null;
	const chosen = new Map(got.map(g => [keyOf(g) ?? g.link, g]));
	// What was there and still is, in its place and with its prefix; then what's new.
	const kept = current.filter(l => { const k = keyOf(l); return k ? chosen.has(k) : true; });
	const had = new Set(current.map(keyOf));
	const added = [...chosen.entries()].filter(([k]) => !had.has(k)).map(([, g]) => ({ link: g.link }));
	return [...kept, ...added];
}

class MusicCard extends MarkdownRenderChild {
	private def: MusicDef;

	constructor(el: HTMLElement, private plugin: EmberVaultPlugin, private source: string, private ctx: MarkdownPostProcessorContext) {
		super(el);
		this.def = parseMusicBlock(source);
	}

	onload(): void {
		const p = this.plugin.music;
		const redraw = () => this.draw();
		this.registerEvent(p.on('changed', redraw));
		this.registerEvent(p.on('library', redraw));
		this.registerEvent(p.on('durations', () => fillDurations(this.containerEl, p)));
		this.draw();
	}

	private canEdit(): boolean {
		return !!this.ctx.getSectionInfo(this.containerEl);
	}

	private draw(): void {
		const el = this.containerEl;
		const from = this.ctx.sourcePath;
		const p = this.plugin.music;
		const lines = musicLines(this.def);
		el.empty();
		const c = this.plugin.campaigns.of(from);
		const compact = lines.length === 1 && !this.def.title;
		const card = el.createDiv({ cls: `ev-mu ev-mu-card${compact ? ' is-compact' : ''}` });
		applyLook(card, this.plugin.system(c?.home.path ?? from).id);
		const edit = () => void this.edit();
		const head = card.createDiv({ cls: 'ev-mu-card-h' });
		icon(head, 'music-notes');
		head.createSpan({ cls: 'ev-mu-card-t', text: this.def.title || 'Music' });
		const channels = new Set(lines.filter(l => p.resolve(l.link, from)).map(l => p.lineState(l, from).channel));
		if (channels.has('music') && channels.has('ambience')) {
			const on = sceneOn(p, lines, from);
			musicPill(head, on ? 'pause-fill' : 'play-fill', on ? 'Pause' : 'Play', () => playScene(this.plugin, lines, from), { title: on ? 'Pause the music and ambience' : 'Play the music and ambience together' });
		}
		if (this.canEdit()) iconButton(head, 'edit', 'Edit the music', edit, { cls: 'is-sm' });
		const body = card.createDiv({ cls: 'ev-mu-card-b' });
		if (!lines.length) {
			body.createDiv({ cls: 'ev-mu-card-empty', text: 'No music yet.' });
			if (this.canEdit()) {
				const add = body.createEl('button', { cls: 'ev-mu-add', attr: { type: 'button' } });
				icon(add, 'music-notes-plus');
				add.appendText('Add music');
				add.addEventListener('click', edit);
			}
			return;
		}
		drawMusicLines(this.plugin, body, lines, from, compact && this.canEdit() ? (m) => m.addItem(i => i.setTitle('Edit the music').setIcon('pencil').onClick(edit)) : undefined);
	}

	private async edit(): Promise<void> {
		const lines = await pickCardLines(this.plugin, this.ctx.sourcePath, musicLines(this.def));
		if (!lines) return;
		const next = withLines(this.def, lines);
		await rewriteBlock(this.plugin, this.containerEl, this.ctx, this.source, musicBlockSource(next), 'music', 'save the music');
	}
}

/** A note's `music:` property, as a compact row under an NPC's or a place's card. Nothing when it has none. */
export function drawMusicProperty(plugin: EmberVaultPlugin, el: HTMLElement, path: string, fm: Record<string, unknown>): void {
	const lines = propertyLines(fm.music);
	if (!lines.length) return;
	const holder = el.createDiv({ cls: 'ev-mu ev-mu-card is-compact ev-mu-card-prop' });
	applyLook(holder, plugin.system(path).id);
	const body = holder.createDiv({ cls: 'ev-mu-card-b' });
	const p = plugin.music;
	const draw = () => { body.empty(); drawMusicLines(plugin, body, lines, path); };
	draw();
	// The row lives as long as its card: a redraw after it's gone lets go of the player.
	const refs = [p.on('changed', () => tick()), p.on('library', () => tick())];
	const tick = () => { if (!holder.isConnected) { refs.forEach(r => p.offref(r)); return; } draw(); };
}

export function registerMusicCards(plugin: EmberVaultPlugin): void {
	plugin.registerMarkdownCodeBlockProcessor('music', (source, el, ctx) => {
		ctx.addChild(new MusicCard(el, plugin, source, ctx));
	});
}
