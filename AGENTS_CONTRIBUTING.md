# Contributing with a coding agent

For agents working on a change to Ember Vault, and the people running them. [AGENTS.md](AGENTS.md) explains the code. This page is what to do, in order. [CONTRIBUTING.md](CONTRIBUTING.md) is the version for people.

## 1. Before you write anything

Stop and tell your person to [open an issue](https://github.com/Puddinglord/obsidian-ttrpg-encounter-manager/issues/new/choose) first if the change:

- adds a game system
- redesigns something every game uses
- changes a saved format: a fence name, a reference prefix, a note property, a field in `data.json`

(The maintainer can skip this.) Everything else can go straight to a pull request. Keep it to one change. Leave unrelated code alone, even if you'd write it differently.

Read the `AGENTS.md` in the folder you're changing: [core](src/core/AGENTS.md), [systems](src/systems/AGENTS.md), [Nimble](src/systems/nimble/AGENTS.md), [5e](src/systems/dnd5e/AGENTS.md).

## 2. If anyone will see the change, open the style guide

Read the rules and your surface's section in [GUIDE.md](prototypes/style-guide/GUIDE.md). Then look at the pictures, because the words alone won't get you there:

```bash
node prototypes/style-guide/check.mjs --shots=/tmp/guide encounter
```

That saves the section as PNGs, phone and laptop, light and dark. It needs Chrome (`CHROME_BIN` if it's somewhere unusual). Without it, ask your person to open the [style guide](https://puddinglord.github.io/obsidian-ttrpg-encounter-manager/style-guide/) and send you a screenshot.

| You're changing | Section |
|---|---|
| The tracker, HP, conditions, turns | `encounter` |
| `nimble:` and `5e:` references, hover cards, NPC cards, pills | `inline` |
| Monster stat blocks | `statblock` |
| Character sheets, class panels | `sheet` |
| Quests, places, sessions, the Campaign panel | `campaign` |
| The compendium, anything that picks from it | `compendium` |
| Builders, wizards, dialogs | `builders` |
| Music, ambience, effects | `music` |
| A new game's look | `theming`, then all of the above |

Each section lists the shared code to build it with. Use it. If you're about to write a second version of something in `src/core/`, change the one that's there.

A game gets three colours at most, on top of its paper and ink. If the change needs a fourth, stop and have your person ask the maintainer.

If the design itself changes, change the [design study](prototypes/design-study/README.md) too, then run `node prototypes/style-guide/build.mjs`.

## 3. While you work

These break people's vaults, their trust or the licence, so there are no exceptions:

- **Never rename or remove a saved name.** Add a new one and keep reading the old one.
- **Never put note text into `innerHTML`.** Use `appendRichText()` or `createEl({ text })`.
- **Never add text or art from a book** unless [NOTICE.md](NOTICE.md) covers it. For 5e that means the SRD only.
- **Never import a game from `src/core/`, or one game from another.** Lint checks this. Go through the contract instead.
- **Never turn off a lint rule, delete a test or loosen one to get a pass.** If a check looks wrong, say so in the pull request.

Fixing one game? Check whether the other has the same bug. It often does.

Write what people read (labels, docs, the changelog) in plain, short sentences. Don't explain a label under the label.

## 4. Before the pull request

Always:

```bash
npm test
npm run lint
npm run build
```

If Obsidian is installed, run the tests for what you touched. They use a hidden copy of Obsidian and a throwaway vault, so nobody's notes are at risk:

```bash
node e2e/run.mjs "tracker"                              # tests with "tracker" in the name
node e2e/visual.mjs nimble tracker --themes=light       # screenshots, checked for clipping and alignment
```

Open the screenshots in `e2e/artifacts/visual/` and look at them beside the style guide.

If the change touches anything saved, also run `node e2e/upgrade.mjs`.

For something people will notice, add a line to `CHANGELOG.md` under `## [Unreleased]`. A new feature also needs its page in `docs/` updated and a tile in `site/index.html` (see [Shipping a feature](CLAUDE_CODE_GUIDE.md#shipping-a-feature)). Don't change the version number.

## 5. The pull request

Fill in the template. The maintainer needs to see:

- what changed for the person using it, in a sentence or two
- before and after pictures, if it's visible, in each game it affects
- which commands you ran and how they went, including anything that failed
- what you couldn't check, such as "no Obsidian here, so the app tests haven't run"

Don't say something was tested if it wasn't. Your person should have tried the change in Obsidian before it's sent, and only opens or pushes a pull request when they mean to.
