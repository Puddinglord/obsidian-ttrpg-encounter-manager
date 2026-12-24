# The style guide

[`../style-guide.html`](../style-guide.html) is the short version of how Ember Vault looks: the rules, each surface in Nimble and 5e, and how to theme a new game. It's on the website at <https://puddinglord.github.io/obsidian-ttrpg-encounter-manager/style-guide/>. [GUIDE.md](GUIDE.md) is the same words without the pictures.

```bash
node prototypes/style-guide/build.mjs                                # writes the page and GUIDE.md
node prototypes/style-guide/check.mjs                                # opens it in Chrome: errors, missing pictures, sideways scroll
node prototypes/style-guide/check.mjs --shots=/tmp/guide encounter   # a section as pictures, phone and laptop, light and dark
```

- **The words** are in `content.mjs`.
- **The pictures** are drawn by the [design study's](../design-study/README.md) and [music study's](../music-study/README.md) own code, so a design changed there changes here. Rebuild after touching either; the unit tests fail if you forget.
- **The page** is `src/`: `guide.js` picks what to draw for each surface and rule, `guide.css` is the page around it.
- The build leaves out the study's other games and its research. Those hold pictures of other products, which we don't publish.

The design study is still where designs get worked out. This page says what was decided.
