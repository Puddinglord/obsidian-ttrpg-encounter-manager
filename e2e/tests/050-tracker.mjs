// Encounter tracker

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pillOffenders, PILL_SELECTORS } from '../align.mjs';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, T, PARTY, resetEncounter, creatures, encounter, notices, exact, card, typeHp, creatureMenu, onCard, mainButton, pickOption, cmpRow } from '../lib/helpers.mjs';

test('add to encounter: button, shift-click, inline +, unique labels', async (o) => {
	await resetEncounter(o);
	await o.openFile('Bestiary/Goblin.md');
	await o.page.click(`${R} .add-btn`);
	await o.page.click(`${R} .add-btn`, { modifiers: ['Shift'] });
	await o.openFile('Adventure.md');
	await o.page.locator(`${R} .ev-inline-found`, { hasText: 'Goblin Boss' }).locator('.nimble-inline-add-btn').click();
	let list = await creatures(o);
	assert.deepEqual(list.map(c => c.label), ['Goblin-1', 'Goblin-2', 'Goblin-3', 'Goblin Boss-1']);

	await creatureMenu(o, 'Goblin-1', 'Remove');
	await o.openFile('Bestiary/Goblin.md');
	await o.page.click(`${R} .add-btn`);
	list = await creatures(o);
	assert.deepEqual(list.map(c => c.label), ['Goblin-2', 'Goblin-3', 'Goblin Boss-1', 'Goblin-4']);
	assert.equal(await o.page.locator(`${T} .creature-item`).count(), 4);
	assert.deepEqual(await o.page.locator(`${T} .ev-sec > .ev-sec-title`).allTextContents(), ['Monsters']);
	assert.equal(await o.page.locator(`${T} .ev-sec > small`).textContent(), '4');
	// Numbers show only where there are two or more of a monster: the lone boss reads "Goblin Boss".
	assert.deepEqual(await o.page.locator(`${T} .creature-label`).allTextContents(), ['Goblin-2', 'Goblin-3', 'Goblin Boss', 'Goblin-4']);
	assert.equal(await card(o, 'Goblin Boss').locator('.hp-display').textContent(), '36/36');
	// The row: its level, and its armor as the books draw it (the letter in a filled shield).
	assert.equal(await card(o, 'Goblin Boss').locator('.nimble-lvl').textContent(), 'L2');
	assert.equal(await card(o, 'Goblin Boss').locator('.nimble-armor.is-medium').textContent(), 'M');
	// On the card: "Level 2" and the armor.
	const boss = await onCard(o, 'Goblin Boss');
	assert.match(await boss.locator('.creature-meta').textContent(), /Level 2/);
	assert.equal(await boss.locator('.armor-chip.armor-medium').count(), 1, 'armor shows as a badge');
});

test('add-monster search adds from anywhere', async (o) => {
	await resetEncounter(o);
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:add-monster'));
	const M = '.modal.ev-cmpx-modal';
	await o.page.waitForSelector(`${M} .ev-cmpx-input`);
	assert.equal(await o.page.locator(`${M} .modal-title`).textContent(), 'Add to the encounter');
	await o.waitFor(() => o.page.evaluate((M) => document.activeElement === document.querySelector(`${M} .ev-cmpx-input`), M), { timeout: 3000, what: 'the search box focused' });
	await o.page.keyboard.type('young dragon');
	await o.waitFor(() => o.page.evaluate((M) => document.querySelector(`${M} .ev-cmpx-row.is-selected .ev-cmpx-row-name > span:first-child`)?.textContent === 'Young Dragon', M),
		{ timeout: 3000, what: 'Young Dragon to be the selected result' });
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(200);
	assert.deepEqual((await creatures(o)).map(c => c.label), ['Young Dragon-1']);
	assert.equal(await o.page.locator(M).count(), 0, 'Enter adds and closes');
});

test('add monster dialog: "3 goblin minion" makes one minion group', async (o) => {
	await resetEncounter(o);
	const M = '.modal.ev-cmpx-modal';
	const selected = `${M} .ev-cmpx-row.is-selected`;
	await o.page.locator(`${T} .tracker-add-monster`).click();
	await o.page.waitForSelector(`${M} .ev-cmpx-input`, { timeout: 3000 });
	await o.waitFor(() => o.page.evaluate((M) => document.activeElement === document.querySelector(`${M} .ev-cmpx-input`), M), { timeout: 3000, what: 'the search box focused' });
	await o.page.keyboard.type('3 goblin minion');
	await o.waitFor(() => o.page.evaluate((s) => document.querySelector(`${s} .ev-cmpx-row-name > span:first-child`)?.textContent === 'Goblin Minion', selected),
		{ timeout: 3000, what: 'Goblin Minion as the first result' });
	assert.match(await o.page.locator(`${selected} .ev-cmpx-row-pills`).textContent(), /Minion/);
	assert.ok(await o.page.locator(`${selected} .ev-cmpx-row-badge.role-minion`).count(), 'minion badge');
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(200);
	const [group] = await creatures(o);
	assert.equal(group.label, 'Goblin Minion');
	assert.equal(group.count, 3);
	assert.equal(group.alive, 3);
	const row = await onCard(o, 'Goblin Minion');
	assert.equal(await row.locator('.minion-pip').count(), 3);
	assert.equal(await row.locator('.minion-pip.is-on').count(), 3);
	assert.equal(await row.locator('.hp-display').textContent(), '3/3');
	assert.match(await row.locator('.group-attack').textContent(), /Group attack ×3/);
	assert.equal(await o.page.locator(M).count(), 0, 'the dialog closes after adding');

	// Unknown names say so.
	await o.page.locator(`${T} .tracker-add-monster`).click();
	await o.page.waitForSelector(`${M} .ev-cmpx-input`, { timeout: 3000 });
	await o.waitFor(() => o.page.evaluate((M) => document.activeElement === document.querySelector(`${M} .ev-cmpx-input`), M), { timeout: 3000, what: 'the search box focused' });
	await o.page.keyboard.type('zzz nobody');
	await o.waitFor(async () => /Nothing matches/.test(await o.page.locator(`${M} .ev-cmpx-empty`).textContent().catch(() => '')), { what: 'the empty state' });

	// Cmd/Ctrl+Enter adds ("2 goblin": two) and keeps the dialog open for the next monster.
	await o.page.keyboard.press('ControlOrMeta+a');
	await o.page.keyboard.type('2 goblin');
	await o.waitFor(() => o.page.evaluate((s) => document.querySelector(`${s} .ev-cmpx-row-name > span:first-child`)?.textContent === 'Goblin', selected), { timeout: 3000, what: 'Goblin selected' });
	// The line over the list: the fight as it stands, and with what's selected in it.
	const status = (row) => o.page.locator(`${M} .ev-cmpx-status .${row}`).innerText();
	await o.waitFor(async () => /with 2 × Goblin: no level, not counted/.test(await status('is-then')), { what: 'the line to say a monster with no level is not counted' });
	await o.page.locator(`${M} .ev-cmpx-input`).fill('2 young dragon');
	await o.waitFor(async () => /with 2 × Young Dragon$/.test(await status('is-then')), { what: 'the line to follow the selection' });
	const spent = async (row) => Number(/^([\d.]+) of 4 monster levels$/.exec(await o.page.locator(`${M} .ev-cmpx-status .${row} .ev-difficulty`).getAttribute('aria-label'))[1]);
	assert.ok(await spent('is-then') > await spent('is-now'), 'two dragons make it harder');
	assert.match(await status('is-now'), /3 monsters/);
	// Each row says how hard it is on its own, that many of it; one with no level says nothing.
	assert.match(await o.page.locator(`${selected} .ev-rate`).textContent(), /^(Trivial|Easy|Medium|Hard|Deadly|Very Deadly)$/);
	assert.match(await o.page.locator(`${selected} .ev-rate`).getAttribute('aria-label'), /^2 × Young Dragon for 4 level-1 heroes.* · [\d.]+ of 4 monster levels$/);
	await o.page.locator(`${M} .ev-cmpx-input`).fill('2 goblin');
	await o.waitFor(() => o.page.evaluate((s) => document.querySelector(`${s} .ev-cmpx-row-name > span:first-child`)?.textContent === 'Goblin', selected), { timeout: 3000, what: 'Goblin selected again' });
	assert.equal(await o.page.locator(`${selected} .ev-rate`).count(), 0, 'no rating without a level');
	await o.page.keyboard.press('ControlOrMeta+Enter');
	await o.waitFor(async () => (await creatures(o)).filter(c => /^Goblin-\d+$/.test(c.label)).length === 2, { what: 'two goblins' });
	await o.waitFor(async () => /5 monsters/.test(await status('is-now')), { what: 'the line to follow the fight' });
	assert.ok(await o.page.locator('.notice', { hasText: /The fight is now (Trivial|Easy|Medium|Hard|Deadly|Very Deadly)$/ }).count(), 'the notice says how hard it is now');
	assert.equal(await o.page.locator(M).count(), 1, 'still open after Cmd/Ctrl+Enter');

	// Row buttons: + adds one (Shift: two), and the dialog stays open; the row says how many are in the fight.
	await o.page.keyboard.press('ControlOrMeta+a');
	await o.page.keyboard.type('goblin boss');
	const rowEl = cmpRow(o, 'Goblin Boss', M);
	await rowEl.first().waitFor({ timeout: 3000 });
	await rowEl.first().hover();
	await rowEl.first().locator('.ev-cmpx-row-btn').click({ modifiers: ['Shift'] });
	await o.waitFor(async () => /2 in fight/.test(await rowEl.first().locator('.nimble-cmpx-infight').textContent()), { what: 'the in-fight badge' });
	assert.equal(await o.page.locator(M).count(), 1, 'still open after adding from a row');
	assert.equal((await creatures(o)).filter(c => c.label.startsWith('Goblin Boss')).length, 2);
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await o.page.locator(M).count()) === 0, { what: 'Escape closes the dialog' });

	// The group attack rolls one die per minion into the roll log.
	await row.locator('.group-attack').click();
	await o.page.waitForTimeout(150);
	const roll = (await o.eval((app, plugin) => plugin.settings.rollLog))[0];
	assert.equal(roll.label, '3 Goblin Minions attack together');
	assert.equal(roll.expression, '3d6');
});

test('turn flow: party, heroes go first in any order, the monsters\' side, the next round, Back', async (o) => {
	await resetEncounter(o, { party: PARTY });
	await o.page.locator(`${T} .quick-add-party`).click();
	await o.page.waitForTimeout(100);
	await o.page.locator(`${T} .tracker-add-monster`).click();
	await o.page.waitForSelector('.ev-cmpx-modal .ev-cmpx-input', { timeout: 3000 });
	await o.waitFor(() => o.page.evaluate(() => document.activeElement?.classList.contains('ev-cmpx-input')), { timeout: 3000, what: 'the search box focused' });
	await o.page.keyboard.type('3 goblin minion');
	await o.waitFor(() => o.page.evaluate(() => document.querySelector('.ev-cmpx-modal .ev-cmpx-row.is-selected .ev-cmpx-row-name > span:first-child')?.textContent === 'Goblin Minion'), { timeout: 3000, what: 'add monster results' });
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(150);
	assert.deepEqual((await creatures(o)).map(c => [c.label, c.side]), [['Aria', 'hero'], ['Bram', 'hero'], ['Goblin Minion', 'monster']]);
	assert.deepEqual(await o.page.locator(`${T} .ev-sec > .ev-sec-title`).allTextContents(), ['Initiative', 'Monsters']);
	assert.equal(await o.page.locator(`${T} .quick-add-party`).count(), 0, 'Party button hides once heroes are in');
	assert.equal((await encounter(o)).phase, 'setup');

	// Initiative typed before the fight sets a hero's first-turn actions (10–19: two).
	await o.page.locator(`${T} .nimble-init-input[aria-label="Aria: Initiative"]`).fill('12');
	await o.page.keyboard.press('Enter');
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').encounters.active.creatures[0].actions === 2), { what: 'two actions from Initiative 12' });

	const action = mainButton(o);
	assert.equal(await action.textContent(), 'Heroes go first');
	await action.click();
	assert.deepEqual(await encounter(o).then(e => [e.round, e.phase]), [1, 'heroes']);
	assert.equal(await o.page.locator(`${T} .phase-pill.is-active .phase-pill-text`).textContent(), 'Heroes');
	// Nobody is assumed: the card waits for whoever speaks up, and no hero is marked next.
	assert.equal(await o.page.locator(`${T} .ev-card.is-empty`).count(), 1);
	assert.equal(await o.page.locator(`${T} .side-hero .ev-mark.is-next`).count(), 0);
	assert.equal(await action.textContent(), "Monsters' turn");
	assert.ok(await card(o, 'Goblin Minion').evaluate(el => el.classList.contains('is-waiting')));

	// Bram speaks up first: one tap puts him on the card; Done marks him.
	await onCard(o, 'Bram');
	assert.equal(await action.textContent(), 'Done');
	await action.click();
	assert.equal((await encounter(o)).phase, 'heroes');
	assert.equal(await card(o, 'Bram').locator('.turn-toggle').getAttribute('aria-pressed'), 'true');
	assert.ok(await card(o, 'Bram').evaluate(el => el.classList.contains('is-acted')), 'acted rows look acted');
	assert.match(await o.page.locator(`${T} .phase-pill.phase-heroes .phase-pill-count`).textContent(), /1 of 2 done/);
	// Aria's mark, straight from her row: every hero has gone, so it's the monsters' side, the minions up.
	await card(o, 'Aria').locator('.turn-toggle').click();
	assert.equal((await encounter(o)).phase, 'monsters');
	assert.equal(await o.page.locator(`${T} .phase-pill.is-active .phase-pill-text`).textContent(), 'Monsters');
	assert.ok(await card(o, 'Aria').evaluate(el => el.classList.contains('is-done')));
	assert.equal(await o.page.locator(`${T} .ev-card .creature-label`).textContent(), 'Goblin Minion');
	assert.equal(await action.textContent(), 'Round 2');
	await action.click();
	assert.deepEqual(await encounter(o).then(e => [e.round, e.phase]), [2, 'heroes']);
	assert.equal(await o.page.locator(`${T} .round-label`).textContent(), 'Round 2');
	assert.ok((await creatures(o)).every(c => !c.done));
	assert.equal(await o.page.locator(`${T} .turn-toggle.is-done`).count(), 0);
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-tracker-turns.png') });

	// Back undoes the step: round 1, the minions on the card again.
	await o.page.locator(`${T} .ev-foot-back`).click();
	assert.deepEqual(await encounter(o).then(e => [e.round, e.phase]), [1, 'monsters']);
	assert.equal(await o.page.locator(`${T} .ev-card .creature-label`).textContent(), 'Goblin Minion');
	await action.click();
	assert.equal((await encounter(o)).round, 2);

	// The keys: ↓ moves through the rows, Enter puts one on the card, Space is Done, Z undoes it.
	await o.page.locator(`${T} .creature-item`, { hasText: 'Aria' }).focus();
	await o.page.keyboard.press('ArrowDown');
	assert.equal(await o.page.evaluate(() => document.activeElement?.querySelector('.creature-label')?.textContent), 'Bram');
	await o.page.keyboard.press('Enter');
	assert.equal(await o.page.locator(`${T} .ev-card .creature-label`).textContent(), 'Bram');
	await o.page.locator(`${T} .ev-card`).focus();
	await o.page.keyboard.press(' ');
	await o.waitFor(async () => (await creatures(o)).find(c => c.label === 'Bram').done, { what: 'Space: Bram done' });
	await o.page.locator(`${T} .creature-item`, { hasText: 'Aria' }).focus();
	await o.page.keyboard.press('z');
	await o.waitFor(async () => !(await creatures(o)).find(c => c.label === 'Bram').done, { what: 'Z: undone' });

	// The side switch moves sides by hand.
	await o.page.locator(`${T} .phase-pill.phase-monsters`).click();
	assert.equal((await encounter(o)).phase, 'monsters');
});

test('tracker controls: calculator modes, quick look from the tracker, End and save', async (o) => {
	await resetEncounter(o, { party: PARTY });
	await o.eval(async (app, plugin) => {
		plugin.settings.dice3d = false;
		const id = plugin.runtime('nimble').encounters.ensureActive().id;
		plugin.runtime('nimble').encounters.addParty(id);
		await plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin Boss').monster, 'Bestiary/Goblin Boss.md', 1);
		await plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Krogg, Goblin King').monster, undefined, 1);
	});
	await o.page.waitForTimeout(300);
	const action = o.page.locator(`${T} .round-action`);
	assert.equal(await action.textContent(), 'Heroes go first');
	assert.equal(await o.page.locator(`${T} .turn-segmented`).count(), 0, 'no side switch before combat');

	// Calculator by tapping: starts on Damage, switch to Heal, preview, apply.
	await typeHp(o, 'Aria', '6');
	await (await onCard(o, 'Aria')).locator('.hp-display').click();
	const pad = o.page.locator('.ev-hp-pad');
	assert.equal(await pad.locator('.hp-pad-mode.is-active').textContent(), 'Damage');
	await pad.locator('.hp-pad-mode', { hasText: 'Heal' }).click();
	for (const k of ['3']) await pad.locator('.hp-pad-keys button', { hasText: exact(k) }).click();
	assert.match(await pad.locator('.hp-pad-preview').textContent(), /→ 7\/10/);
	assert.equal(await pad.locator('.hp-pad-apply').textContent(), 'Heal 3');
	await pad.locator('.hp-pad-apply').click();
	assert.equal((await creatures(o)).find(c => c.label === 'Aria').hp, 7);
	assert.equal(await o.page.locator('.ev-hp-pad').count(), 0, 'closes after applying');

	// Crit toggle on a monster with armor shows the working.
	// The only Goblin Boss and the only Krogg: shown without their numbers.
	await card(o, 'Goblin Boss').locator('.hp-display').click();
	await o.page.keyboard.type('8');
	await pad.locator('.hp-pad-crit').click();
	assert.match(await pad.locator('.hp-pad-preview').textContent(), /crit ignores armor/);
	await o.page.keyboard.press('Escape');

	// Start: nobody is on the card until a hero speaks up.
	await action.click();
	assert.equal(await action.textContent(), "Monsters' turn");
	assert.equal(await o.page.locator(`${T} .turn-segmented .phase-pill`).count(), 2);
	assert.match(await o.page.locator(`${T} .phase-pill.phase-heroes .phase-pill-count`).textContent(), /0 of 2 done/);
	assert.equal(await o.page.locator(`${T} .ev-card.is-empty`).count(), 1);
	// Aria goes: Done turns the card to the legendary monster, which acts after each hero.
	await onCard(o, 'Aria');
	assert.match(await action.textContent(), /^Done · Krogg acts$/);
	await action.click();
	const beat = o.page.locator(`${T} .ev-card.is-beat`);
	await beat.waitFor({ timeout: 2000 });
	assert.match(await beat.locator('.ev-card-kicker').textContent(), /After Aria's turn/);
	assert.match(await beat.locator('.nimble-card-menu-h').first().textContent(), /After each hero.s turn, choose one/);
	assert.equal(await beat.locator('.nimble-card-act').count(), 2);
	await beat.locator('.nimble-card-act strong', { hasText: 'Crack Skulls' }).click();
	await o.waitFor(async () => (await beat.locator('.nimble-card-act.is-used').count()) === 1, { what: 'the used action marked' });
	assert.equal(await action.textContent(), 'Back to heroes');
	await action.click();
	assert.equal(await o.page.locator(`${T} .ev-card.is-empty`).count(), 1, 'back to the heroes, nobody assumed');
	assert.equal(await o.page.locator(`${T} .tracker-prompt`).count(), 0, 'no legendary helper card any more');

	// The card's stat block button opens their sheet over the tracker, with the fight's state.
	const Q = '.modal.ev-record-modal';
	const krogg = (await creatures(o)).find(c => c.label.startsWith('Krogg'));
	await (await onCard(o, 'Krogg, Goblin King')).locator('.ev-card-sheet').click();
	await o.waitFor(async () => (await o.page.locator(Q).count()) === 1, { what: 'the quick look' });
	assert.equal(await o.page.locator(`${Q} .ev-stat-block .monster-name`).textContent(), 'Krogg, Goblin King');
	assert.match(await o.page.locator(`${Q} .record-sub`).textContent(), /Legendary|Solo/);
	assert.equal(await o.page.locator(`${Q} .record-btn`, { hasText: 'Open in compendium' }).count(), 1);
	// The strip is the sheet's own HP bar (tap it for the calculator), action dots, Wounds and turn pill.
	await o.page.locator(`${Q} .record-strip .ns-meter.is-hp .ns-meter-bar`).click();
	await o.page.keyboard.type('10');
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(200);
	assert.equal((await creatures(o)).find(c => c.label === krogg.label).hp, krogg.hp - 10, 'HP from the modal');
	await o.waitFor(async () => (await o.page.locator(`${Q} .record-strip .ns-meter-nums:not(.is-on-fill) .ns-meter-cur`).textContent()) === String(krogg.hp - 10), { what: 'the strip stays live' });
	assert.equal(await o.page.locator(`${Q} .record-strip .ns-action-dot`).count(), 0, 'no action dots for a monster');
	await o.page.locator(`${Q} .record-strip .ns-actions-end`).click();
	assert.equal((await creatures(o)).find(c => c.label === krogg.label).done, true);
	await o.page.keyboard.press('Escape');
	assert.equal(await o.page.locator(Q).count(), 0);

	// A hero's quick look: the sheet's round Wound pips (last a skull) and action dots, one step a tap.
	await (await onCard(o, 'Bram')).locator('.ev-card-sheet').click();
	await o.waitFor(async () => (await o.page.locator(`${Q} .record-strip .ns-wounds .ns-pip`).count()) > 0, { what: 'hero pips' });
	assert.equal(await o.page.locator(`${Q} .record-strip .ns-pip.is-skull`).count(), 1);
	await o.page.locator(`${Q} .record-strip .ns-wounds .ns-pip`).first().click();
	await o.waitFor(async () => (await creatures(o)).find(c => c.label === 'Bram').wounds === 1, { what: 'a Wound' });
	await o.page.locator(`${Q} .record-strip .ns-wounds .ns-pip`).last().click();
	await o.waitFor(async () => (await creatures(o)).find(c => c.label === 'Bram').wounds === 2, { what: 'one more Wound, not the skull' });
	const bramActions = () => o.eval((app, plugin) => plugin.runtime('nimble').encounters.active.creatures.find(c => c.label === 'Bram').actions ?? 3);
	const before = await bramActions();
	await o.page.locator(`${Q} .record-strip .ns-action-dot`).first().click();
	await o.waitFor(async () => (await bramActions()) === before - 1, { what: 'one action spent' });
	await o.page.waitForTimeout(600); // the dot shrinks out
	await o.page.locator(`${Q} .record-strip`).screenshot({ path: join(ARTIFACTS, 'quick-look-hero-strip.png') });
	const bad = await o.page.evaluate(pillOffenders, { root: `${Q} .record-strip`, tolerance: 1, selectors: PILL_SELECTORS });
	assert.deepEqual(bad, [], 'misaligned pills in the strip');
	await o.page.keyboard.press('Escape');

	// End combat (the ⋯ menu): no callout, just Resume / New fight. HP is kept.
	const endCombat = async () => { await o.page.locator(`${T} .tracker-more`).click(); await o.page.locator('.menu .menu-item', { hasText: 'End combat' }).click(); await o.page.waitForTimeout(150); };
	await endCombat();
	assert.equal((await encounter(o)).phase, 'setup');
	assert.equal(await o.page.locator(`${T} .tracker-prompt`).count(), 0, 'no "combat over" callout');
	assert.equal(await action.textContent(), 'Resume round 1');
	assert.equal((await creatures(o)).find(c => c.label === 'Aria').hp, 7);
	await action.click();
	assert.deepEqual(await encounter(o).then(e => [e.round, e.phase]), [1, 'heroes'], 'resumes where it stopped');
	await endCombat();
	await o.page.locator(`${T} .tracker-new-fight`).click();
	assert.equal(await action.textContent(), "Monsters' turn", 'New fight starts round 1');
	assert.equal((await encounter(o)).round, 1);

	// Save the fight to a note; the note resumes it, and the source block offers Resume.
	await o.eval(async (app, plugin) => {
		for (const f of ['Fights/Saved fight test.md', 'Saved fight test.md']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); }
		await app.vault.create('Saved fight test.md', '```nimble-encounter\nname: Current Encounter\nmonsters:\n- 1 Goblin\n```\n');
		plugin.runtime('nimble').encounters.active.sourcePath = 'Saved fight test.md';
	});
	await o.page.locator(`${T} .tracker-more`).click();
	await o.page.locator('.menu .menu-item', { hasText: 'Save fight to a note' }).click();
	await o.waitFor(() => o.eval((app) => !!app.vault.getAbstractFileByPath('Fights/Saved fight test - Current Encounter.md')), { what: 'the fight note' });
	const note = await o.eval((app) => app.vault.adapter.read('Fights/Saved fight test - Current Encounter.md'));
	assert.match(note, /nimble: combat/);
	assert.match(note, /\| Aria \| 7\/10 \|/, 'the digest lists everyone');
	await typeHp(o, 'Aria', '5');
	await o.openFile('Saved fight test.md', 'preview');
	await o.eval((app, plugin) => plugin.rerenderNotes());
	const resume = o.page.locator(`${R} .encounter-resume`);
	await o.waitFor(async () => (await resume.count()) === 1, { what: 'Resume on the encounter block' });
	await resume.click();
	// There's a fight with damage in the tracker, so it asks before replacing it; Cancel leaves it alone.
	const replace = o.page.locator('.modal-container .modal', { hasText: 'Replace "Current Encounter"?' });
	await replace.waitFor();
	await replace.locator('button', { hasText: exact('Cancel') }).click();
	await o.page.waitForTimeout(200);
	assert.equal((await creatures(o)).find(c => c.label === 'Aria').hp, 2, 'cancelled: the fight in the tracker is untouched');
	await resume.click();
	await replace.waitFor();
	await replace.locator('button', { hasText: exact('Replace') }).click();
	await o.page.waitForTimeout(300);
	assert.equal((await creatures(o)).find(c => c.label === 'Aria').hp, 7, 'restored from the save');
	await o.openFile('Fights/Saved fight test - Current Encounter.md', 'preview');
	assert.equal(await o.page.locator(`${R} .nimble-fight-card .nimble-fight-resume`).count(), 1, 'the note renders a Resume card');
});

test('typed damage, healing and set; invalid input is flagged', async (o) => {
	await resetEncounter(o);
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin').monster, 'Bestiary/Goblin.md'));
	const row = card(o, 'Goblin');
	await typeHp(o, 'Goblin', '5');
	assert.equal((await creatures(o))[0].hp, 7);
	await typeHp(o, 'Goblin', '+3');
	assert.equal((await creatures(o))[0].hp, 10);
	await typeHp(o, 'Goblin', '=2');
	assert.equal((await creatures(o))[0].hp, 2);
	assert.ok(await row.evaluate(el => el.classList.contains('hp-critical')));
	assert.equal(await row.locator('.hp-display').textContent(), '2/12');
	// The calculator ignores keys it doesn't know, won't apply nothing, and Escape closes it.
	await row.locator('.hp-display').click();
	await o.page.keyboard.type('lots');
	await o.page.keyboard.press('Enter');
	assert.equal(await o.page.locator('.ev-hp-pad').count(), 1, 'nothing to apply: the calculator stays open');
	assert.equal((await creatures(o))[0].hp, 2);
	await o.page.keyboard.press('Escape');
	assert.equal(await o.page.locator('.ev-hp-pad').count(), 0);
	assert.equal(await row.locator('.hp-display').textContent(), '2/12', 'the HP button never changes size or swaps out');

	// Down at 0 HP, and back up.
	await typeHp(o, 'Goblin', '5');
	assert.equal((await creatures(o))[0].hp, 0);
	assert.ok(await row.evaluate(el => el.classList.contains('is-down')));
	assert.match(await row.locator('.conditions-row').textContent(), /Defeated/);
	await typeHp(o, 'Goblin', '+5');
	assert.equal((await creatures(o))[0].hp, 5);
});

test('damage rules: armor, crits, minions and hero Wounds', async (o) => {
	await resetEncounter(o, { party: PARTY.slice(0, 1) });
	await o.eval((app, plugin) => {
		plugin.runtime('nimble').encounters.addParty();
		plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin Boss').monster, 'Bestiary/Goblin Boss.md');
		plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin Minion').monster, undefined, 3);
	});
	await o.page.waitForTimeout(150);

	// Medium armor takes 10 off a normal hit, with the working shown.
	await typeHp(o, 'Goblin Boss', '15');
	let boss = (await creatures(o)).find(c => c.label === 'Goblin Boss-1');
	assert.equal(boss.hp, 31);
	assert.equal(await card(o, 'Goblin Boss').locator('.creature-flash').textContent(), '15 − 10 (Medium armor) = 5');
	assert.equal(await card(o, 'Goblin Boss').locator('.hp-display').textContent(), '31/36');
	// A crit ignores armor.
	await typeHp(o, 'Goblin Boss', '15!');
	boss = (await creatures(o)).find(c => c.label === 'Goblin Boss-1');
	assert.equal(boss.hp, 16);
	assert.equal(await card(o, 'Goblin Boss').locator('.creature-flash').textContent(), '15 (crit ignores armor) = 15');
	// A hit smaller than the armor does nothing.
	await typeHp(o, 'Goblin Boss', '8');
	assert.equal((await creatures(o)).find(c => c.label === 'Goblin Boss-1').hp, 16);
	// Vulnerable adds 10 on top.
	await typeHp(o, 'Goblin Boss', '10v');
	assert.equal((await creatures(o)).find(c => c.label === 'Goblin Boss-1').hp, 6);

	// Any hit drops one minion.
	await typeHp(o, 'Goblin Minion', '5');
	let minions = (await creatures(o)).find(c => c.label === 'Goblin Minion');
	assert.equal(minions.alive, 2);
	await onCard(o, 'Goblin Minion');
	assert.equal(await card(o, 'Goblin Minion').locator('.minion-pip.is-on').count(), 2);
	assert.equal(await card(o, 'Goblin Minion').locator('.hp-display').textContent(), '2/3');
	// Clicking a pip drops one too, and a lit-off pip brings one back.
	await card(o, 'Goblin Minion').locator('.minion-pip.is-on').first().click();
	assert.equal((await creatures(o)).find(c => c.label === 'Goblin Minion').alive, 1);
	await card(o, 'Goblin Minion').locator('.minion-pip:not(.is-on)').first().click();
	assert.equal((await creatures(o)).find(c => c.label === 'Goblin Minion').alive, 2);
	// Overkill: 12 damage against d6 minions drops two.
	await typeHp(o, 'Goblin Minion', '12');
	minions = (await creatures(o)).find(c => c.label === 'Goblin Minion');
	assert.equal(minions.alive, 0);
	assert.ok(await card(o, 'Goblin Minion').evaluate(el => el.classList.contains('is-down')));

	// A hero hit to 0 is Dying with a Wound.
	await typeHp(o, 'Aria', '12');
	let aria = (await creatures(o)).find(c => c.label === 'Aria');
	assert.equal(aria.hp, 0);
	assert.equal(aria.wounds, 1);
	await onCard(o, 'Aria');
	assert.equal(await card(o, 'Aria').locator('.wound-pip.is-on').count(), 1);
	assert.equal(await card(o, 'Aria').locator('.wound-pip').count(), 6);
	assert.match(await card(o, 'Aria').locator('.nimble-card-dying').textContent(), /Dying · 1 of 6 Wounds/);
	// Hit again while Dying: two more Wounds (three on a crit).
	await typeHp(o, 'Aria', '3');
	aria = (await creatures(o)).find(c => c.label === 'Aria');
	assert.equal(aria.wounds, 3);
	assert.equal(await card(o, 'Aria').locator('.wound-pip.is-on').count(), 3);
	// Healing ends Dying.
	await typeHp(o, 'Aria', '+4');
	assert.equal((await creatures(o)).find(c => c.label === 'Aria').hp, 4);
	assert.equal(await card(o, 'Aria').locator('.nimble-card-dying').count(), 0);
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-tracker-damage.png') });
});

test('conditions: add from picker, Escape closes it, remove with ×', async (o) => {
	await resetEncounter(o);
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin').monster));
	const row = await onCard(o, 'Goblin');
	await row.locator('.add-condition-btn').click();
	await pickOption(o, 'Prone').click();
	assert.deepEqual((await creatures(o))[0].conditions, [{ name: 'Prone' }]);
	assert.equal(await o.page.locator('.condition-picker').count(), 0);
	await row.locator('.add-condition-btn').click();
	assert.equal(await o.page.locator('.condition-picker').count(), 1);
	assert.equal(await o.page.locator('.condition-picker .condition-option.is-applied[aria-label="Prone"]').count(), 1);
	// Each row says what the condition does, in a line.
	assert.match(await pickOption(o, 'Prone').locator('.condition-option-text small').textContent(), /\w/);
	// The search box has focus, and typing filters the list.
	await o.waitFor(() => o.page.evaluate(() => document.activeElement?.classList.contains('condition-search')), { timeout: 2000, what: 'condition search to take focus' });
	await o.page.keyboard.type('fri');
	assert.deepEqual(await o.page.locator('.condition-picker .condition-option-name').allTextContents(), ['Frightened']);
	await o.page.keyboard.press('Escape');
	assert.equal(await o.page.locator('.condition-picker').count(), 0);
	await row.locator('.condition-tag', { hasText: 'Prone' }).locator('.remove-condition').click();
	assert.deepEqual((await creatures(o))[0].conditions, []);
});

test('conditions: durations count down at end of turn, X values, chip editor', async (o) => {
	await resetEncounter(o);
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin').monster));
	let row = await onCard(o, 'Goblin');

	// Dazed for 1 round.
	await row.locator('.add-condition-btn').click();
	await o.page.locator('.condition-picker .ev-segmented button', { hasText: '1 rd' }).click();
	assert.equal(await o.page.locator('.condition-picker .ev-segmented button.is-active').textContent(), '1 rd');
	await pickOption(o, 'Dazed').click();
	assert.deepEqual((await creatures(o))[0].conditions, [{ name: 'Dazed', rounds: 1 }]);
	const dazed = row.locator('.condition-tag', { hasText: 'Dazed' });
	assert.equal(await dazed.locator('.condition-rounds').textContent(), '1');
	// Ending the goblin's turn wears it off.
	await creatureMenu(o, 'Goblin', 'Mark turn done');
	assert.deepEqual((await creatures(o))[0].conditions, []);
	assert.equal(await row.locator('.condition-tag:not(.auto-condition)').count(), 0);
	assert.ok((await notices(o)).some(n => /^Goblin: Dazed wore off/.test(n)));

	// Empowered asks for X.
	row = await onCard(o, 'Goblin');
	await row.locator('.add-condition-btn').click();
	await pickOption(o, 'Empowered').click();
	assert.equal(await o.page.locator('.condition-picker .condition-value-row').isVisible(), true);
	assert.match(await o.page.locator('.condition-picker .condition-value-row').textContent(), /Empowered X =/);
	assert.deepEqual((await creatures(o))[0].conditions, []);
	await o.page.locator('.condition-picker .condition-value-row button', { hasText: exact('2') }).click();
	assert.deepEqual((await creatures(o))[0].conditions, [{ name: 'Empowered', value: 2 }]);
	const empowered = row.locator('.condition-tag', { hasText: 'Empowered' });
	assert.match(await empowered.textContent(), /^Empowered 2/);

	// Clicking a chip opens its editor: change the duration and X.
	await empowered.click();
	const editor = o.page.locator('.ev-popover.condition-editor');
	await editor.waitFor({ timeout: 2000 });
	assert.equal(await editor.locator('.popover-title').textContent(), 'Empowered 2');
	// Lasts: Rounds, then up to 3 (each change applies as it's made).
	await editor.locator('.ev-cond-lasts button', { hasText: 'Rounds' }).click();
	assert.deepEqual((await creatures(o))[0].conditions, [{ name: 'Empowered', value: 2, rounds: 1 }]);
	await editor.locator('.ev-stepper button[aria-label="More rounds"]').click();
	await editor.locator('.ev-stepper button[aria-label="More rounds"]').click();
	assert.deepEqual((await creatures(o))[0].conditions, [{ name: 'Empowered', value: 2, rounds: 3 }]);
	await o.page.keyboard.press('Escape');
	await row.locator('.condition-tag', { hasText: 'Empowered' }).click();
	await o.page.locator('.ev-popover.condition-editor button', { hasText: exact('4') }).click();
	assert.deepEqual((await creatures(o))[0].conditions, [{ name: 'Empowered', value: 4, rounds: 3 }]);
	assert.equal(await row.locator('.condition-tag', { hasText: 'Empowered' }).locator('.condition-rounds').textContent(), '3');

	// × removes it.
	await row.locator('.condition-tag', { hasText: 'Empowered' }).locator('.remove-condition').click();
	assert.deepEqual((await creatures(o))[0].conditions, []);
	assert.equal(await o.page.locator('.ev-popover').count(), 0);
});

test('monster roll damage: a Bloodied prompt\'s dice offer the heroes, only with the setting on', async (o) => {
	await resetEncounter(o, { party: PARTY });
	await o.eval(async (app, plugin) => {
		plugin.settings.dice3d = false;
		plugin.settings.applyMonsterRollDamage = false;
		plugin.runtime('nimble').encounters.addParty();
		await plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Young Red Dragon').monster);
	});
	await o.page.waitForTimeout(150);
	const list = o.page.locator('.ev-popover.nimble-roll-damage');
	try {
		await typeHp(o, 'Young Red Dragon', '100');
		const die = o.page.locator(`${T} .tracker-prompt.prompt-bloodied .ev-dice-roll`);
		await die.click();
		await o.page.waitForTimeout(200);
		assert.equal(await list.count(), 0, 'nothing to pick with the setting off');

		await o.eval((app, plugin) => { plugin.settings.applyMonsterRollDamage = true; });
		await die.click();
		await list.waitFor({ timeout: 3000 });
		// 2d12 to all enemies: one roll, then each hero in turn.
		const total = (await o.eval((app, plugin) => plugin.settings.rollLog))[0].total;
		assert.equal(await list.locator('.nimble-rd-total').textContent(), `${total} damage`);
		for (const name of ['Bram', 'Aria']) await list.locator('.nimble-rd-hero', { hasText: name }).click();
		assert.equal(await list.count(), 0, 'closes once everyone is hit');
		const party = await creatures(o);
		assert.equal(party.find(c => c.label === 'Bram').hp, Math.max(0, 20 - total));
		assert.equal(party.find(c => c.label === 'Aria').hp, Math.max(0, 10 - total));
	} finally {
		await o.eval((app, plugin) => { plugin.settings.applyMonsterRollDamage = false; });
	}
});

test('legendary: Bloodied and Last Stand prompts, acts after each hero', async (o) => {
	await resetEncounter(o, { party: PARTY });
	await o.eval((app, plugin) => {
		plugin.runtime('nimble').encounters.addParty();
		plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Young Red Dragon').monster);
	});
	await o.page.waitForTimeout(150);
	// Saved as Young Red Dragon-1, shown without the number while it's the only one.
	const saved = 'Young Red Dragon-1';
	const label = 'Young Red Dragon';
	const row = await onCard(o, label);
	assert.equal(await row.locator('.hp-display').textContent(), '180/180');
	assert.match(await row.locator('.legendary-line').textContent(), /Bloodied at 90/);
	assert.equal(await row.locator('.creature-meta .armor-chip.is-defense').count(), 1, 'its Defense 10 shield');

	// Past half: a Bloodied prompt with the monster's Bloodied text. 100 − Defense 10 leaves 90.
	await typeHp(o, label, '100');
	const bloodied = o.page.locator(`${T} .tracker-prompt.prompt-bloodied`);
	assert.equal(await bloodied.locator('.prompt-title').textContent(), `${label} is Bloodied`);
	assert.match(await bloodied.locator('.prompt-text').textContent(), /2d12 to all enemies/);
	assert.equal(await bloodied.locator('.ev-dice-roll').count(), 1);
	assert.equal(await row.locator('.nimble-phase-chip.is-on').textContent(), 'Bloodied');
	assert.equal(await notices(o).then(n => n.filter(t => /Bloodied/.test(t)).length), 0, 'Bloodied is a tracker prompt, not a Notice');

	// To 0: Last Stand prompt; Apply gives the final damage pool and takes its Defense away.
	await typeHp(o, label, '200');
	const last = o.page.locator(`${T} .tracker-prompt.prompt-laststand`);
	assert.equal(await last.locator('.prompt-title').textContent(), `${label}: Last Stand!`);
	assert.match(await last.locator('.prompt-text').textContent(), /60 more damage and it dies/);
	assert.equal(await row.locator('.laststand-btn').count(), 1);
	// Not defeated yet: it's waiting on its Last Stand.
	assert.match(await row.locator('.conditions-row').textContent(), /Last Stand ready/);
	assert.ok(!(await row.evaluate(el => el.classList.contains('is-down'))));
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-tracker-solo.png') });
	await last.locator('.prompt-action', { hasText: 'Apply: 60 more damage to finish' }).click();
	let dragon = (await creatures(o)).find(c => c.label === saved);
	assert.equal(dragon.hp, 60);
	assert.equal(dragon.armor, 'none');
	assert.equal(dragon.lastStand, true);
	assert.equal(await last.count(), 0);
	assert.equal(await row.locator('.laststand-btn').count(), 0);
	assert.equal(await row.locator('.nimble-phase-chip.is-on').textContent(), 'Last Stand');
	assert.equal(await row.locator('.creature-meta .armor-chip.is-defense').count(), 0, 'Defense lost');
	// Hits land in full now.
	await typeHp(o, label, '15');
	dragon = (await creatures(o)).find(c => c.label === saved);
	assert.equal(dragon.hp, 45);

});

test('rename, round counter, clear all', async (o) => {
	await resetEncounter(o);
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin').monster));
	await creatureMenu(o, 'Goblin', 'Rename');
	await o.page.locator(`${T} .label-edit-input`).waitFor({ timeout: 2000 });
	await o.page.keyboard.press('Meta+A');
	await o.page.keyboard.type('Sneaky Pete');
	await o.page.keyboard.press('Enter');
	assert.equal((await creatures(o))[0].label, 'Sneaky Pete');

	assert.equal(await o.page.locator(`${T} .round-label`).textContent(), 'Setting up', 'no round until combat starts');
	await o.page.locator(`${T} .round-action`).click();
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:next-round'));
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:next-round'));
	assert.equal(await o.page.locator(`${T} .round-label`).textContent(), 'Round 3');
	await o.page.locator(`${T} .tracker-more`).click();
	await o.page.locator('.menu .menu-item', { hasText: 'Back to round 2' }).click();
	assert.equal(await o.page.locator(`${T} .round-label`).textContent(), 'Round 2');
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:next-round'));
	assert.equal(await o.page.locator(`${T} .round-label`).textContent(), 'Round 3');

	// Encounter options menu → Clear encounter → confirm in the dialog.
	await o.page.locator(`${T} .encounter-header [aria-label="Encounter options"]`).click();
	await o.page.locator('.menu .menu-item', { hasText: 'Clear encounter' }).click();
	await o.page.locator('.modal-container button', { hasText: exact('Clear') }).click();
	await o.page.waitForTimeout(150);
	assert.equal((await creatures(o)).length, 0);
	assert.equal(await o.page.locator(`${T} .round-label`).count(), 0, 'back to setup');
	assert.match(await o.page.locator(`${T} .empty-message`).textContent(), /No one here yet/);
});

test('creature menu: view stat block, duplicate, add note', async (o) => {
	await resetEncounter(o);
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Goblin Boss').monster, 'Bestiary/Goblin Boss.md'));
	await creatureMenu(o, 'Goblin Boss', 'View stat block');
	const Q = '.modal.ev-record-modal';
	// The only Goblin Boss: shown without its number.
	assert.equal(await o.page.locator(`${Q} .record-title`).textContent(), 'Goblin Boss');
	assert.equal(await o.page.locator(`${Q} .ev-stat-block .monster-name`).textContent(), 'Goblin Boss');
	await o.page.keyboard.press('Escape');
	assert.equal(await o.page.locator(Q).count(), 0);

	await creatureMenu(o, 'Goblin Boss', 'Duplicate');
	assert.deepEqual((await creatures(o)).map(c => c.label), ['Goblin Boss-1', 'Goblin Boss-2']);
	// Two of them now: both numbered.
	assert.equal(await card(o, 'Goblin Boss-1').count(), 1);

	// A real Obsidian modal (window.prompt doesn't exist in Electron).
	await creatureMenu(o, 'Goblin Boss-2', 'Add note');
	await o.page.locator('.modal .nimble-note-input').fill('Holds the key');
	await o.page.locator('.modal button', { hasText: 'Save' }).click();
	assert.equal(await card(o, 'Goblin Boss-2').locator('.creature-note').textContent(), 'Holds the key');
});
