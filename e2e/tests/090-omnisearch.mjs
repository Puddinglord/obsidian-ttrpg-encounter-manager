// Omnisearch: search, dice, adding, typos, filters (and the compendium filter keys they share).

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, T, resetEncounter, creatures, exact, cmpNames, cmpChips } from '../lib/helpers.mjs';

test('Omnisearch: Cmd/Ctrl+K searches adversaries, NPCs and commands, rolls dice and adds to the encounter', async (o) => {
	await resetEncounter(o);
	await o.eval(async (app) => {
		for (const f of ['Spot NPC.md']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); }
		await app.vault.create('Spot NPC.md', '---\nnimble: npc\nrole: Ferryman\naliases: [Old Tob]\n---\nHe ferries smugglers.\n');
		app.workspace.getLeavesOfType('markdown').forEach(l => l.view?.editor?.blur?.());
	});
	await o.openFile('Adventure.md', 'source');
	await o.waitFor(() => o.eval((app, plugin) => plugin.campaigns.npcs.some(n => n.name === 'Spot NPC')), { what: 'the NPC to be indexed' });
	const S = '.modal-container .prompt.ev-omnisearch';
	const input = o.page.locator(`${S} .prompt-input`);
	const rows = o.page.locator(`${S} .suggestion-item:not(.is-filter)`);
	const names = () => o.page.locator(`${S} .suggestion-item:not(.is-filter) .ev-spot-name`).allInnerTexts();
	// Cmd/Ctrl+K is Obsidian's hotkey for "Insert Markdown link"; its hotkey manager runs that command, which the
	// plugin shares. Most steps run the command directly; a real key press is checked below, in three places.
	const pressK = () => o.eval((app) => { app.commands.executeCommandById('editor:insert-link'); });
	const openIt = async () => { await pressK(); await input.waitFor(); };

	// Until it's turned on, the key is Obsidian's alone.
	const line0 = await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 0, ch: 0 }); ed.focus(); return ed.getLine(0); });
	await pressK();
	assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(0)), `[]()${line0}`, 'off: an empty link, as Obsidian does');
	assert.equal(await o.page.locator(S).count(), 0);
	await o.eval((app, plugin, line0) => { app.workspace.activeEditor.editor.setLine(0, line0); plugin.settings.spotlightKey = true; }, line0);

	// Opens from the editor, with pointers and the commands that make sense right now.
	await o.eval((app) => { const ed = app.workspace.activeEditor?.editor; ed?.setCursor({ line: 0, ch: 0 }); ed?.focus(); });
	await openIt();
	const home = await names();
	assert.ok(home.includes('Roll dice') && home.includes('Search adversaries'), `home: ${home}`);
	assert.ok(home.includes('Add monster to encounter…'), `home commands: ${home}`);
	assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getValue().includes('[]()')), false, 'no Markdown link was inserted');
	// The same key closes it.
	await pressK();
	await o.waitFor(async () => (await o.page.locator(S).count()) === 0, { what: 'Omnisearch to close' });

	// Adversaries: Enter is a quick look.
	await openIt();
	await input.fill('goblin');
	await o.waitFor(async () => (await names())[0] === 'Goblin', { what: 'Goblin first' });
	assert.match(await rows.first().innerText(), /Adversary/i);
	await o.page.screenshot({ path: join(ARTIFACTS, 'omnisearch-search.png') });
	await o.page.keyboard.press('Enter');
	await o.page.locator('.modal.ev-record-modal').waitFor();
	// Escape out of the quick look comes back to Omnisearch, still searching.
	await o.page.keyboard.press('Escape');
	await input.waitFor();

	// "3 goblin" adds three; Cmd+Enter on a plain search adds one and keeps the box open.
	await input.fill('3 goblin');
	await o.waitFor(async () => (await names())[0] === 'Add 3 × Goblin', { what: 'the add row' });
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => (await creatures(o)).filter(c => /^Goblin(-\d+)?$/.test(c.label)).length === 3, { what: 'three goblins in the tracker' });
	await openIt();
	await input.fill('goblin boss');
	await o.waitFor(async () => (await names())[0] === 'Goblin Boss', { what: 'Goblin Boss first' });
	await o.page.keyboard.press('Meta+Enter');
	await o.waitFor(async () => (await creatures(o)).some(c => /^Goblin Boss/.test(c.label)), { what: 'the boss in the tracker' });
	assert.equal(await o.page.locator(S).count(), 1, 'still open for the next one');
	assert.equal(await input.inputValue(), '');

	// Dice: typed, and from the quick row.
	const before = await o.eval((app, plugin) => plugin.settings.rollLog.length);
	await input.fill('2d6+3');
	await o.waitFor(async () => (await names())[0] === 'Roll 2d6+3', { what: 'the roll row' });
	await o.page.keyboard.press('Meta+Enter');
	await o.waitFor(async () => /2d6\+3 → \d+/.test(await o.page.locator(`${S} .ev-omnisearch-result`).innerText().catch(() => '')), { what: 'the result in the box' });
	await o.page.locator(`${S} .ev-omnisearch-die`, { hasText: exact('d20') }).click();
	await o.waitFor(async () => /1d20 → \d+/.test(await o.page.locator(`${S} .ev-omnisearch-result`).innerText()), { what: 'the d20 result' });
	await input.fill('d8');
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => (await o.page.locator(S).count()) === 0, { what: 'Enter to roll and close' });
	const log = await o.eval((app, plugin) => plugin.settings.rollLog.map(r => r.expression));
	assert.equal(log.length, before + 3);
	for (const e of ['2d6+3', '1d20', '1d8']) assert.ok(log.includes(e), `${e} is in the roll log: ${log}`);

	// NPCs by name or alias; commands after ">".
	await openIt();
	await input.fill('old tob');
	await o.waitFor(async () => (await names())[0] === 'Spot NPC', { what: 'the NPC by alias' });
	await o.page.keyboard.press('Enter');
	await o.page.locator('.modal.ev-record-modal').waitFor();
	// Escape out of the quick look comes back to Omnisearch.
	await o.page.keyboard.press('Escape');
	await input.waitFor();
	await input.fill('> open compendium');
	await o.waitFor(async () => (await names())[0] === 'Open compendium', { what: 'the command' });
	await o.page.keyboard.press('Enter');
	await o.waitFor(() => o.eval((app) => app.workspace.getLeavesOfType('nimble-bestiary').length > 0), { what: 'the compendium to open' });
	await o.eval((app) => app.workspace.getLeavesOfType('nimble-bestiary').forEach(l => l.detach()));

	// With text selected, the key still makes a link.
	await o.openFile('Adventure.md', 'source');
	await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.focus(); ed.setSelection({ line: 0, ch: 2 }, { line: 0, ch: 5 }); });
	await pressK();
	await o.page.waitForTimeout(300);
	assert.equal(await o.page.locator(S).count(), 0, 'a selection keeps the link shortcut');
	assert.match(await o.eval((app) => app.workspace.activeEditor.editor.getLine(0)), /\[The\]\(/, 'and makes the link');
	await o.eval((app, _p, line0) => { const ed = app.workspace.activeEditor.editor; ed.setLine(0, line0); ed.setCursor({ line: 0, ch: 0 }); }, line0);
	// The key itself, wherever the focus is: an editor, a note in reading view, a sidebar panel.
	const keyOpens = async (where) => {
		await o.page.keyboard.press('Meta+k');
		await input.waitFor({ timeout: 5000 }).catch(() => { throw new Error(`Cmd+K did not open Omnisearch with focus in ${where}`); });
		await o.page.waitForTimeout(350); // a person doesn't press it again within a fifth of a second
		await o.page.keyboard.press('Meta+k');
		await o.waitFor(async () => (await o.page.locator(S).count()) === 0, { what: `Cmd+K to close Omnisearch (${where})` });
	};
	await keyOpens('the editor');
	await o.openFile('Adventure.md', 'preview');
	await o.page.locator(`${R} h1, ${R} p`).first().click();
	await keyOpens('reading view');
	await o.eval(async (app, plugin) => { await plugin.runtime('nimble').activateEncounterView(); });
	await o.page.locator(`${T}`).first().click({ position: { x: 5, y: 5 } });
	await keyOpens('the tracker sidebar');
	await openIt();
	await o.page.screenshot({ path: join(ARTIFACTS, 'omnisearch.png') });
	await o.page.keyboard.press('Escape');
	// Omnisearch's own command works whatever the setting, and outside an editor.
	await o.eval((app, plugin) => { plugin.settings.spotlightKey = false; app.commands.executeCommandById('nimble-gm:spotlight'); });
	await input.waitFor();
	await o.page.keyboard.press('Escape');
	await o.eval(async (app) => { const x = app.vault.getAbstractFileByPath('Spot NPC.md'); if (x) await app.vault.delete(x); });
});

test('Omnisearch: Escape in a card or quick look opened from it comes back to Omnisearch with the same search', async (o) => {
	const open = async (q) => {
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:spotlight'));
		await o.page.waitForSelector('.ev-omnisearch .prompt-input');
		await o.page.keyboard.type(q);
		await o.page.waitForTimeout(300);
	};
	const omnisearch = () => o.page.evaluate(() => document.querySelector('.ev-omnisearch .prompt-input')?.value ?? null);
	// A spell's card: Escape → back to Omnisearch, still searching "flame dart".
	await open('flame dart');
	await o.page.keyboard.press('Enter');
	await o.page.waitForSelector('.modal.nimble-cmp-modal');
	assert.equal(await omnisearch(), null, 'Omnisearch closed while the card is up');
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await omnisearch()) === 'flame dart', { timeout: 3000, what: 'Omnisearch back with the search' });
	assert.equal(await o.page.locator('.modal.nimble-cmp-modal').count(), 0);
	// Closing the card with its × doesn't bring Omnisearch back.
	await o.page.keyboard.press('Enter');
	await o.page.waitForSelector('.modal.nimble-cmp-modal');
	await o.page.locator('.modal.nimble-cmp-modal .modal-close-button').click();
	await o.page.waitForTimeout(300);
	assert.equal(await omnisearch(), null, 'no Omnisearch after closing with ×');
	// A monster's quick look works the same way.
	await open('krogg');
	await o.page.keyboard.press('Enter');
	await o.page.waitForSelector('.modal.ev-record-modal');
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await omnisearch()) === 'krogg', { timeout: 3000, what: 'Omnisearch back after the quick look' });
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await omnisearch()) === null, { timeout: 2000, what: 'Omnisearch closed' });
});

test('Omnisearch and the compendium forgive typos: "zombieq" still finds Zombie', async (o) => {
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:spotlight'));
	await o.page.waitForSelector('.ev-omnisearch .prompt-input');
	await o.page.keyboard.type('zombieq');
	await o.waitFor(async () => /^Zombie/.test((await o.page.locator('.ev-omnisearch .suggestion-item .ev-spot-name').first().textContent().catch(() => '')) ?? ''), { timeout: 3000, what: 'Zombie for "zombieq" in Omnisearch' });
	await o.page.keyboard.press('Escape');
	// A real name match beats typo matches of anything else: "compen" is Open compendium, not monsters in a Companions group.
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:spotlight'));
	await o.page.waitForSelector('.ev-omnisearch .prompt-input');
	await o.page.keyboard.type('compen');
	await o.waitFor(async () => (await o.page.locator('.ev-omnisearch .suggestion-item .ev-spot-name').first().textContent().catch(() => '')) === 'Open compendium', { timeout: 3000, what: 'Open compendium first for "compen"' });
	assert.equal(await o.page.locator('.ev-omnisearch .suggestion-item.spot-monster').count(), 0, 'no typo-matched monsters beside a real match');
	await o.page.keyboard.press('Escape');
	await o.eval((app, plugin) => plugin.runtime('nimble').openCompendium('adversaries', 'zombieq'));
	await o.waitFor(async () => /^Zombie/.test((await o.page.locator('.ev-compendium .ev-cmpx-row[data-id] .ev-cmpx-row-name > span:first-child').first().textContent().catch(() => '')) ?? ''), { timeout: 3000, what: 'Zombie for "zombieq" in the compendium' });
	await o.eval((app) => app.workspace.getLeavesOfType('nimble-bestiary').forEach(l => l.detach()));
});

test('compendium: after picking a row, typing a filter key starts on its suggestions, and Enter makes a chip and clears the text', async (o) => {
	const C = '.ev-compendium';
	await o.eval((app, plugin) => plugin.runtime('nimble').openCompendium('adversaries', 'type:undead '));
	const input = o.page.locator(`${C} .ev-cmpx-input`);
	await o.waitFor(async () => (await o.page.locator(`${C} .ev-cmpx-chip`).count()) === 1, { timeout: 3000, what: 'the Undead chip' });
	assert.match(await o.page.locator(`${C} .ev-cmpx-chip`).first().textContent(), /undead/i);
	// Pick a row, then come back to the box and start a second type: filter.
	await o.page.locator(`${C} .ev-cmpx-row[data-id]`).nth(2).click();
	await input.click();
	await o.page.keyboard.type('type:');
	await o.waitFor(async () => (await o.page.locator(`${C} .ev-cmpx-row.is-suggestion`).count()) > 1, { timeout: 3000, what: 'other types offered' });
	const sel = () => o.page.locator(`${C} .ev-cmpx-row.is-selected`).first();
	assert.equal(await sel().evaluate(el => el.classList.contains('is-suggestion')), true, 'the selection starts on the first suggestion');
	assert.ok(!(await o.page.locator(`${C} .ev-cmpx-row.is-suggestion .ev-cmpx-row-name`).allTextContents()).some(t => t.toLowerCase() === 'type:undead'), 'the applied type is not offered again');
	await o.page.keyboard.press('ArrowDown');
	const picked = (await sel().locator('.ev-cmpx-row-name').textContent()).replace(/^type:/, '');
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => (await o.page.locator(`${C} .ev-cmpx-chip`).count()) === 2, { timeout: 3000, what: 'a second chip' });
	assert.equal(await input.inputValue(), '', 'the typed "type:" is consumed');
	assert.match((await o.page.locator(`${C} .ev-cmpx-chip`).nth(1).textContent()), new RegExp(picked.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
	await o.eval((app) => app.workspace.getLeavesOfType('nimble-bestiary').forEach(l => l.detach()));
});

test('Omnisearch: filters work right in Omnisearch (chips, suggestions, filtered results), and the lookup row takes them to the compendium', async (o) => {
	await resetEncounter(o);
	const S = '.modal-container .prompt.ev-omnisearch';
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:spotlight'));
	const input = o.page.locator(`${S} .prompt-input`);
	await input.waitFor();
	// A finished filter becomes a chip in Omnisearch's own box; the results are compendium entries that match.
	await input.fill('school:fire ');
	await o.waitFor(async () => (await cmpChips(o, S)).length === 1, { timeout: 3000, what: 'the School chip in Omnisearch' });
	assert.deepEqual(await cmpChips(o, S), [['School', 'fire']]);
	assert.equal(await input.inputValue(), '');
	const rows = o.page.locator(`${S} .suggestion-item`);
	await o.waitFor(async () => (await o.page.locator(`${S} .suggestion-item.spot-lookup`).count()) === 1, { timeout: 3000, what: 'the lookup row' });
	const kinds = await rows.evaluateAll(els => els.map(e => ['entry', 'lookup', 'filter'].find(k => e.classList.contains(`spot-${k}`)) ?? e.className));
	assert.ok(kinds.slice(0, -1).every(k => k === 'entry'), `compendium entries: ${kinds}`);
	assert.ok((await o.page.locator(`${S} .spot-entry .ev-spot-name`).allInnerTexts()).includes('Flame Dart'));
	// Naming a filter makes a chip that waits for its value; its values are suggested at the top, already selected.
	await o.page.keyboard.type('tier', { delay: 20 });
	await o.waitFor(async () => (await o.page.locator(`${S} .suggestion-item.is-filter.is-selected`).count()) === 1, { timeout: 3000, what: 'the tier: key suggested and selected' });
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => (await o.page.locator(`${S} .ev-cmpx-chip.is-pending`).count()) === 1, { timeout: 3000, what: 'a Tier chip waiting for its value' });
	assert.equal(await input.inputValue(), '');
	await o.page.keyboard.type('cantrip', { delay: 20 });
	await o.waitFor(async () => /tier:cantrip/i.test(await o.page.locator(`${S} .suggestion-item.is-filter.is-selected`).innerText().catch(() => '')), { timeout: 3000, what: 'tier:cantrip selected' });
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => (await cmpChips(o, S)).length === 2, { timeout: 3000, what: 'the Tier chip' });
	assert.equal(await input.inputValue(), '', 'nothing typed is left behind');
	// The lookup row (last; ↑ from the top wraps to it) opens the compendium with the same chips.
	await o.page.keyboard.press('ArrowUp');
	await o.waitFor(async () => rows.last().evaluate(el => el.classList.contains('is-selected')), { timeout: 2000, what: 'the lookup row selected' });
	await o.page.keyboard.press('Enter');
	const M = '.modal.ev-cmpx-modal';
	await o.page.waitForSelector(`${M} .ev-cmpx-input`, { timeout: 3000 });
	await o.waitFor(async () => (await cmpChips(o, M)).length === 2, { timeout: 3000, what: 'both chips in the compendium' });
	const names = await cmpNames(o, M);
	assert.ok(names.includes('Flame Dart'), `fire cantrips listed: ${names.slice(0, 5)}`);
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await o.page.locator(M).count()) === 0, { what: 'the dialog to close' });
	// Escape from the compendium opened from Omnisearch comes back to Omnisearch; close that too.
	await input.waitFor();
	await o.page.keyboard.press('Escape');
});

test('Omnisearch: Cmd/Ctrl+Enter on a monster in filtered results ("level:2 taskmaster") adds it and keeps searching', async (o) => {
	await resetEncounter(o);
	const S = '.modal-container .prompt.ev-omnisearch';
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:spotlight'));
	const input = o.page.locator(`${S} .prompt-input`);
	await input.waitFor();
	await input.fill('level:2 ');
	await o.waitFor(async () => (await cmpChips(o, S)).length === 1, { timeout: 3000, what: 'the Level chip' });
	await o.page.keyboard.type('taskmaster', { delay: 20 });
	const first = o.page.locator(`${S} .suggestion-item.spot-entry`).first();
	await o.waitFor(async () => /Goblin Taskmaster/.test(await first.locator('.ev-spot-name').innerText().catch(() => '')), { timeout: 3000, what: 'Goblin Taskmaster in the filtered results' });
	await o.waitFor(async () => first.evaluate(el => el.classList.contains('is-selected')), { timeout: 2000, what: 'the first result selected' });
	await o.page.keyboard.press('ControlOrMeta+Enter');
	await o.waitFor(async () => (await creatures(o)).some(c => /^Goblin Taskmaster/.test(c.label)), { what: 'the Taskmaster in the tracker' });
	assert.equal(await o.page.locator('.modal.ev-record-modal').count(), 0, 'no quick look: it was added');
	assert.equal(await o.page.locator(S).count(), 1, 'still open for the next one');
	await o.page.keyboard.press('Escape');
	await resetEncounter(o);
});
