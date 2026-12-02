// NPC, location and campaign cards; note kinds.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, resetEncounter, creatures, read, measurePills } from '../lib/helpers.mjs';

test('NPC card without the block: a hand-written NPC note still shows its card, portrait slot and game stats; the tags leave them to the card', async (o) => {
	const C = 'Campaigns/Bare Coast';
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Bare Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.createFolder(`${C}/NPCs`).catch(() => {});
			await app.vault.create(`${C}/NPCs/Sildar.md`, '---\nnimble: npc\nrole: Knight of the Order\nac: 16\nhp: 27\naliases: [Sir Sildar]\n---\nA veteran knight.\n');
			await app.vault.create(`${C}/NPCs/Has Block.md`, '---\nnimble: npc\nrole: Clerk\n---\n\n```nimble-npc\nlook: Ink on her cuffs.\n```\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, `${C}/NPCs/Sildar.md`)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(`${C}/NPCs/Sildar.md`, 'preview');
		const card = o.page.locator(`${R} .nimble-npc-card`);
		await o.waitFor(async () => (await card.count()) === 1, { what: 'one card on a note with no block' });
		assert.match(await card.locator('.nimble-npc-name').innerText(), /sildar/i);
		assert.match(await card.locator('.nimble-npc-role').innerText(), /Knight of the Order/i);
		assert.equal(await card.locator('.nimble-npc-portrait.is-empty').count(), 1, 'the portrait slot offers to add one');
		// 5e draws its stats as the mini sheet under the card: AC on its shield, HP on the meter.
		await o.waitFor(async () => (await card.locator('.dnd5e-npc-stats .dnd5e-npc-ac b').innerText().catch(() => '')) === '16', { what: 'AC 16 on the mini sheet' });
		assert.equal(await card.locator('.dnd5e-npc-stats .dnd5e-npc-hp-bar-max').innerText(), '27');
		assert.match(await card.locator('.dnd5e-npc-src').innerText(), /Typed in this note/);
		assert.ok(await card.evaluate(n => !!n.closest('.ev-sys-dnd5e')), 'the card takes 5e\'s look');
		// The row of tags keeps what the card doesn't show (aliases) and leaves the rest to the card.
		await o.waitFor(async () => (await o.page.locator(`${R} .metadata-property[data-property-key="role"]`).evaluate(n => getComputedStyle(n).display).catch(() => 'none')) === 'none', { what: 'role left to the card' });
		assert.notEqual(await o.page.locator(`${R} .metadata-property[data-property-key="aliases"]`).evaluate(n => getComputedStyle(n).display), 'none');
		// A note with its own block gets just the one card.
		await o.openFile(`${C}/NPCs/Has Block.md`, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .nimble-npc-card`).count()) >= 1, { what: 'the block card' });
		await o.page.waitForTimeout(400);
		assert.equal(await o.page.locator(`${R} .nimble-npc-card`).count(), 1);
		assert.match(await o.page.locator(`${R} .nimble-npc-card`).innerText(), /Ink on her cuffs/);
	} finally {
		await o.eval(async (app, plugin, C) => {
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('note kinds: a 5e NPC gets AC, HP, CR and a stat block, shows them on its card and joins the 5e fight; a system can draw a location card', async (o) => {
	const C = 'Campaigns/Kinds Coast';
	const T = '.workspace-leaf-content[data-type="nimble-dnd5e-tracker"]';
	try {
		const npc = await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			if (plugin.settings.systemData) delete plugin.settings.systemData.dnd5e;
			await plugin.campaigns.createCampaign({ name: 'Kinds Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			let camp;
			for (let i = 0; i < 50 && !(camp = plugin.campaigns.campaigns.find(c => c.folder === C && c.system)); i++) await new Promise(r => setTimeout(r, 100));
			const f = await plugin.campaigns.createInSection(camp, 'npc', 'Marta Hale');
			return { path: f.path, text: await app.vault.read(f) };
		}, C);
		assert.match(npc.text, /attitude: neutral\nac: ""\nhp: ""\ncr: ""\nstatblock: ""\n---/);
		await o.eval(async (app, plugin, p) => {
			await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(p), (fm) => { fm.ac = 15; fm.hp = '30 (4d8 + 12)'; fm.statblock = 'Bandit Captain'; });
		}, npc.path);
		await o.openFile(npc.path, 'preview');
		const card = o.page.locator(`${R} .nimble-npc-card`);
		// A mini character sheet under the card: AC in its shield, HP as the meter, the Bandit Captain's abilities and actions.
		const stats = card.locator('.dnd5e-npc-stats');
		await o.waitFor(async () => (await stats.locator('.dnd5e-npc-ac b').innerText().catch(() => '')) === '15', { what: 'AC 15 on the card' });
		assert.equal(await card.locator('.nimble-note-stat').count(), 0, 'no stat chips beside the mini sheet');
		assert.match(await stats.locator('.dnd5e-npc-src').innerText(), /From[\s\S]*Bandit Captain[\s\S]*HP is their own/i);
		assert.equal(await stats.locator('.dnd5e-npc-hp-bar-cur').innerText(), '30');
		assert.match(await stats.locator('.dnd5e-npc-hpd').innerText(), /4d8 \+ 12/);
		assert.equal(await stats.locator('.dnd5e-npc-ab').count(), 6);
		assert.ok(await stats.locator('.dnd5e-npc-act .dnd5e-dmg').count() >= 1, 'actions with damage buttons');
		await card.screenshot({ path: join(ARTIFACTS, 'note-kinds-5e-npc.png') });
		// Taking a hit in the note: the meter writes what's left, and the fight starts from it.
		await stats.locator('.ns-meter-step[aria-label="Take 1 damage"]').click();
		await o.waitFor(async () => (await o.eval((app, _p, p) => app.metadataCache.getCache(p)?.frontmatter?.hp_now, npc.path)) === 29, { what: 'hp_now 29' });
		await o.waitFor(async () => (await card.locator('.dnd5e-npc-hp-bar-cur').innerText().catch(() => '')) === '29', { what: 'the meter redrawn' });

		// Add to fight: the NPC under her own name, AC and HP, with the Bandit Captain's actions.
		await card.locator('button.dnd5e-npc-fight').click();
		await o.page.locator(T).waitFor({ timeout: 5000 });
		const row = o.page.locator(`${T} .dnd5e-combatant`);
		await o.waitFor(async () => (await row.count()) === 1, { what: 'Marta in the tracker' });
		assert.match(await row.locator('.dnd5e-combatant-name').innerText(), /^Marta Hale$/);
		// Before the fight her row is about Initiative; her HP (29, after the hit in her note) and AC are in the fight, and on her card once it starts.
		const marta = await o.eval((app, plugin) => { const c = plugin.settings.systemData.dnd5e.fight.combatants[0]; return [c.hp, c.maxHp, c.ac]; });
		assert.deepEqual(marta, [29, 30, 15]);
		assert.ok((await o.eval((app, plugin) => plugin.settings.systemData.dnd5e.fight.combatants[0].monster.actions.length)) > 0);

		// A story NPC (no stats yet): one quiet line; Type them in writes a starting set into the note.
		const story = await o.eval(async (app, plugin, C) => {
			const camp = plugin.campaigns.campaigns.find(c => c.folder === C);
			return (await plugin.campaigns.createInSection(camp, 'npc', 'Mother Sel')).path;
		}, C);
		await o.openFile(story, 'preview');
		const quiet = o.page.locator(`${R} .nimble-npc-card .dnd5e-npc-stats.is-empty`);
		await quiet.waitFor({ timeout: 5000 });
		assert.match(await quiet.innerText(), /A story NPC: no stats[\s\S]*From a stat block[\s\S]*Type them in/);
		await quiet.locator('button', { hasText: 'Type them in' }).click();
		await o.waitFor(async () => /Typed in this note/.test(await o.page.locator(`${R} .nimble-npc-card .dnd5e-npc-src`).innerText().catch(() => '')), { what: 'typed-in stats' });
		assert.deepEqual(await o.eval((app, _p, p) => { const f = app.metadataCache.getCache(p).frontmatter; return [f.ac, f.hp, f.str]; }, story), [10, '4 (1d8)', 10]);

		// A system that draws locations its own way: new locations get a ```nimble-note block for it.
		const loc = await o.eval(async (app, plugin, C) => {
			const sys = plugin.systems.resolve('5e');
			window.__e2eLocation = sys.noteKinds.location; sys.noteKinds.location = { fields: [{ key: 'danger', label: 'Danger' }], card: (el, ctx) => { el.createDiv({ cls: 'e2e-location-card', text: `Spooky ${ctx.fm.title ?? ''}`.trim() }); } };
			const camp = plugin.campaigns.campaigns.find(c => c.folder === C);
			const f = await plugin.campaigns.createInSection(camp, 'location', 'Old Mill');
			await app.fileManager.processFrontMatter(f, (fm) => { fm.danger = 'high'; });
			return { path: f.path, text: await app.vault.read(f) };
		}, C);
		assert.match(loc.text, /danger: /);
		assert.match(loc.text, /\n---\n\n```nimble-note\n```\n/);
		await o.openFile(loc.path, 'preview');
		const lc = o.page.locator(`${R} .nimble-note-card`);
		await o.waitFor(async () => (await lc.locator('.e2e-location-card').count()) === 1, { what: 'the system\'s location card' });
		assert.match(await lc.locator('.nimble-note-stat').innerText(), /Danger\s*high/i);
	} finally {
		await o.eval(async (app, plugin, C) => {
			plugin.systems.resolve('5e').noteKinds.location = window.__e2eLocation;
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-tracker');
			if (plugin.settings.systemData) delete plugin.settings.systemData.dnd5e;
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});

test('NPC card in Nimble: level, the armor letter, HP in a heart, its monster block and Add to fight; players see their notes, never stats or secrets', async (o) => {
	const C = 'Campaigns/Copper Card';
	const P = 'Campaigns/Copper Notes';
	await resetEncounter(o);
	try {
		const npc = await o.eval(async (app, plugin, [C, P]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const d of [C, P]) { const old = app.vault.getAbstractFileByPath(d); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Copper Card', level: 3, heroes: 4, starter: false });
			let camp;
			for (let i = 0; i < 50 && !(camp = plugin.campaigns.campaigns.find(c => c.folder === C)); i++) await new Promise(r => setTimeout(r, 100));
			const f = await plugin.campaigns.createInSection(camp, 'npc', 'Ysolde Krenn');
			const text = await app.vault.read(f);
			await app.vault.modify(f, text.replace('```nimble-npc\n', '```nimble-npc\ntactics: Holds the door.\n').replace('secret: ', 'secret: She skims the ingots.'));
			await app.fileManager.processFrontMatter(f, (fm) => { fm.role = 'Captain of the vault guard'; fm.faction = 'The Assayers'; fm.attitude = 'hostile'; fm.level = 3; fm.armor = 'M'; fm.hp = 33; fm.statblock = 'Goblin Boss'; });
			// A player's own note on her: their notes, and a secret they shouldn't see even if one was pasted in.
			await plugin.campaigns.createCampaign({ name: 'Copper Notes', level: 3, heroes: 4, starter: false, role: 'player', character: 'Pip' });
			await app.vault.createFolder(`${P}/NPCs`).catch(() => {});
			await app.vault.create(`${P}/NPCs/Ysolde.md`, '---\nnimble: npc\nrole: Captain\nlevel: 3\nhp: 33\nstatblock: Goblin Boss\n---\n```nimble-npc\nsaid: Nobody leaves with copper.\nsecret: She skims the ingots.\n```\n');
			return { path: f.path, text };
		}, [C, P]);
		// A new Nimble NPC gets the book's numbers as properties.
		assert.match(npc.text, /attitude: neutral\nlevel: ""\narmor: ""\nhp: ""\nstatblock: ""\n---/);
		await o.openFile(npc.path, 'preview');
		const card = o.page.locator(`${R} .nimble-npc-card`);
		await o.waitFor(async () => (await card.locator('.nimble-npc-stats .nimble-npc-stat').count()) === 4, { what: 'Nimble stats on the card' });
		assert.ok(await card.evaluate(n => !!n.closest('.ev-sys-nimble')), 'the card wears Nimble\'s look');
		assert.deepEqual((await card.locator('.nimble-npc-stat').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()), ['Level 3', 'M Armor', '33', 'Speed 6']);
		assert.equal(await card.locator('.nimble-npc-stat.is-armor .nb-armor').getAttribute('aria-label'), 'Medium armor');
		assert.equal(await card.locator('.nimble-npc-stat.is-hp .nb-heart').count(), 1);
		assert.equal(await card.locator('.nimble-npc-stats .nimble-inline-ref[data-nimble-ref="Goblin Boss"]').count(), 1, 'a reference to her block');
		// "Always show armor and speed" off: speed 6 is left out, as the books do (her medium armor stays).
		await o.eval(async (app, plugin) => { plugin.settings.statblockDefaults = false; await plugin.saveSettings(); plugin.rerenderNotes(); });
		try {
			await o.waitFor(async () => (await card.locator('.nimble-npc-stats .nimble-npc-stat').count()) === 3, { what: 'speed 6 left off the card' });
			assert.deepEqual((await card.locator('.nimble-npc-stat').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()), ['Level 3', 'M Armor', '33']);
		} finally {
			await o.eval(async (app, plugin) => { plugin.settings.statblockDefaults = true; await plugin.saveSettings(); plugin.rerenderNotes(); });
		}
		await o.waitFor(async () => (await card.locator('.nimble-npc-stats .nimble-npc-stat').count()) === 4, { what: 'speed back on the card' });
		// Each fact keeps its label beside its value.
		assert.match(await card.locator('.nimble-npc-link').first().innerText(), /Faction\s*The Assayers/);
		assert.deepEqual(await card.locator('.nimble-npc-pill').allInnerTexts(), ['Alive', 'Hostile']);
		await card.screenshot({ path: join(ARTIFACTS, 'npc-card-nimble.png') });
		// Add to fight: under her own name, with her HP and the block's actions.
		await card.locator('button.nimble-npc-fight').click();
		await o.waitFor(async () => (await creatures(o)).length === 1, { what: 'Ysolde in the encounter' });
		const [c] = await creatures(o);
		assert.match(c.label, /^Ysolde Krenn/);
		assert.equal(c.max, 33);
		assert.equal(c.armor, 'medium');
		// The player's card: their notes under "What we know", no numbers, no secret (not even blurred).
		await o.openFile(`${P}/NPCs/Ysolde.md`, 'preview');
		const mine = o.page.locator(`${R} .nimble-npc-card`);
		await o.waitFor(async () => (await mine.count()) === 1, { what: 'the player\'s card' });
		assert.ok(await mine.evaluate(n => n.classList.contains('is-player')));
		assert.match(await mine.locator('.nimble-npc-fields-head').innerText(), /What we know/);
		assert.equal(await mine.locator('.nimble-npc-stats, .nimble-npc-stat, .nimble-npc-fight').count(), 0);
		assert.equal(await mine.locator('.nimble-npc-field.is-secret').count(), 0);
		assert.doesNotMatch(await mine.innerText(), /skims/);
	} finally {
		await o.eval(async (app, plugin, dirs) => {
			for (const d of dirs) { const f = app.vault.getAbstractFileByPath(d); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, [C, P]);
		await resetEncounter(o);
	}
});

test('campaign cards: quests, places and sessions open on a card in the game\'s look; the panel wears it too; nothing shows twice', async (o) => {
	const C = 'Campaigns/Card Vaults';
	const F = 'Campaigns/Card Coast';
	await resetEncounter(o);
	try {
		const made = await o.eval(async (app, plugin, [C, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const d of [C, F]) { const old = app.vault.getAbstractFileByPath(d); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Card Vaults', level: 3, heroes: 4, starter: false });
			let camp;
			for (let i = 0; i < 50 && !(camp = plugin.campaigns.campaigns.find(c => c.folder === C)); i++) await new Promise(r => setTimeout(r, 100));
			await plugin.campaigns.setActive(C);
			plugin.settings.party = [{ id: 'a', name: 'Brakka', level: 3, maxHp: 28 }, { id: 'b', name: 'Wren', level: 3, maxHp: 20 }];
			const quest = await plugin.campaigns.createInSection(camp, 'quest', 'The missing assayer');
			const place = await plugin.campaigns.createInSection(camp, 'location', 'The Lower Gate');
			const session = await plugin.campaigns.createInSection(camp, 'session', 'Session 7');
			const texts = { quest: await app.vault.read(quest), place: await app.vault.read(place), session: await app.vault.read(session) };
			await app.vault.createFolder(`${C}/NPCs`).catch(() => {});
			await app.vault.create(`${C}/NPCs/Ollo.md`, '---\nnimble: npc\nrole: Gatekeeper\nlocation: "[[The Lower Gate]]"\n---\n');
			await app.vault.modify(quest, texts.quest.replace('## Objectives\n- [ ] ', '## Objectives\n- [x] Get past the gate\n- [ ] Find Dunn').replace("*What's really going on, that the heroes don't know yet.*", "*What's really going on, that the heroes don't know yet.*\nDunn is hiding from Krenn."));
			await app.fileManager.processFrontMatter(quest, (fm) => { fm.status = 'active'; fm.giver = '[[Ollo]]'; fm.location = '[[The Lower Gate]]'; fm.reward = '60 gp'; });
			await app.fileManager.processFrontMatter(place, (fm) => { fm.region = 'Below the gate'; fm.monsters = ['Goblin Boss']; fm.secret = 'The golem obeys the whistle.'; });
			const st = await app.vault.read(session);
			await app.vault.modify(session, st.replace('*What happened, for next time.*', '- Talked Ollo into opening the gate.'));
			await app.fileManager.processFrontMatter(session, (fm) => { fm.quests = ['[[The missing assayer]] advanced']; fm.loot = ['40 gp']; fm.next = 'Down to the pits.'; });
			// A 5e place opens on its read-aloud.
			await plugin.campaigns.createCampaign({ name: 'Card Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			let coast;
			for (let i = 0; i < 50 && !(coast = plugin.campaigns.campaigns.find(c => c.folder === F && c.system)); i++) await new Promise(r => setTimeout(r, 100));
			const light = await plugin.campaigns.createInSection(coast, 'location', 'Gullhaven Lighthouse');
			const lightText = await app.vault.read(light);
			await app.fileManager.processFrontMatter(light, (fm) => { fm.read_aloud = 'Salt has eaten the door to a lace of rust.'; });
			return { quest: quest.path, place: place.path, session: session.path, light: light.path, texts, lightText };
		}, [C, F]);
		// New quests, places and sessions start with the card's block; a session knows who's at the table.
		for (const t of [made.texts.quest, made.texts.place, made.texts.session]) assert.match(t, /\n---\n\n```nimble-note\n```\n/);
		assert.match(made.texts.session, /party: \n {2}- "Brakka"\n {2}- "Wren"\nquests: \[\]\nloot: \[\]\nnext: ""/);
		assert.match(made.texts.place, /monsters: ""/, 'Nimble places get a list of monsters to use');
		assert.match(made.lightText, /read_aloud: ""/, '5e places get a read-aloud');

		// The quest: kicker, title, stamp; who, where, reward; objectives to tick; the GM's secret. Its own
		// Objectives and The truth sections, now on the card, leave the page; so does the inline title.
		await o.openFile(made.quest, 'preview');
		const q = o.page.locator(`${R} .ev-cq.kind-quest`);
		await o.waitFor(async () => (await q.count()) === 1, { what: 'the quest card' });
		assert.ok(await q.evaluate(n => !!n.closest('.ev-sys-nimble')));
		assert.equal(await q.locator('.ev-cq-title').innerText(), 'The missing assayer');
		assert.match(await q.locator('.ev-cq-kicker').innerText(), /side quest/i);
		assert.match(await q.locator('.ev-cq-stamp.is-active').innerText(), /active/i);
		assert.match(await q.locator('.ev-cq-facts').innerText(), /Given by[\s\S]*Ollo[\s\S]*Where[\s\S]*The Lower Gate[\s\S]*Reward[\s\S]*60 gp/i);
		assert.deepEqual(await q.locator('.ev-cq-objs li').allInnerTexts(), ['Get past the gate', 'Find Dunn']);
		assert.match(await q.locator('.ev-cq-sec').first().innerText(), /1 of 2/);
		assert.match(await q.locator('.ev-cq-secret').innerText(), /Dunn is hiding from Krenn/);
		await o.waitFor(async () => (await o.page.locator(`${R} .markdown-preview-sizer > .ev-on-card`).count()) >= 2, { what: 'the sections the card shows to be marked' });
		const shown = await o.page.evaluate((R) => [...document.querySelectorAll(`.workspace-leaf.mod-active ${R} .markdown-preview-sizer > div`)].filter(d => getComputedStyle(d).display !== 'none' && !d.querySelector('.ev-cq')).map(d => d.innerText).join('\n'), R);
		assert.doesNotMatch(shown, /Find Dunn|Dunn is hiding/, 'the objectives and the truth show once, on the card');
		assert.match(shown, /Stakes/, 'the rest of the note is still there');
		assert.equal(await o.page.locator(`.workspace-leaf.mod-active ${R} .inline-title`).evaluate(n => getComputedStyle(n).display), 'none');
		await q.screenshot({ path: join(ARTIFACTS, 'campaign-card-quest.png') });
		// The pills, chips and facts on the cards and in the panel sit on their centre lines.
		const bad = [];
		await measurePills(o, bad, 'Quest card', `.workspace-leaf.mod-active ${R} .ev-cq`);
		// Ticking an objective on the card ticks it in the note.
		await q.locator('.ev-cq-objs li', { hasText: 'Find Dunn' }).locator('.ev-cq-box').click();
		await o.waitFor(async () => /- \[x\] Find Dunn/.test(await read(o, made.quest)), { what: 'the objective ticked in the note' });

		// The place: who's here (NPCs whose location is it), the monsters to use, the secret.
		await o.openFile(made.place, 'preview');
		const p = o.page.locator(`${R} .ev-cq.kind-location`);
		await o.waitFor(async () => (await p.locator('.ev-cq-who').count()) === 1, { what: 'who\'s here' });
		assert.match(await p.locator('.ev-cq-whos').innerText(), /Ollo/);
		assert.equal(await p.locator('.ev-cq-mons .nimble-inline-ref[data-nimble-ref="Goblin Boss"]').count(), 1);
		assert.match(await p.locator('.ev-cq-facts').innerText(), /Region\s*Below the gate/i);
		assert.match(await p.locator('.ev-cq-secret').innerText(), /golem/);
		await p.screenshot({ path: join(ARTIFACTS, 'campaign-card-location.png') });

		// The session repeats nothing: the date over "Session 7", who was there, what happened (the Recap leaves
		// the page), the quests it moved, the loot, next time.
		await o.openFile(made.session, 'preview');
		const s = o.page.locator(`${R} .ev-cq.kind-session`);
		await o.waitFor(async () => (await s.count()) === 1, { what: 'the session card' });
		assert.equal(await s.locator('.ev-cq-title').innerText(), 'Session 7');
		assert.doesNotMatch(await s.locator('.ev-cq-kicker').innerText(), /session 7/i);
		assert.deepEqual((await s.locator('.ev-cq-who').allInnerTexts()).map(t => t.replace(/^\S+\s+/, '').trim()), ['Brakka', 'Wren']);
		assert.match(await s.locator('.ev-cq-recap').innerText(), /Talked Ollo/);
		assert.match(await s.locator('.ev-cq-thread').innerText(), /The missing assayer\s*Advanced/i);
		assert.match(await s.locator('.ev-cq-loot').innerText(), /40 gp/);
		assert.match(await s.locator('.ev-cq-next').innerText(), /Down to the pits/);
		await s.screenshot({ path: join(ARTIFACTS, 'campaign-card-session.png') });
		await measurePills(o, bad, 'Session card', `.workspace-leaf.mod-active ${R} .ev-cq`);

		// The Campaign panel wears the campaign's game; open quests sit in their own list with a status dot.
		await o.eval(async (app, plugin, C) => { await plugin.campaigns.setActive(C); await plugin.openCampaignView(); }, C);
		const panel = o.page.locator('.nimble-campaign-view');
		await o.waitFor(async () => (await panel.locator('.campaign-quest').count()) === 1, { what: 'the open quest in the panel' });
		assert.ok(await panel.evaluate(n => n.classList.contains('ev-sys-nimble')));
		assert.match(await panel.locator('.campaign-heading-quests').innerText(), /Quests\s*1 open/i);
		assert.equal(await panel.locator('.campaign-quest .campaign-quest-dot.is-active').count(), 1);
		await panel.screenshot({ path: join(ARTIFACTS, 'campaign-panel-nimble.png') });
		await measurePills(o, bad, 'Campaign panel', '.nimble-campaign-view');

		// 5e: the place opens on its read-aloud, and the panel turns 5e's.
		await o.openFile(made.light, 'preview');
		const l = o.page.locator(`${R} .ev-cq.kind-location`);
		await o.waitFor(async () => (await l.locator('.ev-cq-read').count()) === 1, { what: 'the read-aloud' });
		assert.ok(await l.evaluate(n => !!n.closest('.ev-sys-dnd5e')));
		assert.match(await l.locator('.ev-cq-read').innerText(), /Read aloud[\s\S]*lace of rust/i);
		await o.eval(async (app, plugin, F) => { await plugin.campaigns.setActive(F); }, F);
		await o.waitFor(async () => panel.evaluate(n => n.classList.contains('ev-sys-dnd5e')), { what: 'the panel in 5e\'s look' });
		await o.page.waitForTimeout(300);
		await measurePills(o, bad, 'Campaign panel (5e)', '.nimble-campaign-view');
		assert.deepEqual(bad, [], 'misaligned pills');
	} finally {
		await o.eval(async (app, plugin, dirs) => {
			for (const d of dirs) { const f = app.vault.getAbstractFileByPath(d); if (f) await app.vault.delete(f, true); }
			plugin.settings.party = [];
			await plugin.campaigns.setActive(null);
		}, [C, F]);
		await resetEncounter(o);
	}
});
