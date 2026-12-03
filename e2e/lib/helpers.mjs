// Helpers the e2e test files share (e2e/tests/*.mjs). A helper only one file uses lives in that file.

import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pillOffenders, PILL_SELECTORS } from '../align.mjs';

export const ARTIFACTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'artifacts');
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Selectors and the Nimble tracker

export const R = '.markdown-reading-view';
export const S = '.markdown-source-view';
export const T = '.nimble-encounter-tracker';
export const PREVIEW = '#ev-hover-preview-active';

export const PARTY = [
	{ id: 'hero-aria', name: 'Aria', level: 2, maxHp: 10, defense: 14, maxWounds: 6, className: 'Shadowmancer' },
	{ id: 'hero-bram', name: 'Bram', level: 2, maxHp: 20, defense: 16, maxWounds: 6, className: 'Commander' },
];

/** Fresh single encounter, default rules, no party, nothing floating on screen. */
export async function resetEncounter(o, { party = [] } = {}) {
	await o.eval(async (app, plugin, party) => {
		plugin.hover.hide();
		document.querySelectorAll('.ev-popover, .menu').forEach(n => n.remove());
		document.querySelectorAll('.modal-container .modal-close-button').forEach(n => n.click()); // a dialog left open by a failed test
		plugin.settings.multipleEncounters = false;
		plugin.settings.encounters = [];
		plugin.settings.activeEncounterId = null;
		plugin.settings.rollLog = [];
		// No campaign active: tests own the party.
		if (plugin.campaigns && plugin.settings.activeCampaign) await plugin.campaigns.setActive(null);
		plugin.settings.party = party;
		plugin.settings.autoArmor = true;
		plugin.settings.minionOverkill = true;
		plugin.settings.nimbleAttackRolls = true;
		const view = plugin.runtime('nimble').getEncounterView();
		if (view) {
			view.prompts = [];
			view.viewingCreatureId = null;
			view.expanded?.clear();
			view.flash?.clear();
		}
		plugin.runtime('nimble').encounters.trigger('changed');
		document.querySelectorAll('.notice').forEach(n => n.remove());
		await plugin.runtime('nimble').activateEncounterView(false);
		// The tracker in view (a test run on its own starts with the sidebar folded).
		app.workspace.rightSplit.expand();
		const leaf = app.workspace.getLeavesOfType('nimble-encounter-tracker')[0];
		if (leaf) await app.workspace.revealLeaf(leaf);
	}, party);
	await o.page.waitForTimeout(150);
}

export const creatures = (o) => o.eval((app, plugin) => (plugin.runtime('nimble').encounters.active?.creatures || []).map(c => ({
	label: c.label, side: c.side, hp: c.currentHp, max: c.maxHp, conditions: c.conditions, done: !!c.done,
	alive: c.alive, count: c.count, wounds: c.wounds, armor: c.monster.armor, lastStand: !!c.lastStand,
})));
export const encounter = (o) => o.eval((app, plugin) => {
	const e = plugin.runtime('nimble').encounters.active;
	return e && { name: e.name, round: e.round, phase: e.phase, sourcePath: e.sourcePath };
});
export const notices = (o) => o.page.evaluate(() => [...document.querySelectorAll('.notice')].map(n => n.innerText));
export const exact = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

/** The tracker row for a combatant, by its exact label. */
export const card = (o, label) => o.page.locator(`${T} .creature-item`).filter({ has: o.page.locator('.creature-label', { hasText: exact(label) }) });

/** Type into a combatant's HP box, like a GM would: click the HP, type, Enter. */
export async function typeHp(o, label, value) {
	// A hero before the fight is an Initiative row: their HP is on their card.
	if (!(await card(o, label).locator('.hp-display').count())) await onCard(o, label);
	await card(o, label).locator('.hp-display').click();
	await o.page.keyboard.type(value);
	await o.page.keyboard.press('Enter');
	await o.page.waitForTimeout(120);
}

/** Pick an item from a combatant's menu: the card's ⋯, or a right-click on their row. */
export async function creatureMenu(o, label, item) {
	const c = card(o, label);
	const more = c.locator('.creature-more');
	if (await more.count()) await more.click();
	else await c.locator('.creature-label').click({ button: 'right' });
	await o.page.locator('.menu .menu-item', { hasText: item }).first().click();
	await o.page.waitForTimeout(100);
}

/** Put a combatant on the tracker's card (a tap on their row), as the GM does; returns the card. */
export async function onCard(o, label) {
	const c = card(o, label);
	if (!(await c.evaluate(el => el.classList.contains('ev-card')).catch(() => false))) {
		await c.locator('.creature-label').click();
		await o.waitFor(async () => (await o.page.locator(`${T} .ev-card .creature-label`, { hasText: exact(label) }).count()) === 1, { what: `${label} on the card` });
	}
	return card(o, label);
}

/** The tracker's main button (Done, Next, Monsters' turn…) and Back. */
export const mainButton = (o) => o.page.locator(`${T} .ev-foot .round-action`);
/** A condition in the picker, by name (each row also says what it does). */
export const pickOption = (o, name) => o.page.locator(`.condition-picker .condition-option[aria-label="${name}"]`);

/** Move the pointer somewhere neutral so no hover preview is pending or open. */
export async function parkMouse(o) {
	await o.page.mouse.move(2, 450);
	await o.page.waitForTimeout(450);
	await o.eval((app, plugin) => plugin.hover.hide());
}

// Compendium

export const CMP = '.ev-compendium';
/** Entry rows (not suggestions) in a compendium list. */
export const cmpRows = (o, root = CMP) => o.page.locator(`${root} .ev-cmpx-row[data-id]`);
export const cmpNames = (o, root = CMP) => o.page.locator(`${root} .ev-cmpx-row[data-id] .ev-cmpx-row-name > span:first-child`).allTextContents();
export const cmpRow = (o, name, root = CMP) => cmpRows(o, root).filter({ has: o.page.locator('.ev-cmpx-row-name > span:first-child', { hasText: exact(name) }) });
/** Finished chips as [key, value] (a chip still waiting for its value isn't one). */
export const cmpChips = (o, root = CMP) => o.page.evaluate((root) => [...document.querySelectorAll(`${root} .ev-cmpx-chip:not(.is-pending)`)]
	.map(c => [c.querySelector('.ev-cmpx-chip-key')?.textContent ?? '', c.querySelector('.ev-cmpx-chip-value')?.textContent ?? '']), root);
/** A fresh Compendium tab (a tab left open keeps its tab, chips and search). */
export async function openCompendiumTab(o) {
	await o.eval(async (app) => {
		app.workspace.getLeavesOfType('nimble-bestiary').forEach(l => l.detach());
		await app.commands.executeCommandById('nimble-gm:open-bestiary');
	});
	await o.page.waitForSelector(`${CMP} .ev-cmpx-row[data-id]`, { timeout: 5000 });
}
export async function closeCompendiumTab(o) {
	await o.eval((app) => app.workspace.getLeavesOfType('nimble-bestiary').forEach(l => l.detach()));
}

// Campaign panel, menus, vault files

export const CP = '.ev-campaign-view';
export const cgroup = (o, folder) => o.page.locator(`${CP} .campaign-group[data-folder="${folder}"]`);
export const crow = (o, path) => o.page.locator(`${CP} .campaign-note[data-path="${path}"]`);
export const menuTitles = (o) => o.page.evaluate(() => [...document.querySelectorAll('.menu .menu-item-title')].map(e => e.textContent));
export const clickMenu = (o, title) => o.page.locator('.menu .menu-item', { hasText: exact(title) }).click();
/** The 5e tracker's condition picker: the row's +, then the condition. */
export const pickCondition5e = async (o, row, name) => {
	// The card has its condition button; a row in the queue has it in its menu (right-click, long-press).
	const btn = row.locator('.ev-card-condition');
	if (await btn.count()) await btn.click();
	else { await row.locator('.dnd5e-combatant-name').first().click({ button: 'right' }); await clickMenu(o, 'Add a condition…'); }
	await o.page.locator(`.condition-picker .condition-option[aria-label="${name}"]`).click();
};
/** Type into the 5e tracker's HP keypad (the HP language: 7, 7r, +7, t7, =7) and apply. */
export const hpPad5e = async (o, row, keys) => {
	await row.locator('.dnd5e-hp-text, .dnd5e-focus-hp-btn').first().click();
	await o.page.locator('.ev-hp-pad').waitFor();
	await o.page.keyboard.type(keys);
	await o.page.keyboard.press('Enter');
	await o.page.locator('.ev-hp-pad').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
};
/** Import…'s main button, then Done when it shows what it wrote; until the dialog has closed. */
export const importAndClose = async (o, M) => {
	await o.page.locator(`${M} button.ev-import-main`).click();
	await o.waitFor(async () => (await o.page.locator(M).count()) === 0 || (await o.page.locator(`${M} .ev-import-done`).count()) > 0, { what: 'the import written' });
	if (await o.page.locator(`${M} .ev-import-done`).count()) await o.page.locator(`${M} button.ev-import-main`).click();
	await o.page.locator(M).waitFor({ state: 'detached' });
};
export const exists = (o, path) => o.eval((app, _p, path) => !!app.vault.getAbstractFileByPath(path), path);
export const read = (o, path) => o.eval((app, _p, path) => app.vault.adapter.read(path), path);
/** Panel sections, in the order shown. */
export const panelSections = (o) => o.page.evaluate((cp) => [...document.querySelectorAll(`${cp} .campaign-section-name`)].map(e => e.textContent), CP);

/** A new campaign straight out of "New campaign" (starter folders on), shown in the panel. */
export async function freshCampaign(o, name) {
	await o.eval(async (app, plugin, name) => {
		document.querySelectorAll('.menu').forEach(n => n.remove());
		document.querySelectorAll('.modal-container .modal-close-button').forEach(n => n.click());
		app.vault.setConfig('trashOption', 'local'); // deletes go to .trash in the test vault
		const old = app.vault.getAbstractFileByPath(`Campaigns/${name}`);
		if (old) await app.vault.delete(old, true);
		await plugin.campaigns.createCampaign({ name, level: 1, heroes: 4, starter: true, firstChapter: 'Chapter 1' });
		await plugin.openCampaignView();
	}, name);
	// The first chapter shows as a chapter once its note's properties are indexed (a beat after the folder appears).
	await o.waitFor(async () => (await panelSections(o)).length >= 5 && (await cgroup(o, `Campaigns/${name}/Chapter 1`).locator('.campaign-chapter-head').count()) === 1, { what: 'the starter folders and first chapter in the panel' });
}

export async function endCampaign(o, name) {
	await o.eval(async (app, plugin, name) => {
		document.querySelectorAll('.menu').forEach(n => n.remove());
		document.querySelectorAll('.modal-container .modal-close-button').forEach(n => n.click());
		const f = app.vault.getAbstractFileByPath(`Campaigns/${name}`);
		if (f) await app.vault.delete(f, true);
		await plugin.campaigns.setActive(null);
	}, name);
	await o.page.waitForTimeout(500);
}

/** Open the New note picker from a folder's + button. */
export async function openPicker(o, folder) {
	await cgroup(o, folder).locator('.campaign-group-head button.campaign-add-scene').click();
	await o.page.locator('.ev-new-note').waitFor();
}
export async function createFromPicker(o, name, kind) {
	if (kind) await o.page.locator(`.ev-new-note .ev-starter[data-kind="${kind}"]`).click();
	await o.page.locator('.ev-new-note .ev-name-input').fill(name);
	await o.page.locator('.ev-new-note .ev-name-input').press('Enter');
}

// Character sheet

export const SHEET_NOTE = 'Characters/Thorga Ironbrow.md';
export const sheetFm = (o) => o.eval((app, _p, path) => app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(path))?.frontmatter ?? null, SHEET_NOTE);
export const setTheme = (o, theme) => o.eval((app, plugin, theme) => { document.body.classList.remove('theme-light', 'theme-dark'); document.body.classList.add(theme); }, theme);

/** Camp on a sheet, then pick Field rest, Safe rest or Level up. */
export async function camp(o, sheet, which) {
	await sheet.locator('.ns-camp').first().click();
	const d = o.page.locator('.modal.ns-camp-dialog');
	await d.waitFor({ timeout: 3000 });
	await o.page.waitForTimeout(200);
	await d.screenshot({ path: join(ARTIFACTS, `camp-${which.toLowerCase().replace(/\s+/g, '-')}.png`) });
	await d.locator('.ns-camp-card', { hasText: which }).click();
	await d.waitFor({ state: 'detached', timeout: 3000 });
}

/** Roll from the roll dialog a sheet roll opens. */
export async function rollThrough(o) {
	const d = o.page.locator('.modal.ev-roll-dialog');
	await d.waitFor({ timeout: 3000 });
	await d.locator('.rd-roll').click();
	await d.waitFor({ state: 'detached', timeout: 3000 });
}

/** Keep the fixture note as it was, whatever a test did to it. */
export async function withSheetNote(o, fn) {
	const original = await o.eval((app, _p, path) => app.vault.cachedRead(app.vault.getAbstractFileByPath(path)), SHEET_NOTE);
	try {
		await fn();
	} finally {
		await o.eval(async (app, _p, [path, text]) => { await app.vault.modify(app.vault.getAbstractFileByPath(path), text); }, [SHEET_NOTE, original]);
		await setTheme(o, 'theme-light');
		await o.page.waitForTimeout(300);
	}
}

/** A note's frontmatter now. */
export const sheetFmOf = (o, path) => o.eval((app, _p, path) => app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(path))?.frontmatter ?? null, path);

/** waitFm for any note. */
export async function waitFmAt(o, path, check, what) {
	let fm = null;
	await o.waitFor(async () => { fm = await o.eval((app, _p, path) => app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(path))?.frontmatter ?? null, path); return fm && check(fm); }, { what });
	return fm;
}

/** Wait for the note's frontmatter to satisfy `check` (writes land through processFrontMatter, then the cache). */
export async function waitFm(o, check, what) {
	await o.waitFor(async () => { const fm = await sheetFm(o); return fm && check(fm) ? fm : null; }, { what });
	return sheetFm(o);
}

// Pills

/** Measure every pill under `root` and add what's off to `bad`, tagged with where it was. */
export async function measurePills(o, bad, where, root) {
	for (const b of await o.page.evaluate(pillOffenders, { root, tolerance: 1, selectors: PILL_SELECTORS })) bad.push({ where, ...b });
	// Which pills were there to measure, so a surface that drew none (a selector gone stale) shows up.
	const seen = await o.page.evaluate(({ root, selectors }) => {
		const out = {};
		for (const scope of document.querySelectorAll(root)) {
			for (const sel of selectors) {
				const n = [...scope.querySelectorAll(sel)].filter(e => e.getBoundingClientRect().width).length;
				if (n) out[sel] = (out[sel] ?? 0) + n;
			}
		}
		return out;
	}, { root, selectors: PILL_SELECTORS });
	if (process.env.PILLS_VERBOSE) {
		// PILLS_VERBOSE=1: what each surface had, and a picture of it in e2e/artifacts/ to look over.
		console.log(`    ${where}: ${Object.entries(seen).map(([k, v]) => `${k}×${v}`).join(' ')}`);
		await o.page.locator(root).filter({ visible: true }).first().screenshot({ path: join(ARTIFACTS, `pills-${where.replace(/\W+/g, '-')}.png`) }).catch(() => {});
	}
	if (!Object.keys(seen).length) bad.push({ where, el: root, part: 'no pills measured', offset: 0 });
}

/** Escape out of a builder or wizard; when it asks whether to drop what was filled in, Discard. */
export async function escapeBuilder(o) {
	await o.page.keyboard.press('Escape');
	const discard = o.page.locator('.modal-container button.mod-warning', { hasText: 'Discard' });
	if (await discard.waitFor({ timeout: 800 }).then(() => true, () => false)) await discard.click();
	await o.page.waitForTimeout(200);
}
