// The sound engine: one AudioContext, a gain per channel under a master gain.
// Music and ambience each have two decks, so a change crossfades; effects are a
// pool of voices that overlap. Every sound is an <audio> element through a
// MediaElementAudioSourceNode, so long files stream instead of decoding into
// memory. Volumes and fades go through the gain nodes (iOS ignores audio.volume).
// Without Web Audio (tests), the elements' own volume stands in.

export type DeckChannel = 'music' | 'ambience';

const VOICES = 8;

class Sound {
	readonly el: HTMLAudioElement;
	gain: GainNode | null = null;
	path = '';
	/** The element's own volume when there's no Web Audio. */
	level = 1;
	/** Set while it fades out to stop; a play in the meantime clears it, and the stop doesn't happen. */
	retiring = 0;

	constructor(private ctx: AudioContext | null, out: AudioNode | null) {
		this.el = new Audio();
		this.el.preload = 'auto';
		if (ctx && out) {
			const src = ctx.createMediaElementSource(this.el);
			this.gain = ctx.createGain();
			this.gain.gain.value = 0;
			src.connect(this.gain);
			this.gain.connect(out);
		}
	}

	/** Ramp this sound's own gain to `to` over `secs`. */
	fade(to: number, secs: number): void {
		if (this.gain && this.ctx) {
			const g = this.gain.gain, now = this.ctx.currentTime;
			g.cancelScheduledValues(now);
			g.setValueAtTime(g.value, now);
			if (secs > 0) g.linearRampToValueAtTime(to, now + secs);
			else g.setValueAtTime(to, now);
		}
		this.level = to;
	}
}

class DeckPair {
	readonly decks: [Sound, Sound];
	active = 0;
	constructor(ctx: AudioContext | null, out: AudioNode | null) {
		this.decks = [new Sound(ctx, out), new Sound(ctx, out)];
	}
	get now(): Sound { return this.decks[this.active]; }
	get other(): Sound { return this.decks[1 - this.active]; }
}

export interface MixerHooks {
	/** The music deck's track ended on its own. */
	ended?: () => void;
	/** Something started, stopped, paused or failed. */
	changed?: () => void;
	/** A file couldn't be played. */
	failed?: (path: string, why: string) => void;
}

export class Mixer {
	private ctx: AudioContext | null = null;
	private master: GainNode | null = null;
	private gains: Partial<Record<'music' | 'ambience' | 'effects', GainNode>> = {};
	private pairs: Partial<Record<DeckChannel, DeckPair>> = {};
	private voices: Sound[] = [];
	/** Which voice plays what, oldest first. */
	private firing: { voice: Sound; path: string; loop: boolean; started: number; duration: number }[] = [];
	private vols = { master: 1, music: 0.8, ambience: 0.6, effects: 0.9 };
	private fadeTimers = new Set<number>();

	constructor(private url: (path: string) => string, private hooks: MixerHooks = {}) {}

	/** The context and its graph, made on first use (a tap). */
	private graph(): AudioContext | null {
		if (this.ctx) return this.ctx;
		const Ctx = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
			?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctx) return null;
		try {
			const ctx = new Ctx();
			this.ctx = ctx;
			this.master = ctx.createGain();
			this.master.connect(ctx.destination);
			for (const ch of ['music', 'ambience', 'effects'] as const) {
				const g = ctx.createGain();
				g.connect(this.master);
				this.gains[ch] = g;
			}
			this.applyVolumes();
		} catch {
			this.ctx = null;
		}
		return this.ctx;
	}

	/** Resume the context (it starts suspended until a tap). */
	wake(): void {
		const ctx = this.graph();
		if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
	}

	private pair(ch: DeckChannel): DeckPair {
		let p = this.pairs[ch];
		if (!p) {
			const ctx = this.graph();
			p = new DeckPair(ctx, ctx ? this.gains[ch] ?? null : null);
			for (const d of p.decks) {
				d.el.addEventListener('ended', () => { if (ch === 'music' && d === this.pairs.music?.now) this.hooks.ended?.(); });
				d.el.addEventListener('error', () => { if (d.path && d === this.pairs[ch]?.now) this.hooks.failed?.(d.path, d.el.error?.message || 'unreadable'); });
				d.el.addEventListener('play', () => this.hooks.changed?.());
				d.el.addEventListener('pause', () => this.hooks.changed?.());
			}
			this.pairs[ch] = p;
		}
		return p;
	}

	setVolumes(v: Partial<typeof this.vols>): void {
		Object.assign(this.vols, v);
		this.applyVolumes();
	}

	private applyVolumes(): void {
		if (this.ctx && this.master) {
			const now = this.ctx.currentTime;
			this.master.gain.setTargetAtTime(this.vols.master, now, 0.03);
			for (const ch of ['music', 'ambience', 'effects'] as const) this.gains[ch]?.gain.setTargetAtTime(this.vols[ch], now, 0.03);
		} else {
			// No Web Audio: each element carries its channel's volume.
			for (const ch of ['music', 'ambience'] as const) for (const d of this.pairs[ch]?.decks ?? []) d.el.volume = clamp(d.level * this.vols[ch] * this.vols.master);
			for (const f of this.firing) f.voice.el.volume = clamp(this.vols.effects * this.vols.master);
		}
	}

	/**
	 * Play `path` on a deck channel, crossfading from what's on it over `fade`
	 * seconds. `at` starts it part way (seconds). `paused` loads it without playing.
	 */
	play(ch: DeckChannel, path: string, o: { fade?: number; at?: number; loop?: boolean; paused?: boolean } = {}): void {
		const p = this.pair(ch);
		const fade = o.fade ?? 0;
		const same = p.now.path === path && !p.now.retiring && !p.now.el.ended;
		const busy = p.now.path && !p.now.retiring && !p.now.el.paused;
		const incoming = same ? p.now : (busy ? p.other : (p.now.retiring ? p.other : p.now));
		const outgoing = incoming === p.now ? null : p.now;
		if (!same) {
			incoming.path = path;
			incoming.el.src = this.url(path);
			incoming.el.loop = !!o.loop;
			seekWhenReady(incoming.el, o.at ?? 0);
		} else if (o.at !== undefined) seekWhenReady(incoming.el, o.at);
		incoming.el.loop = !!o.loop;
		incoming.retiring = 0;
		if (incoming !== p.now) p.active = 1 - p.active;
		if (o.paused) { incoming.fade(1, 0); this.elementVolume(ch, incoming); this.hooks.changed?.(); return; }
		this.wake();
		// A change crossfades; a start from silence comes in quickly; a resume is instant.
		const fadeIn = outgoing ? fade : same ? 0 : Math.min(fade, 0.4);
		incoming.fade(0, 0);
		incoming.fade(1, fadeIn);
		this.elementVolume(ch, incoming);
		this.start(incoming);
		if (outgoing) this.retire(ch, outgoing, fade);
	}

	/** Fade a sound out and stop it. */
	private retire(ch: DeckChannel, s: Sound, fade: number): void {
		const token = s.retiring = Date.now() + Math.random();
		s.fade(0, fade);
		this.elementFade(ch, s, fade);
		const t = window.setTimeout(() => {
			this.fadeTimers.delete(t);
			if (s.retiring !== token) return; // played again in the meantime
			s.retiring = 0;
			s.el.pause();
			s.el.removeAttribute('src');
			s.path = '';
			this.hooks.changed?.();
		}, Math.max(0, fade * 1000) + 60);
		this.fadeTimers.add(t);
	}

	/** Without Web Audio, a crossfade steps the element volume. */
	private elementFade(ch: DeckChannel, s: Sound, fade: number): void {
		if (this.ctx) return;
		const from = s.el.volume, steps = Math.max(1, Math.round(fade * 10));
		for (let i = 1; i <= steps; i++) window.setTimeout(() => { s.el.volume = clamp(from * (1 - i / steps)); }, (fade * 1000 * i) / steps);
		void ch;
	}

	private elementVolume(ch: DeckChannel, s: Sound): void {
		if (!this.ctx) s.el.volume = clamp(s.level * this.vols[ch] * this.vols.master);
	}

	private start(s: Sound): void {
		s.el.play().catch((e: unknown) => {
			if (e instanceof DOMException && e.name === 'AbortError') return; // replaced before it began
			this.hooks.failed?.(s.path, e instanceof Error ? e.message : String(e));
		});
	}

	/** Pause a channel where it is (a short fade so it doesn't click). */
	pause(ch: DeckChannel): void {
		const s = this.pairs[ch]?.now;
		if (!s || s.el.paused) return;
		s.fade(0, 0.12);
		window.setTimeout(() => { if (this.pairs[ch]?.now === s && s.level === 0) s.el.pause(); }, 140);
		this.hooks.changed?.();
	}

	resume(ch: DeckChannel): void {
		const s = this.pairs[ch]?.now;
		if (!s?.path) return;
		this.wake();
		s.fade(1, 0.12);
		this.elementVolume(ch, s);
		if (s.el.paused || s.el.ended) this.start(s);
	}

	/** Fade a channel out and stop it. */
	stop(ch: DeckChannel, fade = 0.4): void {
		const p = this.pairs[ch];
		if (!p) return;
		for (const s of p.decks) if (s.path && !s.retiring) this.retire(ch, s, fade);
		this.hooks.changed?.();
	}

	/** What the channel has loaded (playing or paused); '' when it's stopped or stopping. */
	path(ch: DeckChannel): string {
		const s = this.pairs[ch]?.now;
		return s && !s.retiring ? s.path : '';
	}

	playing(ch: DeckChannel): boolean {
		const s = this.pairs[ch]?.now;
		return !!s?.path && !s.retiring && !s.el.paused && !s.el.ended && s.level > 0;
	}

	position(ch: DeckChannel): number {
		return this.pairs[ch]?.now.el.currentTime ?? 0;
	}

	duration(ch: DeckChannel): number {
		const d = this.pairs[ch]?.now.el.duration;
		return d && Number.isFinite(d) ? d : 0;
	}

	seek(ch: DeckChannel, secs: number): void {
		const s = this.pairs[ch]?.now;
		if (s?.path) s.el.currentTime = Math.max(0, secs);
	}

	// ---- Effects

	/** Fire an effect; a ninth stops the oldest. Returns when it's playing. */
	fire(path: string, o: { loop?: boolean } = {}): void {
		const ctx = this.graph();
		this.wake();
		let voice = this.voices.find(v => !this.firing.some(f => f.voice === v));
		if (!voice && this.voices.length < VOICES) {
			voice = new Sound(ctx, ctx ? this.gains.effects ?? null : null);
			const v = voice;
			v.el.addEventListener('ended', () => { this.firing = this.firing.filter(f => f.voice !== v); this.hooks.changed?.(); });
			v.el.addEventListener('error', () => { this.firing = this.firing.filter(f => f.voice !== v); this.hooks.failed?.(v.path, v.el.error?.message || 'unreadable'); this.hooks.changed?.(); });
			v.el.addEventListener('loadedmetadata', () => { const f = this.firing.find(x => x.voice === v); if (f) { f.duration = finite(v.el.duration); this.hooks.changed?.(); } });
			this.voices.push(v);
		}
		if (!voice) {
			const oldest = this.firing.shift()!;
			oldest.voice.el.pause();
			voice = oldest.voice;
		}
		voice.path = path;
		voice.el.src = this.url(path);
		voice.el.loop = !!o.loop;
		voice.el.currentTime = 0;
		voice.fade(1, 0);
		if (!ctx) voice.el.volume = clamp(this.vols.effects * this.vols.master);
		this.firing.push({ voice, path, loop: !!o.loop, started: Date.now(), duration: 0 });
		this.start(voice);
		this.hooks.changed?.();
	}

	/** Stop every voice playing `path`. */
	stopEffect(path: string): void {
		for (const f of this.firing.filter(x => x.path === path)) f.voice.el.pause();
		this.firing = this.firing.filter(x => x.path !== path);
		this.hooks.changed?.();
	}

	stopEffects(): void {
		for (const f of this.firing) f.voice.el.pause();
		this.firing = [];
		this.hooks.changed?.();
	}

	/** What's firing, oldest first. */
	effects(): { path: string; loop: boolean; started: number; duration: number }[] {
		return this.firing.map(({ path, loop, started, duration }) => ({ path, loop, started, duration }));
	}

	/** Everything off (Stop all sound), and nothing left playing when the plugin unloads. */
	stopAll(fade = 0.3): void {
		this.stop('music', fade);
		this.stop('ambience', fade);
		this.stopEffects();
	}

	destroy(): void {
		for (const t of this.fadeTimers) window.clearTimeout(t);
		for (const p of Object.values(this.pairs)) for (const d of p?.decks ?? []) { d.el.pause(); d.el.removeAttribute('src'); }
		for (const v of this.voices) { v.el.pause(); v.el.removeAttribute('src'); }
		void this.ctx?.close().catch(() => undefined);
		this.ctx = null;
	}

	/** For tests: each channel's gain right now. */
	levels(): Record<string, number> {
		const out: Record<string, number> = {};
		for (const ch of ['music', 'ambience'] as const) {
			const p = this.pairs[ch];
			out[ch] = p ? (p.now.gain?.gain.value ?? p.now.level) : 0;
			out[`${ch}-out`] = p ? (p.other.gain?.gain.value ?? p.other.level) : 0;
		}
		out.master = this.master?.gain.value ?? this.vols.master;
		return out;
	}
}

/** Seek now, or once the file's length is known (a new src can't seek before that). */
function seekWhenReady(el: HTMLAudioElement, at: number): void {
	if (el.readyState >= 1) { el.currentTime = at; return; }
	if (at) el.addEventListener('loadedmetadata', () => { el.currentTime = at; }, { once: true });
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const finite = (v: number) => (Number.isFinite(v) ? v : 0);
