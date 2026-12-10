// The parts every music surface is drawn from, as the music study draws them
// (prototypes/music-study/src/30-music-parts.js): icon buttons, the playing bars,
// rows for tracks, loops and playlists, effect pads, the progress line and volume.
// One anatomy in every game; the game's look comes from the --ev-* tokens.

import { Menu, setIcon, setTooltip } from 'obsidian';
import { evIcon, EvIconName } from '../icons';
import { pill } from '../pill';
import { onLongPress } from '../touch';
import { formatTime, Track } from './library';
import type { MusicPlayer } from './player';

/** The icon for a music folder: a few words people use, else notes. */
export function groupIcon(group: string): EvIconName {
	const g = group.toLowerCase();
	if (/battle|fight|combat|boss|war/.test(g)) return 'swords';
	if (/tavern|inn|town|village|feast/.test(g)) return 'music-notes';
	if (/myster|dark|horror|dungeon|crypt|dread/.test(g)) return 'moon';
	if (/travel|road|journey|explor|wild/.test(g)) return 'path';
	return 'music-notes';
}

export function icon(parent: HTMLElement, name: EvIconName, cls = ''): HTMLElement {
	const el = parent.createSpan({ cls: ['ev-mu-i', cls].filter(Boolean).join(' '), attr: { 'aria-hidden': 'true' } });
	setIcon(el, evIcon(name));
	return el;
}

/** An icon button: 36px (40 on touch); `big` is the round Play. */
export function iconButton(parent: HTMLElement, name: EvIconName, title: string, onClick: (e: MouseEvent) => void, o: { on?: boolean; cls?: string } = {}): HTMLButtonElement {
	const b = parent.createEl('button', { cls: ['ev-mu-ib', o.on ? 'is-on' : '', o.cls ?? ''].filter(Boolean).join(' '), attr: { 'aria-label': title, type: 'button' } });
	if (o.on !== undefined) b.setAttr('aria-pressed', String(!!o.on));
	setIcon(b, evIcon(name));
	b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(e); });
	return b;
}

/** A compact icon+label button: core's pill, centred by the shared rule. */
export function musicPill(parent: HTMLElement, name: EvIconName, text: string, onClick: () => void, o: { cta?: boolean; title?: string; cls?: string } = {}): HTMLElement {
	const el = pill(parent, { tag: 'button', icon: evIcon(name), text, cls: ['ev-mu-pill', o.cta ? 'is-cta' : '', o.cls ?? ''].filter(Boolean).join(' '), title: o.title });
	el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
	return el;
}

/** Four bars that bounce on their own while something plays; still when paused (and under reduced motion). */
export function eq(parent: HTMLElement, on: boolean): HTMLElement {
	const el = parent.createSpan({ cls: `ev-mu-eq${on ? ' is-on' : ''}`, attr: { 'aria-hidden': 'true' } });
	for (let i = 0; i < 4; i++) el.createEl('i');
	return el;
}

/** The folder's icon on a quiet tile (no art in v1). */
export function cover(parent: HTMLElement, name: EvIconName, size: number): HTMLElement {
	const el = parent.createSpan({ cls: 'ev-mu-cover' });
	el.style.setProperty('--ev-mu-s', `${size}px`);
	setIcon(el, evIcon(name));
	return el;
}

/** "3:07" once the file's length is known; '' before. */
export function durationText(player: MusicPlayer, path: string): string {
	const d = player.duration(path);
	return d ? formatTime(d) : '';
}

/** A row's title and subtitle. */
export function rowText(row: HTMLElement, title: string, sub?: string): HTMLElement {
	const t = row.createSpan({ cls: 'ev-mu-row-t' });
	// One line each, ending in … when it's long: the whole of it is the tooltip.
	t.setAttr('title', sub ? `${title}\n${sub}` : title);
	t.createEl('b', { cls: 'ev-mu-name', text: title });
	if (sub) t.createEl('small', { cls: 'ev-mu-sub', text: sub });
	return t;
}

/** A tappable row: click, Enter or Space; right-click and long-press open its menu. */
export function row(parent: HTMLElement, cls: string, onTap?: () => void, menu?: (m: Menu) => void): HTMLElement {
	const el = parent.createDiv({ cls: ['ev-mu-row', cls].filter(Boolean).join(' ') });
	if (onTap) {
		el.setAttr('role', 'button');
		el.tabIndex = 0;
		el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onTap(); });
		el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } });
	}
	if (menu) {
		const open = (e: MouseEvent | TouchEvent) => {
			const m = new Menu();
			menu(m);
			if (e instanceof MouseEvent) m.showAtMouseEvent(e);
			else { const r = el.getBoundingClientRect(); m.showAtPosition({ x: r.left + 20, y: r.bottom }); }
		};
		el.addEventListener('contextmenu', (e) => { e.preventDefault(); open(e); });
		onLongPress(el, (e) => open(e));
	}
	return el;
}

/** A track row (music): its number or the bars, name, folder, time, ⋯. */
export function trackRow(parent: HTMLElement, player: MusicPlayer, t: Track, o: { on: boolean; playing: boolean; n?: number; sub?: string; onTap?: () => void; menu?: (m: Menu) => void; trailing?: (row: HTMLElement) => void }): HTMLElement {
	const r = row(parent, `ev-mu-trow${o.on ? ' is-on' : ''}`, o.onTap, o.menu);
	r.dataset.path = t.path;
	// A numbered list keeps its numbers; a sound on its own gets its square, as ambience and effects do.
	const n = r.createSpan({ cls: o.n !== undefined ? 'ev-mu-n' : 'ev-mu-lcover' });
	if (o.on) eq(n, o.playing);
	else if (o.n !== undefined) n.setText(String(o.n));
	else icon(n, 'music-note');
	rowText(r, t.name, o.sub);
	r.createSpan({ cls: 'ev-mu-dur', text: durationText(player, t.path) }).dataset.dur = t.path;
	if (o.trailing) o.trailing(r);
	else moreButton(r, o.menu);
	return r;
}

/** The row's ⋯, when it has a menu. */
function moreButton(r: HTMLElement, menu?: (m: Menu) => void): void {
	if (menu) iconButton(r, 'more', 'More', (e) => { const m = new Menu(); menu(m); m.showAtMouseEvent(e); }, { cls: 'is-sm' });
}

/** An ambience row: tap to crossfade to it, or pause it; it loops. */
export function ambienceRow(parent: HTMLElement, player: MusicPlayer, t: Track, o: { on: boolean; playing: boolean; onTap: () => void; menu?: (m: Menu) => void }): HTMLElement {
	const r = row(parent, `ev-mu-arow${o.on ? ' is-on' : ''}`, o.onTap, o.menu);
	r.dataset.path = t.path;
	const c = r.createSpan({ cls: 'ev-mu-lcover' });
	if (o.on) eq(c, o.playing);
	else icon(c, 'wave-sine');
	rowText(r, t.name, o.on ? (o.playing ? 'Ambience · playing' : 'Ambience · paused') : 'Ambience');
	r.createSpan({ cls: 'ev-mu-dur', text: durationText(player, t.path) }).dataset.dur = t.path;
	moreButton(r, o.menu);
	return r;
}

/** An effect as a row, as cards show it: tap fires it; its menu loops it. */
export function effectRow(parent: HTMLElement, player: MusicPlayer, t: Track, o: { onTap: () => void; menu?: (m: Menu) => void }): HTMLElement {
	const firing = player.effects().filter(f => f.path === t.path);
	const loop = firing.some(f => f.loop);
	const r = row(parent, `ev-mu-fxrow${firing.length ? ' is-on' : ''}`, o.onTap, o.menu);
	r.dataset.path = t.path;
	const c = r.createSpan({ cls: 'ev-mu-lcover' });
	if (firing.length) eq(c, true);
	else icon(c, padIcon(t.name));
	rowText(r, t.name, loop ? 'Effect · looping' : firing.length ? 'Effect · playing' : 'Effect');
	r.createSpan({ cls: 'ev-mu-dur', text: durationText(player, t.path) }).dataset.dur = t.path;
	moreButton(r, o.menu);
	return r;
}

/** A playlist row: tap opens it (or plays it, on a card); ▶ plays it. */
export function playlistRow(parent: HTMLElement, o: { name: string; sub: string; on: boolean; playing: boolean; onTap: () => void; onPlay: () => void; menu?: (m: Menu) => void }): HTMLElement {
	const r = row(parent, `ev-mu-lrow${o.on ? ' is-on' : ''}`, o.onTap, o.menu);
	icon(r.createSpan({ cls: 'ev-mu-lcover' }), 'playlist');
	rowText(r, o.name, o.sub);
	if (o.on) eq(r, o.playing);
	const playing = o.on && o.playing;
	iconButton(r, playing ? 'pause-fill' : 'play-fill', playing ? 'Pause' : `Play ${o.name}`, () => o.onPlay(), { cls: 'is-sm ev-mu-lplay' });
	return r;
}

/** An effect pad: a tap fires it; it fills while it plays; long-press (right-click) loops it. */
export function pad(parent: HTMLElement, player: MusicPlayer, t: Track, o: { small?: boolean; fire: (loop: boolean) => void }): HTMLElement {
	const firing = player.effects().filter(f => f.path === t.path);
	const loop = firing.some(f => f.loop);
	const b = parent.createEl('button', { cls: ['ev-mu-pad', firing.length ? 'is-on' : '', loop ? 'is-loop' : '', o.small ? 'is-small' : ''].filter(Boolean).join(' '), attr: { type: 'button', 'aria-label': loop ? `${t.name}: looping. Tap to stop` : t.name } });
	b.dataset.path = t.path;
	const fill = b.createEl('i', { cls: 'ev-mu-pad-fill' });
	const latest = firing[firing.length - 1];
	if (latest && !latest.loop) {
		const d = latest.duration || player.duration(t.path) || 1;
		fill.style.setProperty('--ev-mu-d', `${d}s`);
		fill.style.setProperty('--ev-mu-delay', `-${Math.min(d, (Date.now() - latest.started) / 1000)}s`);
	}
	icon(b.createSpan({ cls: 'ev-mu-pad-i' }), padIcon(t.name));
	b.createSpan({ cls: 'ev-mu-pad-t', text: t.name, attr: { title: t.name } });
	if (!o.small) {
		const s = b.createEl('small');
		if (loop) { icon(s, 'repeat'); s.appendText('Loops'); }
		else s.setText(durationText(player, t.path));
		s.dataset.dur = loop ? '' : t.path;
	}
	b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); o.fire(false); });
	b.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); o.fire(true); });
	onLongPress(b, () => o.fire(true));
	setTooltip(b, loop ? 'Looping: tap to stop' : 'Tap to play · long-press to loop', { delay: 600 });
	return b;
}

/** An effect's icon from its name: a door, thunder, a roar… */
export function padIcon(name: string): EvIconName {
	const n = name.toLowerCase();
	if (/door|gate|creak/.test(n)) return 'door-open';
	if (/latch|lock|chain/.test(n)) return 'lock';
	if (/thunder|storm|lightning/.test(n)) return 'cloud-lightning';
	if (/roar|growl|snarl|bellow|beast|wolf|ogre|giant|monster|slime/.test(n)) return 'paw-print';
	if (/sword|blade|swing|draw|slash|clash/.test(n)) return 'sword';
	if (/fire|flame|burn/.test(n)) return 'flame';
	if (/magic|spell|arcane/.test(n)) return 'sparkle';
	if (/coin|gold|pouch/.test(n)) return 'coins';
	if (/book|page|scroll/.test(n)) return 'book';
	if (/foot|step/.test(n)) return 'footprints';
	if (/bottle|glass|drink|potion/.test(n)) return 'flask';
	if (/whisper|ghost|shade|dread|sting|swell|spirit/.test(n)) return 'ghost';
	return 'waveform';
}

/** A volume slider for one channel. */
export function range(parent: HTMLElement, value: number, label: string, onInput: (v: number) => void): HTMLInputElement {
	const el = parent.createEl('input', { cls: 'ev-mu-range', type: 'range', attr: { min: '0', max: '100', step: '1', 'aria-label': label } });
	el.value = String(Math.round(value * 100));
	el.style.setProperty('--ev-mu-v', `${el.value}%`);
	el.addEventListener('input', () => { el.style.setProperty('--ev-mu-v', `${el.value}%`); onInput(Number(el.value) / 100); });
	el.addEventListener('click', (e) => e.stopPropagation());
	return el;
}

/** The progress line: tap or drag to seek. Updated in place by `tickProgress`. */
export function progress(parent: HTMLElement, player: MusicPlayer): HTMLElement {
	const wrap = parent.createDiv({ cls: 'ev-mu-progress' });
	const bar = wrap.createDiv({ cls: 'ev-mu-prog', attr: { role: 'slider', 'aria-label': 'Position', tabindex: '0' } });
	bar.createEl('i');
	const times = wrap.createDiv({ cls: 'ev-mu-times' });
	times.createSpan({ cls: 'ev-mu-t-now' });
	times.createSpan({ cls: 'ev-mu-t-left' });
	const seekAt = (x: number) => {
		const r = bar.getBoundingClientRect();
		const len = player.length();
		if (!len || !r.width) return;
		player.seek(Math.max(0, Math.min(1, (x - r.left) / r.width)) * len);
		tickProgress(wrap.ownerDocument.body, player);
	};
	bar.addEventListener('pointerdown', (e) => {
		e.preventDefault();
		bar.setPointerCapture(e.pointerId);
		seekAt(e.clientX);
		const move = (m: PointerEvent) => seekAt(m.clientX);
		const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); };
		bar.addEventListener('pointermove', move);
		bar.addEventListener('pointerup', up);
		bar.addEventListener('pointercancel', up);
	});
	bar.addEventListener('keydown', (e) => {
		if (e.key === 'ArrowRight') { player.seek(player.position() + 5); e.preventDefault(); }
		if (e.key === 'ArrowLeft') { player.seek(Math.max(0, player.position() - 5)); e.preventDefault(); }
	});
	return wrap;
}

/** Move every progress line and mini bar in a document to where the music is. */
export function tickProgress(root: HTMLElement, player: MusicPlayer): void {
	const len = player.length(), pos = player.position();
	const p = len ? `${Math.min(100, (pos / len) * 100).toFixed(2)}%` : '0%';
	root.querySelectorAll<HTMLElement>('.ev-mu-prog, .ev-mu-mini').forEach(el => el.style.setProperty('--ev-mu-p', p));
	root.querySelectorAll<HTMLElement>('.ev-mu-t-now').forEach(el => el.setText(formatTime(pos)));
	root.querySelectorAll<HTMLElement>('.ev-mu-t-left').forEach(el => el.setText(len ? `−${formatTime(Math.max(0, len - pos))}` : ''));
}

/** Fill in times that weren't known when a view was drawn. */
export function fillDurations(root: HTMLElement, player: MusicPlayer): void {
	root.querySelectorAll<HTMLElement>('[data-dur]').forEach(el => {
		const path = el.dataset.dur;
		if (path && !el.textContent) el.setText(durationText(player, path));
	});
}
