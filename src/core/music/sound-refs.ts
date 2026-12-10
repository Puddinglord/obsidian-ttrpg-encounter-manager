// Inline sounds: `sound:Door creak`, `music:Tavern night`, `effect:The old door (Door creak.wav)`
// in any text, as a pill that plays it. The pill shows what it plays on (its channel's icon), and
// while it plays it's tinted with a pause in front; it keeps itself up to date as the player
// changes, in Reading view and Live Preview alike. A file renamed or moved takes its refs with it.

import { EditorSuggestContext, Menu, TFile, type TAbstractFile } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import type { EvIconName } from '../icons';
import { refPill, type InlineRefProvider } from '../inline-refs';
import { RefSuggest } from '../ref-suggest';
import { onLongPress } from '../touch';
import { trackMenu } from './actions';
import { isAudioPath } from './library';
import type { MusicLine } from './music-def';
import { parseSoundRef, renameSoundRefs, soundChannel, type SoundRef, type SoundWord } from './sound-ref-def';
import { groupIcon, padIcon } from './ui';

/** What a ref plays: its target, or (a name with brackets of its own) the whole of it. */
function lineFor(plugin: EmberVaultPlugin, r: SoundRef, from: string): MusicLine | null {
	const channel = soundChannel(r.word);
	for (const t of r.pinned ? [r.target, `${r.label} (${r.target})`] : [r.target]) {
		const line = { link: `[[${t}]]`, channel };
		if (plugin.music.resolve(line.link, from)) return line;
	}
	return null;
}

/** Draw the pill into `el` (a new one, or the one on screen, redrawn in place as the player changes). */
function drawPill(plugin: EmberVaultPlugin, el: HTMLElement, code: string, from: string): void {
	const p = plugin.music;
	const r = parseSoundRef(code);
	const line = r && lineFor(plugin, r, from);
	const st = line && p.lineState(line, from);
	const res = st?.resolved;
	let ic: EvIconName = 'music-note';
	if (res?.kind === 'playlist') ic = 'playlist';
	else if (st?.channel === 'ambience') ic = 'wave-sine';
	else if (st?.channel === 'effects' && res?.kind === 'track') ic = padIcon(res.track.name);
	else if (res?.kind === 'track') ic = groupIcon(res.track.group);
	const playing = !!st?.on && st.playing && st.channel !== 'effects';
	const kind = st?.channel === 'effects' ? 'Effect' : st?.channel === 'ambience' ? 'Ambience' : 'Music';
	const fresh = refPill({
		cls: `ev-sound-ref ch-${st?.channel ?? 'music'}${st?.on ? ' is-on' : ''}`,
		icon: { name: playing ? 'pause-fill' : ic, label: kind },
		name: r?.label ?? code,
		nameAttr: { 'aria-label': `${playing ? 'Pause' : 'Play'} ${r?.label ?? code}`, title: `${kind}: ${res ? (res.kind === 'playlist' ? res.name : res.track.name) : ''}` },
		unknown: line ? undefined : { title: 'No sound by that name', label: 'Unknown sound' },
		ref: { key: 'evSound', text: code, sourcePath: from },
	});
	el.className = fresh.el.className;
	for (const [k, v] of Object.entries(fresh.el.dataset)) if (v !== undefined) el.dataset[k] = v;
	el.replaceChildren(...Array.from(fresh.el.childNodes));
	if (!line || !res) return;
	const name = el.querySelector<HTMLElement>('.ev-inline-name');
	const tap = (e: Event) => { e.preventDefault(); e.stopPropagation(); void p.playLine(line, from); };
	name?.addEventListener('click', tap);
	el.querySelector('.ev-inline-kind')?.addEventListener('click', tap);
	const menu = (e: MouseEvent | TouchEvent) => {
		e.preventDefault();
		const m = new Menu();
		if (res.kind === 'track') trackMenu(plugin, m, res.track);
		else {
			m.addItem(i => i.setTitle('Open in the panel').setIcon('list-music').onClick(() => void plugin.openMusic().then(v => v?.showPlaylist(res.path))));
			m.addItem(i => i.setTitle('Open the note').setIcon('file-text').onClick(() => void plugin.app.workspace.openLinkText(res.path, from, false)));
		}
		if (e instanceof MouseEvent) m.showAtMouseEvent(e);
		else { const b = el.getBoundingClientRect(); m.showAtPosition({ x: b.left, y: b.bottom }); }
	};
	el.addEventListener('contextmenu', (e) => menu(e));
	onLongPress(el, (e) => menu(e));
}

/** A sound's pill: drawn now, and again in place whenever the player or the library changes, while it's on screen. */
function soundPill(plugin: EmberVaultPlugin, code: string, from: string): HTMLElement {
	const el = createSpan();
	drawPill(plugin, el, code, from);
	const p = plugin.music;
	// Held weakly: Reading view detaches sections scrolled away and puts them back, so a pill off the page
	// still follows the player, and lets go of it once the pill itself is gone.
	const ref = new WeakRef(el);
	const tick = () => {
		const pill = ref.deref();
		if (!pill) { p.offref(a); p.offref(b); return; }
		drawPill(plugin, pill, code, from);
	};
	const a = p.on('changed', tick), b = p.on('library', tick);
	return el;
}

export function soundRefProvider(plugin: EmberVaultPlugin): InlineRefProvider {
	return {
		id: 'music',
		parse: (code) => (parseSoundRef(code) ? code : null),
		create: (code, from) => soundPill(plugin, code, from),
		resolves: (code, from) => { const r = parseSoundRef(code); return !!r && !!lineFor(plugin, r, from); },
	};
}

/**
 * A sound file or playlist note renamed or moved: its refs in the notes of its campaign (or, for one
 * outside any campaign, in notes outside any) follow it, as Obsidian's links do.
 */
export async function followRenamedSound(plugin: EmberVaultPlugin, f: TAbstractFile, oldPath: string): Promise<void> {
	if (!(f instanceof TFile)) return;
	if (!isAudioPath(f.path) && !(f.extension === 'md' && plugin.music.isPlaylist(f))) return;
	const app = plugin.app;
	const home = plugin.campaigns.of(f.path)?.folder ?? null;
	const oldName = (oldPath.split('/').pop() ?? '').replace(/\.[^.]+$/, '').toLowerCase();
	for (const note of app.vault.getMarkdownFiles()) {
		if ((plugin.campaigns.of(note.path)?.folder ?? null) !== home) continue;
		const text = await app.vault.cachedRead(note);
		if (!text.toLowerCase().includes(oldName)) continue;
		if (renameSoundRefs(text, oldPath, f.path) === text) continue;
		await app.vault.process(note, (t) => renameSoundRefs(t, oldPath, f.path));
	}
}

type SoundItem = { name: string; note: string };

/**
 * Autocomplete after "`sound:", "`music:", "`ambience:" or "`effect:": the campaign's sounds, the
 * channel's own first (playlists with music), and picking one writes its name and closing backtick.
 */
class SoundRefSuggest extends RefSuggest<SoundItem> {
	constructor(private plugin: EmberVaultPlugin, private word: SoundWord) {
		super(plugin.app, `${word}:`, { ignoreCase: true, kinds: '' });
		this.setInstructions([{ command: '↑↓', purpose: 'to navigate' }, { command: '↵', purpose: 'to insert' }]);
	}

	getSuggestions(ctx: EditorSuggestContext): SoundItem[] {
		const p = this.plugin.music;
		const camp = this.plugin.campaigns.of(ctx.file?.path ?? '')?.folder;
		const lib = p.library(camp);
		const kind = { music: 'Music', ambience: 'Ambience', effects: 'Effect' } as const;
		const items: (SoundItem & { ch: string })[] = [
			...p.playlists(camp).map(l => ({ name: l.name, note: 'Playlist', ch: 'music' })),
			...lib.tracks.map(t => ({ name: t.name, note: `${kind[t.channel]}${t.group ? ` · ${t.group}` : ''}`, ch: t.channel })),
		];
		const want = soundChannel(this.word);
		const q = ctx.query.trim().toLowerCase();
		return items
			.filter(i => !q || i.name.toLowerCase().includes(q))
			.sort((a, b) => Number(!!want && b.ch === want) - Number(!!want && a.ch === want) || Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name));
	}

	protected refOf(item: SoundItem): string { return item.name; }
	protected describe(item: SoundItem): { name: string; note: string } { return item; }
}

export function registerSoundRefs(plugin: EmberVaultPlugin): void {
	plugin.inlineRefs.add(soundRefProvider(plugin));
	for (const w of ['sound', 'music', 'ambience', 'effect'] as const) plugin.registerEditorSuggest(new SoundRefSuggest(plugin, w));
}
