// Encounter sound: an encounter block's `music:` and `ambience:` lines, drawn
// under its monsters (▶ plays one now, ⋯ changes or removes it, Add music when
// there's none); Run crossfades both, with Undo; End combat brings back what
// was playing, with Keep. Players get no encounter music.

import { Menu, Notice } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import type { EncounterDef } from '../encounter-def';
import { applyLook } from '../look';
import { linkTarget } from './library';
import { parseMusicLine } from './music-def';
import type { FightSound } from './player';
import { icon, iconButton } from './ui';
import { pickSounds } from './actions';

const nameOf = (link: string) => (linkTarget(link).split('/').pop() ?? link).replace(/\.[^.]+$/, '');

/** A notice with the music icon, a line of text and one action. */
export function musicToast(plugin: EmberVaultPlugin, text: string, act?: { label: string; run: () => void }): Notice {
	let notice: Notice | null = null;
	const frag = createFragment((f) => {
		const body = f.createDiv({ cls: 'ev-mu ev-mu-toast' });
		applyLook(body, plugin.system().id);
		icon(body, 'music-notes');
		body.createSpan({ text });
		if (act) {
			const b = body.createEl('button', { cls: 'ev-mu-toast-act', text: act.label, attr: { type: 'button' } });
			b.addEventListener('click', (e) => { e.stopPropagation(); act.run(); notice?.hide(); });
		}
	});
	notice = new Notice(frag, act ? 8000 : 4000);
	return notice;
}

/** "Battle and Wind in the spire". */
function both(f: FightSound): string {
	return [f.music?.name, f.ambience?.name].filter(Boolean).join(' and ');
}

/** What Run replaced, by name: the playlist or track, or the loop. */
function replacedName(plugin: EmberVaultPlugin, f: FightSound): string {
	const m = f.replaced.music;
	if (m?.playlist) return m.playlist.split('/').pop()?.replace(/\.md$/, '') ?? '';
	if (m?.path) return nameOf(m.path);
	const a = f.replaced.ambience;
	return a?.path ? nameOf(a.path) : '';
}

/** Run: after the game loaded the fight, its sound, and a toast with Undo. */
export async function startEncounterSound(plugin: EmberVaultPlugin, def: EncounterDef, path: string): Promise<void> {
	if (!def.music && !def.ambience) return;
	const f = await plugin.music.startFight({ music: def.music, ambience: def.ambience }, path);
	if (!f) return;
	const verb = f.music && f.ambience ? 'are' : 'is';
	const back = replacedName(plugin, f);
	musicToast(plugin, `${both(f)} ${verb} playing.${back && plugin.settings.music.comeBack ? ` ${back} comes back when the fight ends.` : ''}`, { label: 'Undo', run: () => void plugin.music.undoFight(f) });
}

/** End combat: what was playing comes back, and a toast offers to keep the fight's sound. */
export async function endEncounterSound(plugin: EmberVaultPlugin): Promise<void> {
	const f = await plugin.music.endFight();
	if (!f) return;
	const back = replacedName(plugin, f);
	const name = f.music?.name ?? f.ambience?.name ?? 'the fight\'s music';
	musicToast(plugin, back ? `Back to ${back}.` : 'The fight\'s music has faded out.', { label: `Keep ${name}`, run: () => void plugin.music.keepFight(f) });
}

/** Watch every game's fight: when the last one stops running, the fight's sound ends. Call once the systems are registered. */
export function watchFights(plugin: EmberVaultPlugin): void {
	const running = () => plugin.systems.all().some(s => s.inCombat?.(plugin));
	let was = false;
	plugin.app.workspace.onLayoutReady(() => { was = running(); });
	plugin.registerEvent(plugin.events.on('combat-changed', () => {
		const now = running();
		if (was && !now && plugin.music.fightSound()) void endEncounterSound(plugin);
		was = now;
	}));
}

/** The block's sound lines (GM only), under the game's card body. `save` writes the block. */
export function drawEncounterSound(plugin: EmberVaultPlugin, card: HTMLElement, def: EncounterDef, path: string, save: (next: EncounterDef) => void): void {
	if (plugin.playerView(path)) return;
	const p = plugin.music;
	const wrap = card.createDiv({ cls: 'ev-mu ev-mu-enc' });
	const change = () => void pickEncounterSound(plugin, def, path).then((next) => { if (next) save(next); });
	if (!def.music && !def.ambience) {
		const add = wrap.createEl('button', { cls: 'ev-mu-add', attr: { type: 'button' } });
		icon(add, 'music-notes-plus');
		add.appendText('Add music');
		add.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); change(); });
		return;
	}
	for (const key of ['music', 'ambience'] as const) {
		const link = def[key];
		if (!link) continue;
		const line = parseMusicLine(link) ?? { link };
		const st = p.lineState({ ...line, channel: key }, path);
		const r = st.resolved;
		const row = wrap.createDiv({ cls: `ev-mu-enc-line${st.on ? ' is-on' : ''}${r ? '' : ' is-missing'}` });
		icon(row.createSpan({ cls: 'ev-mu-lcover' }), key === 'ambience' ? 'wave-sine' : r?.kind === 'playlist' ? 'playlist' : 'music-note');
		const t = row.createSpan({ cls: 'ev-mu-row-t' });
		t.createEl('b', { cls: 'ev-mu-name', text: r ? (r.kind === 'playlist' ? r.name : r.track.name) : nameOf(line.link) });
		t.createEl('small', { text: r ? (key === 'music' ? 'Music' : 'Ambience') : 'Not found' });
		if (r) {
			const playing = st.playing;
			iconButton(row, playing ? 'pause-fill' : 'play-fill', playing ? 'Pause' : 'Play now', () => {
				if (st.on) { if (key === 'music') void p.toggle(); else p.toggleAmbience(); return; }
				void p.playLine({ ...line, channel: key }, path);
			}, { cls: 'is-sm' });
		}
		iconButton(row, 'more', 'Change', (e) => {
			const m = new Menu();
			m.addItem(i => i.setTitle('Change…').setIcon('pencil').onClick(change));
			m.addItem(i => i.setTitle(key === 'music' ? 'Remove the music' : 'Remove the ambience').setIcon('trash-2').onClick(() => {
				const next = { ...def };
				delete next[key];
				save(next);
			}));
			m.showAtMouseEvent(e);
		}, { cls: 'is-sm' });
	}
}

/** The picker for an encounter: playlists and music, then ambience. The first of each becomes its line. */
async function pickEncounterSound(plugin: EmberVaultPlugin, def: EncounterDef, path: string): Promise<EncounterDef | null> {
	const p = plugin.music;
	const keyOf = (link?: string) => { if (!link) return null; const r = p.resolve(link, path); return r ? (r.kind === 'playlist' ? r.path : r.track.path) : null; };
	const picked = [keyOf(def.music), keyOf(def.ambience)].filter((k): k is string => !!k);
	const got = await pickSounds(plugin, {
		title: `Music for ${def.name || 'the encounter'}`, from: path, channels: ['music', 'ambience'], playlists: true, picked,
		cta: (n) => (n ? 'Use' : 'Use none'),
	});
	if (!got) return null;
	const next: EncounterDef = { ...def };
	delete next.music;
	delete next.ambience;
	for (const g of got) {
		const r = p.resolve(g.link, path);
		const ch = !r ? 'music' : r.kind === 'playlist' ? 'music' : r.track.channel;
		if (ch === 'ambience' && !next.ambience) next.ambience = g.link;
		else if (ch === 'music' && !next.music) next.music = g.link;
	}
	return next;
}
