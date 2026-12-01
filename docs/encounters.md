# Encounters

![An encounter block with its difficulty rated for the party](images/encounter-block.png)

## Encounter blocks

````markdown
```nimble-encounter
name: Goblin Blind
party: true
monsters:
- 2 Goblin
- 3 Goblin Minion
notes: If spotted, one goblin runs to warn the den.
```
````

Monsters can be bestiary names, your own stat blocks, or the campaign's [NPCs with stats](npcs.md#an-npcs-numbers): `- [[Tobren Kask]]` shows him under his own name and level, counts him like a monster, and **Run** brings him in with his own HP.

The block shows its difficulty using the GM Guide budget:

- The budget is the party's total hero levels.
- 50% of the budget is Easy, 75% Medium, 100% Hard, 125% Deadly and 150% Very Deadly.
- Each minion counts as half the party's level.
- A legendary monster counts as its level × the number of heroes.

You also get warnings, for example armor before level 3, or more than 3 monsters per hero. **Scaling and balancing:**
- Click a monster's count (`2×`) to change how many, make them **tougher or weaker** (one level each way), or remove them. The note updates when the editor closes.

  ![The count editor on an encounter block's monster: how many, and Weaker, As written or Tougher](images/feature-tougher.png)

- A shift is written into the block, e.g. `- 2 Cultist +1`. It counts toward difficulty and carries into the tracker.
- A shift moves the monster's HP and attack dice to the new level's numbers in the GM Guide's monster tables (the legendary table for solos), so a fragile hard-hitter stays one. Armor the book holds back at low levels drops a step. The stat block shows a Tougher or Weaker line so you can see what changed at the table.
- Click the rating (e.g. **Very Deadly**, a dark tag with a coloured dot) for **Balance**, and slide to a target: Easy, Medium, Hard or Deadly. You get the two or three smallest edits that reach it, for example "Remove all 3 Goblin Minions → Hard 106%". One click applies it. Legendary monsters are kept, and minions from the same family can be suggested.
- The "4 heroes, level 2" line opens the party: the Campaign panel's Party section in a campaign you run, or the party editor outside a campaign.

**Run** loads the encounter into the tracker, **Add to current** adds its monsters to the encounter already running, and **Edit** opens the builder and saves back into the block. After a fight saved to a note, **Resume round N** picks it back up.

The block wears your campaign's look. In a [5e campaign](5e.md#encounters) it rates the fight by your edition's rules instead.

## The encounter builder

`/builder` in a note, **Build an encounter…** in the command palette, **New encounter…** in the Campaign panel's **+** menu or **Edit** on a block opens the builder. It works in every game: the steps are the same, and the monsters, difficulty and look are your campaign's.

![The encounter builder's Monsters step: the compendium's search and rows on the left, the difficulty and the fight on the right](images/guide-encounter-builder.png)

The difficulty and the fight stay beside you on every step. The bar is split into your game's difficulties and fills as you add monsters; the outlined stretch is the one you're aiming for. On a phone, the swords button in the footer opens it.

### Plan

Name the fight and pick what to **Aim for**. Each difficulty shows what your party has to spend on it: monster levels in Nimble, XP in 5e. **Add the party when run** puts your heroes in the tracker with the monsters.

![The Plan step: the fight's name, Easy to Deadly with the levels each has to spend, and the party](images/guide-encounter-builder-plan.png)

### Monsters

The compendium, with its typed filters and sorts (`type:goblin level:1-3`, `type:undead cr:1-4`). Click a row or press Enter to add one, Shift for two, or type `3 goblin` for three. In a campaign with NPCs who have stats, switch to **NPCs** to add them.

Each row says what adding it would do to your encounter: **Makes it Hard**, or **Stays Medium**. That's the whole encounter's difficulty for your party with the monster in it, not the monster's own, and it follows as you add. Type `3 goblin` and the rows say what three would do. Hover one for the numbers.

**Peek at a stat block:** the eye on any monster (in the list, in the fight, on an NPC) opens its stat block beside you, with **Add** or its count over it, so you can read it and add it without losing your place. Click a row in the fight to do the same. With a stat block open, ↑ and ↓ walk through the list's; Alt+Enter opens the selected row's. **The fight** or Escape goes back.

![The Quicksilver Construct's stat block open beside the monster list, with Add over it](images/guide-encounter-builder-peek.png)

### Tune

Change how many of each, and see the chosen monster's stat block beside you. In Nimble, make a monster **Weaker** or **Tougher** by a level. **Bring it to** suggests the smallest edits that reach a difficulty; one click makes them. Things worth a look (a monster far above the party, too many for it) are listed under that.

![The Tune step: two monsters with Weaker, As written and Tougher, edits that make the fight Hard, and the chosen monster's stat block](images/guide-encounter-builder-tune.png)

### Notes

A full page to write on, with the block as it will look beside it. **Setup**, **Terrain**, **Tactics**, **Goal** and **Treasure** each start a labelled line (5e adds **Read aloud**). Lines starting with `-` are bullets, and `**bold**` and `[[links]]` work, in the builder's preview and in the note.

![The Notes step: labelled lines for Terrain, Tactics and Goal, and the encounter block with them beside it](images/guide-encounter-builder-notes.png)

### Review

Pick where it goes:

- **This note:** where your cursor is (or where you typed `/builder`). In a note you're reading, at its end.
- **A new note**, in your campaign's Encounters folder.
- **Run it now:** straight to the tracker.
- **Clipboard**.

**Create now** (or **Insert now**, **Run now**) finishes from any step. Editing a block, it's **Save now**.

## Several at once

![Add several on a Quicksilver Hound: 3 of them, Tougher, Lvl 2 and 24 HP each, 72 HP in all, and the difficulty with them in the fight](images/guide-add-several.png)

**Add several…**, in the menu beside a monster's **Add** button (on its compendium page or hover card), asks how many to add and how tough: **Weaker**, **As written** or **Tougher**, one level each way. What you'd get shows beside **Strength** ("Lvl 2 · 24 HP each"), with the total under it, then how hard the fight is now and how hard it gets with them in it. The button says what it'll do: **Add 3 tougher**.

## Quick fights without a block

- `/add 3 goblin` adds three goblins to the tracker without writing anything to the note.
- In the tracker, click **Add monster** and type `3 goblin`. ⌘/Ctrl+Enter adds them and keeps the dialog open.
- **Add** on a monster's hover card or compendium page, **Add to encounter** under a stat block in a note, or the **+** on a `nimble:` reference. Shift-click **Add** for two.

![Add monster with a fight under way: three Quicksilver Hounds in it, the difficulty for the party now, and with the selected monster](images/guide-add-monster.png)

You see the difficulty as you go, against the same party as an encounter block. **Add monster** shows, along the top, how hard the fight is now and how hard it gets with the selected monster. Each monster in the list has its own rating too, like **Easy**: how hard that many of it are for your party with nothing else in the fight. Monsters in [Omnisearch](omnisearch.md) show the same for one. `/add 3 goblin` and [Omnisearch](omnisearch.md)'s `3 goblin` show what it'd be with them, and the notice after any of these says where the fight stands. Only monsters still up count. A Nimble monster with no level can't be counted, and the dialog says so. It works the same in a [5e campaign](5e.md#encounters), by your edition's rules. Hover a rating for the numbers behind it: `4 of 8 monster levels` in Nimble, the XP and your party's thresholds in 5e.
