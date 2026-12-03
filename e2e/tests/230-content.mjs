// Content packs, content blocks and the content builders.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pillOffenders, PILL_SELECTORS } from '../align.mjs';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, ROOT, R, resetEncounter, creatures, exact, CMP, cmpNames, cmpRow, openCompendiumTab, closeCompendiumTab, importAndClose, read, camp } from '../lib/helpers.mjs';

test('content packs: a pack in the content folder adds a 5e spell, subclass and monster; a campaign can turn packs off; Import content reports what it left out', async (o) => {
	const C = 'Campaigns/Pack Coast';
	const F = 'Ember Vault/Content';
	const example = readFileSync(join(ROOT, 'docs/content/examples/5e-hearth-and-cinder.json'), 'utf8');
	try {
		await o.eval(async (app, plugin, [C, F, example]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, F]) { const old = app.vault.getAbstractFileByPath(p); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Pack Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Refs.md`, 'She casts `5e:spell:Ember Lash`, a `5e:Cinder Hound` growls, and the barbarian walks the `5e:subclass:Path of the Hearthguard`.\n');
			await app.vault.createFolder(F);
			await app.vault.create(`${F}/hearth.json`, example);
		}, [C, F, example]);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.all().map(p => `${p.name}:${p.entries.length}`).join())) === 'Hearth and Cinder:5', { what: 'the pack loaded' });
		await o.openFile(`${C}/Refs.md`, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref.dnd5e-hit`).count()) === 2 && (await o.page.locator(`${R} .dnd5e-ref .ev-inline-unknown`).count()) === 0, { what: 'the pack\'s spell, subclass and monster resolve' });
		await o.page.locator(`${R} .dnd5e-ref.kind-spell .ev-inline-name`).hover();
		await o.waitFor(async () => /whip of fire[\s\S]*Hearth and Cinder/.test(await o.page.locator('.ev-hover-preview .dnd5e-card').innerText().catch(() => '')), { what: 'the pack spell\'s card, naming its pack' });
		await o.page.keyboard.press('Escape');
		// The subclass is the Barbarian's.
		assert.match(await o.page.locator(`${R} .dnd5e-ref.kind-subclass`).innerText(), /Path of the Hearthguard/);

		// The campaign turns packs off: the references don't find them any more.
		await o.eval(async (app, plugin, C) => {
			const home = plugin.campaigns.campaigns.find(c => c.folder === C).home.path;
			await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(home), (fm) => { fm.packs = 'none'; });
		}, C);
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref .ev-inline-unknown`).count()) >= 1 && (await o.page.locator(`${R} .dnd5e-ref.kind-spell`).count()) === 0, { what: 'packs off' });
		await o.eval(async (app, plugin, C) => {
			const home = plugin.campaigns.campaigns.find(c => c.folder === C).home.path;
			await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(home), (fm) => { fm.packs = ['Hearth and Cinder']; });
		}, C);
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref.kind-spell`).count()) === 1, { what: 'the pack back on by name' });

		// Import content: paste a pack with a bad entry; the report says why; Add saves the rest.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		const M = '.modal.ev-import-content';
		await o.page.locator(M).waitFor();
		const pasted = JSON.stringify({ pack: 'Table Rules', system: '5e', entries: [{ kind: 'feat', name: 'Lucky Charm', desc: 'Once a day, reroll a 1.' }, { kind: 'spell', name: 'Half Done', level: 2 }] });
		await o.page.locator(`${M} textarea`).fill(pasted);
		await o.waitFor(async () => /1 entry: 1 feat · 1 left out/.test(await o.page.locator(`${M} .ev-import-report`).innerText()), { what: 'the import report' });
		assert.match(await o.page.locator(`${M} .ev-pack-notes.is-rejected`).innerText(), /Entry 2 \(Half Done\): "school" is missing; "castingTime" is missing/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-import.png') });
		await importAndClose(o, M);
		await o.waitFor(async () => (await o.eval((app, _p, F) => app.vault.getAbstractFileByPath(`${F}/Table Rules.json`) !== null, F)), { what: 'the pack saved' });
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.all().map(p => p.name).join())) === 'Hearth and Cinder,Table Rules', { what: 'both packs loaded' });
	} finally {
		await o.eval(async (app, plugin, [C, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [C, F]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, [C, F]);
	}
});

test('content packs: each 5e campaign sees its own packs, whichever campaign is active (references, the compendium dialog)', async (o) => {
	const N = 'Campaigns/Pack North';
	const S = 'Campaigns/Pack South';
	const F = 'Ember Vault/Content';
	const hearth = readFileSync(join(ROOT, 'docs/content/examples/5e-hearth-and-cinder.json'), 'utf8');
	const brine = JSON.stringify({ pack: 'Brine Deep', system: '5e', entries: [{ kind: 'monster', name: 'Brine Imp', statblock: 'name: Brine Imp\nsize: Tiny\ntype: fiend\nac: 13\nhp: 10 (4d4)\nspeed: 20 ft., swim 40 ft.\nstr: 6\ndex: 16\ncon: 10\nint: 10\nwis: 12\ncha: 12\ncr: 1/2\nactions:\n- Sting: Melee Attack Roll: +5, reach 5 ft. Hit: 5 (1d4 + 3) Piercing damage.' }] });
	const REFS = 'A `5e:Cinder Hound` and a `5e:Brine Imp` circle the camp.\n';
	/** Which of the two pills resolve in the open note. */
	const resolved = () => o.page.evaluate((R) => ['Cinder Hound', 'Brine Imp'].filter(n => [...document.querySelectorAll(`${R} .dnd5e-ref`)].some(el => el.textContent.includes(n) && !el.querySelector('.ev-inline-unknown'))), R);
	const pills = () => o.page.locator(`${R} .dnd5e-ref`).count();
	const setActive = (folder) => o.eval(async (app, plugin, folder) => { await plugin.campaigns.setActive(folder); plugin.rerenderNotes(); }, folder);
	/** The Add to the fight dialog for a fight from `note`: which of the two monsters it finds. */
	const picker = async (note) => {
		await o.eval((app, plugin, note) => {
			const rt = plugin.runtime('dnd5e');
			rt.fights.change(f => { f.sourcePath = note; });
			plugin.system(note).actions?.(plugin)?.addMonster?.();
		}, note);
		const M = '.modal.dnd5e-cmpx-modal';
		await o.page.locator(`${M} .ev-cmpx-input`).waitFor({ timeout: 3000 });
		const found = [];
		for (const name of ['Cinder Hound', 'Brine Imp']) {
			await o.page.locator(`${M} .ev-cmpx-input`).fill(name);
			await o.page.waitForTimeout(250);
			if ((await cmpNames(o, M)).includes(name)) found.push(name);
		}
		await o.eval(() => document.querySelectorAll('.modal-container').forEach(n => n.remove()));
		return found;
	};
	await resetEncounter(o);
	const was = await o.eval((app, plugin) => plugin.runtime('dnd5e').fights.fight.sourcePath ?? null);
	try {
		await o.eval(async (app, plugin, [N, S, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [N, S, F]) { const old = app.vault.getAbstractFileByPath(p); if (old) await app.vault.delete(old, true); }
			await plugin.campaigns.createCampaign({ name: 'Pack North', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await plugin.campaigns.createCampaign({ name: 'Pack South', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
		}, [N, S, F]);
		await o.waitFor(async () => (await o.eval((app, plugin, [N, S]) => [N, S].every(C => plugin.campaigns.campaigns.some(c => c.folder === C)), [N, S])), { what: 'both campaigns' });
		await o.eval(async (app, plugin, [N, S, F, hearth, brine, REFS]) => {
			for (const [C, packs] of [[N, ['Hearth and Cinder']], [S, ['Brine Deep']]]) {
				const home = plugin.campaigns.campaigns.find(c => c.folder === C).home.path;
				await app.fileManager.processFrontMatter(app.vault.getAbstractFileByPath(home), (fm) => { fm.packs = packs; });
				await app.vault.create(`${C}/Refs.md`, REFS);
			}
			await app.vault.createFolder(F);
			await app.vault.create(`${F}/hearth.json`, hearth);
			await app.vault.create(`${F}/brine.json`, brine);
		}, [N, S, F, hearth, brine, REFS]);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.all().map(p => p.name).join())) === 'Brine Deep,Hearth and Cinder', { what: 'both packs loaded' });

		// North's note: its pack's monster, not South's; still so while South is the active campaign.
		await o.openFile(`${N}/Refs.md`, 'preview');
		await o.waitFor(async () => (await pills()) === 2 && (await resolved()).join() === 'Cinder Hound', { what: 'North sees Cinder Hound only' });
		await setActive(S);
		await o.page.waitForTimeout(300);
		await o.waitFor(async () => (await pills()) === 2 && (await resolved()).join() === 'Cinder Hound', { what: 'North still sees Cinder Hound only with South active' });

		// And the other way round.
		await o.openFile(`${S}/Refs.md`, 'preview');
		await o.waitFor(async () => (await pills()) === 2 && (await resolved()).join() === 'Brine Imp', { what: 'South sees Brine Imp only' });
		await setActive(N);
		await o.page.waitForTimeout(300);
		await o.waitFor(async () => (await pills()) === 2 && (await resolved()).join() === 'Brine Imp', { what: 'South still sees Brine Imp only with North active' });

		// The compendium dialog for a fight from a note lists that note's campaign's pack monsters, whichever is active.
		assert.deepEqual(await picker(`${S}/Refs.md`), ['Brine Imp'], 'South\'s fight, North active');
		await setActive(S);
		assert.deepEqual(await picker(`${N}/Refs.md`), ['Cinder Hound'], 'North\'s fight, South active');
	} finally {
		await o.eval(async (app, plugin, [N, S, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [N, S, F]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, [N, S, F]);
		await o.eval((app, plugin, was) => plugin.runtime('dnd5e').fights.change(f => { f.sourcePath = was ?? undefined; }), was);
		await resetEncounter(o);
	}
});

test('content packs: Import content takes a Nimble pack and says what it left out; its class is in the compendium, makes a hero who levels into its subclass, and its monster joins a fight', async (o) => {
	const F = 'Ember Vault/Content';
	const example = JSON.parse(readFileSync(join(ROOT, 'docs/content/examples/nimble-lantern-road.json'), 'utf8'));
	let hero = null;
	await resetEncounter(o);
	try {
		await o.eval(async (app, _p, F) => { const old = app.vault.getAbstractFileByPath(F); if (old) await app.vault.delete(old, true); }, F);
		// Import content: the example pack, with one entry that can't be used.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:import-content'); });
		const M = '.modal.ev-import-content';
		await o.page.locator(M).waitFor();
		await o.page.locator(`${M} textarea`).fill(JSON.stringify({ ...example, entries: [...example.entries, { kind: 'spell', name: 'Half Done', school: 'Fire' }] }, null, 2));
		await o.waitFor(async () => /9 entries: 1 class, 1 subclass, 1 option, 1 ancestry, 1 background, 2 spells, 1 item, 1 monster · 1 left out/.test(await o.page.locator(`${M} .ev-import-report`).innerText()), { what: 'the import report' });
		assert.match(await o.page.locator(`${M} .ev-pack-notes.is-rejected`).innerText(), /Entry 10 \(Half Done\): "tier" is missing; "text" is missing/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-import-nimble.png') });
		await importAndClose(o, M);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.all().map(p => `${p.name}:${p.system}:${p.entries.length}`).join())) === 'The Lantern Road:nimble:9', { what: 'the pack loaded' });

		// The compendium: the class (tagged with its pack, its Ember Dice and Kindlings on its page), and the option in the Berserker's list.
		await openCompendiumTab(o);
		const input = o.page.locator(`${CMP} .ev-cmpx-input`);
		const detail = o.page.locator(`${CMP} .ev-cmpx-detail`);
		await o.page.locator(`${CMP} .ev-cmpx-seg[data-segment="classes"]`).click();
		await input.fill('lamplighter');
		await o.waitFor(async () => (await cmpNames(o))[0] === 'Lamplighter', { timeout: 3000, what: 'the pack\'s class' });
		assert.equal(await cmpRow(o, 'Lamplighter').locator('.bestiary-tag.is-pack').textContent(), 'The Lantern Road');
		await o.waitFor(async () => (await detail.locator('.nimble-cmp-name').first().textContent().catch(() => '')) === 'Lamplighter', { timeout: 3000, what: 'the class page' });
		const page = await detail.innerText();
		for (const part of [/Stoke the Flame/, /Kindlings/, /Ember Dice/, /Keeper of the Night Watch/, /The Lantern Road/]) assert.match(page, part);
		assert.ok(await cmpRow(o, 'Keeper of the Night Watch').count(), 'the subclass joined its class');
		await o.page.locator(`${CMP} .ev-cmpx-seg[data-segment="features"]`).click();
		await input.fill('banked fire');
		await o.waitFor(async () => (await cmpNames(o))[0] === 'Banked Fire', { timeout: 3000, what: 'the Berserker\'s new option' });
		assert.match(await detail.innerText(), /Savage Arsenal/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-nimble-compendium.png') });

		// Its monster, from the compendium into the fight.
		await o.page.locator(`${CMP} .ev-cmpx-seg[data-segment="adversaries"]`).click();
		await input.fill('wick wraith');
		await o.waitFor(async () => (await detail.locator('.monster-name').textContent().catch(() => '')) === 'Wick Wraith', { timeout: 3000, what: 'the pack\'s monster' });
		assert.equal(await cmpRow(o, 'Wick Wraith').locator('.bestiary-tag.is-pack').textContent(), 'The Lantern Road');
		await detail.locator('.statblock-action', { hasText: exact('Add') }).click();
		await o.waitFor(async () => (await creatures(o)).some(c => c.label.startsWith('Wick Wraith') && c.max === 30), { what: 'the Wick Wraith in the fight' });
		await closeCompendiumTab(o);

		// New character: a Lamplighter, from the pack's class, ancestry and background.
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
		const m = o.page.locator('.modal.nimble-newchar-modal');
		await m.waitFor();
		await m.locator('input.lu-name-input').fill('Wren Lanternfield');
		await m.locator('select[data-k="class"]').selectOption('Lamplighter');
		await m.locator('select[data-k="ancestry"]').selectOption('Emberkin');
		await m.locator('select[data-k="background"]').selectOption('Night Watch Veteran');
		await m.locator('.eb-dot', { hasText: 'Review' }).click();
		await o.page.waitForTimeout(450);
		await m.locator('.eb-next', { hasText: 'Create' }).click();
		hero = await o.waitFor(() => o.eval((app) => app.vault.getMarkdownFiles().find(f => f.basename === 'Wren Lanternfield')?.path ?? null), { what: 'the new note' });
		const fmOf = (level) => o.waitFor(() => o.eval((app, _p, [p, level]) => { const f = app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(p))?.frontmatter; return f?.level === level ? f : null; }, [hero, level]), { what: `level ${level}` });
		const one = await fmOf(1);
		assert.deepEqual([one.class, one.ancestry, one.background, one.hp_max], ['Lamplighter', 'Emberkin', 'Night Watch Veteran', 13]);
		await o.openFile(hero, 'preview');
		const sheet = o.page.locator(`${R} .ev-sheet`);
		await sheet.waitFor();
		await o.waitFor(async () => /Ember Dice/.test(await sheet.innerText()), { what: 'the class panel\'s Ember Dice' });

		// Level up twice: a Kindling at 2, the pack's subclass at 3.
		const levelUp = async (level, choose) => {
			await camp(o, sheet, 'Level up');
			const lv = o.page.locator('.modal.nimble-levelup');
			await lv.waitFor();
			const steps = (await lv.locator('.eb-dot').allInnerTexts()).map(t => t.trim());
			const step = async (name) => { await lv.locator('.eb-dot', { hasText: name }).click(); await o.page.waitForTimeout(450); return lv.locator('.eb-panel.is-active'); };
			await (await step('Hit points')).locator('.lu-hp-option', { hasText: 'Take the flat bonus' }).click();
			await choose(step, steps);
			if (steps.includes('Skills')) await (await step('Skills')).locator('.lu-skill-row', { hasText: 'Insight' }).locator('.lu-step-btn.is-plus').click();
			const review = await step('Review');
			assert.equal(await review.locator('.lu-review-row.is-missing').count(), 0, `every choice made at level ${level}`);
			await lv.locator('.eb-next').click();
			const fm = await fmOf(level);
			await lv.locator('.lu-celebrate button').click();
			return fm;
		};
		const two = await levelUp(2, async (step, steps) => {
			assert.ok(steps.includes('Kindlings'), `steps: ${steps}`);
			await (await step('Kindlings')).locator('.lu-option', { hasText: 'Warm Hands' }).click();
		});
		assert.deepEqual(two.features, ['Warm Hands']);
		const three = await levelUp(3, async (step, steps) => {
			assert.ok(steps.includes('Subclass'), `steps: ${steps}`);
			await (await step('Subclass')).locator('.lu-sub-band-choose').first().click();
		});
		assert.equal(three.subclass, 'Keeper of the Night Watch');
		assert.equal(three.hp_max, 13 + 4 + 4, 'd8: +4 a level');
		await o.waitFor(async () => /Ward the Gate/.test(await sheet.innerText()), { what: 'the subclass\'s features on the sheet' });
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-nimble-sheet.png') });
	} finally {
		await o.eval(async (app, plugin, [F, hero]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [F, hero]) { const f = p && app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
		}, [F, hero]);
		await closeCompendiumTab(o);
		await resetEncounter(o);
	}
});

test('content blocks: a 5e class typed in the content folder is its card, in the compendium as Homebrew, and makes a hero; New on Feats builds a feat', async (o) => {
	const C = 'Campaigns/Block Coast';
	const F = 'Ember Vault/Content';
	const V = '.workspace-leaf-content[data-type="nimble-dnd5e-compendium"]';
	const typed = readFileSync(join(ROOT, 'e2e/fixtures/content/5e-hearth-warden.md'), 'utf8');
	const note = `${C}/Party/Tess Emberly.md`;
	try {
		await o.eval(async (app, plugin, [C, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-compendium');
			for (const p of [C, F]) { const old = app.vault.getAbstractFileByPath(p); if (old) await app.vault.delete(old, true); }
			plugin.settings.party = [];
			await plugin.campaigns.createCampaign({ name: 'Block Coast', level: 1, heroes: 4, starter: false, system: '5e', edition: '2024' });
		}, [C, F]);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.system().id)) === 'dnd5e', { what: '5e campaign active' });

		// Typed into a note in the content folder, it's indexed as the Homebrew pack…
		await o.eval(async (app, _p, [F, typed]) => {
			await app.vault.createFolder(`${F}/5e/Classes`);
			await app.vault.create(`${F}/5e/Classes/Hearth Warden.md`, typed);
		}, [F, typed]);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.enabled('dnd5e').map(p => `${p.name}:${p.entries.map(e => e.name)}`).join())) === 'Homebrew:Hearth Warden', { what: 'the typed class indexed' });
		// …and drawn as its card: the class page, nothing wrong.
		await o.openFile(`${F}/5e/Classes/Hearth Warden.md`, 'preview');
		const card = o.page.locator(`${R} .ev-content-block .dnd5e-card`);
		await card.waitFor({ timeout: 5000 });
		assert.match(await card.innerText(), /Hearth Warden[\s\S]*Hit Die\s*d10[\s\S]*Hearthfire[\s\S]*Homebrew/i);
		assert.equal(await o.page.locator(`${R} .ev-content-issues`).count(), 0);
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-block-5e-class.png') });

		// The compendium's Classes tab: tagged Homebrew, with Open note on its page.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:open-bestiary'); });
		await o.page.locator(V).waitFor({ timeout: 5000 });
		const input = o.page.locator(`${V} .ev-cmpx-input`);
		await o.page.locator(`${V} .ev-cmpx-seg`, { hasText: 'Classes' }).click();
		assert.equal(await o.page.locator(`${V} .ev-cmpx-new`).getAttribute('aria-label'), 'New class or subclass');
		await input.fill('hearth warden');
		await o.waitFor(async () => (await cmpNames(o, V))[0] === 'Hearth Warden', { timeout: 3000, what: 'the typed class in the Classes tab' });
		const tag = cmpRow(o, 'Hearth Warden', V).locator('.bestiary-tag.is-homebrew');
		assert.equal(await tag.textContent(), 'Homebrew');
		// A dark tag with light text (the game's paper white), 4.5:1 or better.
		const contrast = await tag.evaluate((el) => {
			const lum = (c) => { const [r, g, b] = c.match(/\d+/g).slice(0, 3).map(n => { const v = Number(n) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
			const s = getComputedStyle(el);
			const [bg, fg] = [lum(s.backgroundColor), lum(s.color)];
			return { ratio: (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05), dark: bg < fg };
		});
		assert.ok(contrast.dark && contrast.ratio >= 4.5, `tag contrast ${JSON.stringify(contrast)}`);
		// Its row's tags and chips centred on their capitals.
		assert.deepEqual(await o.page.evaluate(pillOffenders, { root: `${V} .ev-cmpx-list`, tolerance: 1, selectors: PILL_SELECTORS }), []);
		assert.ok(await o.page.locator(`${V} .ev-cmpx-detail .statblock-action`, { hasText: 'Open note' }).count(), 'Open note on its page');
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-block-compendium-5e.png') });

		// New on the Feats tab opens the feat builder; Create writes the block to the content folder and opens it.
		await input.fill('');
		await o.page.locator(`${V} .ev-cmpx-seg`, { hasText: 'Feats' }).click();
		assert.equal(await o.page.locator(`${V} .ev-cmpx-new`).getAttribute('aria-label'), 'New feat');
		await o.page.locator(`${V} .ev-cmpx-new`).click();
		const FB = '.modal.ev-entity-builder';
		await o.page.locator(FB).waitFor();
		assert.equal(await o.page.locator(`${FB} .eb-kind.is-active`).innerText(), 'Feat');
		await o.page.locator(`${FB} .eb-panel.is-active input[data-field="Name"]`).fill('Kindler');
		await o.page.locator(`${FB} .eb-dot`, { hasText: 'Benefit' }).click();
		await o.page.locator(`${FB} .eb-panel.is-active textarea[data-field="Text"]`).fill('You light fires with a word.');
		await o.page.locator(`${FB} .eb-next`).click();
		await o.page.locator(FB).waitFor({ state: 'detached' });
		const feat = `${F}/5e/Feats/Kindler.md`;
		await o.waitFor(async () => /^```5e-feat\nname: Kindler\ntype: general\nprerequisite: Level 4\+\ndesc: You light fires with a word\.\n```/.test(await read(o, feat).catch(() => '')), { what: 'the feat\'s note' });
		await o.waitFor(async () => (await o.eval((app) => app.workspace.getActiveFile()?.path)) === feat, { what: 'the new note open' });
		// It joins the compendium.
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.enabled('dnd5e')[0]?.entries.map(e => e.name).join())) === 'Hearth Warden,Kindler', { what: 'the feat indexed' });
		// Back to the compendium (the note opened in a tab of its own).
		await o.eval((app) => { const l = app.workspace.getLeavesOfType('nimble-dnd5e-compendium')[0]; if (l) app.workspace.revealLeaf(l); });
		await input.fill('kindler');
		await o.waitFor(async () => (await cmpNames(o, V))[0] === 'Kindler', { timeout: 3000, what: 'the new feat in the Feats tab' });
		await o.eval((app) => app.workspace.detachLeavesOfType('nimble-dnd5e-compendium'));

		// New character: a Hearth Warden from the typed class, its own equipment.
		const B = '.modal.ev-entity-builder';
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:new-character'); });
		await o.page.locator(B).waitFor({ timeout: 3000 });
		const panel = `${B} .eb-panel.is-active`;
		await o.page.locator(`${panel} input[data-field="Name"]`).fill('Tess Emberly');
		await o.page.locator(`${panel} select[data-field="Class"]`).selectOption('Hearth Warden');
		await o.waitFor(async () => /Hearth Warden/.test(await o.page.locator(`${B} .eb-preview`).innerText()), { what: 'the class in the preview' });
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Equipment' }).click();
		assert.match(await o.page.locator(`${panel}`).innerText(), /Chain Mail/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-block-5e-new-character.png') });
		await o.page.locator(`${B} .eb-next`).click();
		await o.page.locator(B).waitFor({ state: 'detached' });
		await o.waitFor(async () => (await o.eval((app, _p, p) => app.metadataCache.getCache(p)?.frontmatter?.class, note)) === 'Hearth Warden', { what: 'the hero\'s note' });
		const fm = await o.eval((app, _p, p) => app.metadataCache.getCache(p).frontmatter, note);
		assert.ok(fm.inventory.some(i => (i.name ?? i) === 'Chain Mail'), `inventory: ${JSON.stringify(fm.inventory)}`);
		await o.openFile(note, 'preview');
		await o.page.locator(`${R} .dnd5e-sheet`).waitFor({ timeout: 5000 });
		await o.page.locator(`${R} .dnd5e-tab[data-tab="actions"]`).click();
		await o.waitFor(async () => /Hearthfire/.test(await o.page.locator(`${R} .dnd5e-sheet`).innerText()), { what: 'Hearthfire\'s uses on the sheet' });
	} finally {
		await o.eval(async (app, plugin, [C, F]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			app.workspace.detachLeavesOfType('nimble-dnd5e-compendium');
			for (const p of [C, F]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
			await plugin.campaigns.setActive(null);
		}, [C, F]);
	}
});

test('content blocks: a Nimble class typed in the content folder is in the Classes tab as Homebrew and makes a hero; a half-written block lists what\'s wrong; New on Origins writes an ancestry', async (o) => {
	const F = 'Ember Vault/Content';
	const typed = readFileSync(join(ROOT, 'e2e/fixtures/content/nimble-cinderwright.md'), 'utf8');
	let hero = null;
	try {
		await o.eval(async (app, plugin, F) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(F); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.setActive(null);
			await app.vault.createFolder(`${F}/Nimble/Classes`);
		}, F);
		await o.eval(async (app, _p, [F, typed]) => { await app.vault.create(`${F}/Nimble/Classes/Cinderwright.md`, typed); }, [F, typed]);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.enabled('nimble').map(p => `${p.name}:${p.entries.map(e => e.name)}`).join())) === 'Homebrew:Cinderwright', { what: 'the typed class indexed' });

		// The compendium's Classes tab: tagged Homebrew; its page is the class's.
		await openCompendiumTab(o);
		const input = o.page.locator(`${CMP} .ev-cmpx-input`);
		const detail = o.page.locator(`${CMP} .ev-cmpx-detail`);
		await o.page.locator(`${CMP} .ev-cmpx-seg[data-segment="classes"]`).click();
		await input.fill('cinderwright');
		await o.waitFor(async () => (await cmpNames(o))[0] === 'Cinderwright', { timeout: 3000, what: 'the typed class' });
		assert.equal(await cmpRow(o, 'Cinderwright').locator('.bestiary-tag.is-homebrew').textContent(), 'Homebrew');
		assert.deepEqual(await o.page.evaluate(pillOffenders, { root: `${CMP} .ev-cmpx-list`, tolerance: 1, selectors: PILL_SELECTORS }), []);
		await o.waitFor(async () => /Strike the Anvil[\s\S]*Anvil Oath/.test(await detail.innerText()), { timeout: 3000, what: 'the class page' });
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-block-compendium-nimble.png') });

		// New on Origins: a menu (ancestry or background), then the ancestry's builder; it writes a note in the content folder.
		await input.fill('');
		await o.page.locator(`${CMP} .ev-cmpx-seg[data-segment="origins"]`).click();
		assert.equal(await o.page.locator(`${CMP} .ev-cmpx-new`).getAttribute('aria-label'), 'New ancestry or background');
		await o.page.locator(`${CMP} .ev-cmpx-new`).click();
		await o.page.locator('.menu .menu-item', { hasText: 'New ancestry' }).click();
		const builder = o.page.locator('.modal.ev-entity-builder');
		await builder.waitFor();
		await builder.locator('.eb-panel.is-active input[data-field="Name"]').fill('Emberkin');
		await builder.locator('.eb-create').click();
		const anc = `${F}/Nimble/Ancestries/Emberkin.md`;
		await o.waitFor(async () => /^```nimble-ancestry\nname: Emberkin\nsize: Medium\nrarity: common\n```/.test(await read(o, anc).catch(() => '')), { what: 'the built note' });
		// Half written by hand, its card still shows, with what's wrong under it.
		await o.eval(async (app, _p, anc) => { await app.vault.modify(app.vault.getAbstractFileByPath(anc), '```nimble-ancestry\nname: Emberkin\nsize: Medium\nrarity: common\ntraits:\n  - name: ""\n    text: ""\n```\n'); }, anc);
		await o.openFile(anc, 'preview');
		const issues = o.page.locator(`${R} .ev-content-issues.is-error`);
		await issues.waitFor({ timeout: 5000 });
		assert.match(await issues.innerText(), /Fix 2 things to add it to the compendium[\s\S]*"traits" item 1: "name" is missing[\s\S]*"traits" item 1: "text" is missing/);
		assert.match(await o.page.locator(`${R} .ev-content-block .nimble-cmp-card`).innerText(), /Emberkin/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-block-nimble-issues.png') });
		await closeCompendiumTab(o);

		// New character: a Cinderwright, from the typed class; its class panel from its data.
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
		const m = o.page.locator('.modal.nimble-newchar-modal');
		await m.waitFor();
		await m.locator('input.lu-name-input').fill('Brann Cinders');
		await m.locator('select[data-k="class"]').selectOption('Cinderwright');
		await m.locator('.eb-dot', { hasText: 'Review' }).click();
		await o.page.waitForTimeout(450);
		await m.locator('.eb-next', { hasText: 'Create' }).click();
		hero = await o.waitFor(() => o.eval((app) => app.vault.getMarkdownFiles().find(f => f.basename === 'Brann Cinders')?.path ?? null), { what: 'the new note' });
		await o.waitFor(async () => (await o.eval((app, _p, p) => app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(p))?.frontmatter?.class, hero)) === 'Cinderwright', { what: 'the hero\'s class' });
		await o.openFile(hero, 'preview');
		const sheet = o.page.locator(`${R} .ev-sheet`);
		await sheet.waitFor();
		await o.waitFor(async () => /Forge Dice[\s\S]*Ember Mend/.test(await sheet.innerText()), { what: 'the class panel from its data' });
		assert.ok(await sheet.locator('.ns-state', { hasText: 'Not forgeheated' }).count(), 'its own state');
	} finally {
		await o.eval(async (app, plugin, [F, hero]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [F, hero]) { const f = p && app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
		}, [F, hero]);
		await closeCompendiumTab(o);
	}
});

test('content builders: New on the Classes tab builds a Nimble class with its own dice and a subclass; a hero levels through the subclass; Edit reopens the class', async (o) => {
	const F = 'Ember Vault/Content';
	const B = '.modal.ev-entity-builder';
	const cls = `${F}/Nimble/Classes/Lanternkeeper.md`;
	const sub = `${F}/Nimble/Subclasses/Hooded Lantern.md`;
	let hero = null;
	const b = o.page.locator(B);
	const panel = () => b.locator('.eb-panel.is-active');
	const step = async (name) => { await b.locator('.eb-dot', { hasText: name }).click(); await o.page.waitForTimeout(450); return panel(); };
	const bad = [];
	const measure = async () => bad.push(...await o.page.evaluate(pillOffenders, { root: B, tolerance: 1, selectors: PILL_SELECTORS }));
	const newFromClasses = async (which) => {
		await openCompendiumTab(o);
		await o.page.locator(`${CMP} .ev-cmpx-seg[data-segment="classes"]`).click();
		assert.equal(await o.page.locator(`${CMP} .ev-cmpx-new`).getAttribute('aria-label'), 'New class or subclass');
		await o.page.locator(`${CMP} .ev-cmpx-new`).click();
		await o.page.locator('.menu .menu-item', { hasText: which }).click();
		await b.waitFor();
	};
	try {
		await o.eval(async (app, plugin, F) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(F); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.setActive(null);
		}, F);

		// The class: New on the Classes tab opens the class builder, its kinds a hero's content only.
		await newFromClasses('New class');
		assert.deepEqual((await b.locator('.eb-kind').allInnerTexts()).map(t => t.trim()), ['Class', 'Subclass', 'Option', 'Ancestry', 'Background', 'Boon']);
		let p = panel();
		await p.locator('input[data-field="Name"]').fill('Lanternkeeper');
		await p.locator('input[data-field="Tagline"]').fill('Carries the light into the dark.');
		await p.locator('button.ncb-motif[aria-label="Mage\'s motif"]').click();
		p = await step('Stats');
		for (const k of ['key-WIL', 'key-DEX', 'adv-WIL', 'dis-STR']) await p.locator(`[data-k="${k}"]`).click();
		assert.equal(await p.locator('.ncb-stat.is-key').count(), 2);
		assert.equal(await p.locator('.ns-tri.is-on').count(), 2);
		await measure();
		p = await step('Resources');
		await p.locator('.eb-text-btn', { hasText: 'Add dice' }).click();
		p = panel();
		await p.locator('input[data-field="Resource name"]').fill('Wick Dice');
		await p.locator('input[data-field="Max"]').fill('2');
		p = await step('Options');
		await p.locator('.eb-text-btn', { hasText: 'Add a list' }).click();
		p = panel();
		await p.locator('input[data-field="List name"]').fill('Wicks');
		await p.locator('input[data-field="Option name"]').fill('Red Wick');
		await p.locator('textarea[data-field="Option text"]').fill('Your light burns red.');
		p = await step('Levels');
		await p.locator('input[data-field="feature name"]').first().fill('Kindle');
		await p.locator('textarea[data-field="feature text"]').first().fill('Light your lantern as an action.');
		await p.locator('.ncb-rung[data-level="2"]').click();
		p = panel();
		await p.locator('.eb-text-btn', { hasText: 'Add a feature' }).click();
		p = panel();
		await p.locator('input[data-field="feature name"]').fill('Wick Lore');
		await p.locator('textarea[data-field="feature text"]').fill('You learn the old wick-craft.');
		await p.locator('.ncb-grant-add').click();
		await o.page.locator('.menu .menu-item', { hasText: 'A choice from a list' }).click();
		p = panel();
		await p.locator('.ncb-grant-edit .eb-pick[data-value="Wicks"]').click();
		// The check says what each level grants, as Level up will ask it.
		await o.waitFor(async () => /\n?2\s*Wick Lore\s*Choose 1 · Wicks\s*3\s*Choose a subclass/.test(await b.locator('.eb-check').innerText()), { what: 'the levels in the check' });
		await measure();
		await o.page.screenshot({ path: join(ARTIFACTS, 'content-builder-class-levels.png') });
		await step('Review');
		assert.equal(await b.locator('.eb-note.tone-warn').count(), 0, 'nothing left to fix');
		await b.locator('.eb-next').click();
		await o.waitFor(async () => /^```nimble-class\nname: Lanternkeeper\ntagline: Carries the light into the dark\.\nmotif: Mage\nkeyStats: \[WIL, DEX\]\nhitDie: 8\nstartingHp: 13\nsaves:\n {2}adv: WIL\n {2}dis: STR\n/.test(await read(o, cls).catch(() => '')), { what: 'the class note' });
		const written = await read(o, cls);
		assert.match(written, /resources:\n {2}- name: Wick Dice\n {4}max: 2\n {4}reset: Safe Rest\n {4}die: d6\n {4}dice:\n {6}rolled: spent\n {6}addTo: \[attack\]\n/);
		assert.match(written, /- name: Wick Lore\n {8}text: You learn the old wick-craft\.\n {8}choose:\n {10}from: \[Wicks\]\n {10}count: 1\n/);
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.enabled('nimble').flatMap(x => x.entries.map(e => e.name)).join())).includes('Lanternkeeper'), { what: 'the built class in the compendium' });
		await b.waitFor({ state: 'detached' });

		// The subclass, for the class just built.
		await newFromClasses('New subclass');
		p = panel();
		await p.locator('input[data-field="Name"]').fill('Hooded Lantern');
		await p.locator('input[data-field="Class"]').fill('Lanternk');
		await p.locator('input[data-field="Class"]').press('Enter');
		assert.equal(await panel().locator('input[data-field="Class"]').inputValue(), 'Lanternkeeper');
		p = await step('Levels');
		await p.locator('input[data-field="feature name"]').fill('Shutter');
		await p.locator('textarea[data-field="feature text"]').fill('You can hide your light as a free action.');
		await o.waitFor(async () => /In the Lanternkeeper[\s\S]*Levels 3[\s\S]*Shutter/i.test(await b.locator('.eb-check').innerText()), { what: 'the subclass check' });
		await step('Review');
		await b.locator('.eb-next').click();
		await o.waitFor(async () => /^```nimble-subclass\nname: Hooded Lantern\nclass: Lanternkeeper\nlevels:\n {2}- level: 3\n/.test(await read(o, sub).catch(() => '')), { what: 'the subclass note' });
		await o.waitFor(async () => (await o.eval((app, plugin) => plugin.content.enabled('nimble').flatMap(x => x.entries.map(e => e.name)).join())).includes('Hooded Lantern'), { what: 'the built subclass in the compendium' });
		await closeCompendiumTab(o);

		// A hero from the built class, levelled 1 → 3 through the Wicks and the subclass.
		await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-character'));
		const m = o.page.locator('.modal.nimble-newchar-modal');
		await m.waitFor();
		await m.locator('input.lu-name-input').fill('Ilse Wick');
		await m.locator('select[data-k="class"]').selectOption('Lanternkeeper');
		await m.locator('.eb-dot', { hasText: 'Review' }).click();
		await o.page.waitForTimeout(450);
		await m.locator('.eb-next', { hasText: 'Create' }).click();
		hero = await o.waitFor(() => o.eval((app) => app.vault.getMarkdownFiles().find(f => f.basename === 'Ilse Wick')?.path ?? null), { what: 'the new note' });
		const fmOf = (level) => o.waitFor(() => o.eval((app, _p, [p, level]) => { const f = app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(p))?.frontmatter; return f?.level === level ? f : null; }, [hero, level]), { what: `level ${level}` });
		assert.deepEqual([(await fmOf(1)).class, (await fmOf(1)).hp_max], ['Lanternkeeper', 13]);
		await o.openFile(hero, 'preview');
		const sheet = o.page.locator(`${R} .ev-sheet`);
		await sheet.waitFor();
		await o.waitFor(async () => /Wick Dice/.test(await sheet.innerText()), { what: 'the class panel\'s Wick Dice' });
		const levelUp = async (level, choose) => {
			await camp(o, sheet, 'Level up');
			const lv = o.page.locator('.modal.nimble-levelup');
			await lv.waitFor();
			const steps = (await lv.locator('.eb-dot').allInnerTexts()).map(t => t.trim());
			const lstep = async (name) => { await lv.locator('.eb-dot', { hasText: name }).click(); await o.page.waitForTimeout(450); return lv.locator('.eb-panel.is-active'); };
			await (await lstep('Hit points')).locator('.lu-hp-option', { hasText: 'Take the flat bonus' }).click();
			await choose(lstep, steps);
			if (steps.includes('Skills')) await (await lstep('Skills')).locator('.lu-skill-row', { hasText: 'Insight' }).locator('.lu-step-btn.is-plus').click();
			const review = await lstep('Review');
			assert.equal(await review.locator('.lu-review-row.is-missing').count(), 0, `every choice made at level ${level}`);
			await lv.locator('.eb-next').click();
			const fm = await fmOf(level);
			await lv.locator('.lu-celebrate button').click();
			return fm;
		};
		const two = await levelUp(2, async (lstep, steps) => {
			assert.ok(steps.includes('Wicks'), `steps: ${steps}`);
			await (await lstep('Wicks')).locator('.lu-option', { hasText: 'Red Wick' }).click();
		});
		assert.deepEqual(two.features, ['Red Wick']);
		const three = await levelUp(3, async (lstep, steps) => {
			assert.ok(steps.includes('Subclass'), `steps: ${steps}`);
			await (await lstep('Subclass')).locator('.lu-sub-band-choose').first().click();
		});
		assert.equal(three.subclass, 'Hooded Lantern');
		await sheet.locator('.ns-tab', { hasText: 'Features' }).click();
		await o.waitFor(async () => /Shutter[\s\S]*Red Wick|Red Wick[\s\S]*Shutter/.test(await sheet.innerText()), { what: 'the subclass\'s feature and the Wick on the sheet' });
		assert.ok(await sheet.locator('.ns-class .ns-feat', { hasText: 'Wick Dice' }).count(), 'the class\'s own dice on the class panel');

		// Edit on the class's block opens the builder on it; Save writes the block back.
		await o.openFile(cls, 'preview');
		const block = o.page.locator(`${R} .ev-content-block`);
		await block.waitFor();
		await block.hover();
		await block.locator('button.ev-block-edit').click();
		await b.waitFor();
		assert.deepEqual((await b.locator('.eb-kind').allInnerTexts()).map(t => t.trim()), ['Class'], 'editing keeps its kind');
		assert.equal(await panel().locator('input[data-field="Name"]').inputValue(), 'Lanternkeeper');
		await panel().locator('input[data-field="Tagline"]').fill('Walks ahead with the light.');
		await step('Review');
		await b.locator('.eb-next', { hasText: 'Save class' }).click();
		await o.waitFor(async () => /tagline: Walks ahead with the light\.\n/.test(await read(o, cls)), { what: 'the edit written back' });
		assert.match(await read(o, cls), /- name: Wick Dice[\s\S]*from: \[Wicks\]/, 'the rest stays');
		assert.deepEqual(bad, [], 'pills in the builder centred on their capitals');
	} finally {
		await o.eval(async (app, plugin, [F, hero]) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			for (const p of [F, hero]) { const f = p && app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f, true); }
		}, [F, hero]);
		await closeCompendiumTab(o);
	}
});
