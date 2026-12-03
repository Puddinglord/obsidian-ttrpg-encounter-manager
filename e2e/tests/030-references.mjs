// Inline references

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, S, T, PREVIEW, resetEncounter, creatures, parkMouse, menuTitles, clickMenu } from '../lib/helpers.mjs';

const rectsOverlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('reading view: inline references resolve, unknown ones are flagged', async (o) => {
	await o.openFile('Adventure.md');
	await o.waitFor(() => o.page.evaluate((R) => document.querySelectorAll(`${R} .ev-inline-ref`).length === 5, R),
		{ timeout: 5000, what: 'reading view to render 5 inline references' });
	const r = await o.page.evaluate((R) => ({
		found: [...document.querySelectorAll(`${R} .ev-inline-found .ev-inline-name`)].map(e => e.textContent),
		bundled: document.querySelectorAll(`${R} .ev-inline-found.is-bundled`).length,
		missing: [...document.querySelectorAll(`${R} .ev-inline-unresolved`)].map(e => e.dataset.nimbleRef),
	}), R);
	// The vault's Goblin note wins over the bundled Goblin.
	assert.deepEqual(r.found, ['Goblin', 'Goblin Boss', 'Young Dragon', 'Goblin']);
	assert.equal(r.bundled, 0);
	assert.deepEqual(r.missing, ['Mire Owlbear']);
	assert.equal(await o.eval((app, plugin) => plugin.runtime('nimble').index.get('Goblin').filePath), 'Bestiary/Goblin.md');
});

test('bundled reference: Krogg resolves, previews with an action bar, and goes away with the bestiary setting', async (o) => {
	await resetEncounter(o);
	await o.openFile('Goblin Court.md');
	await parkMouse(o);
	const krogg = o.page.locator(`${R} .ev-inline-found.is-bundled`, { hasText: 'Krogg, Goblin King' });
	await krogg.waitFor({ timeout: 5000 });
	await krogg.locator('.ev-inline-name').hover();
	await o.page.waitForSelector(PREVIEW, { timeout: 2000 });
	const p = await o.page.evaluate((P) => {
		const el = document.querySelector(P);
		return {
			name: el.querySelector('.monster-name')?.textContent,
			kicker: el.querySelector('.monster-kicker')?.textContent,
			actions: [...el.querySelectorAll('.statblock-actions .statblock-action:not(.statblock-action-more)')].map(b => b.textContent),
			more: el.querySelectorAll('.statblock-actions .statblock-action-more').length,
			source: el.querySelector('.monster-source')?.textContent,
			// The note's block, a size down, in Nimble's look.
			block: [...(el.querySelector('.ev-stat-block')?.classList ?? [])].filter(c => c === 'is-compact' || c === 'ev-sys-nimble').sort(),
		};
	}, PREVIEW);
	assert.deepEqual(p.block, ['ev-sys-nimble', 'is-compact']);
	assert.equal(p.name, 'Krogg, Goblin King');
	assert.match(p.kicker, /^Level 2 Solo/);
	assert.deepEqual(p.actions, ['Add', 'Compendium', 'Copy to vault']);
	assert.equal(p.more, 1, 'Add has a menu (Add several…, tougher, weaker)');
	assert.match(p.source, /Monsters & More p\.7/);
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-hover-bundled.png') });

	// Add from the preview's action bar.
	await o.page.locator(`${PREVIEW} .statblock-action`, { hasText: 'Add' }).click();
	await o.page.waitForTimeout(200);
	assert.deepEqual((await creatures(o)).map(c => c.label), ['Krogg, Goblin King-1']);
	await o.page.keyboard.press('Escape');
	assert.equal(await o.page.locator(PREVIEW).count(), 0);

	// Turning the bundled bestiary off leaves the reference unresolved.
	try {
		await o.eval((app, plugin) => { plugin.settings.bundledBestiary = false; plugin.runtime('nimble').loadBundledBestiary(); });
		await o.waitFor(() => o.page.evaluate((R) => [...document.querySelectorAll(`${R} .ev-inline-unresolved`)].some(e => e.dataset.nimbleRef === 'Krogg, Goblin King'), R),
			{ timeout: 3000, what: 'Krogg to go unresolved' });
	} finally {
		await o.eval((app, plugin) => { plugin.settings.bundledBestiary = true; plugin.runtime('nimble').loadBundledBestiary(); });
	}
	await o.waitFor(() => o.page.evaluate((R) => !document.querySelector(`${R} .ev-inline-unresolved`), R), { timeout: 3000, what: 'Krogg to resolve again' });
});

test('copy to vault: a Nimble book monster lands in the campaign\'s Monsters folder, outside any campaign in Bestiary', async (o) => {
	const C = 'Campaigns/Copies';
	const inCampaign = `${C}/Monsters/Krogg, Goblin King.md`;
	const outside = 'Bestiary/Krogg, Goblin King.md';
	const copyKrogg = async (note) => {
		await o.openFile(note, 'preview');
		await parkMouse(o);
		const krogg = o.page.locator(`${R} .ev-inline-found.is-bundled`, { hasText: 'Krogg, Goblin King' });
		await o.waitFor(async () => (await krogg.count()) === 1, { what: `the book's Krogg in ${note}` });
		await krogg.locator('.ev-inline-name').hover();
		await o.page.waitForSelector(PREVIEW, { timeout: 2000 });
		await o.page.locator(`${PREVIEW} .statblock-action`, { hasText: 'Copy to vault' }).click();
	};
	const exists = (path) => o.eval((app, _p, path) => !!app.vault.getAbstractFileByPath(path), path);
	try {
		await o.eval(async (app) => {
			for (const d of ['Campaigns', 'Campaigns/Copies']) if (!app.vault.getAbstractFileByPath(d)) await app.vault.createFolder(d);
			await app.vault.create('Campaigns/Copies/Copies.md', '---\nnimble: campaign\n---\n');
			await app.vault.create('Campaigns/Copies/Throne Room.md', 'Krogg holds court: `nimble:Krogg, Goblin King`.\n');
		});
		await o.waitFor(() => o.eval((app, plugin, C) => plugin.campaigns.campaigns.some(c => c.folder === C), C), { what: 'the campaign indexed' });
		await o.eval((app, plugin, C) => plugin.campaigns.setActive(C), C);

		// From a note in the campaign: its Monsters folder (made on first use), the note as Nimble writes it.
		await copyKrogg(`${C}/Throne Room.md`);
		await o.waitFor(() => exists(inCampaign), { what: 'the copy in the campaign\'s Monsters folder' });
		// It opens in a tab of its own (and opening it makes its campaign the active one).
		await o.waitFor(() => o.eval((app, _p, path) => app.workspace.getActiveFile()?.path === path, inCampaign), { what: 'the copy opened' });
		assert.equal(await exists(outside), false, 'nothing written to the vault-level Bestiary');
		const text = await o.eval((app, _p, path) => app.vault.adapter.read(path), inCampaign);
		assert.match(text, /^---\nnimble: monster\nlevel: "2"\nrole: legendary\ngroup: "Goblins"\nsource: "Monsters & More p\.7"\n---\n# Krogg, Goblin King\n\n```nimble\nname: Krogg, Goblin King\n[\s\S]*```\n$/);

		// From a note outside any campaign, with none active: Bestiary. (Called directly: with one campaign in the
		// vault, the campaign store makes it active again on its next rebuild, and a click would race that.)
		await o.page.keyboard.press('Escape');
		const made = await o.eval(async (app, plugin) => {
			await plugin.campaigns.setActive(null);
			const rt = plugin.runtime('nimble');
			const book = rt.index.all().find(e => e.bundled && e.name === 'Krogg, Goblin King');
			return (await rt.copyMonsterToVault(book.monster, 'Goblin Court.md')).path;
		});
		assert.equal(made, outside);
	} finally {
		await o.page.keyboard.press('Escape');
		await o.eval(async (app, plugin, paths) => {
			for (const p of paths) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, [outside, C]);
		await o.openFile('Goblin Court.md');
	}
});

test('add several: the Add menu asks how many, the field takes keys, Enter adds them', async (o) => {
	await resetEncounter(o);
	await o.openFile('Adventure.md');
	await parkMouse(o);
	const M = '.modal.nimble-count-modal';
	const openDialog = async () => {
		await o.page.locator(`${R} .ev-inline-name`, { hasText: /^Goblin$/ }).first().hover();
		await o.page.waitForSelector(PREVIEW, { timeout: 2000 });
		await o.page.locator(`${PREVIEW} .statblock-action-more`).click();
		const titles = await menuTitles(o);
		assert.ok(titles.includes('Add several…'), `menu: ${titles.join(', ')}`);
		assert.ok(!titles.includes('Add 2'));
		assert.ok(titles.includes('Add tougher (+1 level)') && titles.includes('Add weaker (−1 level)'));
		await clickMenu(o, 'Add several…');
		await o.page.waitForSelector(M, { timeout: 2000 });
		// The preview steps aside so it doesn't float over the dialog.
		assert.equal(await o.page.locator(PREVIEW).count(), 0);
	};

	await openDialog();
	assert.equal((await o.page.locator(`${M} .modal-title`).textContent()), 'Add Goblin');
	const field = await o.page.evaluate(() => ({ focused: document.activeElement?.classList.contains('nimble-count-input'), value: document.activeElement?.value }));
	assert.deepEqual(field, { focused: true, value: '2' });
	assert.equal(await o.page.locator(`${M} .nimble-count-add`).textContent(), 'Add 2');
	// Escape cancels: nothing added.
	await o.page.keyboard.press('Escape');
	await o.page.waitForSelector(M, { state: 'detached', timeout: 2000 });
	assert.deepEqual(await creatures(o), []);

	await parkMouse(o);
	await openDialog();
	// The 2 is selected, so typing replaces it; arrows step it; − stops at 1.
	await o.page.keyboard.type('4');
	await o.page.keyboard.press('ArrowUp');
	assert.equal(await o.page.inputValue(`${M} .nimble-count-input`), '5');
	await o.page.keyboard.press('ArrowDown');
	assert.equal(await o.page.inputValue(`${M} .nimble-count-input`), '4');
	assert.equal(await o.page.locator(`${M} .nimble-count-add`).textContent(), 'Add 4');
	await o.page.keyboard.press('Enter');
	await o.page.waitForSelector(M, { state: 'detached', timeout: 2000 });
	await o.page.waitForTimeout(200);
	assert.deepEqual((await creatures(o)).map(c => c.label), ['Goblin-1', 'Goblin-2', 'Goblin-3', 'Goblin-4']);

	// Tougher: two more, a level up (more HP than the 12 as written).
	await parkMouse(o);
	await openDialog();
	await o.page.locator(`${M} .nimble-count-seg`, { hasText: 'Tougher' }).click();
	assert.equal(await o.page.locator(`${M} .nimble-count-add`).textContent(), 'Add 2 tougher');
	await o.page.locator(`${M} .nimble-count-add`).click();
	await o.page.waitForSelector(M, { state: 'detached', timeout: 2000 });
	await o.page.waitForTimeout(200);
	const all = await creatures(o);
	assert.equal(all.length, 6);
	assert.ok(all.slice(4).every(c => c.max > 12), `tougher HP: ${all.slice(4).map(c => c.max)}`);
	await o.page.keyboard.press('Escape');
});

test('live preview: inline references render, raw text returns under the cursor', async (o) => {
	await o.openFile('Adventure.md', 'source');
	await o.page.waitForTimeout(300);
	const count = await o.page.locator(`${S} .cm-content .ev-inline-ref`).count();
	assert.equal(count, 5);
	// Put the cursor inside the first reference: it should show as raw text.
	await o.eval((app) => {
		const editor = app.workspace.activeEditor.editor;
		const line = 2; // "The party walks into a `nimble:Goblin` patrol..."
		const ch = editor.getLine(line).indexOf('nimble:Goblin') + 3;
		editor.setCursor({ line, ch });
		editor.focus();
	});
	await o.page.waitForTimeout(200);
	assert.equal(await o.page.locator(`${S} .cm-content .ev-inline-ref`).count(), 4);
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-live-preview.png') });
});

test('hover preview shows, then closes on Escape and on note change', async (o) => {
	await o.openFile('Adventure.md');
	await parkMouse(o); // start with the pointer off every reference
	await o.page.locator(`${R} .ev-inline-name`, { hasText: 'Young Dragon' }).hover();
	await o.page.waitForSelector(PREVIEW, { timeout: 2000 });
	assert.equal(await o.page.locator(`${PREVIEW} .monster-name`).textContent(), 'Young Dragon');
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-hover.png') });
	await o.page.keyboard.press('Escape');
	assert.equal(await o.page.locator(PREVIEW).count(), 0);

	await o.page.locator(`${R} .ev-inline-name`, { hasText: 'Goblin Boss' }).hover();
	await o.page.waitForSelector(PREVIEW, { timeout: 2000 });
	await o.openFile('Bestiary/Goblin.md');
	assert.equal(await o.page.locator(PREVIEW).count(), 0);
});

test('hover preview is interactive: roll dice inside it, it pins, never covers its anchor', async (o) => {
	await resetEncounter(o);
	await o.openFile('Adventure.md');
	await parkMouse(o); // start with the pointer off every reference
	const anchor = o.page.locator(`${R} .ev-inline-name`, { hasText: 'Goblin Boss' });
	await anchor.hover();
	await o.page.waitForSelector(PREVIEW, { timeout: 2000 });
	const rects = await o.page.evaluate(([P, R]) => {
		const a = [...document.querySelectorAll(`${R} .ev-inline-name`)].find(e => e.textContent === 'Goblin Boss').getBoundingClientRect();
		const p = document.querySelector(P).getBoundingClientRect();
		return { a: { left: a.left, right: a.right, top: a.top, bottom: a.bottom }, p: { left: p.left, right: p.right, top: p.top, bottom: p.bottom } };
	}, [PREVIEW, R]);
	assert.ok(!rectsOverlap(rects.a, rects.p), `preview ${JSON.stringify(rects.p)} covers its anchor ${JSON.stringify(rects.a)}`);
	assert.equal(await o.page.locator(`${PREVIEW}.is-pinned`).count(), 0);

	// Move into the preview and roll the Scimitar damage.
	const dice = o.page.locator(`${PREVIEW} .ev-dice-roll.is-clickable`, { hasText: '1d6+2' });
	await dice.hover();
	await o.page.waitForTimeout(500); // longer than the hide delay: it must stay open
	assert.equal(await o.page.locator(PREVIEW).count(), 1);
	await dice.click();
	await o.page.waitForTimeout(200);
	const log = await o.eval((app, plugin) => plugin.settings.rollLog);
	assert.equal(log.length, 1);
	assert.equal(log[0].label, 'Goblin Boss: Scimitar');
	assert.equal(await o.page.locator(`${T} .roll-log-entry`).count(), 1);

	// Clicking inside pinned it: moving away no longer closes it.
	assert.equal(await o.page.locator(`${PREVIEW}.is-pinned`).count(), 1);
	assert.equal(await o.page.locator(`${PREVIEW} .hover-preview-hint`).textContent(), 'Pinned');
	await o.page.mouse.move(2, 450);
	await o.page.waitForTimeout(500);
	assert.equal(await o.page.locator(PREVIEW).count(), 1);
	await o.page.keyboard.press('Escape');
	assert.equal(await o.page.locator(PREVIEW).count(), 0);

	// The ✕ button closes a pinned preview too.
	await anchor.hover();
	await o.page.waitForSelector(PREVIEW, { timeout: 2000 });
	await o.page.locator(`${PREVIEW} .hover-preview-close`).click();
	assert.equal(await o.page.locator(PREVIEW).count(), 0);
});

test('clicking an inline reference opens a quick look; Open page (or Cmd-click) goes to the note', async (o) => {
	await o.openFile('Adventure.md');
	const Q = '.modal.ev-record-modal';
	await o.page.locator(`${R} .ev-inline-name`, { hasText: 'Goblin Boss' }).click();
	await o.waitFor(async () => (await o.page.locator(Q).count()) === 1, { what: 'the quick-look modal' });
	assert.equal(await o.eval((app) => app.workspace.getActiveFile()?.path), 'Adventure.md', 'no page jump');
	assert.equal(await o.page.locator(`${Q} .record-title`).textContent(), 'Goblin Boss');
	assert.equal(await o.page.locator(`${Q} .ev-stat-block .monster-name`).textContent(), 'Goblin Boss');
	assert.equal(await o.page.locator(PREVIEW).count(), 0);
	await o.page.locator(`${Q} .record-btn`, { hasText: 'Open page' }).click();
	await o.page.waitForTimeout(400);
	assert.equal(await o.page.locator(Q).count(), 0);
	assert.equal(await o.eval((app) => app.workspace.getActiveFile()?.path), 'Bestiary/Goblin Boss.md');
	await o.openFile('Adventure.md');
	await o.page.locator(`${R} .ev-inline-name`, { hasText: 'Goblin Boss' }).click({ modifiers: ['Meta'] });
	await o.page.waitForTimeout(400);
	assert.equal(await o.page.locator(Q).count(), 0, 'Cmd-click skips the quick look');
	await o.eval((app) => { app.workspace.getLeavesOfType('markdown').slice(1).forEach(l => l.detach()); });
});

test('index updates live: new, renamed and deleted monsters', async (o) => {
	await o.openFile('Adventure.md');
	await o.eval((app) => app.vault.create('Bestiary/Mire Owlbear.md', '```nimble\nname: Mire Owlbear\nhp: 30\n```\n'));
	await o.waitFor(() => o.page.evaluate((R) => !document.querySelector(`${R} .ev-inline-unresolved`), R), { timeout: 5000, what: 'Mire Owlbear to resolve' });
	await o.eval((app) => app.fileManager.renameFile(app.vault.getAbstractFileByPath('Bestiary/Mire Owlbear.md'), 'Bestiary/Mire Owlbear (Swamp).md'));
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').index.get('Mire Owlbear')?.filePath === 'Bestiary/Mire Owlbear (Swamp).md'), { timeout: 5000, what: 'rename to be indexed' });
	await o.eval((app) => app.vault.delete(app.vault.getAbstractFileByPath('Bestiary/Mire Owlbear (Swamp).md')));
	await o.waitFor(() => o.page.evaluate((R) => !!document.querySelector(`${R} .ev-inline-unresolved`), R), { timeout: 5000, what: 'Mire Owlbear to go unresolved' });
});

test('autocomplete inserts a monster reference', async (o) => {
	await o.eval(async (app) => {
		const f = await app.vault.create('Scratch.md', 'Meet the \n');
		await app.workspace.getLeaf(false).openFile(f, { state: { mode: 'source' } });
		const editor = app.workspace.activeEditor.editor;
		editor.setCursor({ line: 0, ch: 9 });
		editor.focus();
	});
	await o.page.keyboard.type('`nimble:boss', { delay: 30 });
	// The list updates per keystroke; wait for it to reflect the full query.
	// Substring matches rank above fuzzy matches from the bundled bestiary.
	await o.waitFor(() => o.page.evaluate(() => {
		const names = [...document.querySelectorAll('.suggestion-container .ev-suggestion-name')].map(e => e.textContent);
		return names[0] === 'Goblin Boss';
	}), { timeout: 3000, what: '"Goblin Boss" to be the top suggestion' });
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(200);
	assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(0)), 'Meet the `nimble:Goblin Boss`');

	// Bundled monsters are suggested too, labelled with their book.
	await o.eval((app) => {
		const editor = app.workspace.activeEditor.editor;
		editor.setValue('Bow before \n');
		editor.setCursor({ line: 0, ch: 11 });
		editor.focus();
	});
	await o.page.keyboard.type('`nimble:krogg', { delay: 30 });
	await o.waitFor(() => o.page.evaluate(() => {
		const first = document.querySelector('.suggestion-container .ev-suggestion');
		return first?.querySelector('.ev-suggestion-name')?.textContent === 'Krogg, Goblin King'
			&& /Monsters & More/.test(first.querySelector('.ev-suggestion-note')?.textContent || '');
	}), { timeout: 3000, what: 'Krogg to be suggested from the bundled bestiary' });
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(200);
	assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(0)), 'Bow before `nimble:Krogg, Goblin King`');

	// Compendium entries too: `nimble:spell:` limits the list to spells.
	await o.eval((app) => {
		const editor = app.workspace.activeEditor.editor;
		editor.setValue('Cast \n');
		editor.setCursor({ line: 0, ch: 5 });
		editor.focus();
	});
	await o.page.keyboard.type('`nimble:spell:flame d', { delay: 30 });
	await o.waitFor(() => o.page.evaluate(() => document.querySelector('.suggestion-container .ev-suggestion-name')?.textContent === 'Flame Dart'),
		{ timeout: 3000, what: 'Flame Dart suggested' });
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(200);
	assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(0)), 'Cast `nimble:spell:Flame Dart`');
});

test('inline compendium refs: spells, features, classes and conditions resolve; click opens the card, hover previews it', async (o) => {
	await resetEncounter(o);
	await o.openFile('Compendium refs.md', 'preview');
	const found = `${R} .ev-inline-ref.ev-inline-found.is-compendium`;
	await o.waitFor(async () => (await o.page.locator(found).count()) === 10, { timeout: 5000, what: 'ten compendium refs' });
	const info = await o.page.evaluate((R) => ({
		kinds: [...document.querySelectorAll(`${R} .ev-inline-ref.is-compendium`)].map(e => [...e.classList].find(c => c.startsWith('kind-'))),
		names: [...document.querySelectorAll(`${R} .ev-inline-ref.is-compendium .ev-inline-name`)].map(e => e.textContent),
		monsters: [...document.querySelectorAll(`${R} .ev-inline-found:not(.is-compendium) .ev-inline-name`)].map(e => e.textContent),
		unresolved: [...document.querySelectorAll(`${R} .ev-inline-unresolved`)].map(e => e.querySelector('.ev-inline-name')?.textContent),
	}), R);
	assert.deepEqual(info.kinds, ['kind-feature', 'kind-spell', 'kind-spell', 'kind-class', 'kind-subclass', 'kind-feature', 'kind-feature', 'kind-item', 'kind-ancestry', 'kind-condition']);
	assert.deepEqual(info.names, ['Lay on Hands', 'Flame Dart', 'Flame Dart', 'Oathsworn', 'Oath of Vengeance', 'Blur', 'Blinding Aura', 'Short Sword', 'Dwarf', 'Dazed']);
	assert.deepEqual(info.monsters, ['Goblin'], 'a bare monster name is still a monster');
	assert.deepEqual(info.unresolved, ['Not A Real Spell']);

	// Click: the card in a dialog.
	await o.page.locator(found, { hasText: 'Flame Dart' }).first().locator('.ev-inline-name').click();
	await o.page.locator('.modal.nimble-cmp-modal').waitFor({ timeout: 3000 });
	assert.match(await o.page.locator('.modal.nimble-cmp-modal').innerText(), /Flame Dart/);
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await o.page.locator('.modal.nimble-cmp-modal').count()) === 0, { what: 'the card to close' });
	// The class page lists the class level by level.
	await o.page.locator(found, { hasText: 'Oathsworn' }).locator('.ev-inline-name').click();
	await o.page.locator('.modal.nimble-cmp-modal .nimble-cmp-levels').first().waitFor({ timeout: 3000 });
	assert.ok(await o.page.locator('.modal.nimble-cmp-modal .nimble-cmp-level').count() >= 10, 'class levels');
	await o.page.keyboard.press('Escape');

	// Hover: the same card as a preview.
	await parkMouse(o);
	await o.page.locator(found, { hasText: 'Dazed' }).locator('.ev-inline-name').hover();
	await o.page.waitForSelector(`${PREVIEW}.is-compendium`, { timeout: 3000 });
	assert.match(await o.page.locator(PREVIEW).innerText(), /Dazed/);
	await parkMouse(o);

	// Live Preview renders the same pills.
	await o.openFile('Compendium refs.md', 'source');
	await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 0, ch: 0 }); });
	await o.waitFor(async () => (await o.page.locator(`${S} .ev-inline-ref.is-compendium`).count()) === 10, { timeout: 5000, what: 'compendium refs in Live Preview' });
	assert.equal(await o.page.locator(`${S} .ev-inline-unresolved`).count(), 1);
});
