// The slash menu, link pills, /spell and boxes.

import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { R, resetEncounter, creatures } from '../lib/helpers.mjs';

test('slash commands: /encounter, /monster, /add, /roll', async (o) => {
	await resetEncounter(o);
	await o.eval(async (app) => {
		const old = app.vault.getAbstractFileByPath('Slash.md');
		if (old) await app.vault.delete(old);
		await app.vault.create('Slash.md', '# Prep\n\n');
	});
	await o.openFile('Slash.md', 'source');
	await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 2, ch: 0 }); ed.focus(); });
	const type = async (t) => { await o.page.keyboard.type(t, { delay: 15 }); await o.page.waitForTimeout(250); };
	const menu = o.page.locator('.suggestion-container .nimble-slash-item');

	await type('/');
	await o.waitFor(async () => (await menu.count()) > 10, { what: 'the slash menu' });
	await type('enc');
	await o.page.keyboard.press('Enter');
	await type('3 goblin minion, krogg');
	await o.waitFor(async () => /Krogg/.test(await menu.first().textContent()), { what: 'encounter suggestion' });
	assert.match(await menu.first().locator('.nimble-slash-badge').textContent(), /^(Trivial|Easy|Medium|Hard|Deadly|Very Deadly)$/);
	await o.page.keyboard.press('Enter');
	await type('Boss: /monster krogg');
	await o.page.keyboard.press('Enter');
	await o.page.keyboard.press('Enter');
	await type('/add 2 bandit');
	await o.page.keyboard.press('Enter');
	await type('/roll 2d6+3');
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(300);

	const text = await o.eval((app) => app.workspace.activeEditor.editor.getValue());
	assert.match(text, /```nimble-encounter\nname: New encounter\n(party: true\n)?monsters:\n- 3 Goblin Minion\n- 1 Krogg, Goblin King\n```\nBoss: `nimble:Krogg, Goblin King` /);
	assert.match(text, /🎲 2d6\+3 → \*\*\d+\*\*/);
	assert.doesNotMatch(text, /\/add/);
	assert.deepEqual((await creatures(o)).map(c => c.label), ['Bandit-1', 'Bandit-2']);
});

test('Omnisearch: a monster says how hard it is for the party on its own, and "3 …" how hard the fight gets', async (o) => {
	await resetEncounter(o);
	const box = o.page.locator('.nimble-omnisearch .prompt-input');
	const row = o.page.locator('.nimble-omnisearch .nimble-spot-row', { hasText: 'Young Dragon' }).first();
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:spotlight'));
	await box.waitFor();
	await box.fill('young dragon');
	await row.locator('.ev-rate').waitFor({ timeout: 4000 });
	const levels = async (sel) => Number(/([\d.]+) of [\d.]+ monster levels$/.exec(await row.locator(sel).getAttribute('aria-label'))[1]);
	const alone = await levels('.ev-rate');
	assert.match(await row.locator('.ev-rate').textContent(), /^(Trivial|Easy|Medium|Hard|Deadly|Very Deadly)$/);
	assert.match(await row.locator('.ev-rate').getAttribute('aria-label'), /^1 × Young Dragon for /);
	assert.equal(await row.locator('.nimble-difficulty').count(), 0, 'the dark tag is the fight\'s');
	await box.fill('3 young dragon');
	await row.locator('.nimble-difficulty').waitFor({ timeout: 4000 });
	assert.equal(await levels('.nimble-difficulty'), alone * 3, 'three are three times one');
	assert.equal(await row.locator('.ev-rate').count(), 0);
	await o.page.keyboard.press('Escape');
});

test('slash: long names keep their whole text beside a rating, and the menu stays in the window', async (o) => {
	const size = o.page.viewportSize() ?? await o.page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
	try {
		for (const width of [size.width, 400]) {
			await o.page.setViewportSize({ width, height: size.height });
			for (const [typed, names] of [
				['/add 12 alaric', ['Add 12 × Alaric Draegoth, the Crimson Count', 'Add 12 × Alaric Draegoth, the Crimson Count (GM Guide)']],
				['/encounter 2 alaric draegoth, 4 florindris, 12 heytet', ['2 Alaric Draegoth, the Crimson Count, 4 Florindris, Bane of the Forest, 12 Heytet-Seqat, Scorpion Queen']],
			]) {
				await o.eval(async (app) => {
					const f = app.vault.getAbstractFileByPath('Slash Long.md');
					if (f) await app.vault.modify(f, '# Prep\n\n'); else await app.vault.create('Slash Long.md', '# Prep\n\n');
				});
				await o.openFile('Slash Long.md', 'source');
				await o.page.waitForTimeout(250);
				await o.eval((app) => { app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse(); const ed = app.workspace.activeEditor.editor; ed.setValue('# Prep\n\n'); ed.setCursor({ line: 2, ch: 0 }); ed.focus(); });
				await o.page.keyboard.type(typed, { delay: 12 });
				// Measured in one go, and again if the menu redrew meanwhile.
				const measure = () => o.page.evaluate(() => [...document.querySelectorAll('.suggestion-container .nimble-slash-item')].filter(e => e.querySelector('.nimble-slash-badge')).map((e) => {
					const t = e.querySelector('.nimble-slash-title');
					const badge = e.querySelector('.nimble-slash-badge').getBoundingClientRect();
					const box = e.closest('.suggestion-container').getBoundingClientRect();
					return { name: t.textContent, cut: t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1, badgeIn: badge.left >= box.left && badge.right <= box.right, inWindow: box.left >= 0 && box.right <= window.innerWidth };
				}));
				let rows = [];
				await o.waitFor(async () => { rows = await measure(); return names.every(n => rows.some(r => r.name === n && r.inWindow)); }, { what: `${typed} at ${width}px, in the window` });
				for (const name of names) assert.deepEqual(rows.find(r => r.name === name), { name, cut: false, badgeIn: true, inWindow: true }, `${typed} at ${width}px`);
				await o.page.keyboard.press('Escape');
			}
		}
	} finally {
		await o.page.setViewportSize(size);
		await o.eval(async (app) => {
			const f = app.vault.getAbstractFileByPath('Slash Long.md');
			if (f) await app.vault.delete(f);
			app.workspace.rightSplit.expand();
		});
	}
});

test('slash: /quest links a quest from this campaign, finished ones last; /hook is the quest box', async (o) => {
	try {
		await o.eval(async (app, plugin) => {
			const old = app.vault.getAbstractFileByPath('Campaigns/Questing');
			if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Questing', level: 1, heroes: 4, starter: true });
			await app.vault.create('Campaigns/Questing/Quests/Clear the Mine.md', '---\nnimble: quest\nstatus: completed\n---\n');
			await app.vault.create('Campaigns/Questing/Quests/The Missing Caravan.md', '---\nnimble: quest\nstatus: active\ntype: side\ngiver: "[[Tobren Kask]]"\n---\n');
			await app.vault.create('Campaigns/Questing/Quests/Vecna- The Hand.md', '---\nnimble: quest\ntitle: "Vecna: The Hand"\n---\n');
		});
		await o.waitFor(() => o.eval((app, plugin) => plugin.campaigns.campaigns.find(c => c.folder === 'Campaigns/Questing')?.sections.find(s => s.name === 'Quests')?.notes.length === 3), { what: 'the quests in the index' });
		await o.openFile('Campaigns/Questing/Chapter 1/Opening Scene.md', 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: ed.lineCount(), ch: 0 }); ed.replaceSelection('\n'); ed.focus(); });
		const type = async (t) => { await o.page.keyboard.type(t, { delay: 15 }); await o.page.waitForTimeout(250); };
		const menu = o.page.locator('.suggestion-container .nimble-slash-item');
		const titles = () => menu.locator('.nimble-slash-title').allInnerTexts();

		// Bare /quest lists them all, open quests first; the finished one is last.
		await type('/quest');
		await o.waitFor(async () => (await titles())[0] === '/quest', { what: '/quest first in the menu' });
		await o.page.keyboard.press('Enter');
		await o.waitFor(async () => (await titles()).length === 3, { what: 'the quest list' });
		assert.deepEqual(await titles(), ['The Missing Caravan', 'Vecna: The Hand', 'Clear the Mine']);
		assert.match(await menu.first().locator('.nimble-slash-detail').innerText(), /active · side · from Tobren Kask/);
		// Typing narrows it; Enter writes the link.
		await type('carav');
		await o.waitFor(async () => (await titles()).join() === 'The Missing Caravan', { what: 'the search to narrow' });
		await o.page.keyboard.press('Enter');
		await type(' then ');
		// A quest whose name isn't a safe file name links under its real title.
		await type('/quest vecna');
		await o.waitFor(async () => (await titles()).join() === 'Vecna: The Hand', { what: 'the titled quest' });
		await o.page.keyboard.press('Enter');
		await type(' ');
		// No match: says where quests are made, and writes nothing.
		await type('/quest dragon');
		await o.waitFor(async () => /No quest matches "dragon"/.test((await titles()).join()), { what: 'the no-match row' });
		assert.match(await menu.first().locator('.nimble-slash-detail').innerText(), /Campaign panel/);
		await o.page.keyboard.press('Escape');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; const l = ed.lastLine(); ed.replaceRange('', { line: l, ch: ed.getLine(l).lastIndexOf('/quest dragon') }, { line: l, ch: ed.getLine(l).length }); ed.replaceSelection('\n'); });
		// /hook is the quest box now.
		await type('/hook');
		await o.waitFor(async () => (await titles())[0] === '/hook', { what: '/hook first in the menu' });
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(300);

		const text = await o.eval((app) => app.workspace.activeEditor.editor.getValue());
		assert.match(text, /\[\[The Missing Caravan\]\] then \[\[Vecna- The Hand\|Vecna: The Hand\]\] /);
		assert.match(text, /```box quest/);
	} finally {
		await o.eval(async (app, plugin) => {
			const f = app.vault.getAbstractFileByPath('Campaigns/Questing');
			if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		});
	}
});

test('link pills: links to quests, places and party members show their icon, in reading view and Live Preview', async (o) => {
	const P = 'Campaigns/Pills/Notes.md';
	try {
		await o.eval(async (app, plugin, P) => {
			const old = app.vault.getAbstractFileByPath('Campaigns/Pills');
			if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Pills', level: 1, heroes: 4, starter: true });
			await app.vault.create('Campaigns/Pills/Quests/Find the Bell.md', '---\nnimble: quest\nstatus: active\n---\n');
			await app.vault.create('Campaigns/Pills/Locations/Belltower.md', '---\nnimble: location\n---\n');
			await app.vault.create('Campaigns/Pills/Party/Ada.md', '---\nnimble: character\n---\n');
			await app.vault.create('Campaigns/Pills/Loose.md', 'Just a note.\n');
			await app.vault.create(P, 'Do [[Find the Bell]] at [[Belltower]] with [[Ada]]. See [[Loose]].\n');
		}, P);
		await o.waitFor(() => o.eval((app, plugin) => !!plugin.campaigns.campaigns.find(c => c.folder === 'Campaigns/Pills')?.sections.find(s => s.name === 'Party')?.notes.length), { what: 'the campaign index' });
		const pills = (root) => o.page.evaluate((root) => [...document.querySelectorAll(`.workspace-leaf.mod-active ${root}`)].map(a => `${a.textContent.trim()}:${a.className.match(/kind-\w+/)?.[0] ?? ''}:${a.querySelector('svg')?.classList[1] ?? ''}`), root);

		await o.openFile(P, 'preview');
		await o.waitFor(async () => (await pills('.markdown-reading-view a.nimble-note-link')).length === 3, { what: 'three pills in reading view' });
		assert.deepEqual(await pills('.markdown-reading-view a.nimble-note-link'), ['Find the Bell:kind-quest:lucide-flag', 'Belltower:kind-location:lucide-map-pin', 'Ada:kind-character:lucide-shield']);
		assert.equal(await o.page.locator('.workspace-leaf.mod-active .markdown-reading-view a.internal-link:not(.nimble-note-link)').innerText(), 'Loose', 'a plain note stays a plain link');

		// Pills on lines that wrap under each other keep some space between them.
		await o.eval(async (app, _p, P) => { await app.vault.modify(app.vault.getAbstractFileByPath(P), 'Do [[Find the Bell]] at [[Belltower]] with [[Ada]]. See [[Loose]].\n\n' + 'Then [[Belltower]] and [[Find the Bell]] with [[Ada]], '.repeat(12) + '\n'); }, P);
		const rowGap = () => o.page.evaluate(() => {
			const rs = [...document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view a.nimble-note-link')].map(a => a.getBoundingClientRect());
			const gaps = rs.flatMap(r => rs.filter(q => q.top > r.bottom - 2 && q.top - r.bottom < 20).map(q => q.top - r.bottom));
			return gaps.length ? Math.min(...gaps) : null;
		});
		await o.waitFor(async () => (await rowGap()) !== null, { what: 'pills on wrapped lines' });
		assert.ok((await rowGap()) >= 2, `pills on wrapped lines have space between them (${await rowGap()}px)`);
		await o.eval(async (app, _p, P) => { await app.vault.modify(app.vault.getAbstractFileByPath(P), 'Do [[Find the Bell]] at [[Belltower]] with [[Ada]]. See [[Loose]].\n'); }, P);
		await o.waitFor(async () => (await pills('.markdown-reading-view a.nimble-note-link')).length === 3, { what: 'back to three pills' });

		// A finished quest's pill shows a tick.
		await o.eval(async (app) => { await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath('Campaigns/Pills/Quests/Find the Bell.md'), (fm) => { fm.status = 'completed'; }); });
		await o.waitFor(async () => (await pills('.markdown-reading-view a.nimble-note-link.is-quest-done')).join() === 'Find the Bell:kind-quest:lucide-circle-check', { what: 'the quest pill to tick' });

		// Live Preview: the same kinds, as an icon before a tinted link.
		await o.openFile(P, 'source');
		await o.eval((app) => { app.workspace.activeEditor.editor.setCursor({ line: 1, ch: 0 }); });
		await o.waitFor(async () => (await o.page.locator('.workspace-leaf.mod-active .markdown-source-view .nimble-note-lp-icon').count()) === 3, { what: 'three pill icons in Live Preview' });
		const lp = await o.page.evaluate(() => [...document.querySelectorAll('.workspace-leaf.mod-active .markdown-source-view .nimble-note-lp-icon')].map(s => s.className.match(/kind-\w+/)?.[0]));
		assert.deepEqual(lp, ['kind-quest', 'kind-location', 'kind-character']);
	} finally {
		await o.eval(async (app, plugin) => {
			const f = app.vault.getAbstractFileByPath('Campaigns/Pills');
			if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		});
	}
});

test('slash: /spell opens the compendium dialog; Enter writes the reference and typing carries on', async (o) => {
	await resetEncounter(o);
	await o.eval(async (app) => {
		const old = app.vault.getAbstractFileByPath('Slash spell.md');
		if (old) await app.vault.delete(old);
		await app.vault.create('Slash spell.md', '# Spells\n\n');
	});
	await o.openFile('Slash spell.md', 'source');
	await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 2, ch: 0 }); ed.focus(); });
	const menu = o.page.locator('.suggestion-container .nimble-slash-item');
	await o.page.keyboard.type('She casts /spell', { delay: 15 });
	await o.waitFor(async () => /\/spell/.test((await menu.first().textContent().catch(() => '')) || ''), { what: 'the /spell command' });
	await o.page.keyboard.press('Enter');
	const M = '.modal.nimble-cmpx-modal';
	await o.page.waitForSelector(`${M} .nimble-cmpx-input`, { timeout: 3000 });
	assert.equal(await o.page.locator(`${M} .modal-title`).textContent(), 'Insert a spell');
	await o.waitFor(() => o.page.evaluate((M) => document.activeElement === document.querySelector(`${M} .nimble-cmpx-input`), M), { timeout: 3000, what: 'the dialog search box focused' });
	assert.ok((await o.page.locator(`${M} .nimble-cmpx-row[data-id]`).first().getAttribute('data-id')).startsWith('spell:'), 'set to spells');
	await o.page.keyboard.type('flame dart', { delay: 15 });
	await o.waitFor(async () => (await o.page.locator(`${M} .nimble-cmpx-row.is-selected .nimble-cmpx-row-name > span:first-child`).textContent().catch(() => '')) === 'Flame Dart', { timeout: 3000, what: 'Flame Dart selected' });
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => (await o.page.locator(M).count()) === 0, { what: 'the dialog to close' });
	await o.waitFor(() => o.page.evaluate(() => !!document.activeElement?.closest('.cm-editor')), { timeout: 3000, what: 'focus back in the editor' });
	await o.page.keyboard.type('at the troll.', { delay: 15 });
	await o.page.waitForTimeout(200);
	assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(2)), 'She casts `nimble:spell:Flame Dart` at the troll.');

	// Escape hands the cursor back too, with nothing written.
	await o.page.keyboard.press('Enter');
	await o.page.keyboard.type('/monster', { delay: 15 });
	await o.waitFor(async () => /\/monster/.test((await menu.first().textContent().catch(() => '')) || ''), { what: 'the /monster command' });
	await o.page.keyboard.press('Enter');
	await o.page.waitForSelector(`${M} .nimble-cmpx-input`, { timeout: 3000 });
	assert.equal(await o.page.locator(`${M} .modal-title`).textContent(), 'Insert a monster');
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await o.page.locator(M).count()) === 0, { what: 'Escape to close the dialog' });
	await o.waitFor(() => o.page.evaluate(() => !!document.activeElement?.closest('.cm-editor')), { timeout: 3000, what: 'focus back in the editor after Escape' });
	await o.page.keyboard.type('Ogres.', { delay: 15 });
	await o.page.waitForTimeout(200);
	assert.equal(await o.eval((app) => app.workspace.activeEditor.editor.getLine(3)), 'Ogres.');

	// With an argument the menu lists results inline, and its last row opens the dialog.
	await o.page.keyboard.press('Enter');
	await o.page.keyboard.type('/spell flame', { delay: 15 });
	await o.waitFor(async () => (await menu.allTextContents()).some(t => /Flame Dart/.test(t)), { what: 'Flame Dart in the slash menu' });
	assert.match(await menu.last().textContent(), /Search the compendium…/);
	await o.page.keyboard.press('Escape');
	await o.eval(async (app) => { const x = app.vault.getAbstractFileByPath('Slash spell.md'); if (x) await app.vault.delete(x); });
});

test('boxes: /treasure inserts one, the icon editor restyles and saves; NPCs link', async (o) => {
	await resetEncounter(o);
	await o.eval(async (app) => {
		for (const f of ['Box.md', 'Campaigns/Test/Test.md', 'Campaigns/Test/NPCs/Mara Vell.md']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); }
		await app.vault.create('Box.md', '# Room\n\n');
	});
	await o.openFile('Box.md', 'source');
	await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 2, ch: 0 }); ed.focus(); });
	const menu = o.page.locator('.suggestion-container .nimble-slash-item');
	await o.page.keyboard.type('/treasure', { delay: 15 });
	await o.waitFor(async () => /treasure/i.test((await menu.first().textContent()) || ''), { what: 'the /treasure command' });
	await o.page.keyboard.press('Enter');
	await o.page.keyboard.type('A silver key', { delay: 10 });
	await o.page.waitForTimeout(200);
	let text = await o.eval((app) => app.workspace.activeEditor.editor.getValue());
	assert.match(text, /```box treasure\nA silver key\n```/, 'cursor lands inside the new box');

	// Reading view: restyle through the icon popover, then check the fence line.
	await o.openFile('Box.md', 'preview');
	const box = o.page.locator(`${R} .nimble-box.box-treasure`);
	await o.waitFor(async () => (await box.count()) === 1, { what: 'the treasure box' });
	assert.match(await box.locator('.nimble-box-body').innerText(), /A silver key/);
	await box.locator('.nimble-box-icon').click();
	const pop = o.page.locator('.nimble-box-editor');
	await pop.locator('.bxe-tab', { hasText: 'Look' }).click();
	await pop.locator('[data-color="red"]').click();
	await pop.locator('[data-style="parchment"]').click();
	await pop.locator('.bxe-tab', { hasText: 'Icon' }).click();
	await pop.locator('.bxe-search').fill('crown');
	await pop.locator('[data-icon="crown"]').click();
	assert.match(await box.getAttribute('class'), /box-style-parchment/, 'previews live');
	await o.page.keyboard.press('Escape'); // closing the editor saves
	await o.waitFor(async () => /```box treasure icon=crown color=red style=parchment/.test(await o.eval((app) => app.vault.adapter.read('Box.md'))), { what: 'the fence line to be saved' });

	// NPCs: a link becomes a chip, a plain mention becomes a link (inside the campaign only).
	await o.eval(async (app) => {
		for (const d of ['Campaigns', 'Campaigns/Test', 'Campaigns/Test/NPCs']) if (!app.vault.getAbstractFileByPath(d)) await app.vault.createFolder(d);
		await app.vault.create('Campaigns/Test/Test.md', '---\nnimble: campaign\n---\nOur contact [[Mara Vell]] met Captain Mara at the docks. Mara Vell waved.\n');
		await app.vault.create('Campaigns/Test/NPCs/Mara Vell.md', '---\nnimble: npc\nrole: Smuggler\naliases:\n  - Captain Mara\n---\nA smuggler.\n');
	});
	await o.page.waitForTimeout(1200);
	await o.openFile('Campaigns/Test/Test.md', 'preview');
	await o.page.waitForTimeout(600);
	await o.eval((app, plugin) => plugin.rerenderNotes());
	await o.waitFor(async () => (await o.page.locator(`${R} .nimble-npc-link`).count()) === 1, { what: 'the NPC chip' });
	const mentions = await o.page.locator(`${R} .nimble-npc-mention`).allInnerTexts();
	assert.deepEqual(mentions, ['Captain Mara', 'Mara Vell']);
	// Clicking an NPC opens their note in the quick look; you stay on the page.
	await o.page.locator(`${R} .nimble-npc-link`).click();
	const Q = '.modal.nimble-record-modal';
	await o.waitFor(async () => (await o.page.locator(Q).count()) === 1, { what: 'the NPC quick look' });
	assert.equal(await o.page.locator(`${Q} .record-title`).textContent(), 'Mara Vell');
	assert.equal(await o.page.locator(`${Q} .record-sub`).textContent(), 'Smuggler');
	assert.match(await o.page.locator(`${Q} .record-note`).innerText(), /A smuggler/);
	assert.equal(await o.eval((app) => app.workspace.getActiveFile()?.path), 'Campaigns/Test/Test.md');
	await o.page.keyboard.press('Escape');
	await o.eval(async (app) => { for (const f of ['Box.md', 'Campaigns/Test/NPCs/Mara Vell.md', 'Campaigns/Test/Test.md']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); } });
	await o.page.waitForTimeout(700); // let the campaign index settle before the next test
});
