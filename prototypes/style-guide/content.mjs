// The style guide's words. The page (../style-guide.html) and the text version (GUIDE.md) are both built from
// this file, so edit here, then run: node prototypes/style-guide/build.mjs
//
// Each surface and rule is drawn by the function with the same id in src/guide.js.
// `code` in backticks is marked up as code; nothing else is.

export const INTRO = 'How Ember Vault looks, and why. Every game shares the same parts; each game dresses them like its own book. Find the thing you’re changing, copy what’s there, and make it yours where the guide says you can.';

export const RULES = [
	{ id: 'anatomy', title: 'Same parts, different book', text: 'A quest card has the same pieces in the same order in every game. The colour, paper, type and ornament change.', good: 'Restyle the shared card with the game’s tokens.', bad: 'Build a second card for one game.' },
	{ id: 'centre', title: 'Centre pills on their capitals', text: 'Icon and label share one centre line, within 1px, measured on the letters. Build pills with `pill()` and the tests measure them for you.', good: 'Icon and capitals line up.', bad: 'The label rides high because the text box was centred, not the letters.' },
	{ id: 'values', title: 'Put attributes in tiles', text: 'For a handful of values, like Armor, Speed and Initiative, give each one a small tile with its label and number together. Let the tiles wrap when space runs out. This is the first choice.', good: 'Each number sits with its name.', bad: 'Three values spread out as a list.' },
	{ id: 'rows', title: 'Use rows for a long list', text: 'When there are too many for tiles, like 5e’s skills, use rows: name on the left, number on the right. Keep them inside something narrow, like a card, a column or a dialog.', good: 'A skill list in its own column.', bad: 'The same rows across a full page.' },
	{ id: 'stripes', title: 'No coloured left edges', text: 'Show that something is active with a full tint, a full outline, an icon or a word.', good: 'The whole row is tinted.', bad: 'A stripe down one side.' },
	{ id: 'pairs', title: 'Equal actions get equal space', text: 'Damage and Heal are a pair, so they’re the same width at every size, and they look the same too.', good: 'Half each.', bad: 'One button is whatever was left over.' },
	{ id: 'primary', title: 'Different widths mean primary and secondary', text: 'If two buttons side by side have different widths, the wider one is the primary button and the narrower one is the secondary. Style them that way too, so the size and the colour agree.', good: 'Apply is wider and filled in. Cancel is smaller and quiet.', bad: 'Two widths, but nothing says which one matters.' },
	{ id: 'pips', title: 'Pips move one at a time', text: 'Tap a filled pip to take one away, an empty one to add one. Never jump to the pip that was tapped. `renderPipRow` does this.', good: 'Tap any empty one and one more fills.', bad: 'Tap the sixth and all six fill.' },
	{ id: 'words', title: 'Don’t explain the label', text: 'No help text that repeats the label, no formulas, no basic rules. A formula can go in a tooltip.', good: 'The label and the number.', bad: 'A sentence saying what the label already said.' },
	{ id: 'tags', title: 'Tags are dark with white text', text: 'At least 4.5:1 contrast, in light and dark.', good: 'Readable across a table.', bad: 'Pale on pale.' },
	{ id: 'colour', title: 'Colour has a job', text: 'Pick up to three colours for a game, on top of its paper and ink, and give each one a job. Which colours is up to you and the book. If you need a fourth, ask the maintainer before you build with it.', good: 'Each colour means one thing everywhere it’s used.', bad: 'So many colours that none of them mean anything.' },
	{ id: 'table', title: 'Follow the table', text: 'Any creature can act at any time. Offer the usual next step, never block another one, and let people step back.', good: 'Tap whoever speaks up. Back if it was a mistake.', bad: 'A dialog about whose turn it is.' },
];

export const SURFACES = [
	{
		id: 'encounter', title: 'Encounter panel',
		lede: 'Whoever is acting is on the big card. Everyone else waits below it. One button at the bottom says what happens next.',
		same: ['The big card, then who’s still to act, then who has acted', 'HP on every row; tap it for the keypad', 'Damage and Heal as an equal pair', 'Back beside the main button, to step back a turn', 'Conditions as pills, with what’s left of their time'],
		differs: ['How turns work: Nimble has two sides, 5e has initiative order', 'What sits next to a name: Nimble’s action cards, 5e’s AC shield', 'The game’s own tracks: Wounds, death saves, legendary actions'],
		reuse: [['src/core/tracker/view.ts', 'the tracker both games extend'], ['src/core/tracker/hp-pad.ts', 'the HP keypad'], ['src/core/tracker/condition-chip.ts', 'conditions'], ['src/core/tracker/effect-prompts.ts', 'start and end of turn prompts'], ['src/core/tracker/sortable.ts', 'dragging rows']],
		look: ['src/styles/20-core-tracker.css', 'src/styles/22-nimble-tracker.css', 'src/styles/81-dnd5e-tracker.css'],
		visual: 'tracker', study: 'tracker',
		checks: ['In a 260px sidebar no name is cut short while there’s room for it', 'A fight of twelve still reads at a glance'],
	},
	{
		id: 'inline', title: 'Inline references and cards',
		lede: 'Type a name in a note and it becomes a pill. Hover it, or tap it on a phone, and its card opens over the page.',
		same: ['A split pill: an icon or level, then the name', 'One floating card, whatever it’s showing', 'The NPC card’s order: portrait, name, role, facts, notes, secret', 'Players never see a monster’s numbers or a GM’s secret'],
		differs: ['The pill’s colours', 'The numbers a game adds under an NPC’s facts', 'The card’s frame: Nimble’s charcoal, 5e’s gold corners'],
		reuse: [['src/core/inline-refs.ts', '`refPill()` and the reference providers'], ['src/core/hover-preview.ts', 'the floating card'], ['src/core/npc-card.ts', 'the NPC card'], ['src/core/note-quick-look.ts', 'opening a note over the page'], ['src/core/pill.ts', '`pill()`, for every other pill']],
		look: ['src/styles/32-core-references.css', 'src/styles/46-core-npc-cards.css', 'src/styles/70-core-pills.css'],
		visual: 'references', study: 'npc',
		checks: ['The pill doesn’t change the line’s height in a paragraph', 'It looks the same in Reading view and Live Preview'],
	},
	{
		id: 'statblock', title: 'Stat blocks',
		lede: 'A stat block should look like the page it came from, so a GM can find a number without looking for it.',
		same: ['The book’s own order', 'Dice you can click and rules words you can open', 'The same row of buttons underneath, like Add and Copy to vault'],
		differs: ['Nearly everything else. This is where a game looks most like itself', '5e draws two layouts, one for 2014 and one for 2024'],
		reuse: [['src/core/action-bar.ts', 'the buttons underneath'], ['src/core/dice-click.ts', 'clickable dice'], ['src/core/rule-term-ui.ts', 'underlined rules words'], ['src/core/block-error.ts', 'a block that can’t be read']],
		look: ['src/styles/14-nimble-statblock.css', 'src/styles/80-dnd5e-statblock.css'],
		visual: 'statblock', study: 'block',
		checks: ['Hold it next to the book', 'It fits a 320px hover card without scrolling sideways'],
	},
	{
		id: 'sheet', title: 'Character sheets',
		lede: 'The official sheet, made tappable. The numbers a player needs in a fight are at the top.',
		same: ['A header with the portrait and name', 'HP as a bar that opens the shared keypad', 'Tabs for everything that isn’t needed mid-fight', 'The sheet writes to the note’s properties and nowhere else'],
		differs: ['The shapes, taken from the game’s printed sheet', 'A class’s own things: Nimble’s Fury dice, 5e’s spell slots. Dice a hero holds can be typed in from the table', 'The scrollwork around a class’s name'],
		reuse: [['src/core/sheet-frame.ts', '`NoteSheet` and `sheetBlock`'], ['src/core/vitals/hp-meter.ts', 'hit points'], ['src/core/pip-row.ts', 'pips'], ['src/core/face-picker.ts', 'typing in a die'], ['src/core/sheet-conditions.ts', 'conditions']],
		look: ['src/styles/60-nimble-sheet.css', 'src/styles/83-dnd5e-sheet.css'],
		visual: 'sheet', study: 'sheet',
		checks: ['Everything can be reached with a thumb at 390px', 'Boxes in a row share their top and bottom edges'],
	},
	{
		id: 'campaign', title: 'Campaign notes',
		lede: 'Quests, places, sessions and the Campaign panel. The card sits at the top of the note, and the note stays the reader’s own.',
		same: ['The card’s order: what it is, its name, its facts, what’s in it, the secret', 'Links to other notes where you’d expect to click', 'Finished things sink and go quiet'],
		differs: ['The headings: Nimble’s khaki ribbon, 5e’s oxblood rule', 'What a book adds: the monsters in a Nimble place, 5e’s read-aloud box', 'The words, if the game has its own'],
		reuse: [['src/core/campaign-cards.ts', 'the cards'], ['src/core/campaign-ui.ts', 'the panel and the party'], ['src/core/note-kinds.ts', 'what a game adds to a kind of note']],
		look: ['src/styles/38-core-campaigns.css'],
		visual: 'campaign-panel,quest,location,session', study: 'campaign',
		checks: ['A note with half its properties missing still looks finished'],
	},
	{
		id: 'compendium', title: 'Compendium',
		lede: 'A search box, a list, and the page you picked. It’s also the picker: anything that asks for a monster or a spell opens this.',
		same: ['Tabs, typed filters shown as chips, the list, the page', 'The same keys everywhere', 'One column in a sidebar or on a phone, with Back above the page'],
		differs: ['The badge on each row: Nimble’s level, 5e’s CR', 'The filters', 'How a page is set'],
		reuse: [['src/core/compendium/browser.ts', 'the whole thing'], ['src/core/compendium/query.ts', 'searching and filters'], ['src/core/compendium/modal.ts', 'the picker']],
		look: ['src/styles/74-core-compendium.css', 'src/styles/64-nimble-compendium-card.css', 'src/styles/82-dnd5e-encounter-block-compendium.css'],
		visual: 'compendium', study: 'compendium',
		checks: ['At 340px, facts that don’t fit drop out whole instead of being cut'],
	},
	{
		id: 'builders', title: 'Builders and dialogs',
		lede: 'Steps along the top, fields on the left, and the thing you’re making on the right, updating as you type.',
		same: ['The live preview is the real card, not a mock-up of it', 'Each label with its field', 'Cancel and one main button in the footer', 'Sensible numbers already filled in'],
		differs: ['The steps and fields', 'The paper and the title’s type'],
		reuse: [['src/core/builder/frame.ts', 'the builder'], ['src/core/builder/schema.ts', 'a builder from a list of fields'], ['src/core/dialog.ts', '`gameDialog`, `dialogLabel` and `dialogFoot`'], ['src/core/encounter-builder/builder.ts', 'the encounter builder']],
		look: ['src/styles/76-core-builder.css', 'src/styles/68-core-dialogs.css'],
		visual: 'builder', study: 'tools',
		checks: ['You can finish without filling in anything you don’t care about', 'The keyboard doesn’t cover the field you’re typing in on a phone'],
	},
	{
		id: 'music', title: 'Music player',
		lede: 'Music, ambience and effects, each on its own channel. It belongs to every game, so a game only gives it paper, type and colour.',
		same: ['All of the layout', 'What’s playing at the top, then the mixer, then the library', 'Stop all, whenever anything is playing', 'A playing row is tinted and its bars move'],
		differs: ['The colour, paper and type, and nothing else'],
		reuse: [['src/core/music/view.ts', 'the panel'], ['src/core/music/card.ts', 'the card in a note'], ['src/core/music/mini.ts', 'the mini player'], ['src/core/music/ui.ts', 'its buttons, rows and sliders']],
		look: ['src/styles/96-core-music.css'],
		visual: 'music', study: null,
		checks: ['You can tell what’s playing from the mini player alone', 'Sliders work with a thumb'],
	},
];

export const THEMING = {
	id: 'theming', title: 'Theming a new game',
	lede: 'A new game should be recognisable from across the room, and still work the way the last one did. These three cards are the same component. Starfall is made up: it has a set of tokens and no styles of its own.',
	choose: [
		['Paper', 'What the page is made of. Take it from the book: parchment, white stock, newsprint. Then make its dark version.', '`--g-bg`, `--g-surface`, `--g-line`'],
		['One accent', 'For the main button and what’s chosen. You can have two more colours, each with its own job. A fourth needs the maintainer’s OK.', '`--g-accent`, `--g-on-accent`, `--g-accent-text`'],
		['Type', 'A face for names that feels like the book’s, a plain one for everything else, and numbers that line up. Only fonts we’re allowed to ship, bundled by `scripts/fonts/build-fonts.mjs`.', '`--g-font-display`, `--g-font-ui`, `--g-font-num`'],
		['One ornament', 'A corner, a rule, a ribbon. Use it on the thing that matters most and leave it off the rest.', 'drawn in SVG, in the game’s own styles'],
		['Shapes', 'How round corners are, and the odd shape from the printed sheet, like 5e’s AC shield.', '`--g-r-sm`, `--g-r-md`, `--g-r-lg`'],
	],
	never: ['Where things are, and what order they’re in', 'What a tap does', 'The icon set (Phosphor Bold; Obsidian’s own menus keep Lucide)', 'The 4px spacing scale', 'Contrast: 4.5:1 for text, 3:1 for shapes'],
	checklist: [
		'Cover the title. Can someone who plays this game still name it?',
		'Put it beside Nimble and 5e. Could you mistake it for either?',
		'Turn the colour off. Does everything still make sense?',
		'Can someone who knows the Nimble tracker run a fight in this one without help?',
		'Is it as good in dark as in light?',
		'Is all the art, text and type ours to ship?',
	],
	steps: [
		['prototypes/design-study/src/', 'Draw the tracker, the sheet and a stat block here first. Set the game’s `--g-*` tokens on `.g-<game>`, light and dark.'],
		['scripts/design-tokens.mjs', 'Add the game to `GAMES` and run it. It copies the tokens into the plugin as `--ev-*`, so don’t type them twice.'],
		['src/systems/AGENTS.md', 'Follow the checklist for adding a game. `applyLook(el, id)` puts the look on anything you draw.'],
		['prototypes/style-guide/src/guide.js', 'Add the game to `SG_GAMES` and give it its own drawings in `DRAW_SURFACE`, so it shows up here. `LEAVE_OUT` in `build.mjs` may be skipping its files.'],
	],
};
