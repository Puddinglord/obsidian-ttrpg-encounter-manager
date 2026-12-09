/* ============================================================================
   The sample campaign's sound: a Music folder whose subfolders are the music
   library's groups, except two that are channels of their own (Ambience,
   Effects); the playlists kept as notes in Music/Playlists.
   ========================================================================== */

const MU_CAMP = { nimble: 'The Sunken Spire', '5e': 'The Drowned Chapel' };

/** Each subfolder of Music is a group in the music library; its icon stands in for art. */
const MU_FOLDERS = {
	Battle: 'swords',
	Taverns: 'music-notes',
	Mystery: 'eye',
	Travel: 'footprints',
	Ambience: 'wave-sine',
	Effects: 'lightning',
};

const mk = (rows, extra = {}) => rows.map(([id, title, folder, secs, ext, ic]) => ({ id, title, folder, secs, ext, ic, ...extra }));

/** Music: one track at a time, from a playlist or alone; crossfades. */
const MU_TRACKS = mk([
	['drums', 'Drums at the ford', 'Battle', 221, 'mp3'],
	['steel', 'Steel and thunder', 'Battle', 245, 'mp3'],
	['stand', 'The last stand', 'Battle', 312, 'm4a'],
	['lute', 'Lute by the fire', 'Taverns', 178, 'mp3'],
	['goose', 'The Gilded Goose', 'Taverns', 200, 'mp3'],
	['crowd', 'Rowdy crowd', 'Taverns', 225, 'mp3'],
	['shanty', 'Harbour shanty', 'Taverns', 192, 'ogg'],
	['stacks', 'Whispering stacks', 'Mystery', 280, 'mp3'],
	['under', 'Under the chapel', 'Mystery', 305, 'flac'],
	['deep', 'The deep stair', 'Mystery', 264, 'mp3'],
	['road', 'Road at dawn', 'Travel', 233, 'mp3'],
], { ch: 'music' });

/** Ambience: one loop at a time, under the music; crossfades when it changes. */
const MU_AMB = mk([
	['rain', 'Rain on the docks', 'Ambience', 252, 'ogg'],
	['hearth', 'Crackling hearth', 'Ambience', 360, 'mp3'],
	['drips', 'Cave drips', 'Ambience', 330, 'ogg'],
	['gulls', 'Harbour gulls', 'Ambience', 230, 'mp3'],
	['wind', 'Wind in the spire', 'Ambience', 285, 'ogg'],
], { ch: 'ambience' });

/** Effects: one-shots fired from a pad; they overlap; any one can loop. */
const MU_FX = mk([
	['door', 'Door creak', 'Effects', 3, 'wav', 'door-open'],
	['thunder', 'Thunder', 'Effects', 6, 'ogg', 'cloud-lightning'],
	['bell', 'Bell toll', 'Effects', 5, 'mp3', 'bell'],
	['howl', 'Wolf howl', 'Effects', 4, 'mp3', 'dog'],
	['clash', 'Sword clash', 'Effects', 2, 'wav', 'swords'],
	['gasp', 'Crowd gasps', 'Effects', 3, 'mp3', 'users-three'],
	['chime', 'Magic chime', 'Effects', 2, 'wav', 'sparkle'],
	['whisper', 'Whispers', 'Effects', 7, 'ogg', 'ghost'],
], { ch: 'effects' });

const MU_T = Object.fromEntries([...MU_TRACKS, ...MU_AMB, ...MU_FX].map(t => [t.id, t]));

/** Playlists are notes: `nimble: playlist`, a list of links, a mode. They play on the music channel. */
const MU_LISTS = [
	{ id: 'tavern', name: 'Tavern night', tracks: ['lute', 'goose', 'crowd', 'shanty'], mode: 'shuffle' },
	{ id: 'battle', name: 'Battle', tracks: ['drums', 'steel', 'stand'], mode: 'order' },
	{ id: 'depths', name: 'Into the depths', tracks: ['stacks', 'under', 'deep'], mode: 'order' },
	{ id: 'opener', name: 'Session opener', tracks: ['road', 'lute'], mode: 'order' },
];
const MU_L = Object.fromEntries(MU_LISTS.map(l => [l.id, l]));
const muListSecs = (l) => l.tracks.reduce((n, id) => n + MU_T[id].secs, 0);

function muTime(s) { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function muLong(s) { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; }

/** A full player state: the three channels. Static drawings start from this and change a few fields. */
function muBase(patch = {}) {
	return Object.assign({
		list: 'tavern', track: 'goose', pos: 74, playing: true, repeat: 'all', shuffle: true, vol: 0.7,
		amb: 'hearth', ambOn: true, ambVol: 0.45,
		fxVol: 0.8, fxOn: [], fxLoop: [],
	}, patch);
}

/* ---------- The one live player on the page (every part drawn with `live`) ---------- */
const MU = {
	st: null,
	mounts: new Set(),
	timer: null,
	fxTimers: {},
	reset() {
		this.mounts.clear();
		this.st = this.st || muBase({ track: 'lute', pos: 64, tab: 'music', open: null });
		if (!this.timer) this.timer = setInterval(() => this.tick(), 1000);
	},
	set(patch) { Object.assign(this.st, patch); this.render(); },
	render() { for (const m of this.mounts) { if (!m.el.isConnected) { this.mounts.delete(m); continue; } const n = m.make(this.st); m.el.replaceWith(n); m.el = n; } },
	mount(make) { const m = { make, el: make(this.st) }; this.mounts.add(m); return m.el; },
	tick() {
		const st = this.st;
		if (!st || !st.playing || !this.mounts.size) return;
		const t = MU_T[st.track];
		if (st.pos + 1 < t.secs) { st.pos += 1; this.renderProgress(); return; }
		this.next(true);
	},
	/** Only the progress bars, each second, so a tap isn't lost to a redraw. */
	renderProgress() {
		const p = (this.st.pos / MU_T[this.st.track].secs * 100).toFixed(2) + '%';
		for (const el of document.querySelectorAll('[data-mu-live] .mu-prog')) {
			el.style.setProperty('--p', p);
			const a = el.parentElement.querySelector('.mu-t-now'); if (a) a.textContent = muTime(this.st.pos);
		}
		for (const el of document.querySelectorAll('[data-mu-live].mu-mini')) el.style.setProperty('--p', p);
	},
	queue() { const l = MU_L[this.st.list]; return l ? l.tracks : [this.st.track]; },
	next(auto) {
		const st = this.st, q = this.queue();
		if (auto && st.repeat === 'one') return this.set({ pos: 0 });
		let i = q.indexOf(st.track) + 1;
		if (i >= q.length) { if (st.repeat === 'off' && auto) return this.set({ playing: false, pos: 0 }); i = 0; }
		this.set({ track: q[i], pos: 0 });
	},
	prev() {
		const st = this.st, q = this.queue();
		if (st.pos > 3) return this.set({ pos: 0 });
		const i = (q.indexOf(st.track) - 1 + q.length) % q.length;
		this.set({ track: q[i], pos: 0 });
	},
	/** Play a playlist (from a track), or a track alone (list null). */
	play(list, track) {
		const l = MU_L[list];
		this.set({ list: l ? list : null, track: track || (l ? l.tracks[0] : this.st.track), pos: 0, playing: true });
	},
	/** Ambience: tap the playing loop to pause it, another to crossfade to it. */
	ambience(id) {
		const st = this.st;
		if (st.amb === id) this.set({ ambOn: !st.ambOn });
		else this.set({ amb: id, ambOn: true });
	},
	/** Effects: a tap fires it (they overlap); a looping one stops on a tap. */
	fire(id) {
		const st = this.st;
		if (st.fxLoop.includes(id)) return this.set({ fxLoop: st.fxLoop.filter(x => x !== id), fxOn: st.fxOn.filter(x => x !== id) });
		clearTimeout(this.fxTimers[id]);
		this.set({ fxOn: [...st.fxOn.filter(x => x !== id), id] });
		this.fxTimers[id] = setTimeout(() => this.set({ fxOn: this.st.fxOn.filter(x => x !== id) }), MU_T[id].secs * 1000);
	},
	stopFx() { for (const k in this.fxTimers) clearTimeout(this.fxTimers[k]); this.set({ fxOn: [], fxLoop: [] }); },
	/** A card's Play: its first music row and its first ambience row together. */
	scene({ lists = [], tracks = [], amb = [] }) {
		const patch = {};
		if (lists[0]) Object.assign(patch, { list: lists[0], track: MU_L[lists[0]].tracks[0], pos: 0, playing: true });
		else if (tracks[0]) Object.assign(patch, { list: null, track: tracks[0], pos: 0, playing: true });
		if (amb[0]) Object.assign(patch, { amb: amb[0], ambOn: true });
		this.set(patch);
	},
};
