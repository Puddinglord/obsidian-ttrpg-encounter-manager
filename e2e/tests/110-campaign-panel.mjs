// Campaign panel: folders, the New note picker, menus, drag and drop

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, S, resetEncounter, exact, CP, cgroup, crow, menuTitles, clickMenu, exists, read, panelSections, freshCampaign, endCampaign, openPicker, createFromPicker } from '../lib/helpers.mjs';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const activeStarter = (o) => o.page.locator('.nimble-new-note .nimble-starter.is-active').getAttribute('data-kind');

test('campaign panel: a new campaign shows its empty starter folders, each with a +', async (o) => {
	await freshCampaign(o, 'Fresh');
	assert.deepEqual(await panelSections(o), ['Sessions', 'Quests', 'NPCs', 'Locations', 'Party', 'Monsters', 'Assets']);
	for (const name of ['Sessions', 'Quests', 'NPCs', 'Locations', 'Party', 'Monsters', 'Assets']) {
		const g = cgroup(o, `Campaigns/Fresh/${name}`);
		assert.equal(await g.locator('.campaign-group-head button.campaign-add-scene').count(), 1, `${name} has a +`);
		assert.match(await g.locator('.campaign-empty').innerText(), /Nothing here yet/);
	}
	assert.match(await cgroup(o, 'Campaigns/Fresh/NPCs').locator('.campaign-empty').innerText(), /\+ New NPC/);
	assert.match(await cgroup(o, 'Campaigns/Fresh/Quests').locator('.campaign-empty').innerText(), /\+ New quest/);
	assert.match(await cgroup(o, 'Campaigns/Fresh/Assets').locator('.campaign-empty').innerText(), /\+ Add files/);
	// The Campaign heading is there from the start, with its New folder and + buttons.
	const heading = o.page.locator(`${CP} .campaign-heading-folders`);
	assert.equal(await heading.locator('button[aria-label="New folder"]').count(), 1);
	await heading.locator('button[aria-label="New note or folder"]').click();
	assert.deepEqual(await menuTitles(o), ['New session log', 'New NPC', 'New location', 'New quest', 'New encounter…', 'New note…', 'New chapter', 'New folder']);
	await o.page.keyboard.press('Escape');
	await o.page.screenshot({ path: join(ARTIFACTS, 'campaign-fresh.png') });

	// The dashboard block on the home note lists the same folders.
	await o.openFile('Campaigns/Fresh/Fresh.md', 'preview');
	await o.waitFor(async () => (await o.page.locator(`${R} .nimble-campaign-block .campaign-section-name`).count()) === 7, { what: 'folders in the dashboard block (Party, Quests, NPCs, Locations, Sessions, Monsters, Assets)' });
	await endCampaign(o, 'Fresh');
});

test('campaign panel: vaults from before the fix show their empty folders after updating', async (o) => {
	// A campaign written to disk the way 1.0.2 left it, while the plugin is off.
	await o.eval(async (app) => { await app.plugins.disablePlugin('nimble-gm'); });
	const root = join(o.vault, 'Campaigns', 'Old Vault');
	for (const d of ['NPCs', 'Locations', 'Sessions', 'Monsters', 'Assets', 'Factions', 'Act 1']) mkdirSync(join(root, d), { recursive: true });
	writeFileSync(join(root, 'Old Vault.md'), '---\nnimble: campaign\nlevel: 2\n---\n');
	writeFileSync(join(root, 'Act 1', 'Act 1.md'), '---\nnimble: chapter\norder: 1\n---\n');
	writeFileSync(join(root, 'Assets', 'handout.pdf'), '%PDF-1.4\n%%EOF\n');
	await o.waitFor(() => o.eval((app) => !!app.vault.getAbstractFileByPath('Campaigns/Old Vault/Assets/handout.pdf') && !!app.vault.getAbstractFileByPath('Campaigns/Old Vault/Factions')), { what: 'Obsidian to see the files' });
	// "Update": turn the plugin back on.
	await o.eval(async (app) => { await app.plugins.enablePlugin('nimble-gm'); });
	await o.waitFor(() => o.eval((app) => !!app.plugins.plugins['nimble-gm']?._loaded), { what: 'the plugin to load' });
	await o.eval(async (app, plugin) => {
		await o_wait(() => plugin.campaigns.campaigns.some(c => c.folder === 'Campaigns/Old Vault'));
		await plugin.campaigns.setActive('Campaigns/Old Vault');
		await plugin.openCampaignView();
		function o_wait(fn) { return new Promise(r => { const t = setInterval(() => { if (fn()) { clearInterval(t); r(); } }, 50); }); }
	});
	await o.waitFor(async () => (await panelSections(o)).length === 6, { what: 'the old campaign\'s folders' });
	assert.deepEqual(await panelSections(o), ['Sessions', 'NPCs', 'Locations', 'Factions', 'Monsters', 'Assets']);
	assert.equal(await crow(o, 'Campaigns/Old Vault/Assets/handout.pdf').count(), 1);
	assert.equal(await cgroup(o, 'Campaigns/Old Vault/Factions').locator('button.campaign-add-scene').count(), 1);
	await endCampaign(o, 'Old Vault');
});

test('campaign panel: a folder made in the file explorer shows up, and + adds a note to it', async (o) => {
	await freshCampaign(o, 'Fresh');
	await o.eval(async (app) => { await app.vault.createFolder('Campaigns/Fresh/Factions'); });
	await cgroup(o, 'Campaigns/Fresh/Factions').waitFor();
	assert.match(await cgroup(o, 'Campaigns/Fresh/Factions').locator('.campaign-empty').innerText(), /\+ New note/);
	await openPicker(o, 'Campaigns/Fresh/Factions');
	assert.equal(await o.page.locator('.nimble-new-note .modal-title').innerText(), 'New in Factions');
	assert.equal(await activeStarter(o), 'note');
	await createFromPicker(o, 'Zhentarim');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Factions/Zhentarim.md'), { what: 'the new note' });
	assert.equal(await read(o, 'Campaigns/Fresh/Factions/Zhentarim.md'), '');
	await o.waitFor(async () => (await o.eval((app) => app.workspace.getActiveFile()?.path)) === 'Campaigns/Fresh/Factions/Zhentarim.md', { what: 'the note to open' });
	await crow(o, 'Campaigns/Fresh/Factions/Zhentarim.md').waitFor();
	// The empty-folder link opens the same picker.
	await cgroup(o, 'Campaigns/Fresh/Locations').locator('.campaign-empty a').click();
	await o.page.locator('.nimble-new-note').waitFor();
	assert.equal(await activeStarter(o), 'location');
	await o.page.keyboard.press('Escape');
	await endCampaign(o, 'Fresh');
});

test('New note picker: each starter writes its template where it was opened', async (o) => {
	await freshCampaign(o, 'Fresh');
	await o.eval(async (app, _p, png) => {
		const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
		await app.vault.createBinary('Campaigns/Fresh/Assets/cave.png', bytes.buffer);
		await app.vault.createFolder('Campaigns/Fresh/Factions');
	}, PNG);
	await cgroup(o, 'Campaigns/Fresh/Factions').waitFor();

	// NPCs: NPC is picked for you.
	await openPicker(o, 'Campaigns/Fresh/NPCs');
	assert.equal(await activeStarter(o), 'npc');
	await createFromPicker(o, 'Sister Garaele');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/NPCs/Sister Garaele.md'), { what: 'the NPC' });
	assert.match(await read(o, 'Campaigns/Fresh/NPCs/Sister Garaele.md'), /nimble: npc[\s\S]*```nimble-npc/);

	// Any starter can go in any folder.
	await openPicker(o, 'Campaigns/Fresh/Factions');
	await createFromPicker(o, 'Phandalin', 'location');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Factions/Phandalin.md'), { what: 'the location' });
	assert.match(await read(o, 'Campaigns/Fresh/Factions/Phandalin.md'), /nimble: location/);

	// Sessions: suggests the next session's name.
	await openPicker(o, 'Campaigns/Fresh/Sessions');
	assert.equal(await activeStarter(o), 'session');
	assert.equal(await o.page.locator('.nimble-new-note .nimble-name-input').inputValue(), 'Session 1');
	await o.page.locator('.nimble-new-note .nimble-name-input').press('Enter');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Sessions/Session 1.md'), { what: 'the session log' });
	assert.match(await read(o, 'Campaigns/Fresh/Sessions/Session 1.md'), /nimble: session\ndate: \d{4}-\d\d-\d\d/);

	// Quests: Quest is picked for you, and the note opens on its hook.
	await openPicker(o, 'Campaigns/Fresh/Quests');
	assert.equal(await activeStarter(o), 'quest');
	await createFromPicker(o, 'The Missing Caravan');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Quests/The Missing Caravan.md'), { what: 'the quest' });
	assert.match(await read(o, 'Campaigns/Fresh/Quests/The Missing Caravan.md'), /nimble: quest\nstatus: available[\s\S]*```box quest title="The hook"[\s\S]*## Objectives[\s\S]*## The truth/);
	await o.waitFor(async () => (await o.page.locator(`${R} .nimble-box.box-quest, ${S} .nimble-box.box-quest`).count()) >= 1, { what: 'the hook box to render' });
	// A finished quest is ticked off and drops below the ones still open.
	await o.eval(async (app) => {
		await app.vault.create('Campaigns/Fresh/Quests/Clear the Mine.md', '---\nnimble: quest\nstatus: active\n---\n');
		await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath('Campaigns/Fresh/Quests/The Missing Caravan.md'), (fm) => { fm.status = 'completed'; });
	});
	const questTitles = () => cgroup(o, 'Campaigns/Fresh/Quests').locator('.campaign-note-title').allInnerTexts();
	// The order alone is alphabetical too, so wait for the finished mark, which comes with the status.
	await o.waitFor(() => crow(o, 'Campaigns/Fresh/Quests/The Missing Caravan.md').evaluate(el => el.classList.contains('is-quest-done')), { what: 'the quest marked finished' });
	assert.equal((await questTitles()).join(), 'Clear the Mine,The Missing Caravan', 'the finished quest sinks');
	assert.equal(await crow(o, 'Campaigns/Fresh/Quests/Clear the Mine.md').evaluate(el => el.classList.contains('is-quest-done')), false);

	// Monsters: a stat block the bestiary picks up under its name.
	await openPicker(o, 'Campaigns/Fresh/Monsters');
	assert.equal(await activeStarter(o), 'monster');
	await createFromPicker(o, 'Quarry Boss');
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').index.get('Quarry Boss')?.filePath === 'Campaigns/Fresh/Monsters/Quarry Boss.md'), { what: 'the monster in the index' });

	// Map: pick the image from the campaign's files.
	await openPicker(o, 'Campaigns/Fresh/Factions');
	await o.page.locator('.nimble-new-note .nimble-starter[data-kind="map"]').click();
	await o.page.locator('.nimble-new-note .nimble-starter-map select').selectOption('Campaigns/Fresh/Assets/cave.png');
	await createFromPicker(o, 'Cave Map');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Factions/Cave Map.md'), { what: 'the map' });
	assert.match(await read(o, 'Campaigns/Fresh/Factions/Cave Map.md'), /nimble: map[\s\S]*```nimble-map\nimage: \[\[cave\.png\]\]\npins:/);
	await o.waitFor(async () => (await o.page.locator(`${R} .nimble-map img, ${S} .nimble-map img`).count()) >= 1, { what: 'the map image to render' });

	// Handout, chosen with the arrow keys from the tile before it.
	await openPicker(o, 'Campaigns/Fresh/Factions');
	await o.page.locator('.nimble-new-note .nimble-starter[data-kind="monster"]').click();
	await o.page.locator('.nimble-new-note .nimble-starter[data-kind="monster"]').press('ArrowRight');
	assert.equal(await activeStarter(o), 'handout');
	await createFromPicker(o, 'Letter from Iarno');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Factions/Letter from Iarno.md'), { what: 'the handout' });
	assert.match(await read(o, 'Campaigns/Fresh/Factions/Letter from Iarno.md'), /nimble: handout/);

	// A chapter's + starts on Scene and puts it at the end of the chapter.
	await openPicker(o, 'Campaigns/Fresh/Chapter 1');
	assert.equal(await activeStarter(o), 'scene');
	assert.equal(await o.page.locator('.nimble-new-note .nimble-starter[data-kind="session"]').count(), 0, 'no session logs in a chapter');
	await createFromPicker(o, 'The Bridge');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Chapter 1/The Bridge.md'), { what: 'the scene' });
	assert.match(await read(o, 'Campaigns/Fresh/Chapter 1/The Bridge.md'), /nimble: scene\norder: 2/);
	await o.waitFor(async () => (await o.page.locator(`${CP} .campaign-group[data-folder="Campaigns/Fresh/Chapter 1"] .campaign-note-title`).allInnerTexts()).join() === 'Opening Scene,The Bridge', { what: 'the scene in the chapter' });

	// An NPC asked for from a chapter is filed with the campaign's NPCs, and the dialog says so first.
	const dest = o.page.locator('.nimble-new-note .nimble-starter-dest');
	await openPicker(o, 'Campaigns/Fresh/Chapter 1');
	assert.equal(await dest.isVisible(), false, 'a scene stays in the chapter: nothing to say');
	await o.page.locator('.nimble-new-note .nimble-starter[data-kind="npc"]').click();
	assert.match(await dest.innerText(), /campaign's NPCs folder/);
	await o.page.locator('.nimble-new-note .nimble-starter[data-kind="map"]').click();
	assert.equal(await dest.isVisible(), false, 'a chapter keeps its own maps');
	await createFromPicker(o, 'Old Mother Silt', 'npc');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/NPCs/Old Mother Silt.md'), { what: 'the NPC in the NPCs folder' });
	assert.equal(await exists(o, 'Campaigns/Fresh/Chapter 1/Old Mother Silt.md'), false, 'not left among the chapter\'s scenes');
	await crow(o, 'Campaigns/Fresh/NPCs/Old Mother Silt.md').waitFor();
	assert.equal(await cgroup(o, 'Campaigns/Fresh/Chapter 1').locator('.campaign-count').innerText(), '2', 'the chapter still has two scenes');
	// A kind with no folder yet gets one (the starter campaign has no Handouts folder).
	await openPicker(o, 'Campaigns/Fresh/Chapter 1');
	await createFromPicker(o, 'Torn Ledger Page', 'handout');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Handouts/Torn Ledger Page.md'), { what: 'the handout in a new Handouts folder' });
	await crow(o, 'Campaigns/Fresh/Handouts/Torn Ledger Page.md').waitFor();
	// The same from the top of the campaign: New note… → Location lands in Locations, not loose.
	await o.page.locator(`${CP} .campaign-heading-folders button[aria-label="New note or folder"]`).click();
	await clickMenu(o, 'New note…');
	await o.page.locator('.nimble-new-note').waitFor();
	await createFromPicker(o, 'The Docks', 'location');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Locations/The Docks.md'), { what: 'the location in Locations' });
	// A renamed folder is used instead of making a second one.
	await o.eval(async (app) => { await app.fileManager.renameFile(app.vault.getAbstractFileByPath('Campaigns/Fresh/NPCs'), 'Campaigns/Fresh/Characters'); });
	await cgroup(o, 'Campaigns/Fresh/Characters').waitFor();
	await openPicker(o, 'Campaigns/Fresh/Chapter 1');
	await o.page.locator('.nimble-new-note .nimble-starter[data-kind="npc"]').click();
	assert.match(await dest.innerText(), /campaign's Characters folder/);
	await createFromPicker(o, 'Wick');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Characters/Wick.md'), { what: 'the NPC in the renamed folder' });
	assert.equal(await exists(o, 'Campaigns/Fresh/NPCs'), false, 'no second NPCs folder');
	await endCampaign(o, 'Fresh');
});

test('campaign panel: Assets lists its files and + adds files from this device', async (o) => {
	await freshCampaign(o, 'Fresh');
	await o.eval(async (app, _p, png) => {
		const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
		await app.vault.createBinary('Campaigns/Fresh/Assets/cave.png', bytes.buffer);
	}, PNG);
	await crow(o, 'Campaigns/Fresh/Assets/cave.png').waitFor();

	const chooser = o.page.waitForEvent('filechooser');
	await cgroup(o, 'Campaigns/Fresh/Assets').locator('.campaign-group-head button.campaign-add-scene').click();
	await (await chooser).setFiles([
		{ name: 'Letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') },
		{ name: 'cave.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') },
	]);
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Assets/Letter.pdf'), { what: 'the imported PDF' });
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Assets/cave 2.png'), { what: 'the clashing name to get a number (nothing is overwritten)' });
	await crow(o, 'Campaigns/Fresh/Assets/Letter.pdf').waitFor();
	assert.equal(await cgroup(o, 'Campaigns/Fresh/Assets').locator('.campaign-count').innerText(), '3');

	// Clicking a file opens it in Obsidian's viewer.
	await crow(o, 'Campaigns/Fresh/Assets/cave.png').click();
	await o.waitFor(async () => (await o.eval((app) => app.workspace.getActiveFile()?.path)) === 'Campaigns/Fresh/Assets/cave.png', { what: 'the image to open' });

	// The New note picker can add files instead, into the folder it came from.
	await openPicker(o, 'Campaigns/Fresh/NPCs');
	const chooser2 = o.page.waitForEvent('filechooser');
	await o.page.locator('.nimble-new-note .nimble-starter-files').click();
	await (await chooser2).setFiles([{ name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') }]);
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/NPCs/portrait.png'), { what: 'the file in NPCs' });
	await crow(o, 'Campaigns/Fresh/NPCs/portrait.png').waitFor();
	await endCampaign(o, 'Fresh');
});

test('campaign panel: New folder makes a section you can add to', async (o) => {
	await freshCampaign(o, 'Fresh');
	await o.page.locator(`${CP} .campaign-heading-folders button[aria-label="New folder"]`).click();
	await o.page.locator('.nimble-name-prompt .nimble-name-input').fill('Handouts');
	await o.page.locator('.nimble-name-prompt .nimble-name-input').press('Enter');
	await cgroup(o, 'Campaigns/Fresh/Handouts').waitFor();
	assert.ok(await exists(o, 'Campaigns/Fresh/Handouts'));
	await openPicker(o, 'Campaigns/Fresh/Handouts');
	assert.equal(await activeStarter(o), 'handout');
	await o.page.keyboard.press('Escape');
	// A second folder with the same name doesn't clash.
	await o.page.locator(`${CP} .campaign-heading-folders button[aria-label="New note or folder"]`).click();
	await clickMenu(o, 'New folder');
	await o.page.locator('.nimble-name-prompt .nimble-name-input').fill('Handouts');
	await o.page.locator('.nimble-name-prompt .nimble-name-input').press('Enter');
	await cgroup(o, 'Campaigns/Fresh/Handouts 2').waitFor();
	await endCampaign(o, 'Fresh');
});

test('campaign panel: right-click to move, rename and delete notes, folders and chapters', async (o) => {
	await freshCampaign(o, 'Fresh');
	await o.eval(async (app) => {
		await app.vault.createFolder('Campaigns/Fresh/Factions');
		await app.vault.create('Campaigns/Fresh/Factions/Zhentarim.md', 'A faction.\n');
		await app.vault.create('Campaigns/Fresh/Factions/Harpers.md', 'Another.\n');
	});
	const zh = crow(o, 'Campaigns/Fresh/Factions/Zhentarim.md');
	await zh.waitFor();

	await zh.click({ button: 'right' });
	const titles = await menuTitles(o);
	for (const t of ['Open in new tab', 'Move to chapter or folder…', 'Rename…', 'Delete']) assert.ok(titles.includes(t), `menu has ${t}: ${titles}`);
	// Move into a chapter: it becomes the chapter's last scene.
	await clickMenu(o, 'Move to chapter or folder…');
	await o.page.locator('.prompt-input').fill('Chapter 1');
	await o.page.locator('.prompt-input').press('Enter');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Chapter 1/Zhentarim.md'), { what: 'the move into the chapter' });
	await o.waitFor(async () => /order: 2/.test(await read(o, 'Campaigns/Fresh/Chapter 1/Zhentarim.md')), { what: 'the scene order' });
	await crow(o, 'Campaigns/Fresh/Chapter 1/Zhentarim.md').waitFor();

	// Rename.
	await crow(o, 'Campaigns/Fresh/Chapter 1/Zhentarim.md').click({ button: 'right' });
	await clickMenu(o, 'Rename…');
	const input = o.page.locator('.nimble-name-prompt .nimble-name-input');
	assert.equal(await input.inputValue(), 'Zhentarim');
	await input.fill('The Black Network');
	await input.press('Enter');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Chapter 1/The Black Network.md'), { what: 'the rename' });

	// Delete asks first, then goes to the trash.
	await crow(o, 'Campaigns/Fresh/Chapter 1/The Black Network.md').click({ button: 'right' });
	await clickMenu(o, 'Delete');
	await o.page.locator('.modal-container button', { hasText: exact('Delete') }).click();
	await o.waitFor(async () => !(await exists(o, 'Campaigns/Fresh/Chapter 1/The Black Network.md')), { what: 'the delete' });

	// Folder: rename keeps its notes, delete takes them along.
	await cgroup(o, 'Campaigns/Fresh/Factions').locator('.campaign-group-head').click({ button: 'right' });
	assert.ok((await menuTitles(o)).includes('New note…'));
	await clickMenu(o, 'Rename folder…');
	await input.fill('Guilds');
	await input.press('Enter');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Guilds/Harpers.md'), { what: 'the folder rename' });
	await cgroup(o, 'Campaigns/Fresh/Guilds').locator('.campaign-group-head').click({ button: 'right' });
	await clickMenu(o, 'Delete folder');
	assert.match(await o.page.locator('.modal-container .modal-content').innerText(), /1 item inside/);
	await o.page.locator('.modal-container button', { hasText: exact('Delete') }).click();
	await o.waitFor(async () => !(await exists(o, 'Campaigns/Fresh/Guilds')), { what: 'the folder delete' });
	assert.equal(await cgroup(o, 'Campaigns/Fresh/Guilds').count(), 0);

	// Chapter: rename renames its folder and its home note.
	await cgroup(o, 'Campaigns/Fresh/Chapter 1').locator('.campaign-group-head').click({ button: 'right' });
	await clickMenu(o, 'Rename chapter…');
	await input.fill('Act One');
	await input.press('Enter');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Act One/Act One.md'), { what: 'the chapter rename' });
	assert.ok(await exists(o, 'Campaigns/Fresh/Act One/Opening Scene.md'));
	await o.waitFor(async () => (await o.page.locator(`${CP} .campaign-chapter-name`).allInnerTexts()).join() === 'Act One', { what: 'the renamed chapter in the panel' });
	await endCampaign(o, 'Fresh');
});

test('campaign panel: drag notes between folders and chapters, and in from the file explorer', async (o) => {
	await freshCampaign(o, 'Fresh');
	await o.eval(async (app) => {
		await app.vault.create('Campaigns/Fresh/NPCs/Mara.md', '---\nnimble: npc\n---\n');
		await app.vault.create('Campaigns/Fresh/Locations/Docks.md', '---\nnimble: location\n---\n');
		for (const d of ['Old notes', 'Old notes/Factions']) if (!app.vault.getAbstractFileByPath(d)) await app.vault.createFolder(d);
		await app.vault.create('Old notes/Ledger.md', 'From before the campaign.\n');
		await app.vault.create('Old notes/Factions/Harpers.md', 'A faction.\n');
	});
	await crow(o, 'Campaigns/Fresh/NPCs/Mara.md').waitFor();

	// Folder to folder.
	await o.page.waitForTimeout(800); // the panel re-renders a beat after each move; a drag started mid-render loses its row
	await crow(o, 'Campaigns/Fresh/NPCs/Mara.md').dragTo(cgroup(o, 'Campaigns/Fresh/Locations').locator('.campaign-group-head'));
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Locations/Mara.md'), { what: 'the drag into Locations' });
	await crow(o, 'Campaigns/Fresh/Locations/Mara.md').waitFor();

	// Folder to chapter: it's kept with the chapter. A location isn't a scene, so it isn't numbered as one.
	await o.page.waitForTimeout(800); // the panel re-renders a beat after each move; a drag started mid-render loses its row
	await crow(o, 'Campaigns/Fresh/Locations/Docks.md').dragTo(cgroup(o, 'Campaigns/Fresh/Chapter 1').locator('.campaign-group-head'));
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Chapter 1/Docks.md'), { what: 'the drag into the chapter' });
	await crow(o, 'Campaigns/Fresh/Chapter 1/Docks.md').waitFor();
	assert.doesNotMatch(await read(o, 'Campaigns/Fresh/Chapter 1/Docks.md'), /order:/);

	// Chapter back out to the top of the campaign.
	await o.page.waitForTimeout(800); // the panel re-renders a beat after each move; a drag started mid-render loses its row
	await crow(o, 'Campaigns/Fresh/Chapter 1/Docks.md').dragTo(o.page.locator(`${CP} .campaign-heading-folders`));
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Docks.md'), { what: 'the drag to the campaign folder' });
	await o.page.locator(`${CP} .campaign-loose .campaign-note[data-path="Campaigns/Fresh/Docks.md"]`).waitFor();

	// Migrating: drag a note and then a whole folder in from Obsidian's file explorer.
	await o.eval(async (app) => {
		const leaf = app.workspace.getRightLeaf(false);
		await leaf.setViewState({ type: 'file-explorer', active: true });
		app.workspace.revealLeaf(leaf);
		leaf.view.revealInFolder(app.vault.getAbstractFileByPath('Old notes/Ledger.md'));
	});
	const explorerFile = o.page.locator('.workspace-split.mod-right-split .nav-file-title[data-path="Old notes/Ledger.md"]');
	await explorerFile.waitFor();
	await o.page.waitForTimeout(800); // the panel re-renders a beat after each move; a drag started mid-render loses its row
	await explorerFile.dragTo(cgroup(o, 'Campaigns/Fresh/NPCs').locator('.campaign-group-head'));
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/NPCs/Ledger.md'), { what: 'the drop from the file explorer' });
	const explorerFolder = o.page.locator('.workspace-split.mod-right-split .nav-folder-title[data-path="Old notes/Factions"]');
	await explorerFolder.waitFor();
	await o.page.waitForTimeout(800); // the panel re-renders a beat after each move; a drag started mid-render loses its row
	await explorerFolder.dragTo(o.page.locator(`${CP} .campaign-heading-folders`));
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/Factions/Harpers.md'), { what: 'the folder dropped into the campaign' });
	await crow(o, 'Campaigns/Fresh/Factions/Harpers.md').waitFor();
	assert.ok((await panelSections(o)).includes('Factions'));

	await o.eval(async (app) => {
		app.workspace.getLeavesOfType('file-explorer').filter(l => l.getRoot() === app.workspace.rightSplit).forEach(l => l.detach());
		const old = app.vault.getAbstractFileByPath('Old notes');
		if (old) await app.vault.delete(old, true);
	});
	await endCampaign(o, 'Fresh');
});

test('campaign panel: chapter files and maps are listed, real titles are kept, moves only number scenes', async (o) => {
	await freshCampaign(o, 'Fresh');
	const CH = 'Campaigns/Fresh/Chapter 1';

	// A file added to a chapter is listed in it, and offered as the image for a new map.
	const chooser = o.page.waitForEvent('filechooser');
	await cgroup(o, CH).locator('.campaign-group-head').click({ button: 'right' });
	await clickMenu(o, 'Add files…');
	await (await chooser).setFiles([{ name: 'cave.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') }]);
	await crow(o, `${CH}/cave.png`).waitFor();
	await openPicker(o, CH);
	await o.page.locator('.nimble-new-note .nimble-starter[data-kind="map"]').click();
	await o.page.locator('.nimble-new-note .nimble-starter-map select').selectOption(`${CH}/cave.png`);
	await createFromPicker(o, 'Cave Map');
	// The map has a row of its own (rename, move, delete), not just the button on the chapter.
	await crow(o, `${CH}/Cave Map.md`).waitFor();
	await crow(o, `${CH}/Cave Map.md`).click({ button: 'right' });
	assert.ok((await menuTitles(o)).includes('Rename…'), 'a chapter map has the note menu');
	await o.page.keyboard.press('Escape');
	// A file dropped at the top of the campaign stays visible.
	await o.eval(async (app, plugin, ch) => { await plugin.campaigns.move([`${ch}/cave.png`], 'Campaigns/Fresh'); }, CH);
	await o.page.locator(`${CP} .campaign-loose .campaign-note[data-path="Campaigns/Fresh/cave.png"]`).waitFor();

	// A name the file system can't hold keeps its real spelling in the panel.
	await openPicker(o, CH);
	await createFromPicker(o, 'Who goes there?');
	await o.waitFor(() => exists(o, `${CH}/Who goes there-.md`), { what: 'the scene file' });
	assert.match(await read(o, `${CH}/Who goes there-.md`), /title: "Who goes there\?"/);
	await o.waitFor(async () => (await crow(o, `${CH}/Who goes there-.md`).locator('.campaign-note-title').innerText().catch(() => '')) === 'Who goes there?', { what: 'the typed name in the panel' });

	// A second note whose name differs only by case gets a number instead of failing quietly.
	await openPicker(o, 'Campaigns/Fresh/NPCs');
	await createFromPicker(o, 'Mara');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/NPCs/Mara.md'), { what: 'Mara' });
	await openPicker(o, 'Campaigns/Fresh/NPCs');
	await createFromPicker(o, 'mara');
	await o.waitFor(() => exists(o, 'Campaigns/Fresh/NPCs/mara 2.md'), { what: 'the second mara' });

	// An NPC moved into a chapter is kept there but isn't numbered as a scene…
	await o.eval(async (app, plugin, ch) => { await plugin.campaigns.move(['Campaigns/Fresh/NPCs/Mara.md'], ch); }, CH);
	await o.waitFor(() => exists(o, `${CH}/Mara.md`), { what: 'the NPC in the chapter' });
	await o.page.waitForTimeout(400);
	assert.doesNotMatch(await read(o, `${CH}/Mara.md`), /order:/);
	// …and a scene moved out to a folder loses its place in the chapter.
	assert.match(await read(o, `${CH}/Opening Scene.md`), /order: 1/);
	await o.eval(async (app, plugin, ch) => { await plugin.campaigns.move([`${ch}/Opening Scene.md`], 'Campaigns/Fresh/Locations'); }, CH);
	await o.waitFor(async () => (await exists(o, 'Campaigns/Fresh/Locations/Opening Scene.md')) && !/order:/.test(await read(o, 'Campaigns/Fresh/Locations/Opening Scene.md')), { what: 'the order to be dropped' });

	// Chapters kept one folder down (Chapters/Act 2) are chapters of their own, and deleting one leaves the rest.
	await o.eval(async (app) => {
		for (const d of ['Campaigns/Fresh/Chapters', 'Campaigns/Fresh/Chapters/Act 2', 'Campaigns/Fresh/Chapters/Act 3']) await app.vault.createFolder(d);
		await app.vault.create('Campaigns/Fresh/Chapters/Act 2/Act 2.md', '---\nnimble: chapter\norder: 2\n---\n');
		await app.vault.create('Campaigns/Fresh/Chapters/Act 2/Gate.md', '---\nnimble: scene\n---\n');
		await app.vault.create('Campaigns/Fresh/Chapters/Act 3/Act 3.md', '---\nnimble: chapter\norder: 3\n---\n');
		await app.vault.create('Campaigns/Fresh/Chapters/Act 3/Keep.md', '---\nnimble: scene\n---\n');
	});
	await cgroup(o, 'Campaigns/Fresh/Chapters/Act 3').waitFor();
	assert.deepEqual(await o.page.locator(`${CP} .campaign-chapter-name`).allInnerTexts(), ['Chapter 1', 'Act 2', 'Act 3']);
	assert.equal(await cgroup(o, 'Campaigns/Fresh/Chapters/Act 2').locator('.campaign-note-title').allInnerTexts().then(a => a.join()), 'Gate');
	await cgroup(o, 'Campaigns/Fresh/Chapters/Act 2').locator('.campaign-group-head').click({ button: 'right' });
	await clickMenu(o, 'Delete chapter');
	await o.page.locator('.modal-container button', { hasText: exact('Delete') }).click();
	await o.waitFor(async () => !(await exists(o, 'Campaigns/Fresh/Chapters/Act 2')), { what: 'the chapter delete' });
	assert.ok(await exists(o, 'Campaigns/Fresh/Chapters/Act 3/Keep.md'), 'the chapter beside it is untouched');
	await endCampaign(o, 'Fresh');
});

test("app look: all of Obsidian wears the active campaign's game, and follows it; the setting turns it off", async (o) => {
	const p = o.page;
	const body = () => p.evaluate(() => [...document.body.classList].filter(c => c.startsWith('ev-theme-')));
	// What the main area shows behind a note: the first painted background from its content up.
	const bg = () => p.evaluate(() => {
		for (let el = document.querySelector('.workspace-split.mod-root .view-content'); el; el = el.parentElement) {
			const c = getComputedStyle(el).backgroundColor;
			if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
		}
		return null;
	});
	const was = await o.eval((app, plugin) => plugin.campaigns.active?.folder ?? null);
	try {
		await o.eval(async (app, plugin) => {
			for (const [name, system] of [['Look Nimble', 'nimble'], ['Look Coast', '5e']]) {
				const old = app.vault.getAbstractFileByPath(`Campaigns/${name}`);
				if (old) await app.vault.delete(old, true);
				await plugin.campaigns.createCampaign({ name, level: 1, heroes: 4, starter: false, system, ...(system === '5e' ? { edition: '2024' } : {}) });
			}
		});
		await o.waitFor(() => o.eval((app, plugin) => ['Look Nimble', 'Look Coast'].every(n => plugin.campaigns.campaigns.some(c => c.folder === `Campaigns/${n}`))), { what: 'both campaigns' });
		// A Nimble campaign: the body wears Nimble, and notes sit on its page, not white.
		await o.eval((app, plugin) => plugin.campaigns.setActive('Campaigns/Look Nimble'));
		await o.waitFor(async () => (await body()).join() === 'ev-theme-nimble', { what: 'the Nimble look' });
		assert.equal(await bg(), 'rgb(238, 235, 228)', "the main area on Nimble's page");
		// A 5e campaign: it turns to 5e's parchment, its headings in small capitals.
		await o.eval((app, plugin) => plugin.campaigns.setActive('Campaigns/Look Coast'));
		await o.waitFor(async () => (await body()).join() === 'ev-theme-dnd5e', { what: 'the 5e look' });
		assert.equal(await bg(), 'rgb(242, 235, 221)', "the main area on 5e's parchment");
		assert.equal(await p.evaluate(() => getComputedStyle(document.body).getPropertyValue('--h1-variant').trim()), 'small-caps');
		// At startup the active campaign is only known once the campaigns are indexed: that puts the look on too.
		await p.evaluate(() => document.body.classList.remove('ev-theme-dnd5e'));
		await o.eval((app, plugin) => plugin.campaigns.trigger('changed'));
		assert.deepEqual(await body(), ['ev-theme-dnd5e'], 'the look comes back when the campaigns are indexed');
		// Dark: the same game, its dark page.
		await p.evaluate(() => { document.body.classList.add('theme-dark'); document.body.classList.remove('theme-light'); });
		assert.equal(await bg(), 'rgb(23, 18, 14)', "5e's dark page");
		await p.evaluate(() => { document.body.classList.remove('theme-dark'); document.body.classList.add('theme-light'); });
		// Off: Obsidian as your theme draws it, at once.
		await o.eval((app, plugin) => { plugin.settings.appLook = false; plugin.applyAppLook(); });
		assert.deepEqual(await body(), []);
		assert.notEqual(await bg(), 'rgb(242, 235, 221)');
		await o.eval((app, plugin) => { plugin.settings.appLook = true; plugin.applyAppLook(); });
		assert.deepEqual(await body(), ['ev-theme-dnd5e']);
		// No active campaign: no game's look.
		await o.eval((app, plugin) => plugin.campaigns.setActive(null));
		await o.waitFor(async () => (await body()).length === 0, { what: 'no look without a campaign' });
	} finally {
		await o.eval(async (app, plugin, was) => {
			plugin.settings.appLook = true;
			for (const n of ['Look Nimble', 'Look Coast']) { const f = app.vault.getAbstractFileByPath(`Campaigns/${n}`); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(was);
		}, was);
	}
});

test('campaign panel: the search bar under the switcher opens Omnisearch; the key hint follows the setting', async (o) => {
	await freshCampaign(o, 'Fresh');
	const bar = o.page.locator(`${CP} .campaign-search`);
	const SPOT = '.modal-container .prompt.nimble-omnisearch';
	assert.ok(await o.page.evaluate((cp) => document.querySelector(`${cp} .campaign-search`)?.previousElementSibling?.classList.contains('campaign-switcher'), CP), 'right under the switcher');
	assert.equal(await bar.getAttribute('aria-label'), 'Search (opens Omnisearch)');

	await bar.click();
	await o.waitFor(async () => (await o.page.locator(`${SPOT} .prompt-input`).count()) === 1, { what: 'Omnisearch from the panel search bar' });
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await o.page.locator(SPOT).count()) === 0, { what: 'Omnisearch to close' });
	// Keyboard: focus and Enter.
	await bar.focus();
	await o.page.keyboard.press('Enter');
	await o.waitFor(async () => (await o.page.locator(`${SPOT} .prompt-input`).count()) === 1, { what: 'Omnisearch via Enter on the search bar' });
	await o.page.keyboard.press('Escape');
	await o.waitFor(async () => (await o.page.locator(SPOT).count()) === 0, { what: 'Omnisearch to close' });

	// The key hint only shows when the shortcut is on.
	const was = await o.eval((app, plugin) => plugin.settings.spotlightKey);
	for (const on of [true, false]) {
		await o.eval((app, plugin, on) => { plugin.settings.spotlightKey = on; plugin.campaigns.trigger('changed'); }, on);
		await o.waitFor(async () => (await o.page.locator(`${CP} .campaign-search-kbd`).count()) === (on ? 1 : 0), { what: `key hint ${on ? 'shown' : 'hidden'}` });
		if (on) await o.page.screenshot({ path: join(ARTIFACTS, 'campaign-search-bar.png'), clip: { x: 0, y: 0, width: 700, height: 420 } });
	}
	await o.eval((app, plugin, was) => { plugin.settings.spotlightKey = was; }, was);
	// It fits a narrow sidebar without spilling.
	await o.waitFor(() => o.page.evaluate((cp) => {
		const el = document.querySelector(`${cp} .campaign-search`);
		return !!el?.parentElement && el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= el.parentElement.getBoundingClientRect().right + 1;
	}, CP), { what: 'the search bar to sit inside the panel', timeout: 5000 });
	await endCampaign(o, 'Fresh');
});

test('campaign panel: long-press opens the same menus on touch', async (o) => {
	await freshCampaign(o, 'Fresh');
	await o.eval(async (app) => { await app.vault.create('Campaigns/Fresh/NPCs/Mara.md', '---\nnimble: npc\n---\n'); });
	const row = crow(o, 'Campaigns/Fresh/NPCs/Mara.md');
	await row.waitFor();
	await o.page.waitForTimeout(500); // let the panel finish re-rendering after the new note
	const press = async (loc) => {
		await loc.evaluate((el) => {
			const r = el.getBoundingClientRect();
			el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 7, clientX: r.x + 10, clientY: r.y + r.height / 2 }));
		});
		await o.page.waitForTimeout(650);
		await loc.evaluate((el) => el.ownerDocument.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 7 })));
	};
	await press(row);
	assert.ok((await menuTitles(o)).includes('Move to chapter or folder…'), 'note menu on long-press');
	await o.page.keyboard.press('Escape');
	await press(cgroup(o, 'Campaigns/Fresh/NPCs').locator('.campaign-group-head'));
	assert.ok((await menuTitles(o)).includes('Rename folder…'), 'folder menu on long-press');
	await o.page.keyboard.press('Escape');
	// The long-press didn't also collapse the folder or open the note.
	assert.equal(await cgroup(o, 'Campaigns/Fresh/NPCs').getAttribute('class'), 'campaign-group');
	await endCampaign(o, 'Fresh');
});

test('blocks inside callouts and lists: editing an encounter or a map rewrites only its own lines', async (o) => {
	await resetEncounter(o);
	const NOTE = 'Nested blocks.md';
	const BODY = [
		'Intro line.', '',
		'> [!note] Ambush',
		'> Before the fight.',
		'> ```nimble-encounter',
		'> name: Ambush',
		'> monsters:',
		'> - 2 Goblin',
		'> ```',
		'> After the fight.', '',
		'- A list item',
		'  ```nimble-encounter',
		'  name: Listed',
		'  monsters:',
		'  - 1 Goblin',
		'  ```',
		'- Next item', '',
		'> [!info] The cave',
		'> Above the map.',
		'> ```nimble-map',
		'> image: [[nested-map.png]]',
		'> pins:',
		'> - 20, 20 | Gate',
		'> ```',
		'> Below the map.', '',
		'```nimble-map',
		'image: [[nested-map.png]]',
		'pins:',
		'```', '',
		'Outro line.', '',
	].join('\n');
	await o.eval(async (app, _p, [note, body, png]) => {
		for (const f of [note, 'nested-map.png', 'Nested embed.md']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); }
		await app.vault.createBinary('nested-map.png', Uint8Array.from(atob(png), c => c.charCodeAt(0)).buffer);
		await app.vault.create(note, body);
		await app.vault.create('Nested embed.md', `![[${note.replace('.md', '')}]]\n`);
	}, [NOTE, BODY, PNG]);
	await o.openFile(NOTE, 'preview');
	const blocks = o.page.locator(`${R} .nimble-encounter-block`);
	await o.waitFor(async () => (await blocks.count()) === 2 && (await o.page.locator(`${R} .nimble-map`).count()) === 2, { what: 'the nested blocks to render' });

	// One more goblin, in the callout and then in the list item.
	const bump = async (name) => {
		const block = o.page.locator(`${R} .nimble-encounter-block`, { hasText: name });
		await block.locator('.encounter-count').first().click();
		await o.page.locator('.nimble-popover button[aria-label="One more"]').click();
		await o.page.keyboard.press('Escape');
		await o.page.waitForTimeout(500);
	};
	await bump('Ambush');
	await o.waitFor(async () => (await read(o, NOTE)).includes('> - 3 Goblin'), { what: 'the callout encounter to save' });
	await bump('Listed');
	await o.waitFor(async () => (await read(o, NOTE)).includes('  - 2 Goblin'), { what: 'the list encounter to save' });
	let text = await read(o, NOTE);
	assert.equal(text, BODY.replace('> - 2 Goblin', '> - 3 Goblin').replace('  - 1 Goblin', '  - 2 Goblin'), 'only the two count lines changed');

	// Add a pin to the map in the callout, then to the plain one.
	const addPin = async (map, label) => {
		await map.locator('button[aria-label="Add pin"]').click();
		const view = map.locator('.nimble-map-viewport');
		await view.evaluate(el => el.scrollIntoView({ block: 'center' }));
		await o.page.waitForTimeout(200);
		const box = await view.boundingBox();
		await o.page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.6);
		await o.page.locator('.modal', { hasText: 'New pin' }).locator('input').first().fill(label);
		await o.page.keyboard.press('Enter');
		await o.page.waitForTimeout(500);
	};
	const maps = o.page.locator(`${R} .nimble-map`);
	await o.waitFor(async () => (await maps.first().locator('button[aria-label="Add pin"]').count()) === 1, { what: 'the map toolbar' });
	await addPin(maps.first(), 'Kennel');
	await o.waitFor(async () => /\| Kennel/.test(await read(o, NOTE)), { what: 'the callout map to save' });
	await o.waitFor(async () => (await o.page.locator(`${R} .nimble-map`).count()) === 2, { what: 'the maps to re-render' });
	await addPin(o.page.locator(`${R} .nimble-map`).nth(1), 'Well');
	await o.waitFor(async () => /\| Well/.test(await read(o, NOTE)), { what: 'the plain map to save' });
	text = await read(o, NOTE);
	const lines = text.split('\n');
	for (const keep of ['Intro line.', '> [!note] Ambush', '> Before the fight.', '> After the fight.', '- A list item', '- Next item', '> [!info] The cave', '> Above the map.', '> Below the map.', 'Outro line.', '> - 20, 20 | Gate']) {
		assert.ok(lines.includes(keep), `"${keep}" is still there:\n${text}`);
	}
	const kennel = lines.find(l => l.includes('| Kennel'));
	const well = lines.find(l => l.includes('| Well'));
	assert.match(kennel, /^> - /, 'the pin in the callout keeps its quote marker');
	assert.match(well, /^- /, 'the pin in the plain map has none');
	assert.equal(lines.filter(l => /^> ```/.test(l)).length, 4, 'the callout fences are intact');

	// Embedded in another note: an edit either saves to the note the map lives in, or isn't offered. Never a pin that vanishes.
	await o.openFile('Nested embed.md', 'preview');
	const embedded = o.page.locator(`${R} .markdown-embed .nimble-map`);
	await o.waitFor(async () => (await embedded.count()) === 2, { what: 'the embedded maps' });
	await o.page.waitForTimeout(700);
	if (await embedded.nth(1).locator('button[aria-label="Add pin"]').count()) {
		await addPin(embedded.nth(1), 'Shrine');
		await o.waitFor(async () => /^- .*\| Shrine/m.test(await read(o, NOTE)), { what: 'the pin added through the embed to save' });
		assert.ok((await read(o, NOTE)).includes('> Below the map.'));
	}
	await o.eval(async (app) => { for (const f of ['Nested blocks.md', 'nested-map.png', 'Nested embed.md']) { const x = app.vault.getAbstractFileByPath(f); if (x) await app.vault.delete(x); } });
});
