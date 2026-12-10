// The mini player: one row (the folder's icon, the track, where it's from and the
// ambience, Play/Pause, Next, a progress line on its top edge) at the foot of the
// Campaign panel while something is playing or paused, and at the top of the
// tracker while the fight has music. A tap on the row opens the Music panel.

import type { Component } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { cover, groupIcon, icon, iconButton, tickProgress } from './ui';

export class MiniPlayer {
	readonly el: HTMLElement;

	/** `where`: 'campaign' shows whatever plays; 'tracker' only while the fight's music plays. */
	constructor(private plugin: EmberVaultPlugin, owner: Component, private where: 'campaign' | 'tracker') {
		this.el = createDiv({ cls: `ev-mu ev-mu-mini-slot is-${where}` });
		owner.registerEvent(plugin.music.on('changed', () => this.draw()));
		owner.registerInterval(window.setInterval(() => { if (this.el.isConnected && this.el.firstChild) tickProgress(this.el, plugin.music); }, 500));
		this.draw();
	}

	draw(): void {
		this.fill();
		// The panel it sits in loses its foot padding while it shows, so it sits on the panel's bottom edge.
		this.el.parentElement?.toggleClass('has-mini', !!this.el.firstChild);
	}

	private fill(): void {
		const p = this.plugin.music;
		const el = this.el;
		el.empty();
		const now = p.nowPlaying();
		const amb = p.ambienceTrack();
		if (this.where === 'tracker' && !p.fightSound()) return;
		if (!now && !amb) return;
		const row = el.createDiv({ cls: `ev-mu-mini${this.where === 'tracker' ? ' is-tracker' : ''}`, attr: { role: 'button', 'aria-label': 'Open the Music panel', tabindex: '0' } });
		row.addEventListener('click', () => void this.plugin.openMusic());
		row.addEventListener('keydown', (e) => { if (e.key === 'Enter') void this.plugin.openMusic(); });
		row.createEl('i', { cls: 'ev-mu-mini-bar' });
		cover(row, now ? groupIcon(now.track.group) : 'wave-sine', 30);
		const t = row.createSpan({ cls: 'ev-mu-row-t' });
		t.createEl('b', { cls: 'ev-mu-name', text: now?.track.name ?? amb?.name ?? '' });
		const small = t.createEl('small', { cls: 'ev-mu-sub' });
		if (now) small.appendText(now.playlist?.name ?? (now.track.group || this.plugin.settings.music.folder));
		if (now && amb) { small.createSpan({ cls: 'ev-mu-sep', text: '·' }); icon(small, 'wave-sine'); small.appendText(amb.name); }
		else if (!now && amb) small.appendText(p.ambiencePlaying() ? 'Ambience · playing' : 'Ambience · paused');
		t.setAttr('title', [t.querySelector('b')?.textContent, small.textContent].filter(Boolean).join('\n'));
		const playing = now ? p.isPlaying() : p.ambiencePlaying();
		iconButton(row, playing ? 'pause-fill' : 'play-fill', playing ? 'Pause' : 'Play', () => { if (now) void p.toggle(); else p.toggleAmbience(); });
		if (now) iconButton(row, 'skip-forward', 'Next', () => void p.next());
		tickProgress(el, p);
	}
}
