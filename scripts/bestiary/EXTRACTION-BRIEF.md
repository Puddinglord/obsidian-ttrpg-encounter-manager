# Nimble bestiary extraction brief (Monsters & More v0.2)

Goal: every monster stat block in your assigned PDF page range of **Monsters & More v0.2**, as JSON, transcribed exactly. The JSON ships inside an Obsidian plugin as its Nimble bestiary (the creator has given permission to include the text, with attribution), so faithful transcription matters more than anything. Don't invent, summarise or "improve" rules text.

For the next draft, start from these entries the way v0.2 started from v0.1's. v0.2 reorganised the book, rewrote many blocks and added about 100 monsters. For each block you find, start from its v0.1 entry when one exists (the baseline), check every field against the v0.2 page, fix what changed, and record what changed.

## Files (read only, except your output)
- The PDF (v0.2 has 129 PDF pages; each is a two-page spread, so it carries two printed page numbers, left even and right odd, in the footer corners). The maintainer uploads books through Paseo, so they land in `~/.paseo/uploads/upload_*/`.
- Its text, one file per PDF page (`pdftotext -f N -l N`), to grep and to copy wording from.
- The baseline: the previous version's entries, `raw/mm-v02-*.json` here (each `name`; match by name).
- Scratch files go under `/tmp`, never in the repo.

The v0.2 pass (2026-12-26) split PDF pages 3–96 into 8 ranges of about 65 blocks for parallel transcribers, then one pass for traps and one for the official supplements (`raw/supplements.json`, from the maintainer's iCloud `Games/TTRPGs/Nimble/Official Supplements/`). `merge.py` turns `v01Name` into stable ids and aliases; `mm-v0.2-changes.md` is the report it produced.

The layout is multi-column, so plain text interleaves columns and separates names from stats. Use both:
- text: `pdftotext -f N -l N -layout <pdf> -` (and the plain files above) to copy wording exactly
- image: `pdftoppm -f N -l N -r 150 -png <pdf> /tmp/<yourtag>/p` and view the PNG with the Read tool. For small print, crop a half or a quarter: `pdftoppm -f N -l N -r 200 -x X -y Y -W W -H H -png ...` (pixel coords at that resolution). **Read every page visually.** The image is the truth for structure (which ability belongs to which monster, bullets, bold names, icons); the text layer is the truth for spelling.

## v0.2 stat block conventions
- Header bar, e.g. `lvl 2, small, skirmisher`, `minion, small, skirmisher`, `lvl 4, large, bestial`, `lvl 1/2, small, cunning`, `lvl 2 trap`, `lvl 5 legendary, huge`. The last words are now a **tactic** (Bestial, Cruel, Cunning, Fanatic, Fixation:X, Pack, Protector:X, Skirmisher, Support, …; see p. 4–5 of the book, PDF page 3).
- Name line, then stat icons on the right: speed (a boot/wing etc. icon with a number; text layer `[mv]8`, `[fly]`, `[swim]`, `[climb]`, `[bur]`, `[leap]`), **Defense** (shield icon; text `[ar]10`), HP (heart; text `[hp]30`, `[hp]28/hero` per hero), saves `[sv]STR+ DEX-`.
- **Defense replaced armor.** v0.1 printed `[ar]M` / `[ar]H`; v0.2 prints a number (`[ar]10`, `[ar]20`, `[ar]5`, sometimes with `*` pointing to a footnote ability). Defense means "reduce all non-critical damage by this much", default 0.
- Defaults when omitted: Medium size, Defense 0, walking Speed 6, no special saves.
- Minion attacks end with `*` and the header says `*follows minion rules`.
- Abilities as bold `Name. text`; options often bulleted `• Name.`, joined with small red `OR:` / `THEN:` words.
- Legendary/solo blocks: `LEGENDARY: After each hero's turn, choose one:` (or similar), `BLOODIED:`, `LAST STAND:`.
- Italic flavour paragraph, then two difficulty tips with icons (text layer shows `f` = easier and `e` = harder; in v0.1 they were `d` / `c`).
- Family headings ("Goblins", "Kobolds") with family-wide abilities printed once. Sidebars like Loot tables, Quest Hooks, Traps (without a full stat block), encounter groups are **not** monsters; skip them. A trap or hazard written as a full stat block (level + HP) is included with `kind: "Hazard"`.

## Output
Write one JSON array to the path in your task: one object per stat block, in page order.

```jsonc
{
  "name": "Goblin Taskmaster",      // as printed in v0.2, in title case as printed (the book uses small caps)
  "v01Name": "Goblin Taskmaster",   // name of the v0.1 baseline entry you started from, or null if this monster is new
  "book": "M&M",
  "page": 14,                        // printed page number of the half the block sits on
  "pdfPage": 8,
  "group": "Goblins",                // family heading, or null
  "habitat": null,                   // environment heading if the book groups by one, else null
  "levelText": "2",                  // as printed: "1/2", "3x", "" for minions without level
  "level": 2,                        // number (1/2 → 0.5, 1/3 → 0.3333, 1/4 → 0.25); null if not numeric
  "size": "Small",                   // Tiny|Small|Medium|Large|Huge|Gargantuan (default Medium)
  "tactic": "Skirmisher",            // the tactic word(s) in the header, as printed but capitalised ("Fixation: Ranged"); null if none
  "kind": null,                      // other creature descriptor printed in the header, "Hazard" for traps, else null
  "role": "regular",                 // regular | minion | legendary | solo
  "defense": 10,                     // number as printed; null if unlisted
  "defenseNote": null,               // e.g. "*" footnote meaning, if the Defense has an asterisk
  "hp": 30, "hpPerHero": null, "hpText": null,
  "speed": 6, "fly": null, "swim": null, "climb": null, "burrow": null, "leap": null,
  "movementText": null,
  "saves": "STR+ DEX-",              // null if none
  "resist": [], "vuln": [], "immune": [],
  "minionDie": null,
  "traits":  [{ "name": "Meat Shield", "text": "Can force other Goblins to Interpose for you." }],
  "actionsIntro": null,
  "actions": [{ "name": "Stab", "text": "1d6 (or Shoot, Range 8). Then:" }],
  "bloodied": null,                  // { "name": "", "text": "..." }
  "lastStand": null,
  "flavor": "…",
  "tactics": { "easier": "…", "harder": "…" },   // the two difficulty tips; null if none
  "groupTraits": [],
  "changes": ["Haha, Missed Me! now triggers when it survives an attack", "Defense 10 (was Medium armor)", "page 14 (was 6)"],
  "notes": null                      // anything uncertain; keep short
}
```

Rules:
- Transcribe wording exactly; tidy extraction artifacts (rejoin hyphenated line breaks, keep dice like `2d6+4` exact, keep game-term capitalisation: Grappled, Prone, Reach 2). Fix nothing the book says, typos included, except obvious extraction artefacts; mention a book typo in `notes` if it matters.
- Inside rules text, replace stat icons with words: `[ar]0` → "Defense 0", `[hp]10/hero` → "10 HP per hero", `[mv]` → "Speed".
- Minion attack asterisks: keep the text as printed but drop the `*`; set `role: "minion"`.
- Legendary/solo: choose-one options go in `actions`, the header sentence in `actionsIntro`.
- A block split across a column or page break is still one entry.
- Same name twice (variants, or a reprint): keep both, say which is which in `notes`.
- `changes`: short plain phrases, one per real difference from the baseline (stats, an ability added/removed/reworded, name, level, size, flavour or tips reworded). Defense: write "Defense 10 (was Medium armor)" only when the number doesn't match the old armor (M = 10, H = 20, none = 0/unlisted); a matching one isn't a change. Don't list page moves. `[]` means identical. For a new monster use `["new"]`.
- A v0.1 monster can come back renamed. The names that don't appear anywhere in v0.2's text are listed in your task; if one of them is in your range under a new name, set `v01Name` to the old name.
- Count the blocks on each page as you go, and check at the end that your entry count matches.

## Report back
Under 200 words: output path, number of entries (new / changed / unchanged), v0.1 baseline entries whose `_v2` hint pointed into your range but that you did not find, pages you couldn't read cleanly, and any judgement calls.
