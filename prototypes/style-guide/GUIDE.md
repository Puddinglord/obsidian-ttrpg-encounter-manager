<!-- Built from content.mjs by build.mjs. Edit that, not this. -->

# Ember Vault style guide

How Ember Vault looks, and why. Every game shares the same parts; each game dresses them like its own book. Find the thing you’re changing, copy what’s there, and make it yours where the guide says you can.

This is the text of the [style guide](../style-guide.html). Look at the page too: most of it is pictures. Without a browser, `node prototypes/style-guide/check.mjs --shots=<folder> <section>` saves a section as images you can open.

## Rules

### Same parts, different book

A quest card has the same pieces in the same order in every game. The colour, paper, type and ornament change.

- Do: Restyle the shared card with the game’s tokens.
- Don’t: Build a second card for one game.

### Centre pills on their capitals

Icon and label share one centre line, within 1px, measured on the letters. Build pills with `pill()` and the tests measure them for you.

- Do: Icon and capitals line up.
- Don’t: The label rides high because the text box was centred, not the letters.

### Put attributes in tiles

For a handful of values, like Armor, Speed and Initiative, give each one a small tile with its label and number together. Let the tiles wrap when space runs out. This is the first choice.

- Do: Each number sits with its name.
- Don’t: Three values spread out as a list.

### Use rows for a long list

When there are too many for tiles, like 5e’s skills, use rows: name on the left, number on the right. Keep them inside something narrow, like a card, a column or a dialog.

- Do: A skill list in its own column.
- Don’t: The same rows across a full page.

### No coloured left edges

Show that something is active with a full tint, a full outline, an icon or a word.

- Do: The whole row is tinted.
- Don’t: A stripe down one side.

### Equal actions get equal space

Damage and Heal are a pair, so they’re the same width at every size, and they look the same too.

- Do: Half each.
- Don’t: One button is whatever was left over.

### Different widths mean primary and secondary

If two buttons side by side have different widths, the wider one is the primary button and the narrower one is the secondary. Style them that way too, so the size and the colour agree.

- Do: Apply is wider and filled in. Cancel is smaller and quiet.
- Don’t: Two widths, but nothing says which one matters.

### Pips move one at a time

Tap a filled pip to take one away, an empty one to add one. Never jump to the pip that was tapped. `renderPipRow` does this.

- Do: Tap any empty one and one more fills.
- Don’t: Tap the sixth and all six fill.

### Don’t explain the label

No help text that repeats the label, no formulas, no basic rules. A formula can go in a tooltip.

- Do: The label and the number.
- Don’t: A sentence saying what the label already said.

### Tags are dark with white text

At least 4.5:1 contrast, in light and dark.

- Do: Readable across a table.
- Don’t: Pale on pale.

### Colour has a job

Pick up to three colours for a game, on top of its paper and ink, and give each one a job. Which colours is up to you and the book. If you need a fourth, ask the maintainer before you build with it.

- Do: Each colour means one thing everywhere it’s used.
- Don’t: So many colours that none of them mean anything.

### Follow the table

Any creature can act at any time. Offer the usual next step, never block another one, and let people step back.

- Do: Tap whoever speaks up. Back if it was a mistake.
- Don’t: A dialog about whose turn it is.

The full list, with the reasons, is in the [design study’s README](../design-study/README.md#the-rules).

## Encounter panel

Section `encounter`. Whoever is acting is on the big card. Everyone else waits below it. One button at the bottom says what happens next.

The same in every game:

- The big card, then who’s still to act, then who has acted
- HP on every row; tap it for the keypad
- Damage and Heal as an equal pair
- Back beside the main button, to step back a turn
- Conditions as pills, with what’s left of their time

Up to the game:

- How turns work: Nimble has two sides, 5e has initiative order
- What sits next to a name: Nimble’s action cards, 5e’s AC shield
- The game’s own tracks: Wounds, death saves, legendary actions

Build it with:

- [src/core/tracker/view.ts](../../src/core/tracker/view.ts): the tracker both games extend
- [src/core/tracker/hp-pad.ts](../../src/core/tracker/hp-pad.ts): the HP keypad
- [src/core/tracker/condition-chip.ts](../../src/core/tracker/condition-chip.ts): conditions
- [src/core/tracker/effect-prompts.ts](../../src/core/tracker/effect-prompts.ts): start and end of turn prompts
- [src/core/tracker/sortable.ts](../../src/core/tracker/sortable.ts): dragging rows

Styles: [20-core-tracker.css](../../src/styles/20-core-tracker.css), [22-nimble-tracker.css](../../src/styles/22-nimble-tracker.css), [81-dnd5e-tracker.css](../../src/styles/81-dnd5e-tracker.css)

Check:

- In a 260px sidebar no name is cut short while there’s room for it
- A fight of twelve still reads at a glance
- `npm run build && node e2e/visual.mjs tracker` (needs Obsidian installed)

## Inline references and cards

Section `inline`. Type a name in a note and it becomes a pill. Hover it, or tap it on a phone, and its card opens over the page.

The same in every game:

- A split pill: an icon or level, then the name
- One floating card, whatever it’s showing
- The NPC card’s order: portrait, name, role, facts, notes, secret
- Players never see a monster’s numbers or a GM’s secret

Up to the game:

- The pill’s colours
- The numbers a game adds under an NPC’s facts
- The card’s frame: Nimble’s charcoal, 5e’s gold corners

Build it with:

- [src/core/inline-refs.ts](../../src/core/inline-refs.ts): `refPill()` and the reference providers
- [src/core/hover-preview.ts](../../src/core/hover-preview.ts): the floating card
- [src/core/npc-card.ts](../../src/core/npc-card.ts): the NPC card
- [src/core/note-quick-look.ts](../../src/core/note-quick-look.ts): opening a note over the page
- [src/core/pill.ts](../../src/core/pill.ts): `pill()`, for every other pill

Styles: [32-core-references.css](../../src/styles/32-core-references.css), [46-core-npc-cards.css](../../src/styles/46-core-npc-cards.css), [70-core-pills.css](../../src/styles/70-core-pills.css)

Check:

- The pill doesn’t change the line’s height in a paragraph
- It looks the same in Reading view and Live Preview
- `npm run build && node e2e/visual.mjs references` (needs Obsidian installed)

## Stat blocks

Section `statblock`. A stat block should look like the page it came from, so a GM can find a number without looking for it.

The same in every game:

- The book’s own order
- Dice you can click and rules words you can open
- The same row of buttons underneath, like Add and Copy to vault

Up to the game:

- Nearly everything else. This is where a game looks most like itself
- 5e draws two layouts, one for 2014 and one for 2024

Build it with:

- [src/core/action-bar.ts](../../src/core/action-bar.ts): the buttons underneath
- [src/core/dice-click.ts](../../src/core/dice-click.ts): clickable dice
- [src/core/rule-term-ui.ts](../../src/core/rule-term-ui.ts): underlined rules words
- [src/core/block-error.ts](../../src/core/block-error.ts): a block that can’t be read

Styles: [14-nimble-statblock.css](../../src/styles/14-nimble-statblock.css), [80-dnd5e-statblock.css](../../src/styles/80-dnd5e-statblock.css)

Check:

- Hold it next to the book
- It fits a 320px hover card without scrolling sideways
- `npm run build && node e2e/visual.mjs statblock` (needs Obsidian installed)

## Character sheets

Section `sheet`. The official sheet, made tappable. The numbers a player needs in a fight are at the top.

The same in every game:

- A header with the portrait and name
- HP as a bar that opens the shared keypad
- Tabs for everything that isn’t needed mid-fight
- The sheet writes to the note’s properties and nowhere else

Up to the game:

- The shapes, taken from the game’s printed sheet
- A class’s own things: Nimble’s Fury dice, 5e’s spell slots. Dice a hero holds can be typed in from the table
- The scrollwork around a class’s name

Build it with:

- [src/core/sheet-frame.ts](../../src/core/sheet-frame.ts): `NoteSheet` and `sheetBlock`
- [src/core/vitals/hp-meter.ts](../../src/core/vitals/hp-meter.ts): hit points
- [src/core/pip-row.ts](../../src/core/pip-row.ts): pips
- [src/core/face-picker.ts](../../src/core/face-picker.ts): typing in a die
- [src/core/sheet-conditions.ts](../../src/core/sheet-conditions.ts): conditions

Styles: [60-nimble-sheet.css](../../src/styles/60-nimble-sheet.css), [83-dnd5e-sheet.css](../../src/styles/83-dnd5e-sheet.css)

Check:

- Everything can be reached with a thumb at 390px
- Boxes in a row share their top and bottom edges
- `npm run build && node e2e/visual.mjs sheet` (needs Obsidian installed)

## Campaign notes

Section `campaign`. Quests, places, sessions and the Campaign panel. The card sits at the top of the note, and the note stays the reader’s own.

The same in every game:

- The card’s order: what it is, its name, its facts, what’s in it, the secret
- Links to other notes where you’d expect to click
- Finished things sink and go quiet

Up to the game:

- The headings: Nimble’s khaki ribbon, 5e’s oxblood rule
- What a book adds: the monsters in a Nimble place, 5e’s read-aloud box
- The words, if the game has its own

Build it with:

- [src/core/campaign-cards.ts](../../src/core/campaign-cards.ts): the cards
- [src/core/campaign-ui.ts](../../src/core/campaign-ui.ts): the panel and the party
- [src/core/note-kinds.ts](../../src/core/note-kinds.ts): what a game adds to a kind of note

Styles: [38-core-campaigns.css](../../src/styles/38-core-campaigns.css)

Check:

- A note with half its properties missing still looks finished
- `npm run build && node e2e/visual.mjs campaign-panel,quest,location,session` (needs Obsidian installed)

## Compendium

Section `compendium`. A search box, a list, and the page you picked. It’s also the picker: anything that asks for a monster or a spell opens this.

The same in every game:

- Tabs, typed filters shown as chips, the list, the page
- The same keys everywhere
- One column in a sidebar or on a phone, with Back above the page

Up to the game:

- The badge on each row: Nimble’s level, 5e’s CR
- The filters
- How a page is set

Build it with:

- [src/core/compendium/browser.ts](../../src/core/compendium/browser.ts): the whole thing
- [src/core/compendium/query.ts](../../src/core/compendium/query.ts): searching and filters
- [src/core/compendium/modal.ts](../../src/core/compendium/modal.ts): the picker

Styles: [74-core-compendium.css](../../src/styles/74-core-compendium.css), [64-nimble-compendium-card.css](../../src/styles/64-nimble-compendium-card.css), [82-dnd5e-encounter-block-compendium.css](../../src/styles/82-dnd5e-encounter-block-compendium.css)

Check:

- At 340px, facts that don’t fit drop out whole instead of being cut
- `npm run build && node e2e/visual.mjs compendium` (needs Obsidian installed)

## Builders and dialogs

Section `builders`. Steps along the top, fields on the left, and the thing you’re making on the right, updating as you type.

The same in every game:

- The live preview is the real card, not a mock-up of it
- Each label with its field
- Cancel and one main button in the footer
- Sensible numbers already filled in

Up to the game:

- The steps and fields
- The paper and the title’s type

Build it with:

- [src/core/builder/frame.ts](../../src/core/builder/frame.ts): the builder
- [src/core/builder/schema.ts](../../src/core/builder/schema.ts): a builder from a list of fields
- [src/core/dialog.ts](../../src/core/dialog.ts): `gameDialog`, `dialogLabel` and `dialogFoot`
- [src/core/encounter-builder/builder.ts](../../src/core/encounter-builder/builder.ts): the encounter builder

Styles: [76-core-builder.css](../../src/styles/76-core-builder.css), [68-core-dialogs.css](../../src/styles/68-core-dialogs.css)

Check:

- You can finish without filling in anything you don’t care about
- The keyboard doesn’t cover the field you’re typing in on a phone
- `npm run build && node e2e/visual.mjs builder` (needs Obsidian installed)

## Music player

Section `music`. Music, ambience and effects, each on its own channel. It belongs to every game, so a game only gives it paper, type and colour.

The same in every game:

- All of the layout
- What’s playing at the top, then the mixer, then the library
- Stop all, whenever anything is playing
- A playing row is tinted and its bars move

Up to the game:

- The colour, paper and type, and nothing else

Build it with:

- [src/core/music/view.ts](../../src/core/music/view.ts): the panel
- [src/core/music/card.ts](../../src/core/music/card.ts): the card in a note
- [src/core/music/mini.ts](../../src/core/music/mini.ts): the mini player
- [src/core/music/ui.ts](../../src/core/music/ui.ts): its buttons, rows and sliders

Styles: [96-core-music.css](../../src/styles/96-core-music.css)

Check:

- You can tell what’s playing from the mini player alone
- Sliders work with a thumb
- `npm run build && node e2e/visual.mjs music` (needs Obsidian installed)

## Theming a new game

A new game should be recognisable from across the room, and still work the way the last one did. These three cards are the same component. Starfall is made up: it has a set of tokens and no styles of its own.

Choose:

- **Paper.** What the page is made of. Take it from the book: parchment, white stock, newsprint. Then make its dark version. (`--g-bg`, `--g-surface`, `--g-line`)
- **One accent.** For the main button and what’s chosen. You can have two more colours, each with its own job. A fourth needs the maintainer’s OK. (`--g-accent`, `--g-on-accent`, `--g-accent-text`)
- **Type.** A face for names that feels like the book’s, a plain one for everything else, and numbers that line up. Only fonts we’re allowed to ship, bundled by `scripts/fonts/build-fonts.mjs`. (`--g-font-display`, `--g-font-ui`, `--g-font-num`)
- **One ornament.** A corner, a rule, a ribbon. Use it on the thing that matters most and leave it off the rest. (drawn in SVG, in the game’s own styles)
- **Shapes.** How round corners are, and the odd shape from the printed sheet, like 5e’s AC shield. (`--g-r-sm`, `--g-r-md`, `--g-r-lg`)

Leave alone:

- Where things are, and what order they’re in
- What a tap does
- The icon set (Phosphor Bold; Obsidian’s own menus keep Lucide)
- The 4px spacing scale
- Contrast: 4.5:1 for text, 3:1 for shapes

Before you open the PR:

- Cover the title. Can someone who plays this game still name it?
- Put it beside Nimble and 5e. Could you mistake it for either?
- Turn the colour off. Does everything still make sense?
- Can someone who knows the Nimble tracker run a fight in this one without help?
- Is it as good in dark as in light?
- Is all the art, text and type ours to ship?

Where it goes:

1. [prototypes/design-study/src/](../../prototypes/design-study/src/): Draw the tracker, the sheet and a stat block here first. Set the game’s `--g-*` tokens on `.g-<game>`, light and dark.
2. [scripts/design-tokens.mjs](../../scripts/design-tokens.mjs): Add the game to `GAMES` and run it. It copies the tokens into the plugin as `--ev-*`, so don’t type them twice.
3. [src/systems/AGENTS.md](../../src/systems/AGENTS.md): Follow the checklist for adding a game. `applyLook(el, id)` puts the look on anything you draw.
4. [prototypes/style-guide/src/guide.js](../../prototypes/style-guide/src/guide.js): Add the game to `SG_GAMES` and give it its own drawings in `DRAW_SURFACE`, so it shows up here. `LEAVE_OUT` in `build.mjs` may be skipping its files.
