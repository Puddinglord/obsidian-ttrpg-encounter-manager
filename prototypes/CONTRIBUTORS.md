# Opening the repo to contributors: the design

Approved 2026-12-24.

## Why

People are asking whether they can contribute. Yes. The goal is growth, even with more cooks in the kitchen. Guardrails are there to help a PR land, not to give a reason to turn it away.

## What we're building

1. **A style guide page**, on the website at `/style-guide/` and in the repo. Short and visual. Built from the design study's own source (`prototypes/design-study/src/`) so the two can't drift.
   - The rules, each with a do and a don't.
   - A section per surface: encounter panel, inline references and cards, stat blocks, sheets, campaign notes, compendium, builders and dialogs, music. Each shows Nimble beside 5e, what stays the same, what a game may change, and the code to reuse.
   - Theming a new game: what to choose (colour, paper, type, ornament), what never changes, and a checklist for "distinct, but still family".
2. **`CONTRIBUTING.md`**, for people. Setup, good first changes, what happens to a PR.
3. **`AGENTS_CONTRIBUTING.md`**, for coding agents. Which style guide section to open before touching a surface, what to run, what never to do, what to show in the PR. `AGENTS.md` points to it at the top.
4. **GitHub:** issue forms, a PR template with before and after screenshots, a check that the built style guide matches its source, and a release workflow that works for PRs from forks.

## Decisions

- **Issue first, only for the big ones:** a new game, a redesign of something every game shares, or a change to a saved format. Everything else goes straight to a PR.
- **`CONTRIBUTING.md` must read like a person wrote it.** Short, plain, no over-explaining, no filler. If a sentence could be cut, cut it. Detail belongs in the agents' guide or the style guide.

## Approaches considered

- **A short guide built from the study's source, with the study behind it as the archive (picked).** One source, and a newcomer can take it in.
- **A fresh standalone page.** Simpler to build, but a second copy of every design, so it drifts.
- **Tidying the study itself.** Nothing new to maintain, but it's a 1.3 MB, five-game research document: too much to hand someone on their first PR.

## Constraints

- PRs from forks get a read-only token on `pull_request`, even once merged, so auto-release can't push. The fix must never run a fork's unmerged code with a write token.
- The app tests need a real Obsidian and don't run in CI. Contributors run what they can and say what they couldn't.
- The page uses only content we may ship (NOTICE.md), and follows the study's rules in light, dark and at phone width.

## Not doing

- A contributor agreement, or rules on who may contribute.
- Rewriting the design study, or redesigning any screen.
- Running the app tests in CI.

## Left to the builder

Page layout, file names inside the style guide's folder, the wording of the forms, and how the check is wired in.
