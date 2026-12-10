# Music: feature plan

Issue [#47](https://github.com/Puddinglord/obsidian-ttrpg-encounter-manager/issues/47). The design study is [`music-study.html`](music-study.html) (built from [`music-study/`](music-study/README.md)); this page is the plan behind it.

Sound for campaigns, on three channels: **music**, **ambience** under it, and **effects** on top. Audio files go in the campaign's `Music` folder. A side panel plays them. Playlists gather music. A music card in any note (a location, an NPC, a session) plays a scene's music, ambience and effects from there, and an encounter can name its music and ambience so they start with the fight.

**Status:** built on the `music-player` branch, all four phases, in `src/core/music/`. The guide is [docs/music.md](../docs/music.md). Two things differ from the plan as drawn: a playlist note in reading view is a card with the playlist's own Play, mode switch and tracks (its pencil opens it in the panel to edit), and `startFight` runs from the block's Run and the encounter builder's Run alike.

## Decided (2026-12-08)

- **The panel lives in the right sidebar**, a tab beside the tracker; on phones, the right drawer.
- **No streaming links.** No Spotify, YouTube or Apple Music; the player plays the vault's files.
- **Encounter music switches on Run and comes back on End combat**, with a setting to turn it off.
- **Three channels in the first PR:** music, ambience, effects.
- **A file's folder picks its channel:** `Music/Ambience/` and `Music/Effects/`; everything else in `Music/` is music. A card can override with `ambience:` or `effect:`.
- **Ambience plays one loop at a time;** picking another crossfades.
- **Effects overlap,** up to 8 at once.
- **Campaigns you play in get the same panel,** without encounter music.
- **Notes can name their music with a `music:` property** as well as the ```` ```music ```` block.

## What the issue asks, and where it lands

| The issue | Here |
|---|---|
| A playlist of local files for each location, scene or encounter | Playlists (notes), music cards in any note, the `music:` and `ambience:` lines on encounter blocks |
| Start the playlist | Play in the panel, on the card, or from an encounter's Run |
| Inside the playlist, select a track to loop | Repeat: this track (the Repeat button's third state), or a track's ⋯ › Loop this track |
| A link to a YouTube Music / Spotify / Apple Music playlist | Left out (decided) |
| Obsidian plays one audio file per note, not a playlist | One player across the vault, three channels, a queue, crossfades and a mini player |

## Principles

- **Core, every game.** The player, the panel, the cards and the encounter hook are base-plugin features in `src/core/music/`. Each game gives them its look through the `--g-*` tokens; no game system code changes and no `GameSystem` member is needed.
- **Your files, as they are.** The plugin reads the vault's audio. It never copies, converts, uploads or keeps its own index on disk.
- **Text in notes.** Playlists, cards and encounter sound are text in notes, so they sync, version and move with the campaign. `data.json` keeps only the player's preferences.
- **One player, three channels.** Every surface drives the same player. Music replaces music, ambience replaces ambience (both with a short crossfade), effects stack.
- **Follow the table.** Sound changes only when someone taps something (Run counts). Nothing starts when a note opens.

## The three channels

| | Music | Ambience | Effects |
|---|---|---|---|
| What | Tracks and playlists | A loop under the music (rain, a hearth, wind) | One-shots (a door, thunder, a bell) |
| At once | One track | One loop | Several, overlapping, up to 8 voices |
| Changing it | Crossfade | Crossfade | A new tap plays another; Stop every effect |
| Repeats | Off, the playlist, this track | Always loops | Once; long-press loops one |
| Where its files are | `Music/` and any subfolder but these two | `Music/Ambience/` | `Music/Effects/` |
| Volume | In Now playing | Its lane in the mixer | Its lane in the mixer |

Above them, a master volume (the panel's ⋯) and **Stop all sound** (⋯ and a hotkey).

## The pieces

### 1. The Music folder (the library)

- A campaign's sound is every audio file under `<campaign>/Music/` (any depth). The file's folder picks its channel: `Music/Ambience/` is ambience, `Music/Effects/` is effects (any case; both names can be changed in settings), everything else is music, and its subfolders (`Battle`, `Taverns`) are the music library's groups. `Music/Playlists/` holds playlist notes.
- Any file can still be played on another channel: a track's ⋯ › Play as ambience, or `ambience:` / `effect:` before a link in a card.
- Formats: whatever Obsidian's audio element plays: `mp3`, `m4a`, `ogg`, `wav`, `flac`, `webm` (the list `campaign-ui.ts` already gives a music icon).
- The Campaign panel already lists a Music folder (`isFileFolder` treats `music`/`audio` as a file folder). Nothing changes there except the mini player at its foot.
- An optional **shared music folder** (a setting, default none) outside every campaign is seen by all of them, the way notes outside any campaign are.
- Duration comes from the file's metadata when the panel first needs it (an `Audio` element's `loadedmetadata`), cached per path and mtime in memory only.

### 2. The engine

`src/core/music/mixer.ts` (talks to the DOM; not pure):

- One `AudioContext`. Each channel is a `GainNode` under a master `GainNode`. Each sound is an `HTMLAudioElement` through a `MediaElementAudioSourceNode`, so long files stream instead of decoding into memory.
- **Music** and **ambience** each have two decks; a crossfade ramps one gain down and the other up (`linearRampToValueAtTime`), 3 s by default. Ambience decks loop.
- **Effects** are a pool of up to 8 voices; a ninth stops the oldest. A looping effect holds its voice until it's tapped again.
- **iOS:** `audio.volume` is read-only there, so every volume and fade goes through the gain nodes, never the element. The context is resumed on the first tap; sound can't start without one (Run counts; opening a note doesn't). Sound pauses when Obsidian goes to the background, and stays paused at its place on return.
- `src` is `app.vault.getResourcePath(file)`.
- Fires `music-changed` on the plugin's event bus; views redraw through `holdRedraws` so a tap isn't lost. The progress line and the effect pads' fills run on their own (a timer, a CSS animation), not by redrawing views.
- Nothing loud on load: after a reload the last state comes back paused.

`src/core/music/queue.ts` (pure, tested): the music queue from a playlist or a single track; In order / Shuffle (a shuffled order with no repeats until every track has played, reshuffled per pass, never starting a pass on the track that just ended); Repeat off / the playlist / this track; Next; Previous (restart the track if more than 3 s in, else the one before).

`src/core/music/library.ts` (pure, tested): the campaign's files by channel and by folder, from `CampaignStore`'s file lists; resolving a link (`[[Name.mp3]]`, `[[Name]]` without extension, a path) to a file; the shared folder merged in; channel overrides.

### 3. The Music panel

`src/core/music/music-view.ts`, an `ItemView` (`ember-music`), in the **right sidebar**, opened from the ribbon, a hotkey, or the mini player.

- **Header:** Music, the campaign it plays from, Search, ⋯ (master volume, Stop all sound).
- **Now playing** (music): the folder's icon on a quiet tile (no artwork in v1), title, where it's from (the playlist, or `Music/<folder>`), a Looping tag when Repeat is on this track, the progress bar (tap or drag to seek), Shuffle · Previous · Play/Pause · Next · Repeat, the music volume.
- **The mixer**, two lanes: **Ambience** (what's looping, its volume, pause/play) and **Effects** (what's firing, its volume, Stop every effect). A long-press on a lane's icon mutes it.
- **Library**, four tabs:
  - **Music:** playlists (tap opens, ▶ plays from the top, New playlist), then music tracks by folder (tap plays the track alone).
  - **Ambience:** the loops; tap one to crossfade to it, tap the playing one to pause.
  - **Effects:** a pad per file, two to a row on a phone. A tap plays it; a pad fills while it plays; long-press (right-click) loops it.
  - **This note:** what the open note links, every channel: its cards and its `music:` property.
- **A playlist, open:** Play, In order / Shuffle, its tracks (tap plays the playlist from there), Edit (grips, ×, Add tracks).
- **A track's ⋯** (long-press on touch): Play, Play next, Loop this track, Add to playlist…, Play as ambience, Copy link, Show in the file explorer.
- **Empty:** "No music in this campaign yet", one button that makes `Music/` with `Ambience/`, `Effects/` and `Playlists/` inside.
- Follows the active campaign; switching campaigns doesn't stop the sound (the panel says which campaign it's from).
- **The playing bars** (every row, lane and card that's playing): four bars, each bouncing on its own uneven loop (1.5 to 2.4 s, no two lengths in step), so they never ripple like a wave. Paused, they hold at uneven heights; reduced motion keeps them still. The study's `.mu-eq` is the spec.

**The mini player** (`mini.ts`): one row (folder icon, track, source and the ambience, Play/Pause, Next, a progress line on its top edge) at the foot of the Campaign panel while something is playing or paused, and at the top of the tracker while the fight has music. **The status bar** (desktop): the music and the ambience; click pauses.

**Hotkeys** (no "command" in the names): Play or pause music, Next track, Previous track, Stop all sound, Open music. On mobile they can go in the toolbar.

### 4. Playlists

A playlist is a note, `nimble: playlist`, in `Music/Playlists/` (it works anywhere in the campaign). It plays on the music channel.

```markdown
---
nimble: playlist
mode: shuffle        # or: in order (the default)
---
- [[Lute by the fire.mp3]]
- [[The Gilded Goose.mp3]]
- [[Harbour shanty.ogg]]
```

- `src/core/music/playlist-def.ts` (pure, tested) reads and writes it. List items are links so Obsidian rewrites them on rename. Any other line stays exactly as written. The note's own text above or below the list is left alone.
- New playlist (panel, slash menu, Omnisearch) makes the note and opens it in the panel in Edit.
- **Add tracks** opens the track picker: a `gameDialog` with search, music tracks by folder, Add all per folder, checkboxes, "Add N tracks". It isn't the compendium (these aren't compendium entries), but it follows the compendium dialog's layout.
- Reorder by dragging grips (touch: long-press then drag); × takes a track out. Done writes the note once.
- Reading view draws the note as the playlist (the open-playlist view, in the note), through the `playlist` note kind.
- `nimble:` is the kind key every note kind already uses (`nimble: npc`), whatever the game.

### 5. Music cards

A ```` ```music ```` block in any note:

````markdown
```music
title: The Gilded Goose
[[Tavern night]]
[[Crackling hearth.mp3]]
[[Door creak.wav]]
[[Crowd gasps.mp3]]
```
````

- `src/core/music/music-def.ts` (pure, tested): `title:` (optional), then one link per line: a playlist note or an audio file, optionally prefixed `ambience:` or `effect:` to choose the channel. Unknown lines are kept.
- The card: a header (music icon, title, **Play** when the card has both music and ambience, the Edit pencil), then rows by channel: playlists and tracks (music), loops (ambience), and effects (tap to fire, the menu loops one). Every row starts with the same rounded square holding its icon, or its bars while it plays; only a playlist's numbered tracks show numbers. The card's Play starts its first music row and its first ambience row together: the scene in one tap. The rows that are playing are tinted and their bars move (still under reduced motion).
- A block with a single line draws just the row (compact), for an NPC's theme in the middle of their note.
- Live Preview and reading view. The pencil opens the picker (playlists, then tracks, loops and effects) and rewrites the block (`rewriteBlock`, as the builder does).
- `/music` in the slash menu inserts a block through the picker.

**The `music:` property:** `music: "[[Tavern night]]"` (or a list) on any note. The NPC and location cards (`note-card.ts`) show it as a compact row; the panel's This note tab lists it.

### 6. Encounters

- Two new lines in the ```` ```nimble-encounter ```` block (one fence for every game): `music: [[Battle]]` (a playlist or a track) and `ambience: [[Wind in the spire.ogg]]`. `encounter-def.ts` already keeps lines it doesn't know, so older builds leave them alone; the new fields are parsed and written in place.
- The block shows them as lines under the monsters: ▶ plays one now without starting the fight; ⋯ changes or removes it; with none, an Add music button.
- **Run:** the fight starts and each channel with a line crossfades to it. A toast says so, with Undo. The player remembers, per channel, what it replaced (playlist, track, position).
- **End combat:** each channel still playing the fight's sound crossfades back to what it replaced, at its place, with a toast and "Keep Battle". A channel someone changed during the fight is left alone.
- The fight saves its sound and what to come back to, so a fight resumed after a reload resumes both (paused).
- A player campaign shows encounter blocks as battle notes, so encounter sound is GM only.
- Settings: Encounter music (on), Come back after the fight (on).

### 7. Omnisearch and the slash menu

- Omnisearch lists the active campaign's tracks, loops, effects and playlists (and the shared folder's). Enter plays on the right channel; the row's secondary action opens a playlist in the panel.
- Slash menu: `/music` (a card), `/playlist` (a new playlist).

### 8. Settings

A Music section in core's settings: Music folder (`Music`), Ambience and effects folders (`Ambience`, `Effects`), Shared music folder (none), Crossfade (3 s), Encounter music (on), Come back after the fight (on). Volumes, shuffle and repeat live on the panel and are remembered in `data.json` under `music`, with the last playlist per campaign.

## Saved formats (all new; nothing renamed)

| Where | What | An older build |
|---|---|---|
| Playlist note | `nimble: playlist`, `mode:`, a list of links | A note with a list |
| Any note | ```` ```music ```` block | A code block |
| Any note | `music:` property | A property |
| Encounter block | `music:` and `ambience:` lines | Keeps them as unknown lines |
| A saved fight | its sound, and what to come back to | Ignored |
| `data.json` | `music`: volumes, shuffle, repeat, crossfade, folders, the last playlist per campaign | Ignored |

These are new formats; expect them to change while the feature is young.

## Phases (one PR, a commit per phase)

1. **The player, three channels, the panel.** `library.ts`, `queue.ts` (+ tests), `mixer.ts`, `music-view.ts` (Now playing, the mixer, the four tabs, the effect pads), the mini player in the Campaign panel, the status bar item, the hotkeys, settings (folders, crossfade).
2. **Playlists.** `playlist-def.ts` (+ tests), New playlist, the picker, Edit (reorder, remove), In order / Shuffle, Loop this track, reading view for playlist notes.
3. **Music cards.** `music-def.ts` (+ tests), the block in reading view and Live Preview with rows by channel and the card's Play, its pencil, `/music`, the `music:` property on NPC and location cards, This note, Omnisearch.
4. **Encounters.** The `music:` and `ambience:` lines in `encounter-def.ts` (+ tests), the block's lines, Run and End combat switching per channel, the fight saving its sound, the tracker's mini player, the settings.

Each phase adds its surfaces to the design study (`prototypes/design-study`) and the music study, its guide section, and its changelog bullets.

**Later (not in this PR):** playing for the players through Group sync (#22); cover art from an image beside the track.

## Testing

- **Unit:** `queue.ts` (shuffle passes, repeat modes, next at the end, previous after 3 s); `library.ts` (channels from folders, renamed channel folders, the shared folder, overrides, resolving links); `playlist-def.ts` and `music-def.ts` (read, write, unknown lines kept, links with and without extensions, channel prefixes); `encounter-def.ts` (the `music:` and `ambience:` lines round-trip; blocks without them are unchanged).
- **e2e:** short silent fixtures (a few kB each) in `e2e/fixtures/vault/<campaign>/Music/`, `Music/Ambience/` and `Music/Effects/`. Play, pause, next; a crossfade on each of music and ambience (read the gain nodes over time); two effects overlapping; Stop all sound; a playlist note written by Edit; a card's Play starting music and ambience; Run switches and End combat comes back per channel; the fight's sound survives a reload. Audio in hidden Obsidians: mute the master, assert on the player's state, not the sound.
- **Visual:** new surfaces in `e2e/visual-surfaces.mjs`: the panel (each tab and state), the mixer, the effect pads, the open playlist and Edit, the picker, the card (full, scene and compact), the mini player (Campaign panel, tracker), the encounter lines; both games, light and dark, phone. New pills go in the shared centring rule and `PILL_SELECTORS`.
- **Upgrade:** `node e2e/upgrade.mjs`: encounter blocks and saved fights from the last release open unchanged.

## Shipping

Changelog (Added, with a link to the guide), a new guide page `docs/music.md` (the folder and its channels, the panel, playlists, cards, encounters, phones) listed in `docs/README.md`, `/music` and `/playlist` in `docs/slash-commands.md`, the Music settings in `docs/settings.md`, a features tile on the landing page, screenshots from `e2e/screenshots.mjs`. Probably a `release: minor`.
