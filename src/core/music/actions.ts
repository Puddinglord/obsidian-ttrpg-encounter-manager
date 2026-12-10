// What the music surfaces do beyond play and pause: make the Music folder, a new
// playlist, pick tracks (the picker), edit a playlist (reorder, take out, add),
// and a track's ⋯ menu.

import { Menu, Modal, normalizePath, Notice, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { gameDialog, dialogFoot } from '../dialog';
import { evIcon } from '../icons';
import { makeSortable } from '../tracker/sortable';
import { Channel, linkTarget, Track } from './library';
import { linkFor, newPlaylistText, writePlaylist } from './playlist-def';
import type { MusicLine } from './music-def';
import { groupIcon, icon, iconButton, musicPill, rowText } from './ui';

/** Make the campaign's Music folder, with Ambience, Effects and Playlists inside. */
export async function makeMusicFolder(plugin: EmberVaultPlugin): Promise<void> {
	const root = plugin.music.musicRoot();
	if (!root) { new Notice('Open a note in a campaign first.'); return; }
	const m = plugin.settings.music;
	for (const sub of ['', m.ambienceFolder, m.effectsFolder, 'Playlists']) await plugin.campaigns.ensureFolder(normalizePath(sub ? `${root}/${sub}` : root));
	new Notice(`Made ${root}. Put audio files in it, or drop them on it in the Campaign panel.`);
	plugin.music.invalidate();
	plugin.music.trigger('library');
}

/** A free file name in a folder ("Playlist 2.md"). */
function freePath(plugin: EmberVaultPlugin, folder: string, name: string): string {
	let n = 1;
	let p = normalizePath(`${folder}/${name}.md`);
	while (plugin.app.vault.getAbstractFileByPath(p)) p = normalizePath(`${folder}/${name} ${++n}.md`);
	return p;
}

/** New playlist: a note in Music/Playlists, opened in the panel in Edit. */
export async function newPlaylist(plugin: EmberVaultPlugin, links: readonly string[] = [], suggested?: string): Promise<string | null> {
	const root = plugin.music.musicRoot();
	if (!root) { new Notice('Open a note in a campaign first.'); return null; }
	const name = await askName(plugin, 'New playlist', 'Playlist', suggested);
	if (!name) return null;
	const folder = `${root}/Playlists`;
	await plugin.campaigns.ensureFolder(folder);
	const path = freePath(plugin, folder, name.replace(/[\\/:*?"<>|#^[\]]/g, '-'));
	await plugin.app.vault.create(path, newPlaylistText('order', links));
	plugin.music.invalidate(path);
	const view = await plugin.openMusic();
	view?.showPlaylist(path, !links.length);
	return path;
}

/** A small dialog asking for a name. */
function askName(plugin: EmberVaultPlugin, title: string, placeholder: string, value = ''): Promise<string | null> {
	return new Promise((resolve) => {
		const modal = new Modal(plugin.app);
		gameDialog(modal, plugin.system().id, { cls: 'ev-mu-name ev-mu', compact: true });
		modal.titleEl.setText(title);
		const input = modal.contentEl.createEl('input', { type: 'text', cls: 'ev-mu-name-input', value, attr: { placeholder, 'aria-label': 'Name' } });
		let done = false;
		const finish = (v: string | null) => { if (done) return; done = true; resolve(v); modal.close(); };
		const ok = () => { const v = input.value.trim(); if (v) finish(v); };
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
		dialogFoot(modal.contentEl, { cancel: () => finish(null), main: { text: 'Create', icon: evIcon('plus'), onClick: ok } });
		modal.onClose = () => { if (!done) { done = true; resolve(null); } };
		modal.open();
		window.setTimeout(() => input.focus(), 30);
	});
}

/** Write a playlist's links into its note. */
export async function writePlaylistNote(plugin: EmberVaultPlugin, path: string, links: readonly string[]): Promise<boolean> {
	const f = plugin.app.vault.getAbstractFileByPath(path);
	if (!(f instanceof TFile)) return false;
	await plugin.app.vault.process(f, (text) => writePlaylist(text, links));
	plugin.music.invalidate(path);
	await plugin.music.readPlaylist(path);
	plugin.music.trigger('changed');
	return true;
}

/** The link a playlist or card writes for a file: its name, or its path when another file has the same name. */
export function linkTo(plugin: EmberVaultPlugin, path: string, from: string): string {
	const f = plugin.app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) {
		const text = plugin.app.metadataCache.fileToLinktext(f, from, true);
		return `[[${text}]]`;
	}
	return linkFor(path);
}

/** The ⋯ menu of a track (long-press on touch). */
export function trackMenu(plugin: EmberVaultPlugin, m: Menu, t: Track): void {
	const p = plugin.music;
	m.addItem(i => i.setTitle('Play').setIcon('play').onClick(() => p.playOn(t.channel === 'effects' ? 'effects' : t.channel, t, { toggle: false })));
	if (t.channel === 'music') {
		m.addItem(i => i.setTitle('Loop this track').setIcon('repeat-1').onClick(() => p.loopTrack(t)));
		m.addItem(i => i.setTitle('Add to playlist…').setIcon('list-plus').onClick(() => addToPlaylist(plugin, t)));
	}
	if (t.channel !== 'ambience') m.addItem(i => i.setTitle('Play as ambience').setIcon('waves').onClick(() => p.playAmbience({ ...t, channel: 'ambience' }, { toggle: false })));
	if (t.channel !== 'effects') m.addItem(i => i.setTitle('Play as an effect').setIcon('zap').onClick(() => p.fire(t)));
	m.addSeparator();
	m.addItem(i => i.setTitle('Copy link').setIcon('link').onClick(() => {
		void navigator.clipboard.writeText(linkTo(plugin, t.path, '')).then(() => new Notice('Link copied'));
	}));
	m.addItem(i => i.setTitle('Show in the file explorer').setIcon('folder-open').onClick(() => {
		const f = plugin.app.vault.getAbstractFileByPath(t.path);
		const explorer = plugin.app.workspace.getLeavesOfType('file-explorer')[0]?.view as unknown as { revealInFolder?: (f: unknown) => void } | undefined;
		if (f && explorer?.revealInFolder) explorer.revealInFolder(f);
	}));
}

/** Add a track to a playlist the campaign has (or a new one). */
function addToPlaylist(plugin: EmberVaultPlugin, t: Track): void {
	const lists = plugin.music.playlists();
	const m = new Menu();
	for (const l of lists) m.addItem(i => i.setTitle(l.name).setIcon('list-music').onClick(async () => {
		const list = await plugin.music.readPlaylist(l.path);
		if (!list) return;
		await writePlaylistNote(plugin, l.path, [...list.items.map(x => x.link), linkTo(plugin, t.path, l.path)]);
		new Notice(`Added ${t.name} to ${l.name}`);
	}));
	if (lists.length) m.addSeparator();
	m.addItem(i => i.setTitle('New playlist…').setIcon('plus').onClick(() => void newPlaylist(plugin, [linkTo(plugin, t.path, '')])));
	const r = activeDocument.body.getBoundingClientRect();
	m.showAtPosition({ x: r.width / 2, y: r.height / 3 });
}

// ---- The picker: tracks (and, for a card, playlists, loops and effects) as a list with checkboxes

export interface PickedLine extends MusicLine {
	name: string;
}

/** The picker dialog. For a playlist it lists music; for a card every channel and the playlists too. */
export function pickSounds(plugin: EmberVaultPlugin, o: { title: string; from: string; channels: Channel[]; playlists?: boolean; picked?: string[]; cta: (n: number) => string }): Promise<PickedLine[] | null> {
	return new Promise((resolve) => {
		const p = plugin.music;
		const lib = p.library(plugin.campaigns.of(o.from)?.folder);
		const modal = new Modal(plugin.app);
		gameDialog(modal, plugin.system(o.from).id, { cls: 'ev-mu-picker ev-mu' });
		modal.titleEl.setText(o.title);
		const picked = new Map<string, PickedLine>();
		const search = modal.contentEl.createDiv({ cls: 'ev-mu-search' });
		icon(search, 'search');
		const input = search.createEl('input', { type: 'search', attr: { placeholder: 'Search', 'aria-label': 'Search' } });
		const body = modal.contentEl.createDiv({ cls: 'ev-mu-dlg-b' });
		let done = false;
		const finish = (v: PickedLine[] | null) => { if (done) return; done = true; resolve(v); modal.close(); };
		const foot = dialogFoot(modal.contentEl, { cancel: () => finish(null), main: { text: o.cta(0), icon: evIcon('plus'), onClick: () => finish([...picked.values()]) } });
		const relabel = () => { foot.main.querySelector('.ev-pill-text')?.setText(o.cta(picked.size)); foot.main.disabled = !picked.size; };
		relabel();

		type Entry = { key: string; name: string; sub?: string; line: PickedLine };
		const sections: { title: string; ic: Parameters<typeof icon>[1]; entries: Entry[] }[] = [];
		const link = (path: string) => linkTo(plugin, path, o.from);
		if (o.playlists) {
			const lists = p.playlists(plugin.campaigns.of(o.from)?.folder);
			if (lists.length) sections.push({ title: 'Playlists', ic: 'playlist', entries: lists.map(l => ({ key: l.path, name: l.name, line: { link: link(l.path), name: l.name } })) });
		}
		if (o.channels.includes('music')) for (const g of lib.groups) sections.push({ title: g.name || plugin.settings.music.folder, ic: groupIcon(g.name), entries: g.tracks.map(t => ({ key: t.path, name: t.name, line: { link: link(t.path), name: t.name } })) });
		if (o.channels.includes('ambience') && lib.ambience.length) sections.push({ title: 'Ambience', ic: 'wave-sine', entries: lib.ambience.map(t => ({ key: t.path, name: t.name, line: { link: link(t.path), name: t.name } })) });
		if (o.channels.includes('effects') && lib.effects.length) sections.push({ title: 'Effects', ic: 'lightning', entries: lib.effects.map(t => ({ key: t.path, name: t.name, line: { link: link(t.path), name: t.name } })) });
		for (const key of o.picked ?? []) {
			const e = sections.flatMap(s => s.entries).find(x => x.key === key);
			if (e) picked.set(key, e.line);
		}
		relabel();

		const draw = () => {
			body.empty();
			const q = input.value.trim().toLowerCase();
			let any = false;
			for (const s of sections) {
				const entries = s.entries.filter(e => !q || e.name.toLowerCase().includes(q));
				if (!entries.length) continue;
				any = true;
				const sec = body.createDiv({ cls: 'ev-mu-sec' });
				icon(sec, s.ic);
				sec.appendText(s.title);
				if (entries.length > 1) {
					const all = sec.createEl('button', { cls: 'ev-mu-link', text: entries.every(e => picked.has(e.key)) ? 'Clear' : 'Add all', attr: { type: 'button' } });
					all.addEventListener('click', () => {
						const clear = entries.every(e => picked.has(e.key));
						for (const e of entries) { if (clear) picked.delete(e.key); else picked.set(e.key, e.line); }
						relabel();
						draw();
					});
				}
				for (const e of entries) {
					const on = picked.has(e.key);
					const r = body.createDiv({ cls: `ev-mu-row is-check${on ? ' is-on' : ''}`, attr: { role: 'checkbox', 'aria-checked': String(on), tabindex: '0' } });
					const box = r.createSpan({ cls: `ev-mu-check${on ? ' is-on' : ''}` });
					if (on) icon(box, 'check');
					rowText(r, e.name, e.sub);
					const toggle = () => { if (picked.has(e.key)) picked.delete(e.key); else picked.set(e.key, e.line); relabel(); draw(); };
					r.addEventListener('click', toggle);
					r.addEventListener('keydown', (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); toggle(); } });
				}
			}
			if (!any) body.createEl('p', { cls: 'ev-mu-hint', text: sections.length ? 'Nothing by that name.' : `No sound in ${p.musicRoot(plugin.campaigns.of(o.from)?.folder) || 'this campaign'} yet.` });
		};
		input.addEventListener('input', draw);
		draw();
		modal.onClose = () => { if (!done) { done = true; resolve(null); } };
		modal.open();
		window.setTimeout(() => input.focus(), 30);
	});
}

/** Add tracks: the picker, then the links appended to `links` (the playlist being edited) or written. */
export async function addTracks(plugin: EmberVaultPlugin, path: string, links: string[] | null, redraw: () => void): Promise<void> {
	const name = path.split('/').pop()?.replace(/\.md$/, '') ?? 'the playlist';
	const got = await pickSounds(plugin, { title: `Add to ${name}`, from: path, channels: ['music'], cta: (n) => (n ? `Add ${n} ${n === 1 ? 'track' : 'tracks'}` : 'Add tracks') });
	if (!got?.length) return;
	if (links) { links.push(...got.map(g => g.link)); redraw(); return; }
	const list = await plugin.music.readPlaylist(path);
	await writePlaylistNote(plugin, path, [...(list?.items.map(i => i.link) ?? []), ...got.map(g => g.link)]);
	redraw();
}

/** A playlist in Edit: grips to reorder, × to take out, Add tracks. `links` changes in place; Done writes it. */
export function editPlaylist(plugin: EmberVaultPlugin, body: HTMLElement, links: string[], path: string, redraw: () => void): void {
	const list = body.createDiv({ cls: 'ev-mu-edit' });
	links.forEach((l, i) => {
		const r = list.createDiv({ cls: 'ev-mu-row ev-mu-erow', attr: { 'data-id': String(i) } });
		const grip = r.createSpan({ cls: 'ev-mu-grip ev-sort-handle', attr: { 'aria-label': 'Drag to reorder' } });
		icon(grip, 'dots-six-vertical');
		r.createSpan({ cls: 'ev-mu-n', text: String(i + 1) });
		const target = linkTarget(l);
		const found = plugin.music.resolve(l, path);
		rowText(r, (target.split('/').pop() ?? target).replace(/\.[^.]+$/, ''), found ? undefined : 'Not found');
		iconButton(r, 'x', 'Take out of the playlist', () => { links.splice(i, 1); redraw(); }, { cls: 'is-sm' });
	});
	makeSortable(list, {
		items: '.ev-mu-erow',
		ignore: 'button',
		onDrop: (key, to) => {
			const from = Number(key);
			const [moved] = links.splice(from, 1);
			links.splice(to, 0, moved);
			redraw();
		},
	});
	if (!links.length) body.createEl('p', { cls: 'ev-mu-hint', text: 'No tracks yet.' });
	const foot = body.createDiv({ cls: 'ev-mu-foot' });
	musicPill(foot, 'plus', 'Add tracks', () => void addTracks(plugin, path, links, redraw));
}
