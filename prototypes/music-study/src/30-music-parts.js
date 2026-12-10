/* ============================================================================
   The parts: one anatomy for every game, its look from the game's tokens.
   Each takes a player state (muBase) and draws it; `live` wires the taps to
   the page's one player (MU). Three channels: music, ambience, effects.
   ========================================================================== */

/** The track's folder icon on a quiet tile. No art: colour isn't spent on decoration. */
function muCover(track, size = 44) {
	return h('span.mu-cover', { style: { '--s': size + 'px' } }, icon(track.ic || MU_FOLDERS[track.folder] || 'music-notes', Math.round(size * 0.42)));
}

/** Four bars that bounce while something plays (still under reduced motion). */
function muEq(on = true) { return h('span.mu-eq' + (on ? '.on' : ''), { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')); }

/** An icon button. Every tappable thing on these surfaces is at least 32px, 40 on touch. */
function muIb(ic, { title, on, big, onclick, cls = '' } = {}) {
	return h('button.mu-ib' + (on ? '.on' : '') + (big ? '.big' : '') + (cls ? '.' + cls : ''), { title, 'aria-label': title, 'aria-pressed': on === undefined ? null : String(!!on), onclick },
		icon(ic, big ? 22 : 18));
}

/** A compact icon+label button (a pill): the shared centring rule applies. */
function muPill(ic, text, { kind = '', onclick, title } = {}) {
	return h('button.mu-pill' + (kind ? '.is-' + kind : ''), { onclick, title }, ic ? h('span.mu-pill-icon', icon(ic, 14)) : null, h('span.mu-pill-text', text));
}

function muProgress(st, { live } = {}) {
	const t = MU_T[st.track];
	return h('div.mu-progress',
		h('div.mu-prog', { style: { '--p': (st.pos / t.secs * 100).toFixed(2) + '%' }, onclick: live ? (e) => { const r = e.currentTarget.getBoundingClientRect(); MU.set({ pos: Math.round((e.clientX - r.left) / r.width * t.secs) }); } : null }, h('i')),
		h('div.mu-times', h('span.mu-t-now', muTime(st.pos)), h('span', '−' + muTime(t.secs - st.pos))));
}

function muControls(st, { live } = {}) {
	const rep = { off: ['repeat', 'Repeat: off'], all: ['repeat', 'Repeat: the playlist'], one: ['repeat-once', 'Repeat: this track'] }[st.repeat];
	const next = { off: 'all', all: 'one', one: 'off' }[st.repeat];
	return h('div.mu-controls',
		muIb('shuffle', { title: st.shuffle ? 'Shuffle: on' : 'Shuffle: off', on: st.shuffle, onclick: live ? () => MU.set({ shuffle: !st.shuffle }) : null }),
		muIb('skip-back', { title: 'Previous', onclick: live ? () => MU.prev() : null }),
		muIb(st.playing ? 'pause-fill' : 'play-fill', { title: st.playing ? 'Pause' : 'Play', big: true, cls: 'mu-play', onclick: live ? () => MU.set({ playing: !st.playing }) : null }),
		muIb('skip-forward', { title: 'Next', onclick: live ? () => MU.next() : null }),
		muIb(rep[0], { title: rep[1], on: st.repeat !== 'off', onclick: live ? () => MU.set({ repeat: next }) : null }));
}

/** A volume slider for one channel. */
function muRange(v, key, { live, label }) {
	return h('input.mu-range', { type: 'range', min: 0, max: 100, value: Math.round(v * 100), 'aria-label': label, style: { '--v': Math.round(v * 100) + '%' }, oninput: live ? (e) => { e.target.style.setProperty('--v', e.target.value + '%'); MU.st[key] = e.target.value / 100; } : null });
}

/** The music channel's volume, under its buttons. */
function muVolume(st, { live } = {}) {
	const ic = st.vol === 0 ? 'speaker-x' : st.vol < 0.4 ? 'speaker-low' : 'speaker-high';
	return h('div.mu-vol',
		muIb(ic, { title: st.vol === 0 ? 'Unmute music' : 'Mute music', onclick: live ? () => MU.set({ vol: st.vol === 0 ? 0.7 : 0 }) : null }),
		muRange(st.vol, 'vol', { live, label: 'Music volume' }));
}

/** Now playing: the music channel. */
function muNow(st, { live, compact } = {}) {
	const t = MU_T[st.track], l = MU_L[st.list];
	return h('div.mu-now' + (st.playing ? '.is-playing' : '') + (compact ? '.is-compact' : ''), live ? { 'data-mu-live': '' } : null,
		h('div.mu-now-top', muCover(t, compact ? 40 : 52),
			h('div.mu-now-t', h('b', t.title), h('small', l ? [icon('playlist', 12), l.name] : [icon('folder-simple', 12), 'Music/' + t.folder])),
			st.repeat === 'one' ? h('span.mu-tag', 'Looping') : null),
		muProgress(st, { live }),
		muControls(st, { live }),
		compact ? null : muVolume(st, { live }));
}

/** The other two channels, under Now playing: Ambience (one loop) and Effects (what's firing). */
function muMixer(st, { live } = {}) {
	const a = MU_T[st.amb];
	const firing = st.fxOn.map(id => MU_T[id].title);
	const lane = (ic, name, sub, on, slider, btn) => h('div.mu-lane' + (on ? '.is-on' : ''), h('span.mu-lane-i', icon(ic, 16)), h('span.mu-row-t', h('b', name), h('small', sub)), slider, btn);
	return h('div.mu-mix', live ? { 'data-mu-live': '' } : null,
		lane('wave-sine', 'Ambience', a ? [st.ambOn ? muEq(true) : null, a.title] : 'Off', a && st.ambOn,
			muRange(st.ambVol, 'ambVol', { live, label: 'Ambience volume' }),
			muIb(a && st.ambOn ? 'pause-fill' : 'play-fill', { title: a && st.ambOn ? 'Pause the ambience' : 'Play the ambience', cls: 'sm', onclick: live && a ? () => MU.ambience(st.amb) : null })),
		lane('lightning', 'Effects', firing.length ? [muEq(true), firing.join(', ')] : 'Ready', firing.length,
			muRange(st.fxVol, 'fxVol', { live, label: 'Effects volume' }),
			muIb('stop-fill', { title: 'Stop every effect', cls: 'sm' + (firing.length ? '' : '.is-quiet'), onclick: live ? () => MU.stopFx() : null })));
}

/** A track row: tap to play it, ⋯ for the rest. The playing row is tinted, never striped. */
function muRow(t, { st, live, list, n, grip, remove, check, picked, dur = true, more = true, sub = true, label } = {}) {
	const playing = st && st.track === t.id && (list ? st.list === list : !MU_L[st.list]);
	const tap = live && !check ? () => (playing ? MU.set({ playing: !st.playing }) : MU.play(list, t.id)) : null;
	return h('div.mu-row' + (playing ? '.is-on' : '') + (check ? '.is-check' : ''), { onclick: tap, role: tap ? 'button' : null },
		grip ? h('span.mu-grip', icon('dots-six-vertical', 16)) : null,
		check ? h('span.mu-check' + (picked ? '.on' : ''), picked ? icon('check', 13) : null) : null,
		// A numbered list keeps its numbers; a sound on its own gets the square every row has.
		n !== undefined || check || grip ? (n !== undefined && !playing ? h('span.mu-n', String(n)) : playing ? h('span.mu-n', muEq(st.playing)) : null)
			: h('span.mu-lcover', playing ? muEq(st.playing) : icon('music-notes', 17)),
		h('span.mu-row-t', h('b', t.title), label ? h('small', playing ? `${label} · ${st.playing ? 'playing' : 'paused'}` : label) : sub && !list ? h('small', t.folder) : null),
		dur ? h('span.mu-dur', muTime(t.secs)) : null,
		remove ? muIb('x', { title: 'Take out of the playlist', cls: 'sm' }) : more ? muIb('more', { title: 'More', cls: 'sm' }) : null);
}

/** An ambience row: tap to crossfade to it (or pause it); it loops. */
function muAmbRow(t, { st, live, more = true } = {}) {
	const on = st && st.amb === t.id;
	return h('div.mu-row.mu-arow' + (on ? '.is-on' : ''), { onclick: live ? () => MU.ambience(t.id) : null, role: live ? 'button' : null },
		h('span.mu-lcover', on ? muEq(st.ambOn) : icon('wave-sine', 17)),
		h('span.mu-row-t', h('b', t.title), h('small', on ? (st.ambOn ? 'Ambience · playing' : 'Ambience · paused') : 'Ambience')),
		h('span.mu-dur', muTime(t.secs)),
		more ? muIb('more', { title: 'More', cls: 'sm' }) : null);
}

/** An effect pad: a tap fires it; it fills while it plays; a looping one has the loop glyph and stops on a tap. */
function muPad(t, { st, live, small } = {}) {
	const on = st && st.fxOn.includes(t.id), loop = st && st.fxLoop.includes(t.id);
	return h('button.mu-pad' + (on ? '.is-on' : '') + (loop ? '.is-loop' : '') + (small ? '.is-small' : ''), { style: { '--d': t.secs + 's' }, onclick: live ? () => MU.fire(t.id) : null, title: t.title },
		h('i.mu-pad-fill'),
		h('span.mu-pad-i', icon(t.ic, small ? 15 : 20)),
		h('span.mu-pad-t', t.title),
		small ? null : h('small', loop ? [icon('repeat', 11), 'Loops'] : muTime(t.secs)));
}

/** An effect as a row, as cards show it: tap fires it; its menu loops it. */
function muFxRow(t, { st, live } = {}) {
	const on = st && st.fxOn.includes(t.id), loop = st && st.fxLoop.includes(t.id);
	return h('div.mu-row.mu-fxrow' + (on ? '.is-on' : ''), { onclick: live ? () => MU.fire(t.id) : null, role: live ? 'button' : null },
		h('span.mu-lcover', on ? muEq(true) : icon(t.ic, 17)),
		h('span.mu-row-t', h('b', t.title), h('small', loop ? 'Effect · looping' : on ? 'Effect · playing' : 'Effect')),
		h('span.mu-dur', muTime(t.secs)),
		muIb('more', { title: 'More', cls: 'sm' }));
}

/** A playlist row in the library. */
function muListRow(l, { st, live, play } = {}) {
	const on = st && st.list === l.id;
	return h('div.mu-row.mu-lrow' + (on ? '.is-on' : ''), { onclick: live ? () => (play ? (on ? MU.set({ playing: !st.playing }) : MU.play(l.id)) : MU.set({ open: l.id })) : null, role: live ? 'button' : null },
		h('span.mu-lcover', icon('playlist', 18)),
		h('span.mu-row-t', h('b', l.name), h('small', `${l.tracks.length} tracks · ${muLong(muListSecs(l))}${l.mode === 'shuffle' ? ' · shuffled' : ''}`)),
		on ? muEq(st.playing) : null,
		muIb(on && st.playing ? 'pause-fill' : 'play-fill', { title: on && st.playing ? 'Pause' : 'Play ' + l.name, cls: 'sm.mu-lplay', onclick: live ? (e) => { e.stopPropagation(); on ? MU.set({ playing: !st.playing }) : MU.play(l.id); } : null }));
}

function muTabs(cur, { live } = {}) {
	const tabs = [['music', 'Music'], ['ambience', 'Ambience'], ['effects', 'Effects'], ['note', 'This note']];
	return h('div.mu-tabs', { role: 'tablist' }, tabs.map(([id, t]) => h('button.mu-tab' + (id === cur ? '.on' : ''), { role: 'tab', 'aria-selected': String(id === cur), onclick: live ? () => MU.set({ tab: id, open: null }) : null }, t)));
}

function muMusicFolders() { return [...new Set(MU_TRACKS.map(t => t.folder))]; }

/** The library under the mixer: music (playlists, then tracks by folder), ambience, effects, or what the open note links. */
function muLibrary(st, { tab = 'music', live, note = MU_NOTES.goose } = {}) {
	if (tab === 'music') return h('div.mu-lib',
		h('div.mu-sec', icon('playlist', 13), 'Playlists'), MU_LISTS.map(l => muListRow(l, { st, live })), h('div.mu-foot', muPill('plus', 'New playlist')),
		muMusicFolders().map(f => [h('div.mu-sec', icon(MU_FOLDERS[f], 13), f), MU_TRACKS.filter(t => t.folder === f).map(t => muRow(t, { st, live, list: null, sub: false }))]));
	if (tab === 'ambience') return h('div.mu-lib', MU_AMB.map(t => muAmbRow(t, { st, live })), h('p.mu-hint', 'One at a time, looping, under the music. Tap another to crossfade to it.'));
	if (tab === 'effects') return h('div.mu-lib', h('div.mu-pads', MU_FX.map(t => muPad(t, { st, live }))), h('p.mu-hint', 'Tap to play; they overlap. Long-press (or right-click) to loop one.'));
	return h('div.mu-lib',
		h('div.mu-sec', icon('note', 13), note.title),
		(note.lists || []).map(id => muListRow(MU_L[id], { st, live, play: true })),
		(note.tracks || []).map(id => muRow(MU_T[id], { st, live, list: null, label: 'Music' })),
		(note.amb || []).map(id => muAmbRow(MU_T[id], { st, live })),
		(note.fx || []).map(id => muFxRow(MU_T[id], { st, live })));
}

/** A playlist opened in the panel: its tracks in order, its mode, Play. */
function muPlaylist(st, id, { live, edit } = {}) {
	const l = MU_L[id];
	return h('div.mu-pl',
		h('div.mu-pl-top',
			muIb('chevron-left', { title: 'Back to the library', onclick: live ? () => MU.set({ open: null }) : null }),
			h('div.mu-pl-t', h('b', l.name), h('small', `${l.tracks.length} tracks · ${muLong(muListSecs(l))}`)),
			muIb(edit ? 'check' : 'edit', { title: edit ? 'Done' : 'Edit the playlist' })),
		h('div.mu-pl-acts',
			muPill('play-fill', 'Play', { kind: 'cta', onclick: live ? () => MU.play(id) : null }),
			h('div.mu-seg', h('button' + (l.mode === 'order' ? '.on' : ''), 'In order'), h('button' + (l.mode === 'shuffle' ? '.on' : ''), 'Shuffle'))),
		h('div.mu-lib', l.tracks.map((tid, i) => muRow(MU_T[tid], { st, live, list: id, n: i + 1, grip: edit, remove: edit }))),
		edit ? h('div.mu-foot', muPill('plus', 'Add tracks')) : null);
}

/** The whole side panel. `view`: library | playlist | edit | empty. */
function muPanel(g, { st, live, view, tab, open, note, w } = {}) {
	if (live) return MU.mount((s) => muPanelDraw(g, { st: s, view: s.open ? 'playlist' : 'library', tab: s.tab, open: s.open, w, live: true }));
	return muPanelDraw(g, { st, view, tab, open, note, w });
}
function muPanelDraw(g, { st, view = 'library', tab = 'music', open, note, w, live }) {
	// Music over the campaign, so the name has the width; Stop all whenever anything plays, then search and ⋯.
	const head = h('div.mu-head', h('div.mu-head-t', h('span.mu-title', 'Music'), h('span.mu-scope', icon('crown', 12), h('span.mu-scope-n', MU_CAMP[g]))),
		st && (st.playing || st.ambOn) ? h('button.mu-stop-all', icon('stop-fill', 10), h('span', 'Stop all')) : null,
		muIb('search', { title: 'Search the sounds' }), muIb('more', { title: 'More' }));
	let body;
	if (view === 'empty') body = h('div.mu-empty', h('span.mu-empty-i', icon('music-notes', 28)), h('b', 'No music in this campaign yet'), h('p', 'Put audio files in a Music folder inside the campaign. Its Ambience and Effects folders play on their own channels.'), muPill('folder-simple', 'Make the Music folder', { kind: 'cta' }), h('small', 'mp3, m4a, ogg, wav, flac, webm'));
	else body = [muNow(st, { live }), muMixer(st, { live }), view === 'library' ? [muTabs(tab, { live }), muLibrary(st, { tab, live, note })] : muPlaylist(st, open || st.list, { live, edit: view === 'edit' })];
	return h('div.mu-panel.g-' + g, { style: w ? { width: w + 'px' } : null }, head, body);
}

/** The mini player: one row, wherever the panel isn't (the Campaign panel's foot, the tracker's top). */
function muMini(st, { live, where = 'campaign' } = {}) {
	if (live) return MU.mount((s) => muMiniDraw(s, { where, live: true }));
	return muMiniDraw(st, { where });
}
function muMiniDraw(st, { where, live }) {
	// A line for each channel that's going, its buttons in one tight group; with more than one going,
	// a Now playing header whose Stop all stops the lot.
	const t = MU_T[st.track], a = st.amb && MU_T[st.amb], loops = (st.fxLoop || []).map(id => MU_T[id]);
	const sq = (ic) => h('span.mu-cover', { style: { '--s': '30px' } }, icon(ic, 13));
	const line = (cov, name, sub, btns) => h('div.mu-mini-line', cov, h('span.mu-row-t', h('b', name), h('small', sub)), h('span.mu-mini-ctl', btns));
	const lines = [
		line(muCover(t, 30), t.title, MU_L[st.list] ? MU_L[st.list].name : t.folder, [
			muIb(st.playing ? 'pause-fill' : 'play-fill', { title: st.playing ? 'Pause the music' : 'Play the music', onclick: live ? () => MU.set({ playing: !st.playing }) : null }),
			muIb('skip-forward', { title: 'Next', onclick: live ? () => MU.next() : null })]),
		a ? line(sq('wave-sine'), a.title, st.ambOn ? 'Ambience · playing' : 'Ambience · paused', [
			muIb(st.ambOn ? 'pause-fill' : 'play-fill', { title: st.ambOn ? 'Pause the ambience' : 'Play the ambience' }),
			muIb('x', { title: 'Stop the ambience' })]) : null,
		loops.length ? line(sq('repeat'), loops.map(l => l.title).join(', '), loops.length === 1 ? 'Effect · looping' : `${loops.length} effects · looping`,
			[h('span.mu-mini-gap'), muIb('x', { title: loops.length === 1 ? 'Stop the loop' : 'Stop the loops' })]) : null,
	].filter(Boolean);
	return h('div.mu-mini' + (where === 'tracker' ? '.is-tracker' : ''), { 'data-mu-live': live ? '' : null, style: { '--p': (st.pos / t.secs * 100).toFixed(2) + '%' } },
		h('i.mu-mini-bar'),
		lines.length > 1 ? h('div.mu-mini-head', h('span', 'Now playing'), h('button.mu-mini-stop', icon('stop-fill', 10), h('span', 'Stop all'))) : null,
		lines);
}

/* ---------- In notes ---------- */

const MU_NOTES = {
	goose: { title: 'The Gilded Goose', kind: 'Location', lists: ['tavern'], tracks: ['goose'], amb: ['hearth'], fx: ['door', 'gasp'] },
	marta: { title: 'Marta Vell', kind: 'NPC', tracks: ['lute'] },
	session: { title: 'Session 12', kind: 'Session', lists: ['opener', 'tavern', 'depths'] },
};

/** The music card: what a ```music block draws in any note. Each row plays on its channel; Play starts the scene. */
function muCard(g, { title = 'Music', lists = [], tracks = [], amb = [], fx = [], st, live, wired, compact } = {}) {
	if (live) return MU.mount((s) => muCard(g, { title, lists, tracks, amb, fx, st: s, compact, wired: true }));
	const scene = (lists.length || tracks.length) && amb.length;
	return h('div.mu-card.g-' + g + (compact ? '.is-compact' : ''),
		h('div.mu-card-h', icon('music-notes', 15), h('span.mu-card-t', title),
			scene ? muPill('play-fill', 'Play', { title: 'Play the first music and ambience together', onclick: wired ? () => MU.scene({ lists, tracks, amb }) : null }) : null,
			muIb('edit', { title: 'Edit the music', cls: 'sm' })),
		h('div.mu-card-b',
			lists.map(id => muListRow(MU_L[id], { st, live: wired, play: true })),
			tracks.map(id => muRow(MU_T[id], { st, list: null, label: 'Music', live: wired })),
			amb.map(id => muAmbRow(MU_T[id], { st, live: wired })),
			fx.map(id => muFxRow(MU_T[id], { st, live: wired }))));
}

/** A sound in the text: [channel icon | name], darker while it plays. */
function muSoundRef(ch, ic, name, on) {
	return h('span.mu-sref.ch-' + ch + (on ? '.is-on' : ''), h('span.mu-sref-i', icon(ic, 12)), h('span.mu-sref-n', name));
}

/** A note page around a card (reading view). */
function muNote(g, { title, kind, props, before, card, after }) {
	return h('div.mu-note.g-' + g,
		h('div.mu-note-kind', kind),
		h('h1.mu-note-t', title),
		props ? h('div.mu-props', props.map(([k, v]) => h('div', h('span', k), h('b', v)))) : null,
		before ? h('p', before) : null,
		card,
		after ? h('p', after) : null);
}

/** An encounter block with its music and ambience lines. */
function muEncounter(g, { music = 'battle', amb = 'wind', state = 'set' } = {}) {
	const mons = g === 'nimble' ? [['3', 'Goblin Skirmisher'], ['1', 'Goblin Shaman']] : [['4', 'Goblin'], ['1', 'Bugbear']];
	const line = (ic, name, sub) => h('div.mu-enc-music', h('span.mu-lcover', icon(ic, 16)), h('span.mu-row-t', h('b', name), h('small', sub)), muIb('play-fill', { title: 'Play now', cls: 'sm' }), muIb('more', { title: 'Change', cls: 'sm' }));
	return h('div.mu-enc.g-' + g,
		h('div.mu-enc-h', icon('swords', 16), h('b', 'Ambush at the ford'), h('span.mu-enc-diff', g === 'nimble' ? 'Hard' : 'Medium')),
		h('div.mu-enc-mons', mons.map(([n, m]) => h('div', h('span.mu-enc-n', n + '×'), m))),
		state === 'none'
			? h('div.mu-enc-music.is-empty', h('button.mu-add', icon('music-notes', 15), 'Add music'))
			: [line('playlist', MU_L[music].name, 'Music'), amb ? line('wave-sine', MU_T[amb].title, 'Ambience') : null],
		h('div.mu-enc-acts', h('button.mu-run', icon('play-fill', 14), 'Run'), h('button.mu-ghost', 'Edit')));
}

/** The tracker's top while the fight's music plays. */
function muTrackerTop(g, st) {
	return h('div.mu-trk.g-' + g,
		h('div.mu-trk-h', h('b', 'Round 2'), h('span.mu-trk-who', g === 'nimble' ? 'Heroes' : 'Bugbear’s turn'), muIb('more', { title: 'More', cls: 'sm' })),
		muMini(st, { where: 'tracker' }));
}

/** A toast, as core's roll toast draws it. */
function muToast(g, text, act) {
	return h('div.mu-toast.g-' + g, icon('music-notes', 16), h('span', text), act ? h('button', act) : null);
}

/** The track picker: a dialog in the game's paper. Pick several, Add. */
function muPicker(g, picked = ['crowd', 'shanty']) {
	return h('div.mu-dlg.g-' + g,
		h('div.mu-dlg-h', h('b', 'Add to Tavern night'), muIb('x', { title: 'Close', cls: 'sm' })),
		h('div.mu-search', icon('search', 15), h('span', 'Search tracks')),
		h('div.mu-dlg-b', ['Taverns', 'Travel'].map(f => [h('div.mu-sec', icon(MU_FOLDERS[f], 13), f, h('button.mu-link', 'Add all')), MU_TRACKS.filter(t => t.folder === f).map(t => muRow(t, { check: true, picked: picked.includes(t.id), more: false, sub: false }))])),
		h('div.mu-dlg-f', h('button.mu-ghost', 'Cancel'), h('button.mu-run', `Add ${picked.length} tracks`)));
}

/** A menu (a track's ⋯). */
function muMenu(items) {
	return h('div.mu-menu', items.map(i => i === '-' ? h('hr') : h('div' + (i[2] ? '.on' : ''), icon(i[0], 15), h('span', i[1]), i[3] ? h('small', i[3]) : null)));
}

/** A stage: the game's ground around a part, at its real width. */
function muStage(g, el, cap, sub, { w } = {}) {
	return h('figure.mu-fig', h('div.mu-stage.g-' + g, { style: w ? { maxWidth: w + 'px' } : null }, el), cap ? h('figcaption', h('b', cap), sub ? ' ' + sub : null) : null);
}

/* ---------- Device frames: tap a laptop shot to see it at full size ---------- */

/** The design study's fit(), measured from the page column, so a phone reviewer gets the whole frame. */
function fit(dev, w) {
	const col = Math.min(1320, (document.getElementById('main')?.clientWidth || window.innerWidth) - (window.innerWidth < 700 ? 32 : 80));
	const z = Math.min(1, col / w);
	return h('div', { style: { zoom: String(z), width: 'max-content' } }, dev);
}
function devShot(dev, w, cap, sub) {
	const small = (window.innerWidth < 700) && w > 500;
	const wrap = h('div.dev-wrap' + (small ? '.mu-tappable' : ''), fit(dev, w), h('div.dev-cap', small ? h('span.mu-zoom-hint', icon('zoom-in', 13), 'Tap to see it full size') : null, h('b', cap), sub || null));
	if (small) wrap.firstChild.addEventListener('click', () => muZoomOpen(dev.cloneNode(true)));
	return wrap;
}
function muZoomOpen(el) {
	const z = document.getElementById('zoom'), inner = document.getElementById('zoom-in');
	inner.textContent = ''; inner.append(el); z.hidden = false; document.body.classList.add('mu-noscroll');
}
function muZoomClose() { document.getElementById('zoom').hidden = true; document.body.classList.remove('mu-noscroll'); }

/** Obsidian on a laptop: the note in the middle, the Music panel in the right sidebar, a status bar. */
function muWindow(g, { w = 1280, ht = 900, left = true, main, right, st = muBase() } = {}) {
	const rightEl = right ? h('div.ob-right', h('div.ev-ob', ['link', 'list', 'swords', 'music'].map(n => h('span' + (n === 'music' ? '.on' : ''), n === 'music' ? icon('music-notes', 16) : obIcon(n, 16)))), h('div.ev-view.g-' + g, h('div.ev-scroll.mu-right', right))) : null;
	const win = obsWindow({ w, h: ht, left, right: rightEl, panes: [h('div.ob-pane', h('div.ob-tabs', h('span.ob-tab.on', obIcon('book', 13), main.title)), h('div.ev-view.g-' + g + '.sh-note', h('div.sh-note-in.mu-in-note', main.el)))] });
	win.append(h('div.mu-status', icon('music-notes', 12), h('span', MU_T[st.track].title), st.ambOn ? [h('span.mu-sep', '·'), icon('wave-sine', 12), h('span', MU_T[st.amb].title)] : null, icon('pause-fill', 12)));
	return win;
}
