// The encounter builder in both games.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, resetEncounter } from '../lib/helpers.mjs';

test('encounter builder, Nimble: plan, monsters and NPCs, tune, notes, review; insert where the cursor is, Edit writes back', async (o) => {
	const C = 'Campaigns/Builder Coast';
	const NOTE = `${C}/Scene.md`;
	const B = '.modal.nimble-entity-builder[data-kind="encounter"]';
	const p = o.page;
	const step = async (label) => { await p.locator(`${B} .eb-dot`, { hasText: label }).click(); await p.waitForTimeout(500); };
	const row = (name) => p.locator(`${B} .nimble-cmpx-row.is-card`).filter({ has: p.locator('.nimble-cmpx-row-name', { hasText: new RegExp(`^${name}$`) }) }).first();
	const search = async (q) => { await p.locator(`${B} .nimble-cmpx-input`).fill(q); await p.waitForTimeout(250); };
	await resetEncounter(o);
	try {
		await o.eval(async (app, plugin, [C, NOTE]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Builder Coast', level: 2, heroes: 4, starter: false });
			await app.vault.createFolder(`${C}/NPCs`).catch(() => {});
			await app.vault.create(`${C}/NPCs/Marta Vane.md`, '---\nnimble: npc\nlevel: 2\nhp: 30\nstatblock: Goblin\n---\n');
			await app.vault.create(NOTE, '# Scene\n\nThe bridge.\n\n');
		}, [C, NOTE]);
		await o.waitFor(async () => o.eval((app, plugin) => plugin.campaigns.npcs.some(n => n.name === 'Marta Vane')), { what: 'the NPC indexed' });
		await o.openFile(NOTE, 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: ed.lastLine(), ch: 0 }); ed.focus(); });
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:build-encounter'));
		await p.waitForSelector(B);
		// Plan: each difficulty with what it has to spend; Hard by default, Medium picked.
		assert.deepEqual(await p.locator(`${B} .xb-aim-budget`).allInnerTexts().then(t => t.slice(0, 4)), ['4 levels', '6 levels', '8 levels', '10 levels']);
		assert.equal(await p.locator(`${B} .xb-plan .xb-aim.is-active`).getAttribute('data-aim'), 'Hard');
		await p.locator(`${B} .xb-plan .xb-aim[data-aim="Medium"]`).click();
		await p.locator(`${B} .xb-name`).fill('Bridge ambush');
		await p.locator(`${B} .eb-next`).click();

		// Monsters: the compendium with its typed filters; a click adds, "3 goblin" adds three; the fight beside it.
		await o.waitFor(async () => p.evaluate((B) => activeDocument.activeElement?.matches(`${B} .nimble-cmpx-input`), B), { what: 'the search focused' });
		await search('goblin');
		await row('Goblin').click();
		await row('Goblin').click();
		assert.equal(await row('Goblin').locator('.xb-row-n').innerText(), '2');
		await row('Goblin').locator('.xb-key').click();
		assert.equal(await row('Goblin').locator('.xb-row-n').innerText(), '1');
		await search('3 goblin minion');
		await p.keyboard.press('Enter');
		assert.deepEqual(await p.locator(`${B} .xb-roster .xb-foe-name`).allInnerTexts(), ['Goblin', 'Goblin Minion']);
		assert.deepEqual(await p.locator(`${B} .xb-roster .xb-n`).allInnerTexts(), ['1', '3']);
		// Peek: the eye on a row (or Alt+Enter, or a click on the fight's own row) puts the stat block in the side, and
		// adding it from there keeps it open. The keys walk through stat blocks; Escape goes back, not out.
		const peek = p.locator(`${B} .eb-preview .xb-peek`);
		const back = p.locator(`${B} .xb-peek-back`);
		await search('goblin');
		await row('Goblin').locator('.nimble-cmpx-row-btn').click();
		await peek.locator('.nimble-statblock').waitFor();
		assert.match(await peek.innerText(), /Goblin/i);
		assert.equal(await peek.locator('.statblock-actions').count(), 0, 'nothing that adds to the tracker');
		assert.equal(await p.locator(`${B} .nimble-cmpx-row.is-peeked`).count(), 1);
		await p.locator(`${B} .xb-peek-head .xb-key[aria-label="One more Goblin"]`).click();
		assert.equal(await p.locator(`${B} .xb-peek-head .xb-n`).innerText(), '2');
		await p.locator(`${B} .xb-peek-head .xb-key[aria-label="One fewer Goblin"]`).click();
		await p.locator(`${B} .nimble-cmpx-input`).focus();
		await p.keyboard.press('ArrowDown');
		await p.keyboard.press('ArrowDown');
		const walked = await p.locator(`${B} .nimble-cmpx-row.is-peeked .nimble-cmpx-row-name`).innerText();
		assert.equal(walked, await p.locator(`${B} .nimble-cmpx-row.is-selected .nimble-cmpx-row-name`).innerText());
		await p.keyboard.press('Escape');
		await peek.waitFor({ state: 'detached' });
		assert.equal(await p.locator(B).count(), 1, 'Escape went back to the fight');
		await p.keyboard.press('Alt+Enter');
		await peek.waitFor();
		await back.click();
		await p.locator(`${B} .xb-roster .xb-foe`, { hasText: 'Goblin Minion' }).locator('.xb-foe-name').click();
		assert.match(await peek.innerText(), /Goblin Minion/i);
		await p.screenshot({ path: join(ARTIFACTS, 'encounter-builder-peek.png') });
		await back.click();
		// Typed filters narrow it, as in the compendium.
		await search('level:1 ');
		assert.ok(await p.locator(`${B} .nimble-cmpx-row.is-card`).count() > 0);
		// An NPC with stats, from the campaign.
		await p.locator(`${B} .xb-sources button`, { hasText: 'NPCs' }).click();
		await p.locator(`${B} .xb-person`, { hasText: 'Marta Vane' }).locator('.xb-eye').click();
		assert.match(await peek.innerText(), /Marta Vane/i);
		await p.locator(`${B} .xb-peek-add`).click();
		await back.click();
		assert.equal(await p.locator(`${B} .xb-roster .xb-foe`).count(), 3);
		const before = await p.locator(`${B} .xb-total`).innerText();

		// Tune: tougher counts for more, the stat block follows the card, an idea lands on the aim.
		await step('Tune');
		await p.locator(`${B} .eb-preview .nimble-statblock`).waitFor();
		// The vault's Goblin has no level: it says so, and tougher only moves its HP. Marta is level 2, so tougher counts for more.
		const goblin = p.locator(`${B} .xb-tune-card[data-foe="Goblin"]`);
		assert.match(await goblin.locator('.xb-foe-facts').innerText(), /No level$/);
		await goblin.locator('.xb-strength-btn', { hasText: 'Tougher' }).click();
		const marta = p.locator(`${B} .xb-tune-card`, { hasText: 'Marta Vane' });
		await marta.locator('.xb-strength-btn', { hasText: 'Tougher' }).click();
		assert.notEqual(await p.locator(`${B} .xb-total`).innerText(), before);
		assert.equal(await p.locator(`${B} .xb-tune-card[data-foe="Goblin Minion"] .xb-strength`).count(), 0, 'minions go by the party\'s level');
		await p.locator(`${B} .xb-suggest .xb-aim[data-aim="Deadly"]`).click();
		await p.locator(`${B} .xb-idea`).first().click();
		assert.equal(await p.locator(`${B} .eb-check-value`).innerText(), 'Deadly');
		assert.match(await p.locator(`${B} .eb-verdict`).innerText(), /On target/i);

		// Notes: a prompt starts a labelled line; the block beside it shows it.
		await step('Notes');
		await p.locator(`${B} .xb-chip`, { hasText: 'Terrain' }).click();
		await p.keyboard.type('Reeds, waist high.');
		await p.locator(`${B} .xb-chip`, { hasText: 'Tactics' }).click();
		await p.keyboard.type('Two hold the bridge.');
		await o.waitFor(async () => (await p.locator(`${B} .eb-preview .ev-enc-notes strong`).allInnerTexts()).join() === 'Terrain:,Tactics:', { what: 'the notes in the preview' });
		assert.equal(await p.locator(`${B} .eb-preview .encounter-block-actions`).count(), 0, 'a preview has nothing to press');

		// Review: into the note, where the cursor was.
		await step('Review');
		assert.deepEqual(await p.locator(`${B} .xb-place-label`).allInnerTexts(), ['This note', 'A new note', 'Run it now', 'Clipboard']);
		await p.screenshot({ path: join(ARTIFACTS, 'encounter-builder-review.png') });
		await p.locator(`${B} .eb-next`).click();
		await p.waitForSelector(B, { state: 'detached' });
		await o.waitFor(async () => /```nimble-encounter\nname: Bridge ambush\n(party: true\n)?monsters:\n- \d+ Goblin \+1\n- \d+ Goblin Minion\n- \d+ \[\[Marta Vane\]\] \+1\nnotes: \*\*Terrain:\*\* Reeds, waist high\.\n {2}\*\*Tactics:\*\* Two hold the bridge\.\n```/.test(await o.eval((app, _p, f) => app.vault.read(app.vault.getAbstractFileByPath(f)), NOTE)), { what: 'the block in the note' });

		// Edit on the block: opens on it, saves back over it.
		await o.openFile(NOTE, 'preview');
		const block = p.locator('.workspace-leaf.mod-active .markdown-reading-view .nimble-encounter-block');
		await block.waitFor();
		await block.locator('.encounter-block-btn', { hasText: 'Edit' }).click();
		await p.waitForSelector(B);
		assert.equal(await p.locator(`${B} .xb-name`).inputValue(), 'Bridge ambush');
		await p.locator(`${B} .xb-name`).fill('Bridge ambush at dusk');
		await p.locator(`${B} .eb-create`).click();
		await p.waitForSelector(B, { state: 'detached' });
		await o.waitFor(async () => /name: Bridge ambush at dusk\n[\s\S]*\[\[Marta Vane\]\][\s\S]*Two hold/.test(await o.eval((app, _p, f) => app.vault.read(app.vault.getAbstractFileByPath(f)), NOTE)), { what: 'the block rewritten' });

		// Closing with something changed asks; a new note goes in the campaign's Encounters.
		await o.eval((app, plugin, NOTE) => plugin.buildEncounter({ path: NOTE }), NOTE);
		await p.waitForSelector(B);
		await p.locator(`${B} .xb-name`).fill('Cellar rats');
		await p.keyboard.press('Escape');
		await p.locator('.modal button', { hasText: 'Keep building' }).click();
		await p.locator(`${B} .eb-create`).click();
		await p.waitForSelector(B, { state: 'detached' });
		await o.waitFor(async () => o.eval((app, _p, C) => !!app.vault.getAbstractFileByPath(`${C}/Encounters/Cellar rats.md`), C), { what: 'the new note' });
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('encounter builder, 5e: XP by the edition, suggestions from kin, Run it now, Edit on the block', async (o) => {
	const C = 'Campaigns/Builder Reach';
	const NOTE = `${C}/Scene.md`;
	const B = '.modal.nimble-entity-builder[data-kind="encounter"]';
	const p = o.page;
	const step = async (label) => { await p.locator(`${B} .eb-dot`, { hasText: label }).click(); await p.waitForTimeout(500); };
	try {
		await o.eval(async (app, plugin, [C, NOTE]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			plugin.settings.party = [];
			if (plugin.settings.systemData) delete plugin.settings.systemData.dnd5e;
			await plugin.campaigns.createCampaign({ name: 'Builder Reach', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(NOTE, '# Scene\n\n```nimble-encounter\nname: Old bridge\nmonsters:\n- 2 Goblin Warrior\n```\n');
		}, [C, NOTE]);
		await o.waitFor(async () => (await o.eval((app, plugin, n) => plugin.system(n).id, NOTE)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(NOTE, 'preview');
		const block = p.locator('.workspace-leaf.mod-active .markdown-reading-view .dnd5e-encounter');
		await block.waitFor();
		await block.locator('button', { hasText: 'Edit' }).click();
		await p.waitForSelector(`${B}.ev-sys-dnd5e`);
		assert.deepEqual(await p.locator(`${B} .xb-plan .xb-aim-label`).allInnerTexts().then(t => t.map(x => x.toLowerCase())), ['low', 'moderate', 'high']);
		assert.deepEqual(await p.locator(`${B} .xb-plan .xb-aim-budget`).allInnerTexts(), ['600 XP', '900 XP', '1,600 XP']);
		await step('Monsters');
		await p.locator(`${B} .nimble-cmpx-input`).fill('goblin boss');
		await p.waitForTimeout(300);
		// What adding it makes of the encounter being built (100 XP there, 300 with it: half of Low's 600), and it follows.
		const makes = p.locator(`${B} .nimble-cmpx-row.is-card`).first().locator('.xb-makes');
		assert.equal(await makes.innerText(), 'Makes it Low');
		assert.match(await makes.getAttribute('aria-label') ?? await makes.getAttribute('title'), /^The encounter with 1 × Goblin Boss added: 300 XP/);
		await p.locator(`${B} .nimble-cmpx-row.is-card`).first().click();
		await o.waitFor(async () => (await makes.innerText()) === 'Stays Low', { what: 'the row to follow the encounter' });
		await p.locator(`${B} .nimble-cmpx-row.is-card`).first().locator('.nimble-cmpx-row-btn').click();
		await p.locator(`${B} .xb-peek .dnd5e-statblock`).waitFor();
		await p.locator(`${B} .xb-peek-back`).click();
		assert.match(await p.locator(`${B} .xb-total`).innerText(), /^300 XP · 75 each · 4 heroes, level 3$/);
		await step('Tune');
		await p.locator(`${B} .xb-suggest .xb-aim[data-aim="Moderate"]`).click();
		assert.ok(await p.locator(`${B} .xb-idea`).count() > 0);
		await p.locator(`${B} .xb-idea`).first().click();
		assert.match(await p.locator(`${B} .eb-check-value`).innerText(), /moderate/i);
		await step('Notes');
		assert.ok((await p.locator(`${B} .xb-prompts .xb-chip`).allInnerTexts()).includes('Read aloud'));
		await step('Review');
		await p.screenshot({ path: join(ARTIFACTS, 'encounter-builder-5e.png') });
		await p.locator(`${B} .eb-next`).click();
		await p.waitForSelector(B, { state: 'detached' });
		await o.waitFor(async () => /name: Old bridge\nmonsters:\n[\s\S]*Goblin Boss/.test(await o.eval((app, _p, f) => app.vault.read(app.vault.getAbstractFileByPath(f)), NOTE)), { what: 'the block saved' });

		// Run it now: straight into 5e's tracker; a fight that's there is asked about first.
		const run = async () => {
			await o.eval((app, plugin, NOTE) => plugin.buildEncounter({ path: NOTE }), NOTE);
			await p.waitForSelector(B);
			await p.locator(`${B} .xb-name`).fill('Toll fight');
			await step('Monsters');
			await p.locator(`${B} .nimble-cmpx-input`).fill('ogre');
			await p.waitForTimeout(300);
			await p.locator(`${B} .nimble-cmpx-row.is-card`).first().click();
			await step('Review');
			await p.locator(`${B} .xb-place[data-place="run"]`).click();
			await p.locator(`${B} .eb-next`).click();
		};
		await run();
		await p.waitForSelector(B, { state: 'detached' });
		await o.waitFor(async () => o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.name === 'Toll fight'), { what: 'the fight running' });
		// Not started and no one hurt: nothing to lose, so running again doesn't ask. Hurt someone, and it does.
		await o.eval((app, plugin) => { const rt = plugin.runtime('dnd5e'); const c = rt.fights.fight.combatants.find(x => x.side !== 'hero'); rt.fights.change(f => { f.combatants.find(x => x.id === c.id).hp -= 3; }); });
		await run();
		await p.locator('.modal', { hasText: 'Replace "Toll fight"?' }).waitFor({ timeout: 3000 });
		await p.locator('.modal button', { hasText: 'Cancel' }).last().click();
		await p.waitForTimeout(300);
		assert.equal(await p.locator(B).count(), 1, 'the build is kept');
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			if (plugin.settings.systemData) delete plugin.settings.systemData.dnd5e;
			await plugin.campaigns.setActive(null);
		}, C);
	}
});
