// Rendering

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R } from '../lib/helpers.mjs';

test('plugin loads cleanly', async (o) => {
	const loaded = await o.eval((app) => !!app.plugins.plugins['nimble-gm']?._loaded);
	assert.ok(loaded);
	assert.ok(await o.eval((app, plugin) => plugin.runtime('nimble').index.bundledCount) >= 500, 'bundled bestiary loaded');
});

test('regular stat block renders kicker, badges, abilities and attacks', async (o) => {
	await o.openFile('Bestiary/Goblin Boss.md');
	const info = await o.page.evaluate((R) => {
		const b = document.querySelector(`${R} .nimble-statblock`);
		return {
			look: b.classList.contains('ev-sys-nimble'),
			kicker: b.querySelector('.monster-kicker')?.textContent,
			name: b.querySelector('.monster-name')?.textContent,
			badges: [...b.querySelectorAll('.monster-badges .badge-value')].map(x => x.textContent),
			saves: b.querySelector('.saves-badge')?.getAttribute('aria-label'),
			triangles: [...b.querySelectorAll('.saves-badge .save-mark')].map(s => `${s.textContent}${'▲'.repeat(s.querySelectorAll('.nb-tri.is-up').length)}${'▼'.repeat(s.querySelectorAll('.nb-tri.is-down').length)}`),
			armorTitle: b.querySelector('.armor-badge')?.getAttribute('aria-label'),
			ability: b.querySelector('.ability-item')?.textContent,
			multi: b.querySelector('.multiattack')?.textContent,
			attacks: [...b.querySelectorAll('.actions-list li')].map(li => li.textContent),
			damage: [...b.querySelectorAll('.actions-list .monster-damage-type')].map(d => d.getAttribute('aria-label')),
			hasAdd: !!b.querySelector('.add-btn'),
			// The GM's Guide's box: cut corners drawn by a border image, never a clip-path.
			frame: getComputedStyle(b).borderImageSource.startsWith('url('),
		};
	}, R);
	assert.ok(info.look, 'the block wears Nimble\'s look');
	assert.equal(info.name, 'Goblin Boss');
	// Name and level inline, as the book prints a regular monster ("Lvl 2, small humanoid" in small caps).
	assert.equal(info.kicker, 'Lvl 2, Small Humanoid');
	// HP in the heart, the armor letter on its shield, and speed 6 (shown, though it's the default).
	assert.deepEqual(info.badges, ['36', 'M', '6']);
	// "Always show armor and speed" off: speed 6 is left out, as the books do.
	await o.eval(async (app, plugin) => { plugin.settings.statblockDefaults = false; await plugin.saveSettings(); plugin.rerenderNotes(); });
	try {
		await o.waitFor(async () => (await o.page.locator(`${R} .nimble-statblock .monster-badges .badge-value`).allInnerTexts()).join() === '36,M', { what: 'speed 6 left off the block' });
	} finally {
		await o.eval(async (app, plugin) => { plugin.settings.statblockDefaults = true; await plugin.saveSettings(); plugin.rerenderNotes(); });
	}
	assert.equal(info.saves, 'Saves: STR+ DEX++ WIL−');
	assert.deepEqual(info.triangles, ['STR▲', 'DEX▲▲', 'WIL▼']);
	assert.deepEqual(info.damage, ['Slashing damage', 'Piercing damage']);
	assert.ok(info.frame);
	assert.equal(info.armorTitle, 'Medium armor');
	assert.match(info.ability, /^Redirect Attack\. When missed/);
	assert.equal(info.multi, 'Makes two scimitar attacks');
	assert.deepEqual(info.attacks, ['Scimitar 1d6+2 slashing', 'Javelin 2d4 piercing']);
	assert.ok(info.hasAdd);
});

test('legendary stat block renders header, senses and phases', async (o) => {
	await o.openFile('Bestiary/Young Dragon.md');
	const info = await o.page.evaluate((R) => {
		const b = document.querySelector(`${R} .nimble-statblock.solo-monster`);
		return {
			role: b.classList.contains('role-legendary'),
			kicker: b.querySelector('.monster-kicker')?.textContent,
			name: b.querySelector('h2.monster-name')?.textContent,
			badges: [...b.querySelectorAll('.monster-badges .badge-value')].map(x => x.textContent),
			defenses: b.querySelector('.monster-defenses')?.textContent,
			intro: b.querySelector('.actions-intro')?.textContent,
			bloodied: b.querySelector('.phase-section.bloodied-section')?.textContent,
			lastStand: b.querySelector('.phase-section.laststand-section')?.textContent,
			abilities: [...b.querySelectorAll('.ability-item .ability-name')].map(x => x.textContent),
			frightened: b.querySelector('.nimble-condition-ref')?.textContent,
			fireIcon: b.querySelector('.monster-defenses .monster-damage-type')?.getAttribute('aria-label'),
			// The after-each-hero actions beside Bloodied and Last Stand, at a note's width.
			split: getComputedStyle(b.querySelector('.monster-body')).gridTemplateColumns.split(' ').length,
		};
	}, R);
	assert.ok(info.role);
	assert.equal(info.kicker, 'Level 7 Solo · Large · Dragon');
	assert.equal(info.name, 'Young Dragon');
	assert.deepEqual(info.badges, ['120', 'H', '8, fly 16']);
	assert.match(info.defenses, /Resistant Fire/);
	assert.equal(info.fireIcon, 'Fire damage');
	assert.match(info.defenses, /Senses Blindsight 6 spaces/);
	// The book's words: "Actions: after each hero's turn, choose one", never "Solo:" or "Legendary:".
	assert.match(info.intro, /^Actionsafter each hero's turn, choose one$/);
	assert.match(info.bloodied, /^BloodiedFire Breath recharges/);
	assert.match(info.lastStand, /^Last StandThe dragon lashes out/);
	assert.equal(info.split, 2);
	assert.deepEqual(info.abilities, ['Frightful Presence.', 'Wing Attack.']);
	assert.equal(info.frightened, 'Frightened');
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-solo.png') });
});

test('stat block text can never inject HTML or script', async (o) => {
	await o.openFile('Edge Cases.md');
	const r = await o.page.evaluate((R) => ({
		xss: !!window.__nimbleXss,
		tags: document.querySelectorAll(`${R} .nimble-statblock b, ${R} .nimble-statblock img, ${R} .nimble-statblock i`).length,
		name: [...document.querySelectorAll(`${R} .monster-name`)].map(e => e.textContent).find(t => t.includes('Rat')),
	}), R);
	assert.equal(r.xss, false);
	assert.equal(r.tags, 0);
	assert.equal(r.name, 'Tagged <b>Bold</b> Rat');
});

test('wikilinks with underscores resolve and open', async (o) => {
	await o.openFile('Edge Cases.md');
	const link = o.page.locator(`${R} a.nimble-wikilink`, { hasText: 'snake_case_note' });
	assert.equal(await link.getAttribute('href'), 'snake_case_note.md');
	await link.click();
	await o.page.waitForTimeout(400);
	assert.equal(await o.eval((app) => app.workspace.getActiveFile()?.path), 'snake_case_note.md');
});

test('hp 0, tilde fences and missing names are handled', async (o) => {
	await o.openFile('Edge Cases.md');
	const r = await o.page.evaluate((R) => ({
		golemHp: [...document.querySelectorAll(`${R} .nimble-statblock`)].find(b => b.textContent.includes('Paper Golem'))?.querySelector('.hp-badge .badge-value')?.textContent,
		error: document.querySelector(`${R} .nimble-error`)?.textContent,
	}), R);
	assert.equal(r.golemHp, '0');
	assert.match(r.error, /needs a name/);
	assert.ok(await o.eval((app, plugin) => !!plugin.runtime('nimble').index.get('Tilde Toad')));
});

test('stat block hints: a quiet line under a hand-written block, opening into fixes', async (o) => {
	await o.openFile('Hand-written Bear.md');
	const box = o.page.locator(`${R} .nimble-issues`);
	await box.waitFor();
	// The forgiving reader still shows the bear's attacks and Bloodied.
	assert.equal(await o.page.locator(`${R} .nimble-statblock .actions-list li`).count(), 3);
	assert.match(await o.page.locator(`${R} .nimble-statblock .phase-section`).first().textContent(), /bite as a free action/);
	assert.match(await box.locator('.nimble-issues-summary').textContent(), /3 lines here aren't shown as written/);
	assert.equal(await box.locator('.nimble-issues-list').isVisible(), false);
	await box.locator('.nimble-issues-toggle').click();
	assert.equal(await box.locator('.nimble-issue').count(), 3);
	assert.deepEqual(await box.locator('.nimble-issue-line mark').allTextContents(), ['movment', '**Bite']);
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-statblock-hints.png') });
	await box.locator('.nimble-issue-fix', { hasText: 'Change to movement:' }).click();
	await o.page.waitForTimeout(600);
	const text = await o.eval((app) => app.vault.adapter.read('Hand-written Bear.md'));
	assert.match(text, /\nmovement: 6\/10 charge {13}# e\.g\. 8, fly 10\n/);
	// Re-rendered: two left, and the list stays open.
	await o.page.locator(`${R} .nimble-issues.is-open .nimble-issue`).nth(1).waitFor();
	assert.equal(await o.page.locator(`${R} .nimble-issues .nimble-issue`).count(), 2);
});
