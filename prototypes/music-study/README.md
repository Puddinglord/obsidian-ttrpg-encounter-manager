# Music: a design study

[`../music-study.html`](../music-study.html) explores a music player for campaigns (issue #47): a Music folder in each campaign, a side panel that plays it on three channels (music, ambience, effects), playlists kept as notes, a music card for any note, and sound that starts with an encounter. The plan behind it is [`../MUSIC.md`](../MUSIC.md).

**Status:** built, in 2.5.0 (`src/core/music/`). The decisions are on the study’s last page; questions go to the user in the chat, never in the study. The [style guide](../style-guide/README.md) is drawn with its parts: after changing them, run `node prototypes/style-guide/build.mjs`.

```bash
node prototypes/music-study/build.mjs   # src/ + the design study's library → ../music-study.html
node prototypes/music-study/check.mjs   # every page at phone (390) and laptop (1440) widths, light and dark; screenshots to /tmp/music-study
```

It's built on the design study's library (`../design-study/src/`: tokens, icons, Obsidian chrome), so its rules apply here too ([README](../design-study/README.md)). It's drawn phone first: each part at its real width, a game switch (Nimble, 5e) and a theme switch at the top, and laptop shots open full size on a tap. The Brief's panel and the Music cards page's cards play (silently): tap anything.

- `src/10-music-icons.js`: the Phosphor Bold icons the design study lacks (play, pause, shuffle, repeat, speaker…).
- `src/20-music-data.js`: the sample Music folder, playlists, and the page's one live player.
- `src/30-music-parts.js`: the panel, the mixer and effect pads, mini player, card, encounter lines, picker, menus.
- `src/50-music-pages.js`: the pages.
