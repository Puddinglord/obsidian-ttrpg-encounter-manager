/* ============================================================================
   The study's pages. Each takes the game picked at the top (Nimble or 5e).
   ========================================================================== */

const muList = (items) => h('ul.prose', { style: { paddingLeft: '18px', margin: 0 } }, items.map(t => h('li', htmlSpan(t))));
const muCard2 = (title, items) => h('div.card', h('h3.sub', { style: { marginTop: 0 } }, title), muList(items));
const muSt = (patch = {}) => muBase(patch);
const muDecided = (text) => h('div.decision', icon('check-circle', 16), h('span', htmlSpan(text)));

/** The Campaign panel (Obsidian's left sidebar) with the mini player at its foot. */
function muCampPanel(g, st, { live } = {}) {
	return h('div.mu-camp', leftPanel(), h('div.mu-camp-mini.g-' + g, muMini(st, { live })));
}

function muGooseNote(g) {
	return { title: 'The Gilded Goose', kind: 'Location', props: [['Region', 'Lowharbour'], ['Owner', 'Marta Vell'], ['music', '[[Tavern night]]']], before: g === 'nimble' ? 'A low, warm room with a fire that never quite goes out. Sailors drink on credit; Marta keeps the ledger.' : 'Smoke hangs under the beams. A dozen sailors crowd the long table; the innkeeper watches the door.', after: 'Rooms upstairs: 2 sp a night.' };
}
const muGooseCard = (g, o = {}) => muCard(g, { title: 'The Gilded Goose', lists: ['tavern'], tracks: [], amb: ['hearth'], fx: ['door', 'gasp'], ...o });

function muBrief(g) {
	return h('section',
		h('p.lede', 'Sound for campaigns, on three channels: music, ambience under it, and effects on top. Drop audio files into the campaign’s Music folder; play them from a side panel; gather music into playlists; put a music card in any note (a location, an NPC, a session); give an encounter its music so it starts with the fight.'),
		h('div.mu-brief-top',
			h('div.mu-try', h('span.mu-try-flag', icon('play-fill', 12), 'Try it: tap anything'), muStage(g, muPanel(g, { live: true }), 'The Music panel', 'Now playing (music), then the mixer (ambience and effects), then the library. Tap a playlist to open it; its ▶ plays it. Try the Effects tab.')),
			h('div',
				h('h2.sec', { style: { marginTop: 0 } }, 'How it fits together'),
				h('div.mu-flow',
					h('div', h('b', 'A Music folder'), 'Audio files in the campaign’s Music folder. Its Ambience and Effects subfolders feed those channels; every other subfolder is a music group.'),
					h('div', h('b', 'Three channels'), 'Music (one track at a time, crossfades), Ambience (one loop under it) and Effects (one-shots that overlap). Each has its own volume.'),
					h('div', h('b', 'The panel'), 'In the right sidebar: Now playing, the mixer, and the library: Music, Ambience, Effects, This note.'),
					h('div', h('b', 'Playlists'), 'Notes in Music/Playlists: a list of tracks and a mode (in order or shuffled). Loop one track from any of them.'),
					h('div', h('b', 'Music cards'), 'A ```music block in any note: a scene’s music, ambience and effects, with one Play for the lot.'),
					h('div', h('b', 'Encounters'), 'An encounter block names its music and ambience; Run starts them with the fight, and what was playing comes back after.')),
				h('h2.sec', 'From the issue'),
				h('blockquote.mu-quote', '“A playlist with local files for each location and/or scene and/or encounter. I can start the playlist, and inside the playlist I could select a track to be on a loop. Or a link to a playlist on YouTube Music / Spotify / Apple Music.”'),
				h('p.kicker', 'Local playlists for locations, scenes and encounters: cards and the encounter’s lines. Loop one track: Repeat: this track, or a track’s ⋯ › Loop this track. Streaming links are left out: the player plays the vault’s files.'))),
		h('div.grid2', { style: { marginTop: '28px' } },
			muCard2('What it is', [
				'<b>Every game’s.</b> The player belongs to the base plugin; each game gives it its paper, type and colours.',
				'<b>Your files, in your vault.</b> The plugin reads the Music folder; it never copies, converts or uploads.',
				'<b>One player, three channels.</b> The panel, the cards, the mini player and the encounter all drive the same player. Music replaces music, ambience replaces ambience, effects stack.',
				'<b>Saved as notes.</b> Playlists and cards are text in your notes, so they sync and version with the campaign.',
			]),
			muCard2('What it isn’t', [
				'<b>Not a streaming client.</b> No Spotify, YouTube or Apple Music; only files in the vault.',
				'<b>Not for the players’ ears.</b> It plays on the GM’s device; sharing the sound with players is part of Group sync (#22).',
				'<b>Not a library manager.</b> No tags or ratings to keep up; folders and playlists are enough.',
				'<b>Not an editor.</b> No trimming, no fades drawn by hand; the crossfade length is a setting.',
			])));
}

function muPanelPage(g) {
	return h('section',
		h('p.lede', 'The Music panel lives in the right sidebar, as a tab beside the tracker, so the Campaign panel and the tracker stay where they are. Its anatomy: the campaign it plays from, Now playing (the music channel), the mixer (ambience and effects), then the library.'),
		muDecided('Decided: the right sidebar, beside the tracker; on phones, the right drawer.'),
		h('h2.sec', 'The library’s tabs'),
		h('div.mu-figs',
			muStage(g, muPanel(g, { st: muSt(), tab: 'music' }), 'Music', 'Playlists first (New playlist under them), then every music track by folder. The one playing is tinted and its bars move.'),
			muStage(g, muPanel(g, { st: muSt(), tab: 'ambience' }), 'Ambience', 'One loop at a time, under the music. Tap another to crossfade to it; tap the playing one to pause it.'),
			muStage(g, muPanel(g, { st: muSt({ fxOn: ['thunder'], fxLoop: [] }), tab: 'effects' }), 'Effects', 'A pad per file in Music/Effects. A tap plays it; they overlap; a pad fills while it plays. Long-press to loop one (rain on the roof, a heartbeat).'),
			muStage(g, muPanel(g, { st: muSt(), tab: 'note' }), 'This note', 'What the open note links, every channel: its music card and its music property. Empty when the note has none.')),
		h('h2.sec', 'The mixer'),
		h('p.kicker', 'Two lanes under Now playing. Ambience: what’s looping, its volume, pause. Effects: what’s firing, its volume, Stop every effect. The music’s own volume is in Now playing. Muting a channel is its icon’s long-press; the panel’s ⋯ has Stop all sound.'),
		h('div.mu-figs',
			muStage(g, muMixer(muSt({ fxOn: ['door', 'gasp'] })), 'Both playing', 'Two effects firing; the crackling hearth under the music.'),
			muStage(g, muMixer(muSt({ ambOn: false })), 'Quiet', 'Ambience paused; no effects. Stop is dimmed until something fires.'),
			muStage(g, muPanel(g, { view: 'empty' }), 'No Music folder yet', 'One button makes the folder, with Ambience, Effects and Playlists inside it.')),
		h('h2.sec', 'On a laptop'),
		devShot(muWindow(g, { main: { title: 'The Gilded Goose', el: muNote(g, { ...muGooseNote(g), card: muGooseCard(g, { st: muSt() }) }) }, right: muPanel(g, { st: muSt(), tab: 'note' }) }), 1280, 'Laptop 1280: the note, and the Music panel in the right sidebar', 'Obsidian’s status bar shows the music and the ambience; a click pauses. The panel’s This note tab follows the open note.'),
		h('h2.sec', 'The mini player'),
		h('p.kicker', 'Wherever the panel isn’t: at the foot of the Campaign panel, and at the top of the tracker while a fight has music. A line for each channel that’s going, so whatever you started anywhere stops right here. Its top edge is the music’s progress.'),
		h('div.mu-figs',
			muStage(g, muCampPanel(g, muSt()), 'The Campaign panel’s foot', 'Shown only while something is playing or paused.'),
			muStage(g, muMini(muSt({ amb: null, ambOn: false })), 'Music alone', 'Cover, track, where it’s from; play or pause; next.'),
			muStage(g, muMini(muSt({ fxLoop: ['door'], fxOn: ['door'] })), 'Everything going', 'The music, the ambience (pause, stop), a looping effect (stop), and Stop all in its Now playing header.')),
		h('h2.sec', 'A track’s ⋯'),
		h('div.mu-figs',
			muStage(g, muMenu([['play-fill', 'Play'], ['queue', 'Play next'], ['repeat-once', 'Loop this track', true], '-', ['playlist', 'Add to playlist…'], ['wave-sine', 'Play as ambience'], '-', ['link-simple', 'Copy link'], ['arrow-square-out', 'Show in the file explorer']]), 'Every track row', 'Long-press on touch. Loop this track plays it with Repeat: this track. Play as ambience puts any file on the ambience channel.')));
}

function muPlaylistsPage(g) {
	return h('section',
		h('p.lede', 'A playlist is a note in Music/Playlists, and it plays on the music channel. New playlist in the panel makes one and opens it; you add tracks from the picker, drag to reorder, and choose In order or Shuffle. The note is plain text, so you can also write one by hand.'),
		h('div.mu-figs',
			muStage(g, muPanel(g, { st: muSt(), view: 'playlist', open: 'tavern' }), 'A playlist, open', 'Play, its mode, its tracks. Tap a track to play the playlist from there.'),
			muStage(g, muPanel(g, { st: muSt(), view: 'edit', open: 'tavern' }), 'Editing', 'Grips to reorder, × to take a track out, Add tracks at the end. Done saves the note.'),
			muStage(g, muPicker(g), 'Add tracks', 'The picker: music tracks by folder, Add all per folder, search. It’s the vault’s audio, so it isn’t the compendium.')),
		h('h2.sec', 'Loop one track'),
		h('p.kicker', 'The issue asks to “select a track to be on a loop” inside a playlist. Two ways, one state: Repeat cycles off → the playlist → this track; or a track’s ⋯ › Loop this track. Next and Previous still move on, and looping stays on until Repeat is tapped again.'),
		h('div.mu-figs',
			muStage(g, muPanel(g, { st: muSt({ list: 'battle', track: 'stand', repeat: 'one', shuffle: false, pos: 140, amb: 'wind' }), view: 'playlist', open: 'battle' }), 'The boss fight’s track, held', 'Looping is a dark tag beside the track; Repeat shows its one-track glyph.')),
		h('h2.sec', 'The note'),
		h('div.mu-code', ['---', 'nimble: playlist', 'mode: shuffle        # or: in order (the default)', '---', '- [[Lute by the fire.mp3]]', '- [[The Gilded Goose.mp3]]', '- [[Rowdy crowd.mp3]]', '- [[Harbour shanty.ogg]]'].join('\n')),
		h('p.kicker', 'Links, so Obsidian keeps them right when a file is renamed or moved. In reading view the note draws as the playlist (the panel’s open playlist, in the note). A line the player can’t read stays as written.'));
}

function muCardsPage(g) {
	return h('section',
		h('p.lede', 'A music card is a ```music block in any note: a location, an NPC, a session, a scene. Each row plays on its channel, by the file’s folder: music, ambience, or an effect pad. When a card has music and ambience, its Play starts both: the scene in one tap.'),
		h('h2.sec', 'Try it'),
		h('div.mu-figs',
			muStage(g, muNote(g, { ...muGooseNote(g), card: muGooseCard(g, { live: true }) }), 'A location’s scene', 'Its playlist, the hearth under it, and two effects for the table. Play starts the playlist and the hearth; the pads fire on their own.'),
			muStage(g, muNote(g, { title: 'Session 12', kind: 'Session', before: 'Tonight: the harbour, then the chapel’s cellar.', card: muCard(g, { title: 'Tonight', lists: ['opener', 'tavern', 'depths'], live: true }) }), 'In a session note', 'A card with its own title: the evening’s music in running order.')),
		h('h2.sec', 'The block'),
		h('div.mu-code', ['```music', 'title: The Gilded Goose      # optional', '[[Tavern night]]', '[[Crackling hearth.mp3]]', '[[Door creak.wav]]', '[[Crowd gasps.mp3]]', '```'].join('\n')),
		h('p.kicker', 'One link per line: a playlist note or an audio file. The file’s folder picks its channel (Music/Ambience, Music/Effects, anything else is music); ambience: or effect: before a link puts it on that channel instead. The pencil opens the picker and writes the block back. /music in the slash menu inserts one.'),
		h('h2.sec', 'Sounds in the text'),
		h('p.kicker', 'Inline code with sound:, music:, ambience: or effect: and a name reads as a pill: [the channel’s icon | the name]. A tap plays it on its channel (an effect is a one-shot); while it plays it’s darker and its icon is a pause. Your own words go first with the sound in brackets. Renaming the file rewrites them, as Obsidian does links.'),
		h('div.mu-figs',
			muStage(g, h('div.mu-readaloud.g-' + g, h('div.mu-readaloud-h', icon('book', 14), 'Read aloud'),
				h('p', 'The door bangs open ', muSoundRef('effects', 'door-open', 'Door creak'), ' and the room goes quiet. Rain on the shutters ', muSoundRef('ambience', 'pause-fill', 'Rain on slate', true), ', and the band strikes up ', muSoundRef('music', 'playlist', 'Tavern night'), '.')),
				'In a read-aloud', 'An effect, the ambience that’s playing, and a playlist. Any callout or sentence takes them too.')),
		h('div.mu-code', ['The door bangs open `sound:Door creak`', 'Rain on the shutters `ambience:Rain on slate`', 'The band strikes up `music:Tavern night`', 'Your words, the file pinned: `effect:The old door (Door creak.wav)`'].join('\n')),
		h('h2.sec', 'The music property'),
		h('p.kicker', 'music: [[Tavern night]] in a note’s properties says “this is its music” without a card in the text. The NPC and location cards show it as a row; the panel’s This note tab lists it.'),
		h('div.mu-figs',
			muStage(g, muNote(g, { title: 'Marta Vell', kind: 'NPC', props: [['Role', 'Innkeeper'], ['Attitude', 'Wary'], ['music', '[[Lute by the fire.mp3]]']], before: 'Keeps the Gilded Goose, and a ledger of every debt in Lowharbour.', card: muCard(g, { tracks: ['lute'], st: muSt({ playing: false }), compact: true }) }), 'An NPC with a theme', 'A block with a single line, or the property, draws just the row.')));
}

function muEncountersPage(g) {
	return h('section',
		h('p.lede', 'An encounter block gets two more lines, music and ambience. Run starts the fight and crossfades both; when the fight ends, what was playing before comes back where it left off.'),
		muDecided('Decided: Run switches, End combat comes back; a setting turns it off.'),
		h('div.mu-figs',
			muStage(g, muEncounter(g, { music: 'battle', amb: 'wind' }), 'With music and ambience', 'Under the monsters. ▶ plays one now, without starting the fight; ⋯ changes it.'),
			muStage(g, muEncounter(g, { state: 'none' }), 'Without', 'Add music opens the picker with playlists first, then ambience.')),
		h('h2.sec', 'The fight, start to end'),
		h('div.mu-figs',
			muStage(g, muToast(g, 'Battle and Wind in the spire are playing. Tavern night comes back when the fight ends.', 'Undo'), '1 · Run', 'A short crossfade on both channels (3 seconds by default). Undo goes back to what was playing.'),
			muStage(g, muTrackerTop(g, muSt({ list: 'battle', track: 'steel', pos: 96, shuffle: false, amb: 'wind' })), '2 · During', 'The mini player sits at the top of the tracker while the fight has music. Effects fire from the panel or a card as ever.'),
			muStage(g, muToast(g, 'Back to Tavern night.', 'Keep Battle'), '3 · End combat', 'Music and ambience come back at their places. Keep Battle leaves the fight’s sound on.')),
		h('h2.sec', 'The rules'),
		h('div.grid2',
			muCard2('When it switches', [
				'Only on <b>Run</b> from a block with music or ambience, and on <b>End combat</b>. Nothing else changes the sound by itself.',
				'A block with only one of the lines switches only that channel.',
				'Turned off in settings (Encounter music), Run leaves the sound alone and the lines’ ▶ still work.',
			]),
			muCard2('What it remembers', [
				'What was playing when the fight started, per channel: the playlist, the track, the place in it.',
				'If you changed a channel during the fight, End combat leaves that channel alone: you chose.',
				'The fight saves its sound with it, so a fight resumed after a reload resumes it too (paused, never loud on load).',
			])),
		h('div.mu-code', { style: { marginTop: '18px' } }, ['```nimble-encounter', 'name: Ambush at the ford', 'monsters:', ...(g === 'nimble' ? ['- 3 Goblin Skirmisher', '- Goblin Shaman'] : ['- 4 Goblin', '- Bugbear']), 'music: [[Battle]]', 'ambience: [[Wind in the spire.ogg]]', '```'].join('\n')));
}

function muPhonePage(g) {
	const st = muSt();
	return h('section',
		h('p.lede', 'On a phone the Music panel is the right drawer (swipe from the right edge, like the tracker), the Campaign panel’s drawer has the mini player, and every button is at least 40px. Sound keeps playing while you move between notes.'),
		h('div.mu-figs',
			devShot(notePhone({ game: g, title: 'Music', content: muPanel(g, { st: muSt({ fxOn: ['door'] }), tab: 'effects' }) }), 390, 'The Music drawer, on Effects', 'Pads two to a row, big enough to hit mid-scene.'),
			devShot(notePhone({ game: g, title: 'The Gilded Goose', content: muNote(g, { ...muGooseNote(g), card: muGooseCard(g, { st }) }) }), 390, 'A scene card in a note', 'Rows are 48px tall: an easy thumb target.'),
			devShot(notePhone({ game: g, title: 'Ambush at the ford', content: [muTrackerTop(g, muSt({ list: 'battle', track: 'steel', pos: 96, shuffle: false, amb: 'wind' }))] }), 390, 'The tracker during a fight', 'The fight’s music on top.')),
		h('h2.sec', 'What phones change'),
		h('div.grid2',
			muCard2('iPhone and iPad', [
				'<b>Volume, fades and the three channels go through Web Audio.</b> iOS ignores an audio element’s volume, so each channel is a gain node under one master; sliders and crossfades work the same everywhere.',
				'<b>Sound stops when Obsidian goes to the background</b> (the system pauses it). It stays paused at its place when you come back.',
				'<b>Nothing plays until you tap.</b> iOS needs a tap to start sound, so a fight’s music on Run is fine, but nothing starts on its own when a note opens.',
			]),
			muCard2('Android and desktop', [
				'Plays in the background on desktop; Android follows the system.',
				'The status bar item and hotkeys (Play or pause music, Next track, Stop all sound) are desktop only; on mobile the same actions go in the toolbar.',
			])));
}

function muFormatPage(g) {
	return h('section',
		h('p.lede', 'Everything is text in the vault: a folder, playlist notes, a block, two encounter lines and one property. No new data in the plugin’s settings except the player’s preferences.'),
		h('h2.sec', 'The folder'),
		h('div.mu-tree', [`${MU_CAMP[g]}/`, '├─ Music/', '│  ├─ Battle/         Drums at the ford.mp3 …      music', '│  ├─ Taverns/        Lute by the fire.mp3 …       music', '│  ├─ Ambience/       Crackling hearth.mp3 …       ambience', '│  ├─ Effects/        Door creak.wav …             effects', '│  └─ Playlists/      Tavern night.md, Battle.md …', '├─ Locations/', '└─ …'].join('\n')),
		h('p.kicker', 'Ambience and Effects are the two folder names with a meaning (any case; renamable in settings). The Campaign panel already lists a Music folder’s files. A shared folder outside every campaign (set in settings) is seen by every campaign, as monsters and NPCs outside a campaign are.'),
		h('h2.sec', 'What’s new in saved formats'),
		h('div', { style: { overflowX: 'auto' } }, h('table.lic',
			h('thead', h('tr', h('th', 'Where'), h('th', 'What'), h('th', 'Read by an older build'))),
			h('tbody',
				[['A playlist note', '<code>nimble: playlist</code>, <code>mode:</code>, a list of links', 'A note with a list'],
					['Any note', '<code>```music</code> block', 'A code block'],
					['Any note', '<code>music:</code> property', 'A property'],
					['Any text', '<code>`sound:Name`</code>, <code>`music:`</code>, <code>`ambience:`</code>, <code>`effect:`</code>, and <code>Words (file)</code>', 'Inline code'],
					['Encounter blocks', '<code>music:</code> and <code>ambience:</code> lines', 'Kept as unknown lines (encounter-def keeps them)'],
					['A saved fight', 'its sound, and what to come back to', 'Ignored'],
					['data.json', '<code>music</code>: volumes, crossfade, folders, the last playlist per campaign', 'Ignored']].map(r => h('tr', r.map(c => h('td', htmlSpan(c)))))))),
		h('h2.sec', 'Settings'),
		h('div.mu-figs', muStage(g, h('div.mu-set', [
			['Music folder', 'Music', 'The folder’s name inside each campaign'],
			['Ambience and effects folders', 'Ambience · Effects', 'Inside the Music folder'],
			['Shared music folder', 'None', 'Seen by every campaign'],
			['Crossfade', '3 s', ''],
			['Loop music', 'On', 'The panel’s repeat button, here too'],
			['Tap a playing effect to stop it', 'On', 'Off: the tap starts it again'],
			['Encounter music', 'On', 'Run plays the encounter’s music and ambience'],
			['Come back after the fight', 'On', ''],
		].map(([k, v, s]) => h('div.mu-set-row', h('span', h('b', k), s ? h('small', s) : null), h('em', v)))), 'The Music section', 'Volumes live on the panel.')));
}

function muPlanPage() {
	const phase = (n, t, what, items) => h('div.mu-phase', h('span', n), h('b', t), h('p', what), h('ul', items.map(i => h('li', htmlSpan(i)))));
	return h('section',
		h('p.lede', 'Four phases, one PR, a commit per phase. The engine is core (every game); no game system changes, and no GameSystem member is needed. The full plan is prototypes/MUSIC.md.'),
		phase('1', 'The player, three channels, the panel', 'Play the Music folder from a side panel: music, ambience and effects.', [
			'<code>core/music/</code>: <code>library.ts</code> (the campaign’s audio by channel and folder, pure), <code>queue.ts</code> (order, shuffle, repeat, next and previous, pure, tested), <code>mixer.ts</code> (one AudioContext; a gain node per channel under a master; music and ambience each two decks for crossfades; effects a pool of voices).',
			'<code>music-view.ts</code>: the panel (right sidebar) with Now playing, the mixer and the four tabs. The mini player at the Campaign panel’s foot; the status bar item.',
			'Hotkeys: Play or pause music, Next track, Previous track, Stop all sound, Open music. Settings: folders, crossfade.',
		]),
		phase('2', 'Playlists', 'Make, edit and play playlists; loop one track.', [
			'<code>playlist-def.ts</code>: read and write the note (pure, tested). New playlist, the picker dialog (<code>gameDialog</code>), drag to reorder, In order / Shuffle, Loop this track.',
		]),
		phase('3', 'Music cards', 'A ```music block anywhere, and the music property.', [
			'<code>music-def.ts</code> (pure, tested): rows by channel, the card’s Play (music and ambience together), effect pads; reading view and Live Preview; its pencil; <code>/music</code>.',
			'The property on NPC and location cards; the panel’s This note tab; Omnisearch finds tracks, loops, effects and playlists (Enter plays).',
		]),
		phase('4', 'Encounters', 'Sound starts with the fight and comes back after.', [
			'<code>music:</code> and <code>ambience:</code> in encounter-def (one fence for every game); Run crossfades; End combat comes back per channel; the fight saves its sound; the tracker’s mini player.',
		]),
		phase('·', 'Later', 'Not in this PR.', ['Playing for the players through Group sync (#22).', 'Cover art from an image beside the track.', ]),
		h('h2.sec', 'Testing'),
		h('div.grid2',
			muCard2('Unit', ['queue: shuffle without repeats until all have played, repeat modes, next at the end, previous after 3 seconds.', 'library: channels from folders, the shared folder, ambience:/effect: overrides.', 'playlist-def and music-def: read, write, unknown lines kept.', 'encounter-def: the music and ambience lines round-trip; older blocks unchanged.']),
			muCard2('e2e and visual', ['Two-second silent fixtures in each channel’s folder. Play, next, crossfade (gain over time), an effect overlapping another, Stop all sound, the fight switch and come-back.', 'Visual surfaces: the panel (each tab and state), the mixer, the pads, the card, the mini player, the encounter lines, the picker; both games, light and dark, phone.', '<code>node e2e/upgrade.mjs</code>: encounter blocks and fights from the last release, unchanged.'])));
}

/** What's been decided, as it was decided. Questions are asked in the chat, never here. */
function muDecisions() {
	const done = (t, a) => h('div.mu-q.is-done', h('h3', icon('check-circle', 16), t), h('p', htmlSpan(a)));
	return h('section',
		h('p.lede', 'What’s been decided, and when.'),
		h('h2.sec', '8 December 2026'),
		done('Where the panel lives', 'The right sidebar, a tab beside the tracker; on phones, the right drawer.'),
		done('Streaming links', 'Left out. The player plays the vault’s files.'),
		done('Encounter music', 'Run switches, End combat comes back; a setting turns it off.'),
		done('Channels', 'Three in the first PR: music, ambience, effects.'),
		done('How a file picks its channel', 'Its folder: Music/Ambience/ and Music/Effects/; everything else in Music is music. A card can override with <code>ambience:</code> or <code>effect:</code>.'),
		done('Ambience', 'One loop at a time; picking another crossfades.'),
		done('Effects', 'They overlap, up to 8 at once.'),
		done('Campaigns you play in', 'The same panel, without encounter music.'),
		done('The music property', 'Yes, as well as the ```music block.'));
}

const MU_PAGES = [
	['brief', 'Brief', (g) => muBrief(g)],
	['panel', 'The panel', (g) => muPanelPage(g)],
	['playlists', 'Playlists', (g) => muPlaylistsPage(g)],
	['cards', 'Music cards', (g) => muCardsPage(g)],
	['encounters', 'Encounters', (g) => muEncountersPage(g)],
	['phone', 'Phone', (g) => muPhonePage(g)],
	['format', 'Format', (g) => muFormatPage(g)],
	['plan', 'Plan', () => muPlanPage()],
	['decisions', 'Decisions', () => muDecisions()],
];
