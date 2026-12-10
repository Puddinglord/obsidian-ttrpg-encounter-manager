# Music, ambience and effects

Play your campaign's music from Obsidian: playlists for each scene, a loop of rain or a crackling fire under them, and sound effects on pads. Encounters bring their own music when you run them, and the music you had on comes back when the fight ends.

Everything is files and notes in your vault. Ember Vault doesn't stream anything or reach the internet.

![The Music panel: Now playing, the ambience and effects mixer, and the campaign's playlists](images/guide-music-panel.png)

## The Music folder

Put audio files in a folder called **Music** inside your campaign. Subfolders group your tracks, and two subfolders mean something:

```
The Lantern Road/
├─ Music/
│  ├─ Battle/         Clash Defiant.mp3 …      music
│  ├─ Taverns/        Folk Round.mp3 …         music
│  ├─ Ambience/       Crackling hearth.mp3 …   ambience: loops under the music
│  ├─ Effects/        Door creak.wav …         effects: play once, over everything
│  └─ Playlists/      Tavern night.md …
└─ …
```

MP3, OGG, WAV, FLAC, M4A, AAC, OPUS and WEBM files all play. Folder names don't care about capitals, and you can rename all three in [settings](settings.md#music). A shared music folder, set in settings, is seen by every campaign.

There are three channels, each with its own volume:

- **Music:** one track at a time, from a playlist or on its own. A new track crossfades in.
- **Ambience:** one loop at a time, under the music. Tapping another crossfades to it.
- **Effects:** short sounds that overlap, up to eight at once.

## The Music panel

It has its own tab in the right sidebar, beside the Encounter tracker's. The music button in the ribbon and the **Open music** command open it too. While anything plays, **Stop all** in its header cuts every sound at once.

- **Now playing:** the track, where it's from, a progress line you can drag, and Previous, Play/Pause, Next, Shuffle and Repeat.
- **The mixer:** volumes for the three channels and the master. Long-press a channel's icon (or right-click it) to mute it.
- **Music:** your playlists, then every track by folder. Tap a playlist to open it; ▶ plays it.
- **Ambience:** your loops. Tap one to play it under the music.
- **Effects:** your sounds as pads. Tap a pad to play it, from the beginning; tap it again while it plays to stop it. Long-press (or right-click) to loop it until you tap it again.
- **This note:** the music the open note names, in its cards and its `music:` property.

A track's **⋯** menu has **Loop this track**, **Add to playlist…**, **Play as ambience** and **Play as an effect**. Repeat cycles from off to the whole playlist to the one track.

While something plays, a mini player sits at the foot of the Campaign panel, and on desktop the status bar shows the track. The mini player has a line for each channel that's going: pause the music or skip it, pause or stop the ambience, and stop a looping effect, wherever you started them. When more than one is going, **Stop all** in its header stops the lot. Hotkeys can be set for **Play or pause music**, **Next track**, **Previous track**, **Stop all sound**, **Open music** and **New playlist…**.

After Obsidian restarts, the last playlist and track are back in the panel, paused where you left them.

## Playlists

A playlist is a note with `nimble: playlist` and a list of links:

```markdown
---
nimble: playlist
mode: shuffle
---
- [[Folk Round.mp3]]
- [[Master of the Feast.mp3]]
- [[Minstrel Guild.mp3]]
```

`mode: shuffle` shuffles it; without it, it plays in order. Because the tracks are links, Obsidian keeps them right when you rename or move a file. A link to a file that's gone is skipped.

**New playlist** at the foot of the Music tab asks for a name, makes the note in `Music/Playlists`, and opens it ready to fill. **Add tracks** opens a picker with your tracks by folder; **Add all** takes a whole folder. In **Edit**, drag a track by its grip to move it, and × takes it out. **Done** writes the note.

In reading view, a playlist note shows as the playlist: Play, In order or Shuffle, and its tracks. Tap a track to play from there.

![A playlist note in reading view: Play, In order or Shuffle, and five tracks](images/guide-music-playlist.png)

`/playlist tavern` links one of the campaign's playlists where you typed. **New playlist: tavern** makes a new one with that name and links it.

## Music cards

A ```` ```music ```` block puts a card in any note: a location, an NPC, a scene, a session.

````markdown
```music
title: At the Goose
[[Tavern night]]
[[Tavern crowd.mp3]]
[[Crackling hearth.mp3]]
effect: [[Door creak.wav]]
effect: [[Tankard clink.wav]]
```
````

Each line is a link to a playlist or an audio file. The file's folder decides its channel: anything in Ambience loops under the music, anything in Effects is an effect, and the rest is music. Write `ambience:` or `effect:` before a link to play it on that channel instead. `title:` is optional.

![A music card in a location note: a playlist, two loops, and a Play that starts the playlist and the hearth together](images/guide-music-card.png)

When a card has both music and ambience, **Play** in its header starts the first of each together. Tap any row to play it; an effect's ⋯ menu plays it on a loop. The pencil opens the picker, with playlists first, then tracks, loops and effects, and writes the block back. `/music` makes a new card from the same picker.

A card with one line and no title is drawn as a single row.

### The music property

For a theme without a card, give a note a `music:` property:

```yaml
---
nimble: npc
music: "[[Tavern night]]"
---
```

NPC and location cards show it as a row under the card, and the Music panel's **This note** tab lists it.

## Sounds in your text

Put a sound right where it happens: in a sentence, a read-aloud box, any callout. Write it as inline code with `sound:` and the sound's name, and it reads as a pill that plays it when you tap it.

````markdown
```box read-aloud
The door bangs open `sound:Door creak` and the room goes quiet.
Rain on the shutters `ambience:Rain on slate`, and the band strikes up `music:Tavern night`.
```
````

- `sound:` plays the sound on its own channel: a file in Effects is a one-shot, one in Ambience loops, and anything else (or a playlist) is music.
- `music:`, `ambience:` and `effect:` play it on that channel instead, so `effect:Thunder` fires a music file as a one-shot.
- To show your own words, put the sound in brackets after them: `effect:The old door (Door creak.wav)`. The brackets can hold a file name, a path or a playlist's name.

A pill that's playing turns darker and shows a pause; tap it again to pause. Right-click (or long-press) for the sound's menu. When you rename or move a sound file or a playlist, Ember Vault updates its sounds in the campaign's notes, the way Obsidian updates links.

Type `` `sound: `` (or `music:`, `ambience:`, `effect:`) and pick from the list, or use `/sound door`.

## Encounter music

An encounter block takes two more lines, `music:` and `ambience:`:

````markdown
```nimble-encounter
name: Common room brawl
monsters:
- 2 Bandit
- 3 Bandit Minion
music: [[Battle]]
ambience: [[Rain in the gutter.mp3]]
```
````

They show under the monsters, each with ▶ to play it now and **⋯** to change or remove it. A block without them has **Add music**.

![An encounter block with its music and ambience under the monsters, and Run](images/guide-music-encounter.png)

When you **Run** the encounter, the music and ambience crossfade to the fight's, and a notice offers **Undo**. While the fight's music plays, a mini player sits at the top of the tracker. When combat ends, each channel goes back to what was playing before, at the place it left off. If you changed a channel during the fight, it's left alone. A notice offers to keep the fight's music instead.

Turn off **Encounter music** in settings and Run leaves the sound alone; the lines' ▶ still work. Turn off **Come back after the fight** to keep the fight's music playing after combat.

Players don't get encounter music: in a campaign you [play in](players.md), the panel, playlists and cards work, and encounter blocks are your battle notes.

## Omnisearch

Type a playlist's, track's, loop's or effect's name in [Omnisearch](omnisearch.md) and press Enter to play it. Cmd/Ctrl+Enter plays it and keeps Omnisearch open.

## On a phone or tablet

The panel, cards and pads work by touch, and long-press does what right-click does. iPhones and iPads play through Obsidian's own audio, so the volume sliders work there too. On a phone, music pauses when Obsidian goes to the background.

## Where to find music

Look for tracks whose licence lets you use them at your table, and keep the licence with the files. A `Credits.md` note in your Music folder is a good place for it.
