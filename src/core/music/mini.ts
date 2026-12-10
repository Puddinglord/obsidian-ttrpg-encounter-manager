// The mini player: a line for each channel that's going (the music with Play/Pause and Next
// and a progress line on its top edge, the ambience with Pause and Stop, looping effects with
// Stop), and a Now playing header with Stop all when more than one is, at the foot of the Campaign panel and at
// the top of the tracker while the fight has music. A tap anywhere else opens the Music panel.

import type { Component } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import type { EvIconName } from '../icons';
import { cover, groupIcon, iconButton, musicPill, tickProgress } from './ui';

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
		const loops = p.effects().filter(f => f.loop);
		if (this.where === 'tracker' && !p.fightSound()) return;
		if (!now && !amb && !loops.length) return;
		const box = el.createDiv({ cls: `ev-mu-mini${this.where === 'tracker' ? ' is-tracker' : ''}`, attr: { role: 'button', 'aria-label': 'Open the Music panel', tabindex: '0' } });
		box.addEventListener('click', () => void this.plugin.openMusic());
		box.addEventListener('keydown', (e) => { if (e.key === 'Enter') void this.plugin.openMusic(); });
		if (now) box.createEl('i', { cls: 'ev-mu-mini-bar' });
		// More than one going: a small header, and one tap there stops the lot.
		const going = [now, amb, loops.length ? loops : null].filter(Boolean).length;
		if (going > 1) {
			const head = box.createDiv({ cls: 'ev-mu-mini-head' });
			head.createSpan({ text: 'Now playing' });
			musicPill(head, 'stop-fill', 'Stop all', () => p.stopAll(), { cls: 'ev-mu-mini-stop', title: 'Stop all sound' });
		}
		// A line for each channel that's going, each with its own pause or stop: whatever you started
		// anywhere can be stopped here, without going back to the note it came from.
		const lines: HTMLElement[] = [];
		const line = (ic: EvIconName, name: string, sub: string) => {
			const l = box.createDiv({ cls: 'ev-mu-mini-line' });
			cover(l, ic, 30);
			const t = l.createSpan({ cls: 'ev-mu-row-t' });
			t.createEl('b', { cls: 'ev-mu-name', text: name });
			t.createEl('small', { cls: 'ev-mu-sub', text: sub });
			t.setAttr('title', `${name}\n${sub}`);
			lines.push(l);
			// Its buttons side by side, close together: one group, not a spread.
			return l.createSpan({ cls: 'ev-mu-mini-ctl' });
		};
		if (now) {
			const l = line(groupIcon(now.track.group), now.track.name, now.playlist?.name ?? (now.track.group || this.plugin.settings.music.folder));
			const on = p.isPlaying();
			iconButton(l, on ? 'pause-fill' : 'play-fill', on ? 'Pause the music' : 'Play the music', () => void p.toggle());
			iconButton(l, 'skip-forward', 'Next', () => void p.next());
		}
		if (amb) {
			const on = p.ambiencePlaying();
			const l = line('wave-sine', amb.name, on ? 'Ambience · playing' : 'Ambience · paused');
			iconButton(l, on ? 'pause-fill' : 'play-fill', on ? 'Pause the ambience' : 'Play the ambience', () => p.toggleAmbience());
			iconButton(l, 'x', 'Stop the ambience', () => p.stopAmbience());
		}
		if (loops.length) {
			const all = p.library().tracks;
			const names = loops.map(f => all.find(t => t.path === f.path)?.name ?? f.path.split('/').pop()?.replace(/\.[^.]+$/, '') ?? '');
			const l = line('repeat', names.join(', '), loops.length === 1 ? 'Effect · looping' : `${loops.length} effects · looping`);
			l.createSpan({ cls: 'ev-mu-mini-gap' }); // no pause for a loop: Stop sits in the column of Next and Stop above
			iconButton(l, 'x', loops.length === 1 ? 'Stop the loop' : 'Stop the loops', () => p.stopEffects());
		}
		tickProgress(el, p);
	}
}
