// Character sheet

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pillOffenders, PILL_SELECTORS } from '../align.mjs';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, S, resetEncounter, exact, SHEET_NOTE, sheetFm, setTheme, camp, rollThrough, withSheetNote, sheetFmOf, waitFmAt, waitFm } from '../lib/helpers.mjs';

test('character sheet: renders from frontmatter, rolls a save, takes damage, adds an item through the picker', async (o) => {
	await resetEncounter(o);
	await withSheetNote(o, async () => {
		await o.openFile(SHEET_NOTE);
		const p = o.page;
		const sheet = p.locator(`${R} .ev-sheet`);
		await sheet.waitFor();
		const info = await p.evaluate((R) => {
			const s = document.querySelector(`${R} .ev-sheet`);
			const txt = (sel) => [...s.querySelectorAll(sel)].map(e => e.textContent.trim());
			return {
				name: s.querySelector('.ns-name')?.textContent,
				line: s.querySelector('.ns-line')?.textContent,
				stats: txt('.ns-stat-value'),
				// The stat's name (its ▲ / ▼ badge is a child of the label).
				adv: [...s.querySelectorAll('.ns-stat.is-adv .ns-stat-label')].map(e => e.firstChild.textContent.trim()),
				dis: [...s.querySelectorAll('.ns-stat.is-dis .ns-stat-label')].map(e => e.firstChild.textContent.trim()),
				// The save marks are the official sheet's triangles: filled above a stat for its ▲ save, below for its ▼ one,
				// centred on the stat's box.
				saveMarks: [...s.querySelectorAll('.ns-stat .ns-tri.is-on')].map(t => {
					const b = t.closest('.ns-stat-box').getBoundingClientRect();
					const r = t.getBoundingClientRect();
					const stat = t.closest('.ns-stat').querySelector('.ns-stat-label').textContent;
					return { dir: t.classList.contains('is-up') ? '▲' : '▼', stat, dx: Math.abs((r.left + r.right) / 2 - (b.left + b.right) / 2), edge: t.classList.contains('is-up') ? r.top - b.top : b.bottom - r.bottom };
				}),
				tris: s.querySelectorAll('.ns-stat .ns-tri').length,
				hp: s.querySelector('.ns-hp-cur')?.textContent + '/' + s.querySelector('.ns-hp-max')?.textContent,
				armor: s.querySelector('.ns-box-armor .ns-box-value')?.textContent,
				wounds: s.querySelectorAll('.ns-pip').length,
				woundsOn: s.querySelectorAll('.ns-pip.is-on').length,
				skills: txt('.ns-skill-total'),
				tabs: txt('.ns-tab-label'),
				conds: txt('.ns-cond-name'),
				attacks: txt('.ns-row.is-weapon .ns-roll'),
				propsHidden: [...document.querySelectorAll(`${R} .metadata-container`)].every(m => getComputedStyle(m).display === 'none'),
				inner: s.innerHTML.includes('<script'),
			};
		}, R);
		assert.equal(info.name, 'Thorga Ironbrow');
		assert.equal(info.line, 'Dwarf · Berserker · Level 3');
		assert.deepEqual(info.stats, ['2', '2', '−1', '0'], 'stats as the official sheet prints them');
		assert.deepEqual(info.adv, ['STR']);
		assert.deepEqual(info.dis, ['INT']);
		assert.deepEqual(info.saveMarks.map(m => `${m.dir}${m.stat}`), ['▲STR', '▼INT'], 'filled marks only for the advantaged and disadvantaged saves');
		assert.equal(info.tris, 8, 'every stat has both marks (outlines when not its save)');
		for (const m of info.saveMarks) assert.ok(m.dx < 0.6 && Math.abs(m.edge) < 0.6, `${m.dir} sits centred on its box's edge: ${JSON.stringify(m)}`);
		assert.equal(info.hp, '20/32');
		assert.equal(info.armor, '8', 'Rusty Mail 6+DEX (max 2)');
		assert.equal(info.wounds, 7, 'Dwarf: +1 max Wounds');
		assert.equal(info.woundsOn, 1);
		assert.equal(info.skills[6], '+6', 'Might: STR 2 + 2 points + 2 Berserker Skilled Hero');
		assert.deepEqual(info.tabs, ['Actions', 'Features', 'Inventory', 'Notes']);
		assert.deepEqual(info.conds, ['Dazed']);
		assert.deepEqual(info.attacks, ['1d10 + 2', '1d6 + 2']);
		// Damage buttons say the damage type with an icon, not a die (the dice are on the button).
		assert.deepEqual(await sheet.locator('.ns-row.is-weapon .ns-roll').evaluateAll(bs => bs.map(b => !!b.querySelector('.ns-dmg-t svg'))), [true, true], 'damage type icons');
		// The sheet wears Nimble's look.
		assert.ok(await sheet.evaluate(el => el.classList.contains('ev-sys-nimble')), 'the sheet carries .ev-sys-nimble');
		assert.ok(info.propsHidden, 'the Properties box is hidden on character notes');
		await p.screenshot({ path: join(ARTIFACTS, 'sheet-desktop-light.png') });
		await sheet.locator('.ns-stats').screenshot({ path: join(ARTIFACTS, 'sheet-stats.png') });

		// Show properties, then hide them again.
		await sheet.locator('.ns-head-actions [aria-label="Show properties"]').click();
		await p.waitForTimeout(150);
		assert.ok(await p.evaluate((R) => [...document.querySelectorAll(`${R} .metadata-container`)].some(m => getComputedStyle(m).display !== 'none'), R), 'properties shown');
		await sheet.locator('.ns-head-actions [aria-label="Hide properties"]').click();

		// A STR save: the roll dialog starts at advantage (Berserker ▲); roll it, labelled with the hero.
		await sheet.locator('.ns-stat.is-adv .ns-stat-box').click();
		const dlg = p.locator('.modal.ev-roll-dialog');
		await dlg.waitFor();
		// It opens on a STR check: no advantage (that's for saves).
		assert.equal(await dlg.locator('.rd-mode-btn.is-on').innerText(), 'Check');
		assert.equal(await dlg.locator('.modal-title').textContent(), 'Thorga Ironbrow: STR check');
		assert.equal(await dlg.locator('.rd-edge-value').textContent(), 'Normal');
		// Save: STR is Thorga's ▲ save, so it goes to advantage. Nothing moves when you switch.
		const h0 = await dlg.evaluate(el => el.getBoundingClientRect().height);
		await dlg.locator('.rd-mode-btn', { hasText: 'Save' }).click();
		assert.equal(await dlg.evaluate(el => el.getBoundingClientRect().height), h0, 'the dialog keeps its height switching Check → Save');
		assert.equal(await dlg.locator('.modal-title').textContent(), 'Thorga Ironbrow: STR save');
		assert.equal(await dlg.locator('.rd-edge-value').textContent(), 'Advantage');
		assert.equal(await dlg.locator('.rd-seg-btn.is-on').textContent(), '+1');
		await dlg.screenshot({ path: join(ARTIFACTS, 'roll-dialog-advantage.png') });
		const segBad = await p.evaluate(pillOffenders, { root: '.modal.ev-roll-dialog', tolerance: 1, selectors: PILL_SELECTORS });
		assert.deepEqual(segBad, [], 'misaligned pills in the roll dialog');
		await dlg.locator('.rd-roll').click();
		await o.waitFor(() => o.eval((app, plugin) => plugin.settings.rollLog[0]?.label ?? null), { what: 'a save in the roll log' });
		const save = (await o.eval((app, plugin) => plugin.settings.rollLog))[0];
		assert.match(save.label, /^Thorga Ironbrow: STR save/);
		assert.equal(save.expression, '1d20+2 adv 1');
		const [kept, dropped] = save.detail.match(/^\[(\d+)\] \(dropped (\d+)\)/).slice(1).map(Number);
		assert.ok(kept >= dropped, 'keeps the higher d20');
		assert.equal(save.total, kept + 2);

		// A skill check and an attack roll.
		await sheet.locator('.ns-skill', { hasText: 'Might' }).click();
		await rollThrough(o);
		await o.waitFor(async () => /Thorga Ironbrow: Might check/.test((await o.eval((app, plugin) => plugin.settings.rollLog[0]?.label)) ?? ''), { what: 'the Might check logged' });
		await sheet.locator('.ns-row.is-weapon', { hasText: 'Battleaxe' }).locator('.ns-roll').click();
		await rollThrough(o);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.settings.rollLog[0]?.label)) === 'Thorga Ironbrow: Battleaxe', { what: 'the Battleaxe roll logged' });

		// Damage through the HP pad: 5 off 20.
		await sheet.locator('.ns-hp').click();
		await p.locator('.ev-hp-pad').waitFor();
		await p.keyboard.type('5');
		await p.keyboard.press('Enter');
		let fm = await waitFm(o, f => f.hp === 15, 'hp 15 in the frontmatter');
		assert.equal(fm.hp, 15);
		await p.waitForFunction((R) => document.querySelector(`${R} .ns-hp-cur`)?.textContent === '15', R);

		// Conditions: + Add opens the trackers' picker, without timing; Prone goes on, × takes Dazed off.
		await sheet.locator('.ns-cond-add').click();
		const picker = p.locator('.condition-picker');
		await picker.waitFor();
		assert.equal(await picker.locator('.ev-segmented').count(), 0, 'no Lasts row on a sheet');
		await picker.locator('button.condition-option[aria-label="Prone"]').click();
		await waitFm(o, f => JSON.stringify(f.conditions) === '["Dazed","Prone"]', 'Prone on');
		await sheet.locator('.ns-cond-x[aria-label="Remove Dazed"]').click();
		await waitFm(o, f => JSON.stringify(f.conditions) === '["Prone"]', 'Dazed off');
		// Reaching the row scrolled the note; the press below is by position, so bring the HP bar back.
		await sheet.locator('.ns-hp').scrollIntoViewIfNeeded();

		// A tap that spans a redraw still lands. Press the bar, change the note while the button is down (the sheet
		// would redraw and replace the bar under it), release: the keypad opens, then the sheet catches up.
		await p.evaluate((R) => {
			const bar = document.querySelector(`${R} .ns-hp`);
			bar.dataset.e2eOld = '1';
			// What happened, if this fails: pointer events and when the bar went.
			const t0 = performance.now(), log = (window.__evTap = []);
			for (const t of ['pointerdown', 'pointerup', 'pointercancel']) document.addEventListener(t, (e) => log.push(`${Math.round(performance.now() - t0)}ms ${t} ${e.pointerType} primary=${e.isPrimary} on ${e.target?.className?.baseVal ?? e.target?.className}`), { capture: true });
			new MutationObserver((_m, obs) => { if (!bar.isConnected) { log.push(`${Math.round(performance.now() - t0)}ms bar replaced`); obs.disconnect(); } }).observe(document.body, { childList: true, subtree: true });
		}, R);
		const hpBox = await sheet.locator('.ns-hp').boundingBox();
		await p.mouse.move(hpBox.x + hpBox.width / 2, hpBox.y + hpBox.height / 2);
		const tDown = Date.now();
		await p.mouse.down();
		// Change the note and wait for Obsidian to say so (what redraws the sheet), rather than polling: a short press.
		await o.eval((app, _p, path) => new Promise((done) => {
			const ref = app.metadataCache.on('changed', (f) => { if (f.path === path) { app.metadataCache.offref(ref); done(); } });
			void app.fileManager.processFrontMatter(app.vault.getFileByPath(path), fm => { fm.e2e_poke = 1; });
		}), SHEET_NOTE);
		await p.waitForTimeout(250);
		const held = await p.evaluate((R) => document.querySelector(`${R} .ns-hp`)?.dataset.e2eOld ?? null, R);
		if (held !== '1') console.log(`      held ${Date.now() - tDown}ms; ${(await p.evaluate(() => window.__evTap)).join('; ')}`);
		assert.equal(held, '1', 'no redraw while the button is down');
		await p.mouse.up();
		await p.locator('.ev-hp-pad').waitFor({ timeout: 3000 });
		await p.waitForFunction((R) => !document.querySelector(`${R} .ns-hp`)?.dataset.e2eOld, R, { timeout: 3000 });
		await p.keyboard.press('Escape');
		await p.locator('.ev-hp-pad').waitFor({ state: 'detached', timeout: 3000 });

		// Temp HP soaks first.
		await sheet.locator('.ns-hp').click();
		await p.locator('.ev-hp-pad .hp-pad-mode', { hasText: 'Temp' }).click();
		await p.keyboard.type('4');
		await p.keyboard.press('Enter');
		await waitFm(o, f => f.temp_hp === 4, 'temp hp');
		await sheet.locator('.ns-hp').click();
		await p.keyboard.type('6');
		await p.keyboard.press('Enter');
		fm = await waitFm(o, f => f.temp_hp === 0 && f.hp === 13, 'temp first, then hp');

		// A wound pip.
		await sheet.locator('.ns-pip').nth(1).click();
		await waitFm(o, f => f.wounds === 2, 'two wounds');

		// Inventory: add an item through the compendium dialog, set to items.
		await sheet.locator('.ns-tab[data-tab="inventory"]').click();
		await sheet.locator('.ns-tabpanel-inventory .ns-add.is-big').click();
		const S = '.modal.ev-cmpx-modal';
		const sInput = p.locator(`${S} .ev-cmpx-input`);
		await sInput.waitFor();
		assert.match(await p.locator(`${S} .modal-title`).textContent(), /inventory/);
		await o.waitFor(() => p.evaluate((S) => document.activeElement === document.querySelector(`${S} .ev-cmpx-input`), S), { timeout: 3000, what: 'the search box focused' });
		assert.equal(await p.locator(`${S} .ev-cmpx-seg`).count(), 0, 'one tab: no segmented control');
		const ids = () => p.evaluate((S) => [...document.querySelectorAll(`${S} .ev-cmpx-row[data-id]`)].map(r => r.dataset.id), S);
		assert.ok((await ids()).length > 20 && (await ids()).every(id => id.startsWith('item:')), 'only items');
		// Weapons only, by a typed filter.
		await p.keyboard.type('category:weapon ', { delay: 10 });
		await o.waitFor(async () => (await p.locator(`${S} .ev-cmpx-chip`).count()) === 1, { timeout: 3000, what: 'the category chip' });
		assert.equal(await p.locator(`${S} .ev-cmpx-chip-key`).textContent(), 'Category');
		await o.waitFor(async () => (await ids()).some(id => id === 'item:battleaxe'), { timeout: 3000, what: 'weapons listed' });
		assert.ok(!(await ids()).includes('item:healingpotion'), 'no potions among the weapons');
		// Backspace reopens the chip (its value back in the box); clear it, and Backspace again drops the chip.
		await p.keyboard.press('Backspace');
		await p.keyboard.press('ControlOrMeta+a');
		await p.keyboard.press('Delete');
		await p.keyboard.press('Backspace');
		await sInput.fill('healing potion');
		await o.waitFor(async () => (await p.locator(`${S} .ev-cmpx-row.is-selected .ev-cmpx-row-name > span:first-child`).textContent().catch(() => '')) === 'Healing Potion', { timeout: 3000, what: 'Healing Potion selected' });
		assert.equal(await p.locator(`${S} .ev-cmpx-chip`).count(), 0, 'Backspace took the chip back');
		await p.keyboard.press('Enter');
		fm = await waitFm(o, f => f.inventory?.includes('Healing Potion'), 'the potion in the inventory');
		assert.equal(await p.locator(S).count(), 0, 'picker closes');
		await p.waitForFunction((R) => [...document.querySelectorAll(`${R} .ns-row.is-item .ns-row-name`)].some(e => e.textContent === 'Healing Potion'), R);

		// Quantity stepper and equip toggle.
		const potion = sheet.locator('.ns-row.is-item', { hasText: 'Healing Potion' });
		await potion.locator('.ns-step[aria-label^="One more"]').click();
		fm = await waitFm(o, f => f.inventory?.some(e => e?.name === 'Healing Potion' && e.qty === 2), 'two potions');
		await sheet.locator('.ns-row.is-item', { hasText: 'Rusty Mail' }).locator('.ns-equip').click();
		await waitFm(o, f => f.inventory?.includes('Rusty Mail'), 'mail unequipped');
		await p.waitForFunction((R) => document.querySelector(`${R} .ns-box-armor .ns-box-value`)?.textContent === '2', R);

		// Expand a compendium entry inline: text, source, page.
		await sheet.locator('.ns-tab[data-tab="features"]').click();
		await sheet.locator('.ns-row', { hasText: 'Death Blow' }).locator('.ns-row-toggle').click();
		const body = await sheet.locator('.ns-row.is-open .ns-row-body').innerText();
		assert.match(body, /Whenever you crit/);
		assert.match(body, /Berserker 3\.1/);
		await sheet.screenshot({ path: join(ARTIFACTS, 'sheet-desktop-features.png') });

		// Omnisearch's normal search finds compendium entries and opens their card.
		await p.keyboard.press('Escape');
		await o.eval((app, plugin) => plugin.toggleOmnisearch());
		await p.locator('.modal-container .prompt.ev-omnisearch .prompt-input').fill('battleaxe');
		await p.waitForTimeout(200);
		const row = p.locator('.modal-container .prompt.ev-omnisearch .suggestion-item.spot-compendium', { hasText: 'Battleaxe' });
		await row.first().click();
		await p.locator('.modal.nimble-cmp-modal').waitFor();
		assert.match(await p.locator('.modal.nimble-cmp-modal').innerText(), /1d10\+STR slashing/);
		// Escape goes back to Omnisearch (still on "battleaxe"); a second Escape closes it.
		await p.keyboard.press('Escape');
		await p.locator('.modal-container .prompt.ev-omnisearch .prompt-input').waitFor();
		await p.keyboard.press('Escape');
		await o.waitFor(async () => (await p.locator('.modal-container .prompt.ev-omnisearch').count()) === 0, { what: 'Omnisearch closed' });

		// Edit mode: change a stat.
		await sheet.locator('.ns-head-actions [aria-label="Edit details and stats"]').click();
		await p.waitForTimeout(150);
		await sheet.screenshot({ path: join(ARTIFACTS, 'sheet-desktop-editing.png'), clip: undefined });
		// Moving between fields keeps going while the sheet redraws: type a height, Tab, and keep typing the weight.
		const height = sheet.locator('input[data-key="height"]');
		await height.click();
		await p.keyboard.press('ControlOrMeta+a');
		await p.keyboard.type('4\'6"');
		await p.keyboard.press('Tab');
		await p.keyboard.type('185 lb');
		await waitFm(o, f => f.height === '4\'6"', 'height saved on Tab');
		await p.waitForTimeout(400); // the redraw from saving the height has happened
		const focused = await p.evaluate(() => ({ key: document.activeElement?.getAttribute('data-key'), value: document.activeElement?.value }));
		assert.deepEqual(focused, { key: 'weight', value: '185 lb' }, 'still in Weight, with what was typed');
		await p.keyboard.press('Tab');
		await waitFm(o, f => f.weight === '185 lb', 'weight saved');
		const dex = sheet.locator('.ns-stat-input').nth(1);
		await dex.fill('3');
		await dex.press('Enter');
		await dex.evaluate(el => el.blur());
		await waitFm(o, f => f.dex === 3, 'dex 3');
		await sheet.locator('.ns-head-actions [aria-label="Done editing"]').click();

		// Safe rest restores HP and heals a Wound.
		await camp(o, sheet, 'Safe rest');
		await p.locator('.modal-container button.mod-cta', { hasText: 'Rest' }).click();
		fm = await waitFm(o, f => f.hp === 32, 'rested');
		assert.equal(fm.wounds, 1);
		assert.equal(fm.resources['Fury Dice'], 0, 'rage dice empty after a rest');

		// Field rest: make camp with 2 Hit Dice (each d12 max + STR 2) after taking 30.
		await o.eval(async (app, _p, path) => { await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(path), fm => { fm.hp = 2; }); }, SHEET_NOTE);
		await waitFm(o, f => f.hp === 2, 'hurt');
		await camp(o, sheet, 'Field rest');
		await p.locator('.nimble-sheet-dialog .ns-rest-pop .ns-step[aria-label="One more die"]').click();
		await p.locator('.nimble-sheet-dialog .ns-rest-pop button', { hasText: 'Make camp' }).click();
		fm = await waitFm(o, f => f.hp === 30, 'healed 28 by making camp');
		assert.equal(fm.hit_dice, 3);

		// Level up: a carousel wizard. Try a manual roll, then take the flat bonus (d12: 6), pick a Savage Arsenal option,
		// raise a key stat and a skill, and check the review before anything is written.
		await camp(o, sheet, 'Level up');
		const lv = p.locator('.modal.nimble-levelup');
		await lv.waitFor();
		assert.match(await lv.locator('.eb-panel.is-active').innerText(), /Enduring Rage/, 'level 4 features listed');
		const steps = await lv.locator('.eb-dot').allInnerTexts();
		assert.deepEqual(steps.map(t => t.trim()), ['Overview', 'Hit points', 'Savage Arsenal', 'Increases', 'Skills', 'Review']);
		const next = () => lv.locator('.eb-next').click();
		await next();
		// Hit points have to be decided before moving on.
		assert.equal(await lv.locator('.eb-next').isDisabled(), true);
		await lv.locator('.lu-hp-input').fill('20');
		assert.equal(await lv.locator('.eb-next').isDisabled(), true, 'a roll above the die is refused');
		await lv.locator('.lu-hp-input').fill('9');
		assert.match(await lv.locator('.lu-hp-new').innerText(), /^41$/);
		await lv.locator('.lu-hp-option', { hasText: 'Take the flat bonus' }).click();
		assert.match(await lv.locator('.lu-hp-new').innerText(), /^38$/);
		await next();
		await lv.locator('.eb-panel.is-active .lu-option', { hasText: 'Whirlwind' }).click();
		await next();
		await lv.locator('.eb-panel.is-active .lu-stat', { hasText: 'DEX' }).click();
		await next();
		// The new point goes to Stealth, and a point moves from Insight to Stealth too.
		const skill = (name) => lv.locator('.eb-panel.is-active .lu-skill-row', { hasText: name });
		await skill('Stealth').locator('.lu-step-btn.is-plus').click();
		assert.equal(await skill('Arcana').locator('.lu-step-btn.is-plus').isDisabled(), true, 'nothing left to place');
		assert.equal(await skill('Arcana').locator('.lu-step-btn').first().isDisabled(), true, 'no points of yours on Arcana to move');
		await skill('Insight').locator('.lu-step-btn').first().click();
		await skill('Stealth').locator('.lu-step-btn.is-plus').click();
		assert.equal(await skill('Stealth').locator('.lu-stat-new').count(), 1, 'Stealth shows its new total');
		// Going back keeps what was chosen.
		await lv.locator('.eb-dot', { hasText: 'Savage Arsenal' }).click();
		assert.equal(await lv.locator('.eb-panel.is-active .lu-option.is-chosen').count(), 1);
		await lv.locator('.eb-dot', { hasText: 'Review' }).click();
		const review = await lv.locator('.eb-panel.is-active .lu-review').innerText();
		assert.match(review, /32 → 38/);
		assert.match(review, /Whirlwind/);
		assert.match(review, /DEX/);
		assert.match(review, /Stealth/);
		assert.equal((await sheetFm(o)).level, 3, 'nothing written before the button');
		await lv.screenshot({ path: join(ARTIFACTS, 'sheet-level-up.png') });
		await next();
		fm = await waitFm(o, f => f.level === 4, 'level 4');
		assert.equal(fm.hp_max, 38);
		assert.equal(fm.hp, 36);
		assert.ok(fm.features.includes('Whirlwind'));
		assert.equal(fm.skills.stealth, 2);
		assert.equal(fm.skills.insight, 1);
		assert.equal(fm.dex, 4, 'DEX 3 (set earlier in this test) +1');
		await lv.locator('.lu-celebrate button').click();

		// Screens: desktop dark, and the Character panel.
		await sheet.locator('.ns-tab[data-tab="actions"]').click();
		await setTheme(o, 'theme-dark');
		await p.waitForTimeout(250);
		await p.screenshot({ path: join(ARTIFACTS, 'sheet-desktop-dark.png') });
		await sheet.screenshot({ path: join(ARTIFACTS, 'sheet-desktop-dark-crop.png') });
		await setTheme(o, 'theme-light');
		await sheet.locator('.ns-tab[data-tab="inventory"]').click();
		await sheet.screenshot({ path: join(ARTIFACTS, 'sheet-desktop-inventory.png') });
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:open-my-character'));
		await p.locator('.nimble-character-view .ev-sheet').waitFor();
		assert.equal(await p.locator('.nimble-character-view .ns-name').innerText(), 'Thorga Ironbrow');
		await p.waitForTimeout(700); // the sidebar slides open
		const panel = await p.evaluate(() => { const v = document.querySelector('.nimble-character-view'); const sh = v.querySelector('.ev-sheet'); return { view: v.clientWidth, sheet: sh.scrollWidth }; });
		assert.ok(panel.sheet <= panel.view, `the sheet fits the panel: ${JSON.stringify(panel)}`);
		await p.screenshot({ path: join(ARTIFACTS, 'sheet-panel.png') });
		const clippedInPanel = await p.evaluate(() => [...document.querySelectorAll('.nimble-character-view :is(.ns-box-label, .ns-skill-name, .ns-stat-label, .ns-tab-label, .ns-rc-name, .ns-scroll-title, .ev-pill-text)')]
			.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
		assert.deepEqual(clippedInPanel, [], 'labels cut off in the Character panel');
		// Tapping the sheet never scrolls the panel: an action dot and a wound pip, scrolled down.
		const scroller = await p.evaluateHandle(() => {
			const sheet = document.querySelector('.nimble-character-view .ev-sheet');
			for (let el = sheet.parentElement; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
			return null;
		});
		for (const [what, sel] of [['an action dot', '.ns-action-dot'], ['a wound pip', '.ns-pip:not(.is-skull)']]) {
			// The target in plain view (so the click needn't scroll to it), with the panel scrolled well down.
			await p.evaluate(([sc, sel]) => { const t = document.querySelector(`.nimble-character-view ${sel}`); sc.scrollTop += t.getBoundingClientRect().top - sc.getBoundingClientRect().top - 220; }, [scroller, sel]);
			await p.waitForTimeout(150);
			const before = await p.evaluate((sc) => sc.scrollTop, scroller);
			assert.ok(before > 100, `scrolled down first (${before})`);
			const fmBefore = JSON.stringify(await sheetFm(o));
			await p.locator(`.nimble-character-view ${sel}`).last().click();
			await o.waitFor(async () => JSON.stringify(await sheetFm(o)) !== fmBefore, { what: `${what} changes the note` });
			await p.waitForTimeout(400);
			assert.equal(await p.evaluate((sc) => sc.scrollTop, scroller), before, `tapping ${what} leaves the panel where it was`);
		}
		// Thin: the Actions bar wraps as whole groups, End turn on one line inside the bar, nothing past its edge.
		const end = await p.evaluate(() => {
			const bar = document.querySelector('.nimble-character-view .ns-turn');
			const b = bar.querySelector('.ns-actions-end');
			const r = b.getBoundingClientRect(), c = bar.getBoundingClientRect();
			return { text: b.innerText.trim(), oneLine: r.height < 34, inside: r.right <= c.right + 0.5 && [...bar.children].every(k => k.getBoundingClientRect().right <= c.right + 0.5) };
		});
		assert.deepEqual(end, { text: 'End turn', oneLine: true, inside: true }, JSON.stringify(end));
		// The rest of the panel, a screen at a time.
		for (const [i, sel] of [['2', '.ns-turn'], ['3', '.ns-rcards']].entries()) {
			if (sel[1] === '.ns-rcards') await p.locator('.nimble-character-view .ns-tab[data-tab="actions"]').click();
			await p.evaluate((sel) => document.querySelector(`.nimble-character-view ${sel}`)?.scrollIntoView({ block: 'start' }), sel[1]);
			await p.waitForTimeout(150);
			const box = await p.locator('.nimble-character-view').boundingBox();
			await p.screenshot({ path: join(ARTIFACTS, `sheet-panel-${sel[0]}.png`), clip: box });
			void i;
		}
		await o.eval((app) => app.workspace.getLeavesOfType('nimble-character').forEach(l => l.detach()));
	});
});

test('character sheet: the portrait fills its frame at the note\'s portrait-position; no picture shows initials', async (o) => {
	// A 2×3 PNG, so the picture has a real size to crop.
	const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAFklEQVR4nGP4z8Dwn4GBgYGJAQoYGAAeBgEEhSb/JAAAAABJRU5ErkJggg==';
	const ART = 'Characters/thorga-portrait.png';
	await o.eval(async (app, _p, [png, path]) => {
		if (!app.vault.getAbstractFileByPath(path)) await app.vault.createBinary(path, Uint8Array.from(atob(png), c => c.charCodeAt(0)).buffer);
	}, [PNG, ART]);
	try {
		await withSheetNote(o, async () => {
			await o.openFile(SHEET_NOTE);
			const sheet = o.page.locator(`${R} .ev-sheet`);
			await sheet.waitFor();
			// No picture: the hero's initials.
			assert.equal(await sheet.locator('.ns-portrait .ns-initials').innerText(), 'TI');
			await o.eval(async (app, _p, [note, art]) => {
				await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(note), (fm) => { fm.portrait = `[[${art}]]`; fm['portrait-position'] = 'center 10%'; });
			}, [SHEET_NOTE, ART]);
			const img = sheet.locator('.ns-portrait img');
			await o.waitFor(async () => (await img.count()) === 1 && await img.evaluate(el => el.complete && el.naturalWidth > 0), { what: 'the portrait to render' });
			const look = await img.evaluate((el) => {
				const cs = getComputedStyle(el);
				const frame = el.parentElement.getBoundingClientRect();
				const r = el.getBoundingClientRect();
				return { fit: cs.objectFit, position: cs.objectPosition, fills: Math.abs(r.width - frame.width) < 1 && Math.abs(r.height - frame.height) < 1, size: [r.width, r.height, frame.width, frame.height] };
			});
			// A 2×3 picture in a round frame: cropped to fill it, not shown whole and cut off below.
			assert.deepEqual({ ...look, size: undefined }, { fit: 'cover', position: '50% 10%', fills: true, size: undefined }, JSON.stringify(look));
			assert.equal(await sheet.locator('.ns-portrait .ns-initials').count(), 0, 'no initials over a picture');
		});
	} finally {
		await o.eval(async (app, _p, path) => { const f = app.vault.getAbstractFileByPath(path); if (f) await app.vault.delete(f); }, ART);
	}
});

test('character sheet: Live Preview renders it too, and New character writes a note', async (o) => {
	await withSheetNote(o, async () => {
		await o.openFile(SHEET_NOTE, 'source');
		await o.page.locator(`${S} .ev-sheet`).waitFor();
		assert.equal(await o.page.locator(`${S} .ev-sheet .ns-name`).innerText(), 'Thorga Ironbrow');
		assert.ok(await o.page.evaluate((S) => [...document.querySelectorAll(`${S} .metadata-container`)].every(m => getComputedStyle(m).display === 'none'), S), 'properties hidden in Live Preview');
		await o.page.locator(`${S} .ev-sheet`).screenshot({ path: join(ARTIFACTS, 'sheet-live-preview.png') });
	});
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
	const m = o.page.locator('.modal.nimble-newchar-modal');
	await m.waitFor();
	await m.locator('input.lu-name-input').fill('Wren Ashdown');
	await m.locator('select[data-k="ancestry"]').selectOption('Human');
	await m.locator('select[data-k="class"]').selectOption('Mage');
	assert.match(await m.locator('.lu-class').innerText(), /10/, 'the Mage starts with 10 HP');
	assert.deepEqual((await m.locator('.eb-dot').allInnerTexts()).map(t => t.trim()), ['Hero', 'Stats', 'Skills', 'Review']);
	await m.locator('.eb-next').click();
	// Min-Max, as the class places it (INT 3, WIL 1), then INT and WIL swapped by tapping one and then the other.
	await m.locator('.eb-panel.is-active .ev-seg button', { hasText: 'Min-Max' }).click();
	const stat = (k) => m.locator('.eb-panel.is-active .lu-place', { hasText: k }).locator('.ns-stat-value');
	assert.deepEqual(await Promise.all(['STR', 'DEX', 'INT', 'WIL'].map(k => stat(k).innerText())), ['−1', '−1', '3', '1']);
	assert.equal(await m.locator('.eb-panel.is-active .lu-place.is-key').count(), 2, 'INT and WIL are the key stats');
	assert.equal(await m.locator('.eb-panel.is-active .lu-place.is-adv .ns-tri.is-up.is-on').count(), 1, 'the ▲ save is marked');
	await m.locator('.eb-panel.is-active .lu-place', { hasText: 'INT' }).locator('.ns-stat-box').click();
	assert.equal(await m.locator('.eb-panel.is-active .lu-place.is-picked').count(), 1);
	await m.locator('.eb-panel.is-active .lu-place', { hasText: 'WIL' }).locator('.ns-stat-box').click();
	assert.deepEqual(await Promise.all(['INT', 'WIL'].map(k => stat(k).innerText())), ['1', '3']);
	// A key stat left with less than STR is pointed out; the class's placement puts it back.
	await m.locator('.eb-panel.is-active .lu-place', { hasText: 'STR' }).locator('.ns-stat-box').click();
	await m.locator('.eb-panel.is-active .lu-place', { hasText: 'INT' }).locator('.ns-stat-box').click();
	assert.match(await m.locator('.eb-panel.is-active .lu-warn').innerText(), /INT/);
	await m.locator('.eb-panel.is-active .lu-place', { hasText: 'STR' }).locator('.ns-stat-box').click();
	await m.locator('.eb-panel.is-active .lu-place', { hasText: 'INT' }).locator('.ns-stat-box').click();
	assert.equal(await m.locator('.eb-panel.is-active .lu-warn').count(), 0);
	await m.screenshot({ path: join(ARTIFACTS, 'sheet-new-character.png') });
	await m.locator('.eb-dot', { hasText: 'Review' }).click();
	assert.match(await m.locator('.eb-panel.is-active .lu-review').innerText(), /INT 1 · WIL 3/);
	await m.locator('.eb-next', { hasText: 'Create' }).click();
	// It goes to the active campaign's Party folder, or the vault root when there's none (earlier tests may leave one active).
	const WREN = await o.waitFor(() => o.eval((app) => app.vault.getMarkdownFiles().find(f => f.basename === 'Wren Ashdown')?.path ?? null), { what: 'the new note' });
	const made = await o.waitFor(() => o.eval((app, _p, p) => app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(p))?.frontmatter ?? null, WREN), { what: 'its frontmatter' });
	assert.equal(made.nimble, 'character');
	assert.equal(made.class, 'Mage');
	assert.equal(made.int, 1, 'INT where the player put it');
	assert.equal(made.wil, 3, 'WIL where the player put it');
	assert.equal(made.hp, 10);
	assert.ok(made.inventory.some(i => (i.name ?? i) === 'Adventurer’s Garb'));
	await o.openFile(WREN);
	const wren = o.page.locator(`${R} .ev-sheet`);
	await wren.waitFor();
	await wren.locator('.ns-tab[data-tab="spells"]').click();
	const spells = await wren.locator('.ns-row.is-spell .ns-row-name').allInnerTexts();
	assert.ok(spells.includes('Flame Dart'), `a level 1 Mage knows the Fire cantrips: ${spells}`);
	await wren.locator('.ns-row.is-spell', { hasText: 'Flame Dart' }).locator('.ns-roll').click();
	await rollThrough(o);
	assert.equal((await o.eval((app, plugin) => plugin.settings.rollLog))[0].label, 'Wren Ashdown: Flame Dart');
	await wren.screenshot({ path: join(ARTIFACTS, 'sheet-mage-spells.png') });
	const text = await o.eval((app, _p, p) => app.vault.cachedRead(app.vault.getAbstractFileByPath(p)), WREN);
	assert.match(text, /```nimble-sheet\n```/);
	assert.match(text, /## Backstory/);
	await o.eval(async (app, _p, p) => { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f); }, WREN);
});

test('character sheet: New character shows what the ancestry and background change, and can leave Skilled Hero off', async (o) => {
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
	const m = o.page.locator('.modal.nimble-newchar-modal');
	await m.waitFor();
	await m.locator('input.lu-name-input').fill('Brakka Plain');
	await m.locator('select[data-k="ancestry"]').selectOption('Dwarf');
	await m.locator('select[data-k="class"]').selectOption('Berserker');
	await m.locator('select[data-k="background"]').selectOption('Fearless');
	const card = (k) => m.locator(`.eb-panel.is-active .lu-origin[data-k="origin-${k}"]`);
	assert.deepEqual(await card('ancestry').locator('.lu-origin-changes .lu-chip').allInnerTexts(), ['Max Hit Dice +2', 'Max Wounds +1', 'Speed −1']);
	assert.match(await card('ancestry').innerText(), /Stout/);
	assert.deepEqual(await card('background').locator('.lu-origin-changes .lu-chip').allInnerTexts(), ['Defense −1', 'Initiative +1']);
	assert.match(await card('background').innerText(), /immune to being Frightened/);
	await card('background').scrollIntoViewIfNeeded();
	await m.screenshot({ path: join(ARTIFACTS, 'new-character-origins.png') });
	await m.locator('.eb-dot', { hasText: 'Skills' }).click();
	await o.page.waitForTimeout(450);
	const skills = m.locator('.eb-panel.is-active');
	const total = (name) => skills.locator('.lu-skill-row', { hasText: name }).locator('.lu-stat-old').innerText();
	// Standard array as the Berserker places it: STR 2, DEX 2. Skilled Hero: +2 Might, –2 Finesse.
	assert.deepEqual([await total('Might'), await total('Finesse')], ['+4', '+0']);
	const sw = skills.locator('button.ev-switch[data-k="skilled"]');
	assert.equal(await sw.getAttribute('aria-checked'), 'true');
	assert.match(await skills.locator('.lu-skilled').innerText(), /Might \+2/);
	await m.screenshot({ path: join(ARTIFACTS, 'new-character-skilled-hero-on.png') });
	await sw.click();
	assert.equal(await skills.locator('button.ev-switch[data-k="skilled"]').getAttribute('aria-checked'), 'false');
	assert.equal(await skills.locator('.lu-skilled-mods').count(), 0, 'the spread is hidden while it\'s off');
	assert.deepEqual([await total('Might'), await total('Finesse')], ['+2', '+2']);
	assert.ok(!(await m.locator('.lu-brief .lu-chip').allInnerTexts()).some(t => /Skilled Hero/.test(t)), 'the preview drops the feature');
	await m.screenshot({ path: join(ARTIFACTS, 'new-character-skilled-hero-off.png') });
	await m.locator('.eb-dot', { hasText: 'Review' }).click();
	await o.page.waitForTimeout(450);
	assert.match(await m.locator('.eb-panel.is-active .lu-review-row', { hasText: 'Skilled Hero' }).innerText(), /Off/);
	await m.locator('.eb-next', { hasText: 'Create' }).click();
	const plain = await madeHero(o, 'Brakka Plain');
	try {
		assert.equal(plain.fm.skilled_hero, false);
		assert.equal(plain.fm.background, 'Fearless');
		// The sheet it opens to: STR 2, DEX 2, WIL 0, no spread; Fearless's Initiative, no Skilled Hero feature.
		assert.deepEqual(plain.skills, { Might: '+2', Finesse: '+2', Naturecraft: '+0', Influence: '+0' });
		assert.ok(plain.features.includes('Fearless'), `the background is a feature: ${plain.features}`);
		assert.ok(!plain.features.includes('Skilled Hero'), `no Skilled Hero feature: ${plain.features}`);
	} finally {
		await deleteNote(o, plain.path);
	}

	// The same hero with the switch left on: the spread is on the sheet, and the note says nothing about it.
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
	await m.waitFor();
	await m.locator('input.lu-name-input').fill('Brakka Skilled');
	await m.locator('select[data-k="ancestry"]').selectOption('Dwarf');
	await m.locator('select[data-k="class"]').selectOption('Berserker');
	await m.locator('select[data-k="background"]').selectOption('Fearless');
	await m.locator('.eb-dot', { hasText: 'Review' }).click();
	await o.page.waitForTimeout(450);
	assert.match(await m.locator('.eb-panel.is-active .lu-review-row', { hasText: 'Skilled Hero' }).innerText(), /On/);
	await m.locator('.eb-next', { hasText: 'Create' }).click();
	const skilled = await madeHero(o, 'Brakka Skilled');
	try {
		assert.equal('skilled_hero' in skilled.fm, false);
		assert.deepEqual(skilled.skills, { Might: '+4', Finesse: '+0', Naturecraft: '+1', Influence: '−1' });
		assert.ok(skilled.features.includes('Skilled Hero'), `the Skilled Hero feature: ${skilled.features}`);
	} finally {
		await deleteNote(o, skilled.path);
	}
});

/** A hero New character just made: its note, its frontmatter, and the sheet's Might, Finesse, Naturecraft and Influence and feature names. */
async function madeHero(o, name) {
	const path = await o.waitFor(() => o.eval((app, _p, n) => app.vault.getMarkdownFiles().find(f => f.basename === n)?.path ?? null, name), { what: `${name}'s note` });
	const fm = await o.waitFor(() => o.eval((app, _p, p) => app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(p))?.frontmatter ?? null, path), { what: 'its frontmatter' });
	await o.openFile(path);
	const sheet = o.page.locator(`${R} .ev-sheet`);
	await sheet.waitFor();
	const skills = {};
	for (const k of ['Might', 'Finesse', 'Naturecraft', 'Influence']) skills[k] = await sheet.locator('.ns-skill', { hasText: k }).locator('.ns-skill-total').innerText();
	await sheet.locator('.ns-tab[data-tab="features"]').click();
	const features = await sheet.locator('.ns-row .ns-row-name').allInnerTexts();
	return { path, fm, skills, features };
}

const deleteNote = (o, path) => o.eval(async (app, _p, p) => { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f); }, path);

test('character sheet: New character starts a Berserker at level 4, taking each level’s steps (level)', async (o) => {
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
	const m = o.page.locator('.modal.nimble-newchar-modal');
	await m.waitFor();
	await m.locator('input.lu-name-input').fill('Brakka Four');
	await m.locator('select[data-k="class"]').selectOption('Berserker');
	for (let i = 0; i < 3; i++) await m.locator('[data-k="level-plus"]').click();
	assert.equal(await m.locator('input.lu-level-input').inputValue(), '4');
	const steps = (await m.locator('.eb-dot').allInnerTexts()).map(t => t.trim());
	assert.deepEqual(steps, ['Hero', 'Stats', 'Hit points', 'Subclass', 'Savage Arsenal', 'Increases', 'Skills', 'Review']);
	const step = async (name) => { await m.locator('.eb-dot', { hasText: name }).click(); await o.page.waitForTimeout(450); return m.locator('.eb-panel.is-active'); };
	// Hit points: the flat bonus is taken unless they roll (d12: +6 a level).
	assert.match(await (await step('Hit points')).locator('.lu-hp-new').innerText(), /^38$/);
	const sub = await step('Subclass');
	await sub.locator('.lu-sub-tab', { hasText: 'Red Mist' }).click();
	await sub.locator('.lu-sub-band-choose').click();
	assert.match(await m.locator('.lu-sub').innerText(), /Path of the Red Mist/);
	await (await step('Savage Arsenal')).locator('.lu-option', { hasText: 'Whirlwind' }).click();
	await (await step('Increases')).locator('.lu-stat', { hasText: 'DEX' }).click();
	const skills = await step('Skills');
	assert.match(await skills.locator('.lu-skill-budget').innerText(), /3 to place/);
	const row = (name) => skills.locator('.lu-skill-row', { hasText: name });
	await row('Might').locator('.lu-step-btn.is-plus').click();
	await row('Might').locator('.lu-step-btn.is-plus').click();
	await row('Stealth').locator('.lu-step-btn.is-plus').click();
	assert.equal(await row('Lore').locator('.lu-step-btn.is-plus').isDisabled(), true, 'all three placed');
	await m.screenshot({ path: join(ARTIFACTS, 'new-character-level-4.png') });
	const review = await step('Review');
	assert.equal(await review.locator('.lu-review-row.is-missing').count(), 0, 'every choice made');
	await m.locator('.eb-next', { hasText: 'Create' }).click();
	const path = await o.waitFor(() => o.eval((app) => app.vault.getMarkdownFiles().find(f => f.basename === 'Brakka Four')?.path ?? null), { what: 'the new note' });
	try {
		const fm = await o.waitFor(() => o.eval((app, _p, p) => app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(p))?.frontmatter ?? null, path), { what: 'its frontmatter' });
		assert.equal(fm.level, 4);
		assert.equal(fm.hp_max, 38);
		assert.equal(fm.subclass, 'Path of the Red Mist');
		assert.deepEqual(fm.features, ['Whirlwind']);
		assert.deepEqual([fm.str, fm.dex], [2, 3], 'Standard array, +1 DEX at level 4');
		assert.deepEqual(fm.skills, { might: 2, stealth: 1 });
	} finally {
		await o.eval(async (app, _p, p) => { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f); }, path);
	}
});

test('character sheet: level up through the subclass choice, with a school and Utility Spells (level)', async (o) => {
	const path = 'Characters/Orin Levels.md';
	await o.eval(async (app, _p, path) => {
		await app.vault.create(path, '---\nnimble: character\nclass: Songweaver\nlevel: 2\nstr: -1\ndex: 0\nint: 2\nwil: 2\nhp: 17\nhp_max: 17\nschools: [Fire]\ncssclasses: [nimble-sheet-note]\n---\n\n```nimble-sheet\n```\n');
	}, path);
	try {
		await o.openFile(path, 'preview');
		const sheet = o.page.locator(`${R} .ev-sheet`);
		await sheet.waitFor();
		await camp(o, sheet, 'Level up');
		const lv = o.page.locator('.modal.nimble-levelup');
		await lv.waitFor();
		assert.deepEqual((await lv.locator('.eb-dot').allInnerTexts()).map(t => t.trim()), ['Overview', 'Hit points', 'Subclass', 'Spells', 'Skills', 'Review']);
		const step = async (name) => { await lv.locator('.eb-dot', { hasText: name }).click(); await o.page.waitForTimeout(450); return lv.locator('.eb-panel.is-active'); };
		await (await step('Hit points')).locator('.lu-hp-option', { hasText: 'Take the flat bonus' }).click();
		// The subclass: Compare shows every one side by side; choosing one adds its features to the overview.
		const sub = await step('Subclass');
		await sub.locator('.lu-view-btn', { hasText: 'Compare' }).click();
		assert.ok(await sub.locator('.lu-compare th').count() >= 5, 'every Herald side by side');
		await sub.locator('.lu-compare-choose').first().click();
		assert.equal(await lv.locator('.eb-panel.is-active .lu-compare-choose.is-chosen').count(), 1);
		const chosen = (await lv.locator('.eb-panel.is-active .lu-compare-name').first().innerText()).trim();
		// "Choose 1 Utility Spell from each spell school you know": Wind (the class's) and Fire (the note's).
		const spells = await step('Spells');
		const boxes = spells.locator('.lu-spell-box');
		assert.equal(await boxes.count(), 2);
		assert.match(await boxes.nth(0).innerText(), /Wind/);
		assert.match(await boxes.nth(1).innerText(), /Fire/);
		await boxes.nth(0).locator('.lu-option', { hasText: 'Feather Fall' }).click();
		await boxes.nth(1).locator('.lu-option', { hasText: 'Kindle' }).click();
		await (await step('Skills')).locator('.lu-skill-row', { hasText: 'Influence' }).locator('.lu-step-btn.is-plus').click();
		const review = await step('Review');
		assert.equal(await review.locator('.lu-review-row.is-missing').count(), 0);
		await lv.screenshot({ path: join(ARTIFACTS, 'level-up-subclass-review.png') });
		await lv.locator('.eb-next').click();
		const fm = await o.waitFor(() => o.eval((app, _p, p) => { const f = app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(p))?.frontmatter; return f?.level === 3 ? f : null; }, path), { what: 'level 3' });
		assert.match(fm.subclass, new RegExp(chosen));
		assert.equal(fm.hp_max, 21, 'd8: +4');
		assert.deepEqual(fm.spells, ['Feather Fall', 'Kindle']);
		assert.deepEqual(fm.schools, ['Fire'], 'the school kept as it was');
		assert.equal(fm.skills.influence, 1);
		await lv.locator('.lu-celebrate button').click();
	} finally {
		await o.eval(async (app, _p, p) => { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f); }, path);
	}
});

test('character sheet: Judgment Dice typed in from the table or rolled, all on the next attack; Fury Dice stay while Raging', async (o) => {
	const p = o.page;
	await resetEncounter(o);
	const ODO = 'Characters/Odo Brightshield.md';
	const R = '.markdown-reading-view';
	const bad = [];
	const measure = async (root) => bad.push(...await p.evaluate(pillOffenders, { root, tolerance: 1, selectors: PILL_SELECTORS }));
	try {
		await o.eval(async (app, _p, path) => {
			const old = app.vault.getAbstractFileByPath(path);
			if (old) await app.vault.delete(old);
			await app.vault.create(path, '---\nnimble: character\nclass: Oathsworn\nlevel: 1\nstr: 2\ndex: 0\nint: 0\nwil: 2\nhp: 17\nhp_max: 17\ninventory:\n  - Mace\n  - Shortbow\n---\n\n```nimble-sheet\n```\n');
		}, ODO);
		await o.openFile(ODO, 'preview');
		const sheet = p.locator(`${R} .ev-sheet`);
		await sheet.waitFor();
		const held = sheet.locator('.ns-class .ns-feat', { hasText: 'Judgment Dice' });
		const count = (f) => { const v = f.resources?.['Judgment Dice']; return typeof v === 'object' && v ? v.current : v; };
		// The most a level 1 Oathsworn can hold, as empty slots: 2 (Oath of Vengeance and level 14 add more).
		assert.equal(await held.locator('.ns-held-die.is-empty').count(), 2, 'two empty slots to start');
		assert.equal(await held.locator('.ns-held-die:not(.is-empty)').count(), 0);
		// The formula is the name's tooltip; the chevron opens the book's words.
		await held.locator('.ns-feat-name').click();
		assert.match(await held.locator('.ns-feat-rule').innerText(), /Whenever an enemy attacks you, roll and set aside 2d6 Judgment Dice/);
		await held.locator('.ns-feat-name').click();
		assert.equal(await held.locator('.ns-feat-rule').isVisible(), false, 'the chevron closes it again');
		// Typed in from the table: tap an empty slot, then the face rolled.
		await held.locator('.ns-held-die.is-empty').first().click();
		const pick = sheet.locator('.ev-face-pick');
		await pick.waitFor();
		assert.match(await pick.locator('.ev-face-pick-label').textContent(), /^Add a Judgment die you rolled$/);
		assert.deepEqual(await pick.locator('.ev-face').allInnerTexts(), ['1', '2', '3', '4', '5', '6'], 'a d6: its faces in one row');
		assert.equal(await pick.locator('.ev-face-remove').count(), 0, 'nothing to remove when adding');
		await sheet.locator('.ns-class').screenshot({ path: join(ARTIFACTS, 'sheet-face-picker.png') });
		await measure(`${R} .ev-sheet`);
		await pick.locator('.ev-face', { hasText: '4' }).click();
		await waitFmAt(o, ODO, f => count(f) === 1 && f.resources['Judgment Dice'].rolled?.[0] === 4, 'one Judgment Die showing 4');
		// The other rolled in the app: the slots are full, so Roll is off.
		await held.locator('.ns-btn', { hasText: /^Roll/ }).click();
		await waitFmAt(o, ODO, f => count(f) === 2 && f.resources['Judgment Dice'].rolled?.length === 2, 'two Judgment Dice');
		await p.waitForFunction((R) => document.querySelectorAll(`${R} .ns-class .ns-held-die:not(.is-empty) .ns-die-num`).length === 2, R);
		assert.ok(await held.locator('.ns-btn', { hasText: /^Roll/ }).isDisabled(), 'no more than the rules allow');
		// Changing one: its face is pressed, and it can go.
		await held.locator('.ns-held-die').first().click();
		await pick.waitFor();
		assert.match(await pick.locator('.ev-face-pick-label').textContent(), /^Judgment die: change it to$/);
		assert.deepEqual(await pick.locator('.ev-face.is-on').allInnerTexts(), ['4'], 'the face it shows is pressed');
		await pick.locator('.ev-face', { hasText: '6' }).click();
		await waitFmAt(o, ODO, f => f.resources['Judgment Dice'].rolled?.[0] === 6, 'changed to 6');
		await held.locator('.ns-held-die').nth(1).click();
		await pick.locator('.ev-face-remove').click();
		await waitFmAt(o, ODO, f => count(f) === 1, 'one removed');
		await held.locator('.ns-held-die.is-empty').first().click();
		await pick.locator('.ev-face', { hasText: '2' }).click();
		await waitFmAt(o, ODO, f => count(f) === 2 && JSON.stringify(f.resources['Judgment Dice'].rolled) === '[6,2]', 'two dice, typed in: 6 and 2');
		assert.equal(await sheet.locator('.ev-face-pick').count(), 0, 'the strip closes once a face is picked');
		await measure(`${R} .ev-sheet`);
		// A bow is not a Reach attack: no Judgment Dice on it.
		await sheet.locator('.ns-row.is-weapon', { hasText: 'Shortbow' }).locator('.ns-roll').click();
		const dlg = p.locator('.modal.ev-roll-dialog');
		await dlg.waitFor();
		assert.equal(await dlg.locator('.rd-spend').count(), 0, 'no Judgment Dice on a ranged attack');
		await p.keyboard.press('Escape');
		await dlg.waitFor({ state: 'detached' });
		// The Mace: Judgment Dice on, all of them, rolled with the attack as radiant damage.
		await sheet.locator('.ns-row.is-weapon', { hasText: 'Mace' }).locator('.ns-roll').click();
		await dlg.waitFor();
		const row = dlg.locator('.rd-spend', { hasText: 'Judgment Dice' });
		assert.ok(await row.evaluate(el => el.classList.contains('is-on')), 'on by default');
		// The faces typed in go into the roll as they are.
		assert.match(await row.locator('.rd-spend-have').textContent(), /^\[6, 2\] = 8 · radiant$/);
		await p.screenshot({ path: join(ARTIFACTS, 'roll-dialog-judgment.png') });
		await measure('.modal.ev-roll-dialog');
		await dlg.locator('.rd-roll').click();
		const fm = await waitFmAt(o, ODO, f => count(f) === 0, 'Judgment Dice spent');
		assert.equal(fm.actions, 2, 'the attack took an action');
		// Pips move one step: the first (filled) dot takes one away, not down to it; an empty one adds one back.
		await sheet.locator('.ns-action-dot').first().click();
		await waitFmAt(o, ODO, f => f.actions === 1, 'first dot: 2 → 1');
		await sheet.locator('.ns-action-dot').last().click();
		await waitFmAt(o, ODO, f => f.actions === 2, 'last (empty) dot: 1 → 2');
		// A reaction clicked twice before the sheet catches up is taken once: one roll, one action.
		await sheet.locator('.ns-tab[data-tab="actions"]').click();
		await p.evaluate((R) => { const foot = document.querySelector(`${R} .ns-rcard[data-reaction="Opportunity Attack"] .ns-rc-foot`); foot.click(); foot.click(); }, R);
		await p.locator('.modal.ev-roll-dialog').first().waitFor();
		await p.waitForTimeout(600);
		assert.equal(await p.locator('.modal.ev-roll-dialog').count(), 1, 'one Opportunity Attack, not two');
		await p.keyboard.press('Escape');
		const afterReaction = await waitFmAt(o, ODO, f => Array.isArray(f.reactions_used), 'the reaction is recorded');
		assert.deepEqual(afterReaction.reactions_used, ['Opportunity Attack']);
		assert.equal(afterReaction.actions, 1, 'one action for it');
		const log = (await o.eval((app, plugin) => plugin.settings.rollLog))[0];
		assert.match(log.detail, log.outcome === 'miss' ? /Judgment Dice lost/ : /Judgment Dice \[6, 2\] radiant/);

		// Fury Dice: added to an attack while Raging, and still held after it.
		await withSheetNote(o, async () => {
			await o.eval(async (app, _p, path) => {
				await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(path), fm => { fm.conditions = ['Raging']; fm.resources = { 'Fury Dice': { current: 1, rolled: [3] } }; });
			}, SHEET_NOTE);
			await o.openFile(SHEET_NOTE, 'preview');
			const thorga = p.locator(`${R} .ev-sheet`);
			await p.waitForFunction((R) => document.querySelector(`${R} .ns-class .ns-held-die .ns-die-num`)?.textContent === '3', R);
			// Rage sits under the Fury Dice, on while Raging; its rules are the book's.
			const rage = thorga.locator('.ns-feat[data-key="rage"]');
			assert.equal(await rage.locator('.ns-state').innerText(), 'Raging');
			assert.equal(await rage.locator('.ns-btn').innerText(), 'End rage');
			await thorga.locator('.ns-tab[data-tab="actions"]').click();
			await thorga.locator('.ns-row.is-weapon', { hasText: 'Battleaxe' }).locator('.ns-roll').click();
			await dlg.waitFor();
			const fury = dlg.locator('.rd-spend', { hasText: 'Fury Dice' });
			assert.ok(await fury.evaluate(el => el.classList.contains('is-on')), 'on while Raging');
			assert.match(await fury.locator('.rd-spend-have').textContent(), /^3 · kept · while Raging$/);
			await dlg.locator('.rd-roll').click();
			await dlg.waitFor({ state: 'detached' });
			await p.waitForTimeout(400);
			const after = await sheetFm(o);
			assert.deepEqual(after.resources['Fury Dice'], { current: 1, rolled: [3] }, 'Fury Dice stay');
		});
		assert.deepEqual(bad, [], 'misaligned pills');
	} finally {
		await o.eval(async (app, _p, path) => { const f = app.vault.getAbstractFileByPath(path); if (f) await app.vault.delete(f); }, ODO);
	}
});

test("character sheet: Hunter's Mark keeps whoever the player names as their Quarry, in their own words", async (o) => {
	const p = o.page;
	const WREN = 'Characters/Wren Tallgrass.md';
	const R = '.markdown-reading-view';
	try {
		await o.eval(async (app, _p, path) => {
			const old = app.vault.getAbstractFileByPath(path);
			if (old) await app.vault.delete(old);
			await app.vault.create(path, '---\nnimble: character\nclass: Hunter\nlevel: 1\nstr: 0\ndex: 2\nint: 0\nwil: 1\nhp: 13\nhp_max: 13\n---\n\n```nimble-sheet\n```\n');
		}, WREN);
		await o.openFile(WREN, 'preview');
		const sheet = p.locator(`${R} .ev-sheet`);
		await sheet.waitFor();
		const mark = sheet.locator('.ns-class .ns-feat', { hasText: /Hunter.s Mark/ });
		assert.equal((await mark.locator('.ns-state.is-target').innerText()).trim(), 'No quarry');
		// Mark: a name in the player's words, not a monster picked from the fight.
		await mark.locator('button', { hasText: /^Mark$/ }).click();
		const dlg = p.locator('.modal.ns-small-dialog');
		await dlg.waitFor();
		assert.equal(await dlg.locator('.modal-title').innerText(), 'Your Quarry');
		assert.match(await dlg.locator('input').getAttribute('placeholder'), /Goblin 2/);
		assert.equal(await dlg.locator('.ns-prompt-clear').count(), 0, 'nothing to clear yet');
		await dlg.locator('input').fill('Goblin with the red scarf');
		await p.keyboard.press('Enter');
		await waitFmAt(o, WREN, f => f.quarry === 'Goblin with the red scarf', 'the quarry in the note');
		await p.waitForFunction((R) => document.querySelector(`${R} .ns-class .ns-state.is-target.is-on`)?.textContent.trim() === 'Goblin with the red scarf', R);
		// Move mark: the same box with the name in it, and Clear mark.
		await mark.locator('button', { hasText: /^Move mark$/ }).click();
		await dlg.waitFor();
		assert.equal(await dlg.locator('input').inputValue(), 'Goblin with the red scarf');
		await dlg.screenshot({ path: join(ARTIFACTS, 'quarry-dialog.png') });
		assert.deepEqual(await p.evaluate(pillOffenders, { root: '.modal.ns-small-dialog', tolerance: 1, selectors: PILL_SELECTORS }), [], 'misaligned buttons in the Quarry box');
		await dlg.locator('input').fill('Goblin 2');
		await dlg.locator('button.mod-cta', { hasText: 'Set' }).click();
		await waitFmAt(o, WREN, f => f.quarry === 'Goblin 2', 'the mark moved');
		await mark.locator('button', { hasText: /^Move mark$/ }).click();
		await dlg.waitFor();
		await dlg.locator('.ns-prompt-clear').click();
		await waitFmAt(o, WREN, f => f.quarry === undefined, 'the mark cleared');
		await p.waitForFunction((R) => document.querySelector(`${R} .ns-class .ns-state.is-target`)?.textContent.trim() === 'No quarry', R);
	} finally {
		await o.eval(async (app, _p, path) => { const f = app.vault.getAbstractFileByPath(path); if (f) await app.vault.delete(f); }, WREN);
	}
});

test('character sheet: HP and mana bars, with − and +, and a calculator for each', async (o) => {
	const p = o.page;
	await resetEncounter(o);
	const ILSE = 'Characters/Ilse Varn.md';
	const R = '.markdown-reading-view';
	try {
		await o.eval(async (app, _p, path) => {
			const old = app.vault.getAbstractFileByPath(path);
			if (old) await app.vault.delete(old);
			await app.vault.create(path, '---\nnimble: character\nclass: Mage\nlevel: 3\nstr: 0\ndex: 1\nint: 3\nwil: 1\nhp: 14\nhp_max: 20\ntemp_hp: 3\nmana: 6\nmana_max: 10\n---\n\n```nimble-sheet\n```\n');
		}, ILSE);
		await o.openFile(ILSE, 'preview');
		const sheet = p.locator(`${R} .ev-sheet`);
		await sheet.waitFor();
		const hp = sheet.locator('.ns-meter.is-hp');
		const mana = sheet.locator('.ns-meter.is-mana');
		const NUMS = '.ns-meter-nums:not(.is-on-fill)';
		assert.equal(await hp.locator(NUMS).textContent(), '14/20+3');
		// Temp HP sits in the box's dark foot, as on the official sheet.
		assert.equal(await sheet.locator('.ns-hpw-foot b').textContent(), '3');
		assert.equal(await mana.locator(NUMS).textContent(), '6/10');
		await sheet.locator('.ns-band').screenshot({ path: join(ARTIFACTS, 'sheet-meters.png') });
		// The numbers read on every part of both bars, light and dark (WCAG 4.5:1): one colour on the fill
		// (the copy that rides in it), another on the track.
		const contrast = () => p.evaluate((R) => {
			const rgb = (c) => {
				const n = c.match(/[\d.]+/g).map(Number);
				return c.startsWith('color(') ? n.slice(0, 3).map(v => v * 255) : n.slice(0, 3);
			};
			const lum = ([r, g, b]) => [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
			const ratio = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
			const out = {};
			for (const m of document.querySelectorAll(`${R} .ns-sheet .ns-meter`)) {
				const kind = m.classList.contains('is-hp') ? 'hp' : 'mana';
				const color = (sel) => getComputedStyle(m.querySelector(sel)).color;
				out[`${kind} on the fill`] = ratio(getComputedStyle(m.querySelector('.ns-meter-fill')).backgroundColor, color('.ns-meter-nums.is-on-fill .ns-meter-cur'));
				out[`${kind} on the track`] = ratio(getComputedStyle(m.querySelector('.ns-meter-bar')).backgroundColor, color('.ns-meter-nums:not(.is-on-fill) .ns-meter-cur'));
			}
			return out;
		}, R);
		for (const theme of ['theme-light', 'theme-dark']) {
			await setTheme(o, theme);
			await p.waitForTimeout(150);
			const c = await contrast();
			assert.equal(Object.keys(c).length, 4, JSON.stringify(c));
			for (const [k, v] of Object.entries(c)) assert.ok(v >= 4.5, `${theme} ${k}: ${v.toFixed(2)}:1`);
			await sheet.locator('.ns-band').screenshot({ path: join(ARTIFACTS, `sheet-meters-${theme.slice(6)}.png`) });
		}
		await setTheme(o, 'theme-light');
		// − and +: damage takes temp HP first; mana spends and regains one.
		await hp.locator('[aria-label="Take 1 damage"]').click();
		await waitFmAt(o, ILSE, f => f.temp_hp === 2 && f.hp === 14, 'temp HP soaks 1');
		await hp.locator('[aria-label="Heal 1"]').click();
		// A heal lights up green under the fill, and the fill grows across it.
		await p.waitForSelector(`${R} .ns-meter.is-hp .ns-meter-ghost.is-gain + .ns-meter-fill`, { timeout: 2000 });
		const fillW = () => p.evaluate((R) => document.querySelector(`${R} .ns-meter.is-hp .ns-meter-fill`).getBoundingClientRect().width, R);
		const w0 = await fillW();
		await p.waitForTimeout(1000);
		const w1 = await fillW();
		assert.ok(w1 > w0 + 2, `the fill grows into the heal (${w0} → ${w1})`);
		await waitFmAt(o, ILSE, f => f.hp === 15, 'healed 1');
		// Quick taps add up: three − taps show −3 and land as one change of 3 (temp HP first).
		await p.waitForTimeout(1300);
		for (let i = 0; i < 3; i++) await hp.locator('[aria-label="Take 1 damage"]').click();
		assert.equal(await hp.locator(`${NUMS} .ns-meter-delta`).textContent(), '−3');
		assert.equal(await hp.locator(`${NUMS} .ns-meter-cur`).textContent(), '14', 'the running number: 15 + 2 temp − 3');
		assert.equal(await hp.locator('.ns-meter-nums.is-on-fill .ns-meter-cur').textContent(), '14', 'both tones show it');
		assert.equal((await sheetFmOf(o, ILSE)).hp, 15, 'nothing written while tapping');
		await waitFmAt(o, ILSE, f => f.hp === 14 && f.temp_hp === 0, 'one change of 3');
		await mana.locator('[aria-label="Spend 1 mana"]').click();
		await waitFmAt(o, ILSE, f => f.mana === 5, 'spent 1 mana');
		await mana.locator('[aria-label="Regain 1 mana"]').click();
		await p.waitForSelector(`${R} .ns-meter.is-mana .ns-meter-ghost.is-gain`, { timeout: 2000 });
		await waitFmAt(o, ILSE, f => f.mana === 6, 'regained 1 mana');
		// The HP calculator from the bar: 7 damage (2 temp, then 5).
		await hp.locator('.ns-meter-bar').click();
		const pad = p.locator('.ev-hp-pad');
		await pad.waitFor();
		await p.keyboard.type('7');
		await pad.locator('.hp-pad-apply').click();
		// The lost HP lingers on the bar in the highlight colour, then drains away.
		await p.waitForSelector(`${R} .ns-meter.is-hp .ns-meter-ghost.is-loss`, { timeout: 2000 });
		await p.waitForTimeout(150);
		await hp.screenshot({ path: join(ARTIFACTS, 'sheet-hp-damage-ghost.png') });
		await p.waitForSelector(`${R} .ns-meter.is-hp .ns-meter-ghost`, { state: 'detached', timeout: 3000 });
		await waitFmAt(o, ILSE, f => f.hp === 7 && f.temp_hp === 0, '7 damage through the calculator');
		// Defend, when the player says so: their Defense comes off the hit, and it costs an action.
		const armor = Number(await sheet.locator('.ns-box-armor .ns-box-value').textContent());
		await hp.locator('.ns-meter-bar').click();
		await pad.waitFor();
		await p.keyboard.type('5');
		await pad.locator('.qa-defend').click();
		assert.equal(await pad.locator('.hp-pad-apply').textContent(), `Deal ${Math.max(0, 5 - armor)} damage`);
		await pad.locator('.hp-pad-apply').click();
		await waitFmAt(o, ILSE, f => f.hp === 7 - Math.max(0, 5 - armor) && f.actions === 2 && (f.reactions_used ?? []).includes('Defend'), 'Defend: Defense off the hit, an action spent');
		await o.eval(async (app, _p, path) => { await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(path), (fm) => { fm.hp = 7; delete fm.actions; delete fm.reactions_used; }); }, ILSE);
		await waitFmAt(o, ILSE, f => f.hp === 7 && f.actions === undefined, 'back to 7 HP and 3 actions');
		// The mana calculator from its button: spend 4, then set 9.
		await mana.locator('.ns-meter-calc').click();
		const mp = p.locator('.nimble-mana-pad');
		await mp.waitFor();
		assert.equal(await mp.locator('.hp-pad-mode.is-active').textContent(), 'Spend');
		await p.keyboard.type('4');
		assert.equal(await mp.locator('.hp-pad-preview').textContent(), '6 → 2 of 10 mana');
		await p.screenshot({ path: join(ARTIFACTS, 'sheet-mana-calculator.png') });
		await mp.locator('.hp-pad-apply').click();
		await waitFmAt(o, ILSE, f => f.mana === 2, 'spent 4 through the calculator');
		await mana.locator('.ns-meter-bar').click();
		await mp.waitFor();
		await mp.locator('.hp-pad-mode', { hasText: 'Set' }).click();
		await p.keyboard.type('9');
		await mp.locator('.hp-pad-apply').click();
		await waitFmAt(o, ILSE, f => f.mana === 9, 'set mana to 9');
		const bad = await p.evaluate(pillOffenders, { root: `${R} .ns-sheet`, tolerance: 1, selectors: ['.ns-meter-bar'] });
		assert.deepEqual(bad, [], 'misaligned meters');
	} finally {
		await o.eval(async (app, _p, path) => { const f = app.vault.getAbstractFileByPath(path); if (f) await app.vault.delete(f); }, ILSE);
	}
});

test('phone: character sheet at phone width, HP pad as a sheet, sticky tabs', async (o) => {
	const p = o.page;
	await resetEncounter(o);
	const cdp = await p.context().newCDPSession(p);
	const tap = async (loc) => {
		await loc.scrollIntoViewIfNeeded().catch(() => {});
		const b = await loc.boundingBox();
		assert.ok(b, 'tap target is visible');
		const x = b.x + b.width / 2, y = b.y + b.height / 2;
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await p.waitForTimeout(250);
	};
	// Playwright's own viewport wins over a CDP metrics override in this harness, so size the page through it.
	await p.setViewportSize({ width: 360, height: 780 });
	await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
	await o.eval(async (app, plugin) => { await plugin.saveSettings(); }); await p.waitForTimeout(400); // switching to and from phone mode reloads settings; don't let it read a half-written file
	await o.eval((app) => app.emulateMobile(true));
	await p.waitForTimeout(1200);
	try {
		await withSheetNote(o, async () => {
			await o.openFile(SHEET_NOTE);
			const sheet = p.locator(`${R} .ev-sheet`);
			await sheet.waitFor();
			// Nothing spills past the screen.
			const spill = await p.evaluate((R) => {
				const s = document.querySelector(`${R} .ev-sheet`);
				const r = s.getBoundingClientRect();
				return [...s.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }).map(e => e.className).slice(0, 5);
			}, R);
			assert.deepEqual(spill, [], 'nothing wider than the sheet');
			assert.equal(await p.evaluate((R) => getComputedStyle(document.querySelector(`${R} .ns-sk-row`)).gridTemplateColumns.split(' ').length, R), 5, 'the skills band, five to a row on a phone');
			// Nothing in the band, the skills or the tabs is cut off: every label shows in full.
			const clipped = await p.evaluate((R) => [...document.querySelectorAll(`${R} :is(.ns-box-label, .ns-skill-name, .ns-stat-label, .ns-tab-label, .ns-scroll-title, .ev-pill-text)`)]
				.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent), R);
			assert.deepEqual(clipped, [], 'labels cut off on a phone');
			await p.screenshot({ path: join(ARTIFACTS, 'sheet-phone-light.png') });

			await tap(sheet.locator('.ns-hp'));
			assert.equal(await p.locator('.ev-hp-pad.is-sheet').count(), 1, 'HP pad is a bottom sheet');
			for (const k of ['3']) await tap(p.locator('.hp-pad-keys button', { hasText: exact(k) }));
			await tap(p.locator('.hp-pad-apply'));
			await waitFm(o, f => f.hp === 17, 'hp 17');

			await tap(sheet.locator('.ns-tab[data-tab="inventory"]'));
			await p.waitForTimeout(200);
			await p.screenshot({ path: join(ARTIFACTS, 'sheet-phone-inventory.png') });
			// Scroll down: the tabs stick to the top.
			const scroller = `${R} .markdown-preview-view`;
			// Scroll just past where the tabs start (the sheet ends soon after on a short tab), whatever the top.
			await p.evaluate(([R, sel]) => {
				const view = document.querySelector(sel);
				const tabs = document.querySelector(`${R} .ns-tabs`);
				view.scrollTop += tabs.getBoundingClientRect().top - view.getBoundingClientRect().top + 80;
			}, [R, scroller]);
			await p.waitForTimeout(200);
			const stuck = await p.evaluate(([R, sel]) => {
				// The scroller's top padding leaves room for the phone's floating header; sticky stops there.
				const view = document.querySelector(sel);
				const t = document.querySelector(`${R} .ns-tabs`).getBoundingClientRect();
				const top = view.getBoundingClientRect().top + parseFloat(getComputedStyle(view).paddingTop);
				return { ok: Math.abs(t.top - top) < 4, tabs: t.top, top };
			}, [R, scroller]);
			assert.ok(stuck.ok, `tabs stick at the top while scrolling: ${JSON.stringify(stuck)}`);
			await p.evaluate((sel) => { document.querySelector(sel).scrollTop = 0; }, scroller);
			await tap(sheet.locator('.ns-tab[data-tab="actions"]'));
			await setTheme(o, 'theme-dark');
			await p.waitForTimeout(250);
			await p.screenshot({ path: join(ARTIFACTS, 'sheet-phone-dark.png') });
		});
	} finally {
		await p.evaluate(() => document.querySelectorAll('.ev-popover, .modal-container, .menu').forEach(n => n.remove()));
		await o.eval(async (app, plugin) => { await plugin.saveSettings(); }); await p.waitForTimeout(400); // switching to and from phone mode reloads settings; don't let it read a half-written file
		await o.eval((app) => app.emulateMobile(false));
		await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
		await p.setViewportSize({ width: 1400, height: 900 });
		await p.waitForTimeout(800);
	}
});

test('phone: the character wizard fits a phone; two taps swap stats, the steps swipe', async (o) => {
	const p = o.page;
	const cdp = await p.context().newCDPSession(p);
	const tap = async (loc) => {
		const b = await loc.boundingBox();
		assert.ok(b, 'tap target is visible');
		const x = b.x + b.width / 2, y = b.y + b.height / 2;
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await p.waitForTimeout(250);
	};
	await p.setViewportSize({ width: 360, height: 780 });
	await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
	await o.eval(async (app, plugin) => { await plugin.saveSettings(); }); await p.waitForTimeout(400);
	await o.eval((app) => app.emulateMobile(true));
	await p.waitForTimeout(1200);
	try {
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
		const m = p.locator('.modal.nimble-newchar-modal');
		await m.waitFor();
		await m.locator('select[data-k="class"]').selectOption('Hunter');
		for (let i = 0; i < 2; i++) await tap(m.locator('[data-k="level-plus"]'));
		await tap(m.locator('.eb-next'));
		await p.waitForTimeout(450);
		const stat = (k) => m.locator('.eb-panel.is-active .lu-place', { hasText: k });
		// Hunter: DEX and WIL are key. Standard puts 2 on both; swap DEX's 2 with STR's 0, and back.
		assert.equal(await stat('DEX').locator('.ns-stat-value').innerText(), '2');
		await tap(stat('DEX').locator('.ns-stat-box'));
		await tap(stat('STR').locator('.ns-stat-box'));
		assert.equal(await stat('STR').locator('.ns-stat-value').innerText(), '2');
		assert.equal(await m.locator('.eb-panel.is-active .lu-warn').count(), 1, 'DEX is short now');
		await m.screenshot({ path: join(ARTIFACTS, 'new-character-phone.png') });
		// Nothing spills past the dialog, on any step.
		const steps = await m.locator('.eb-dot').count();
		for (let k = 0; k < steps; k++) {
			await m.locator('.eb-dot').nth(k).click();
			await p.waitForTimeout(450);
			const spill = await p.evaluate(() => {
				const panel = document.querySelector('.nimble-wizard .eb-panel.is-active');
				const r = panel.getBoundingClientRect();
				return [...panel.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1) && !e.closest('.lu-compare'); }).map(e => String(e.className)).slice(0, 5);
			});
			assert.deepEqual(spill, [], `step ${k} fits the phone`);
		}
		// A sideways swipe moves between steps.
		await m.locator('.eb-dot').nth(2).click();
		await p.waitForTimeout(450);
		const before = await m.locator('.eb-dot.is-active').innerText();
		const vp = await m.locator('.eb-viewport').boundingBox();
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: vp.x + vp.width - 30, y: vp.y + 200 }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: vp.x + 40, y: vp.y + 205 }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await p.waitForTimeout(500);
		assert.notEqual(await m.locator('.eb-dot.is-active').innerText(), before, 'swiped to the next step');
	} finally {
		await p.evaluate(() => document.querySelectorAll('.ev-popover, .modal-container, .menu').forEach(n => n.remove()));
		await o.eval(async (app, plugin) => { await plugin.saveSettings(); }); await p.waitForTimeout(400);
		await o.eval((app) => app.emulateMobile(false));
		await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
		await p.setViewportSize({ width: 1400, height: 900 });
		await p.waitForTimeout(800);
	}
});

test('phone: the 5e character sheet fits a phone, its HP opens the keypad as a sheet', async (o) => {
	const p = o.page;
	const C = 'Campaigns/Phone Coast';
	const note = `${C}/Party/Wren.md`;
	const cdp = await p.context().newCDPSession(p);
	const tap = async (loc) => {
		await loc.scrollIntoViewIfNeeded().catch(() => {});
		const b = await loc.boundingBox();
		assert.ok(b, 'tap target is visible');
		const x = b.x + b.width / 2, y = b.y + b.height / 2;
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await p.waitForTimeout(250);
	};
	await o.eval(async (app, plugin, [C, note]) => {
		const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
		await plugin.campaigns.createCampaign({ name: 'Phone Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
		await app.vault.createFolder(`${C}/Party`).catch(() => {});
		// Written by hand, without the sheet note class: the sheet still takes the page.
		await app.vault.create(note, ['---', 'class: Wizard', 'species: Elf', 'background: Sage', 'level: 5', 'edition: "2024"', 'int: 17', 'dex: 14', 'con: 13', 'hp: 20', 'hp_max: 27',
			'skills: [Arcana, Sleight of Hand]', 'spells: [Fire Bolt, Shield, Fireball]', 'conditions: [Frightened]', 'inventory:', '  - { name: Dagger, equipped: true }', '---', '', '```5e-sheet', '```', ''].join('\n'));
	}, [C, note]);
	await p.setViewportSize({ width: 360, height: 780 });
	await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
	await o.eval(async (app, plugin) => { await plugin.saveSettings(); }); await p.waitForTimeout(400); // switching to and from phone mode reloads settings; don't let it read a half-written file
	await o.eval((app) => app.emulateMobile(true));
	await p.waitForTimeout(1200);
	try {
		await o.openFile(note, 'preview');
		const sheet = p.locator(`${R} .dnd5e-sheet`);
		await sheet.waitFor({ timeout: 5000 });
		await p.waitForTimeout(300);
		// Nothing spills past the screen, and the labels show in full.
		const spill = await p.evaluate((R) => {
			const s = document.querySelector(`${R} .dnd5e-sheet`);
			const r = s.getBoundingClientRect();
			return [...s.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }).map(e => e.className).slice(0, 5);
		}, R);
		assert.deepEqual(spill, [], 'nothing wider than the sheet');
		// Every damage button on the sheet is one width.
		const dmgWidths = await p.evaluate((R) => [...document.querySelectorAll(`${R} .dnd5e-sheet .dnd5e-dmg`)].map(b => Math.round(b.getBoundingClientRect().width)), R);
		assert.ok(dmgWidths.length >= 2 && new Set(dmgWidths).size === 1, `damage buttons one width: ${dmgWidths}`);
		const clipped = await p.evaluate((R) => [...document.querySelectorAll(`${R} .dnd5e-sheet :is(.dnd5e-sheet-box-label, .dnd5e-row-name, .dnd5e-sheet-ability-name, .dnd5e-tab .ev-pill-text)`)]
			.filter(e => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent), R);
		assert.deepEqual(clipped, [], 'labels cut off on a phone');
		assert.equal(await p.evaluate((R) => document.querySelector(`${R} .metadata-container`)?.checkVisibility() ?? false, R), false, 'properties hidden');
		await p.screenshot({ path: join(ARTIFACTS, 'dnd5e-sheet-phone-light.png') });

		// The bar opens the keypad, a bottom sheet on a phone.
		await tap(sheet.locator('.ns-meter-bar'));
		assert.equal(await p.locator('.ev-hp-pad.is-sheet').count(), 1, 'HP pad is a bottom sheet');
		await tap(p.locator('.hp-pad-keys button', { hasText: exact('3') }));
		await tap(p.locator('.hp-pad-apply'));
		await o.waitFor(async () => (await o.eval((app, _p, path) => app.metadataCache.getCache(path)?.frontmatter?.hp, note)) === 17, { what: 'hp 17' });
		await tap(sheet.locator('.dnd5e-tab[data-tab="spells"]'));
		await p.waitForTimeout(200);
		await p.screenshot({ path: join(ARTIFACTS, 'dnd5e-sheet-phone-spells.png') });
		await tap(sheet.locator('.dnd5e-tab[data-tab="actions"]'));
		await setTheme(o, 'theme-dark');
		await p.waitForTimeout(250);
		await p.evaluate((R) => { document.querySelector(`${R} .markdown-preview-view`).scrollTop = 0; }, R);
		await p.screenshot({ path: join(ARTIFACTS, 'dnd5e-sheet-phone-dark.png') });

		// The wizards fit the narrowest phone: New character's plaques, class choices and equipment cards, and Level up.
		await setTheme(o, 'theme-light');
		await p.setViewportSize({ width: 320, height: 700 });
		await p.waitForTimeout(400);
		const W = '.modal.ev-entity-builder';
		const spills = () => p.evaluate((W) => {
			const m = document.querySelector(W);
			const r = m.getBoundingClientRect();
			return [...m.querySelectorAll('.eb-panel.is-active *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && e.checkVisibility() && (b.right > r.right + 1 || b.left < r.left - 1); }).map(e => e.className).slice(0, 5);
		}, W);
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
		await p.locator(W).waitFor();
		for (const step of ['Abilities', 'Class', 'Equipment']) {
			await tap(p.locator(`${W} .eb-dot`, { hasText: step }));
			await p.waitForTimeout(450);
			assert.deepEqual(await spills(), [], `New character's ${step} step fits a phone`);
			await p.screenshot({ path: join(ARTIFACTS, `dnd5e-wizard-phone-${step.toLowerCase()}.png`) });
		}
		// Closed the way a person would (so the dialog lets go of the keyboard), asking first if it does.
		const closeBuilder = async () => {
			await p.keyboard.press('Escape');
			const discard = p.locator('.modal-container button.mod-warning', { hasText: 'Discard' });
			await p.waitForTimeout(300);
			if (await discard.count()) await discard.first().click();
			await p.locator(W).waitFor({ state: 'detached' });
		};
		await closeBuilder();
		await tap(sheet.locator('.dnd5e-sheet-actions button', { hasText: 'Level up' }));
		await p.locator(W).waitFor();
		await p.waitForTimeout(450);
		assert.deepEqual(await spills(), [], 'Level up fits a phone');
		await p.screenshot({ path: join(ARTIFACTS, 'dnd5e-level-up-phone.png') });
		await closeBuilder();
	} finally {
		await setTheme(o, 'theme-light');
		await p.evaluate(() => document.querySelectorAll('.ev-popover, .modal-container, .menu').forEach(n => n.remove()));
		await o.eval(async (app, plugin) => { await plugin.saveSettings(); }); await p.waitForTimeout(400);
		await o.eval((app) => app.emulateMobile(false));
		await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
		await p.setViewportSize({ width: 1400, height: 900 });
		await p.waitForTimeout(800);
		await o.eval(async (app, plugin, C) => {
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});
