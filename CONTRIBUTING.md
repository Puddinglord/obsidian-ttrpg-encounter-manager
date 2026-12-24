# Contributing

Yes, you can contribute. Bug fixes, features, new games, better docs, a typo you spotted: send it.

It doesn't have to be perfect. If it's close, I'll help you get it the rest of the way.

**Look through the [Ember Vault style guide](https://puddinglord.github.io/obsidian-ttrpg-encounter-manager/style-guide/) before you start.** It's a page of pictures: the tracker, the sheets, the cards and the music player, in Nimble and 5e. It's the quickest way to see what we're going for.

## What to do first

**Most things:** open a pull request. You don't need to ask.

**Three things need an issue first,** because they're a lot of work and I'd hate to turn yours down after you've done it:

- adding a new game
- redesigning something every game uses, like the tracker or the compendium
- changing how anything is saved in people's notes

If you want something to work on, look through the [open issues](https://github.com/Puddinglord/obsidian-ttrpg-encounter-manager/issues). Leave a comment so two people don't build the same thing.

## Setting up

You need [Node](https://nodejs.org) 22 or newer, and Obsidian. Fork the repo, then:

```bash
git clone https://github.com/YOUR-NAME/obsidian-ttrpg-encounter-manager.git
cd obsidian-ttrpg-encounter-manager
npm install
npm run build
```

Then copy `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/nimble-gm/` in a vault, and turn on Ember Vault in Obsidian's settings. Use a test vault, not your real campaign. A copy of `sample-vault/` works well.

## Changing how something looks

Find the part you're changing in the [style guide](https://puddinglord.github.io/obsidian-ttrpg-encounter-manager/style-guide/) and keep it open while you work. If you're adding a game, read "Theming a new game" at the end.

## Sending it

Run these before you open the pull request:

```bash
npm test
npm run lint
npm run build
```

Say what you changed and how you tried it. If it's something people will see, add a screenshot and a line in `CHANGELOG.md` under Unreleased.

GitHub runs the same checks on your pull request. If one fails and you can't tell why, ask me there. I run the slower tests inside Obsidian before I merge, and the change goes out in a release soon after.

## Using an AI agent

That's fine, I use them too. Point it at [AGENTS_CONTRIBUTING.md](AGENTS_CONTRIBUTING.md). Try the result in Obsidian yourself before you send it.

## What we can't include

Only send text and art you have the right to share. Nimble's text is here with permission, and 5e's comes from the free SRD. Anything else from a published book has to stay out, even if you own the book.

The code is [MIT licensed](LICENSE), and what you send will be too.
