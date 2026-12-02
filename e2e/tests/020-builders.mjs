// The Nimble builders: monster (quick build, solo, minion), spell and item, Edit on a block, asking before discarding.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, resetEncounter } from '../lib/helpers.mjs';

test('monster builder: a quick build makes a note with a clean stat block', async (o) => {
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-monster'));
	const B = '.modal.nimble-entity-builder';
	await o.page.locator(`${B} .eb-panel.is-active input`).first().fill('Quick Bear');
	// One level up from the party's (1), then Create from the first step.
	await o.page.locator(`${B} button[aria-label="Higher level"]`).click();
	assert.equal(await o.page.locator(`${B} .eb-level-value`).textContent(), '2');
	assert.match(await o.page.locator(`${B} .eb-preview .nimble-statblock`).textContent(), /Quick Bear/);
	await o.page.locator(`${B} .eb-create`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	const text = await o.eval((app) => app.vault.adapter.read('Bestiary/Quick Bear.md'));
	assert.match(text, /^---\nnimble: monster\nlevel: "2"\nrole: regular\n---/);
	assert.match(text, /```nimble\nname: Quick Bear\nlevel: 2\nsize: Medium\nhp: 31\nattacks:\n- \*\*Strike\.\*\* 1d8\+6\.\n```/);
	// The new note opens in the editor (Live Preview), its block rendered there.
	const leaf = '.workspace-leaf.mod-active';
	await o.page.locator(`${leaf} .nimble-statblock >> visible=true`).first().waitFor();
	assert.equal(await o.page.locator(`${leaf} .nimble-issues`).count(), 0);
	assert.ok(await o.eval((app, plugin) => !!plugin.runtime('nimble').index.get('Quick Bear')));
});

test('monster builder: a solo from a template, re-levelled, with stats typed first', async (o) => {
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-monster'));
	const B = '.modal.nimble-entity-builder';
	await o.page.locator(`${B} .eb-panel.is-active input`).first().fill('Goblin Warlord');
	await o.page.locator(`${B} input[data-field="Copy a monster"]`).fill('goblin boss');
	await o.page.locator(`${B} .eb-search-row.is-selected`, { hasText: 'Goblin Boss' }).waitFor();
	await o.page.keyboard.press('Enter');
	await o.page.locator(`${B} .eb-template`).waitFor();
	assert.equal(await o.page.locator(`${B} .eb-panel.is-active input`).first().inputValue(), 'Goblin Warlord');
	await o.page.locator(`${B} .eb-seg-btn`, { hasText: 'Solo' }).click();
	// Stats first: type HP per hero, and the level check says what it plays like.
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Toughness' }).click();
	await o.page.locator(`${B} .eb-panel.is-active input[data-field="HP"]`).fill('44');
	await o.page.waitForTimeout(150);
	assert.match(await o.page.locator(`${B} .eb-check-value`).textContent(), /level 4/);
	await o.page.locator(`${B} .eb-check-fix`).click();
	// The template's attacks move up with it, and the check settles on a level that agrees.
	await o.page.locator(`${B} .eb-verdict`, { hasText: /^Right for level \d+$/ }).waitFor();
	assert.equal(await o.page.locator(`${B} .eb-check-fix`).count(), 0);
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Review' }).click();
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-monster-builder.png') });
	await o.page.locator(`${B} .eb-next`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	const text = await o.eval((app) => app.vault.adapter.read('Bestiary/Goblin Warlord.md'));
	assert.match(text, /role: solo\n/);
	assert.match(text, /saves: STR\+ DEX\+\+ WIL-/); // the Goblin Boss's old-style saves, carried over
	assert.match(text, /hp: 44\/hero/);
	assert.match(text, /actionText: After each hero's turn, choose one:/);
	assert.match(text, /lastStand: Regains \d+ HP per hero and fights on\./);
	await o.page.locator('.workspace-leaf.mod-active .nimble-statblock >> visible=true').first().waitFor();
	assert.equal(await o.page.locator('.workspace-leaf.mod-active .nimble-issues').count(), 0);
});

test('spell and item builders: homebrew lands in a note, renders as a card and joins the compendium', async (o) => {
	const B = '.modal.nimble-entity-builder';
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-spell'));
	await o.page.locator(`${B} .eb-panel.is-active input`).first().fill('Ember Lash');
	await o.page.locator(`${B} button[aria-label="Higher tier"]`).click();
	assert.equal(await o.page.locator(`${B} .eb-tier-value`).textContent(), 'Tier 2');
	await o.page.locator(`${B} .eb-create`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	const spell = await o.eval((app) => app.vault.adapter.read('Homebrew/Ember Lash.md'));
	assert.match(spell, /```nimble-spell\nname: Ember Lash\nschool: Fire\ntier: 2\nactions: 2 Actions\nrange: Range 8\ndamage: \S+\nupcast: \+\d+ damage\.\n```/);
	// The tab holds both the reading view and the editor, so only one card is on screen.
	await o.page.locator('.workspace-leaf.mod-active .nimble-homebrew .nimble-cmp-card:visible').first().waitFor();
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').compendium.spell('Ember Lash')?.tier === 2), { what: 'the spell in the compendium' });

	// An item from the switch at the top of the same dialog.
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-spell'));
	await o.page.locator(`${B} .eb-kind`, { hasText: 'Item' }).click();
	await o.page.locator(`${B} .eb-panel.is-active input`).first().fill('Lantern of Echoes');
	await o.page.locator(`${B} .eb-seg-btn`, { hasText: /^Rare$/ }).click();
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Details' }).click();
	await o.page.locator(`${B} .eb-panel.is-active textarea`).fill('Replays the last minute of sound.');
	await o.page.locator(`${B} .eb-create`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	const item = await o.eval((app) => app.vault.adapter.read('Homebrew/Lantern of Echoes.md'));
	assert.match(item, /category: magic\nrarity: rare\ncost: 500 gp\ntext: Replays the last minute of sound\./);
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').compendium.item('Lantern of Echoes')?.rarity === 'rare'), { what: 'the item in the compendium' });
});

test('builder ways in: Edit on a block writes it back, /new-spell builds in place, the compendium has New', async (o) => {
	const B = '.modal.nimble-entity-builder';
	// Edit a hand-written stat block: change its HP, Save writes the block back.
	const goblin = await o.eval((app) => app.vault.adapter.read('Bestiary/Goblin.md'));
	await o.openFile('Bestiary/Goblin.md');
	const block = o.page.locator(`${R} .block-language-nimble`).first();
	await block.hover();
	await block.locator('.nimble-block-edit').click();
	await o.page.locator(B).waitFor();
	assert.equal(await o.page.locator(`${B} .eb-panel.is-active input`).first().inputValue(), 'Goblin');
	assert.equal(await o.page.locator(`${B} input[data-field="Copy a monster"]`).count(), 0); // editing, not copying
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Toughness' }).click();
	await o.page.locator(`${B} .eb-panel.is-active input[data-field="HP"]`).fill('14');
	await o.page.locator(`${B} .eb-create`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	await o.waitFor(async () => /\nhp: 14\n/.test(await o.eval((app) => app.vault.adapter.read('Bestiary/Goblin.md'))), { what: 'the block written back' });
	assert.match(await o.eval((app) => app.vault.adapter.read('Bestiary/Goblin.md')), /^# Goblin\n\n```nimble\nname: Goblin\n/);
	// Later tests count on the fixture's Goblin (12 HP).
	await o.eval((app, _p, text) => app.vault.adapter.write('Bestiary/Goblin.md', text), goblin);
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').index.get('Goblin')?.monster.hp === 12), { what: 'the Goblin back to 12 HP' });

	// /new-spell in a note: the builder, then the block lands where the slash was.
	await o.eval(async (app) => { await app.vault.create('Spellbook.md', 'Spells:\n'); });
	await o.openFile('Spellbook.md', 'source');
	await o.eval((app) => { const e = app.workspace.activeEditor.editor; e.focus(); e.setCursor({ line: 1, ch: 0 }); });
	await o.page.keyboard.type('/new-spell', { delay: 20 });
	await o.page.keyboard.press('Enter');
	await o.page.locator(B).waitFor();
	await o.page.locator(`${B} .eb-panel.is-active input`).first().fill('Frost Nip');
	// Other: a full-width field for the school's name, focused; a core school hides it again.
	await o.page.locator(`${B} .eb-seg-btn`, { hasText: 'Other' }).click();
	const schoolName = o.page.locator(`${B} input[data-field="School name"]`);
	await schoolName.waitFor();
	// Focus moves on the next tick, after the field shows.
	await o.waitFor(async () => (await o.page.evaluate(() => document.activeElement?.getAttribute('data-field'))) === 'School name', { what: 'the school name field focused', timeout: 3000 });
	await schoolName.fill('Shadow');
	assert.match(await o.page.locator(`${B} .eb-preview .nimble-cmp-facts`).textContent(), /School\s*Shadow/);
	await o.page.locator(`${B} .eb-seg-btn`, { hasText: 'Ice' }).click();
	assert.equal(await schoolName.isVisible(), false);
	await o.page.locator(`${B} .eb-create`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	await o.waitFor(async () => /```nimble-spell\nname: Frost Nip\nschool: Ice\n/.test(await o.eval((app) => app.workspace.activeEditor.editor.getValue())), { what: 'the spell block in the note' });

	// The compendium's New button opens the builder for the tab you're on.
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:open-bestiary'));
	await o.page.locator('.nimble-cmpx-new').first().waitFor();
	await o.page.locator('.nimble-cmpx-new').first().click();
	await o.page.locator(B).waitFor();
	assert.equal(await o.page.locator(`${B} .eb-kind.is-active`).textContent(), 'Monster');
	await o.page.keyboard.press('Escape');
	await o.page.locator(B).waitFor({ state: 'detached' });
});

test('builder Edit on spell and item blocks: one change is written back, the rest stays as written', async (o) => {
	const B = '.modal.nimble-entity-builder';
	// Fields the builder has no control for (Reaction, Touch, class, a wand, "varies", slots) and no damage or price.
	const spell = ['name: Ward', 'school: Wind', 'tier: 1', 'actions: Reaction', 'range: Touch', 'class: Mage', 'source: My book', 'text: +2 armor until your next turn.'];
	const item = ['name: Wand of Sparks', 'category: wand', 'subcategory: arcane', 'rarity: varies', 'range: 8', 'slots: 1', 'charges: 3', 'source: Mine', 'text: Shoots sparks.'];
	await o.eval(async (app, _p, [s, i]) => {
		await app.vault.create('Edit Spell.md', `# Ward\n\n\`\`\`nimble-spell\n${s}\n\`\`\`\n`);
		await app.vault.create('Edit Item.md', `# Wand\n\n\`\`\`nimble-item\n${i}\n\`\`\`\n`);
	}, [spell.join('\n'), item.join('\n')]);
	const edit = async (path, lang) => {
		await o.openFile(path);
		const block = o.page.locator(`${R} .block-language-${lang}`).first();
		await block.waitFor();
		await block.hover();
		await block.locator('.nimble-block-edit').click();
		await o.page.locator(B).waitFor();
	};

	// The spell: concentration on the Casting step.
	await edit('Edit Spell.md', 'nimble-spell');
	assert.equal(await o.page.locator(`${B} .eb-panel.is-active input`).first().inputValue(), 'Ward');
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Casting' }).click();
	await o.page.locator(`${B} .eb-panel.is-active input[data-field="Concentration"]`).fill('up to 1 minute');
	await o.page.locator(`${B} .eb-create`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	const wantSpell = [...spell.slice(0, 5), 'concentration: up to 1 minute', ...spell.slice(5)].join('\n');
	await o.waitFor(async () => (await o.eval((app) => app.vault.adapter.read('Edit Spell.md'))).includes(`\`\`\`nimble-spell\n${wantSpell}\n\`\`\``), { what: 'the spell written back with only concentration added' });
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').compendium.spell('Ward')?.actions === 'Reaction'), { what: 'the edited spell in the compendium' });

	// The item: a price on the Details step.
	await edit('Edit Item.md', 'nimble-item');
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Details' }).click();
	await o.page.locator(`${B} .eb-panel.is-active input[data-field="Price"]`).fill('40 gp');
	await o.page.locator(`${B} .eb-create`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	const wantItem = [...item.slice(0, 7), 'cost: 40 gp', ...item.slice(7)].join('\n');
	await o.waitFor(async () => (await o.eval((app) => app.vault.adapter.read('Edit Item.md'))).includes(`\`\`\`nimble-item\n${wantItem}\n\`\`\``), { what: 'the item written back with only its price added' });
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').compendium.item('Wand of Sparks')?.category === 'wand'), { what: 'the edited item in the compendium' });
});

test('builder Edit asks before Save drops lines the block can\'t read', async (o) => {
	const B = '.modal.nimble-entity-builder';
	await o.eval(async (app) => { await app.vault.create('Edit Unread.md', '# Gust\n\n```nimble-spell\nname: Gust\nschool: Wind\ntier: 1\nflavour: very windy\ntext: Pushes.\n```\n'); });
	await o.openFile('Edit Unread.md');
	const block = o.page.locator(`${R} .block-language-nimble-spell`).first();
	await block.waitFor();
	await block.hover();
	await block.locator('.nimble-block-edit').click();
	await o.page.locator(B).waitFor();
	const ask = o.page.locator('.modal', { hasText: 'Save without the lines it can\'t read?' });
	// Keep editing: nothing written, the builder stays open.
	await o.page.locator(`${B} .eb-create`).click();
	await ask.waitFor();
	assert.match(await ask.textContent(), /One line in this block isn't shown as written/);
	await ask.getByRole('button', { name: 'Keep editing' }).click();
	await ask.waitFor({ state: 'detached' });
	assert.equal(await o.page.locator(B).count(), 1);
	assert.match(await o.eval((app) => app.vault.adapter.read('Edit Unread.md')), /flavour: very windy/);
	// Save anyway: written without it.
	await o.page.locator(`${B} .eb-create`).click();
	await ask.getByRole('button', { name: 'Save anyway' }).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	await o.waitFor(async () => !/flavour/.test(await o.eval((app) => app.vault.adapter.read('Edit Unread.md'))), { what: 'the block saved without the unread line' });
	assert.match(await o.eval((app) => app.vault.adapter.read('Edit Unread.md')), /```nimble-spell\nname: Gust\nschool: Wind\ntier: 1\ntext: Pushes\.\n```/);
});

test('monster builder: a minion, with the party level\'s die, joins the tracker as a group', async (o) => {
	const B = '.modal.nimble-entity-builder';
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-monster'));
	await o.page.locator(`${B} .eb-panel.is-active input`).first().fill('Pack Rat');
	await o.page.locator(`${B} .eb-seg-btn`, { hasText: /^Minion$/ }).click();
	await o.page.locator(`${B} .eb-create`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	const text = await o.eval((app) => app.vault.adapter.read('Bestiary/Pack Rat.md'));
	assert.match(text, /```nimble\nname: Pack Rat\nrole: minion\nsize: Medium\nminion die: d\d+\nattacks:\n- \*\*\w+\.\*\* 1d\d+ \(follows minion rules\)\.\n```/);
	await o.waitFor(() => o.eval((app, plugin) => plugin.runtime('nimble').index.get('Pack Rat')?.monster.role === 'minion'), { what: 'the minion in the index' });
	await resetEncounter(o);
	await o.eval((app, plugin) => plugin.runtime('nimble').addToEncounter(plugin.runtime('nimble').index.get('Pack Rat').monster, 'Bestiary/Pack Rat.md', 4));
	const group = await o.eval((app, plugin) => plugin.runtime('nimble').encounters.active?.creatures.map(c => ({ count: c.count, alive: c.alive })));
	assert.deepEqual(group, [{ count: 4, alive: 4 }]);
});

test('builder feedback round: type-to-filter, sliding segments, a die per attack, review fixes, folder pill', async (o) => {
	const B = '.modal.nimble-entity-builder';
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-monster'));
	await o.page.locator(`${B} .eb-panel.is-active input`).first().fill('Grave Hound');
	// Type: "und" narrows to the compendium's Undead; ↓ Enter picks it.
	const type = o.page.locator(`${B} input[data-field="Type"]`);
	await type.click();
	await type.pressSequentially('und', { delay: 20 });
	await o.page.locator(`${B} .eb-search-list.is-open .eb-search-row`, { hasText: 'Undead' }).first().waitFor();
	const rows = await o.page.locator(`${B} .eb-search-list.is-open .eb-search-name`).allTextContents();
	await o.page.keyboard.press('ArrowDown');
	await o.page.keyboard.press('ArrowUp');
	await o.page.keyboard.press('Enter');
	assert.equal(await type.inputValue(), rows[0]);
	assert.match(rows[0], /undead/i);
	// The thumb slides under the picked size.
	const thumb = async () => o.page.evaluate(() => { const t = document.querySelector('.modal.nimble-entity-builder .eb-panel.is-active .is-wrap .eb-seg-thumb'); return t && getComputedStyle(t).transform; });
	const before = await thumb();
	await o.page.locator(`${B} .eb-panel.is-active .eb-seg-btn`, { hasText: 'Huge' }).click();
	await o.page.waitForTimeout(350);
	assert.notEqual(await thumb(), before);
	// Role slides too, even though picking it redraws the step: sampled mid-slide, the thumb is between the two.
	const mid = await o.page.evaluate(async () => {
		const seg = () => document.querySelector('.modal.nimble-entity-builder .eb-panel.is-active .eb-seg');
		const x = () => new DOMMatrix(getComputedStyle(seg().querySelector('.eb-seg-thumb')).transform).m41;
		const start = x();
		[...seg().querySelectorAll('.eb-seg-btn')].find(b => b.textContent.includes('Minion')).click();
		await new Promise(r => setTimeout(r, 70));
		const during = x();
		await new Promise(r => setTimeout(r, 400));
		return { start, during, end: x() };
	});
	assert.ok(mid.during > mid.start && mid.during < mid.end, `role thumb slides: ${JSON.stringify(mid)}`);
	await o.page.locator(`${B} .eb-panel.is-active .eb-seg-btn`, { hasText: 'Regular' }).click();
	// No tooltip on the step chips' row, and fields aren't labelled with tooltips.
	assert.equal(await o.page.locator(`${B} .eb-dots[aria-label]`).count(), 0);
	assert.equal(await o.page.locator(`${B} input[aria-label]`).count(), 0);

	// Attacks: each has its own die; removing one asks first.
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Attacks' }).click();
	await o.page.locator(`${B} .eb-panel.is-active .eb-add-row .eb-text-btn`, { hasText: 'Add an attack' }).click();
	const second = o.page.locator(`${B} .eb-panel.is-active .eb-attack`).nth(1);
	await second.locator('.eb-df-die').click();
	await o.page.locator('.menu .menu-item', { hasText: 'd12' }).click();
	assert.match(await second.locator('input.eb-attack-body').inputValue(), /\dd12/);
	assert.match(await o.page.locator(`${B} .eb-panel.is-active .eb-attack`).nth(0).locator('input.eb-attack-body').inputValue(), /\dd8/);
	assert.equal(await second.locator('button[aria-label^="Add 1d12"]').count(), 1);
	await second.locator('.eb-remove').click();
	await o.page.locator('.modal-container .mod-warning, .modal-container button', { hasText: 'Remove' }).last().click();
	await o.page.waitForTimeout(200);
	assert.equal(await o.page.locator(`${B} .eb-panel.is-active .eb-attack`).count(), 1);

	// Review: type tough HP, and the review offers to move the level.
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Toughness' }).click();
	await o.page.locator(`${B} .eb-panel.is-active input[data-field="HP"]`).fill('90');
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Review' }).click();
	// The footer doesn't shift from step to step.
	assert.equal(await o.page.locator(`${B} .eb-next`).evaluate(b => b.getBoundingClientRect().width), 176);
	// A fix that names a field jumps to it, focused, with a glow.
	await o.page.locator(`${B} .eb-panel.is-active .eb-note-fix`, { hasText: 'Add tactics' }).click();
	await o.page.locator(`${B} .eb-panel.is-active .eb-field.eb-nudge`).waitFor();
	assert.equal(await o.page.evaluate(() => document.activeElement?.getAttribute('data-field')), 'Easier');
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Review' }).click();
	const fix = o.page.locator(`${B} .eb-panel.is-active .eb-note.tone-warn .eb-note-fix`, { hasText: /^Make it level/ });
	await fix.waitFor();
	await fix.click();
	await o.page.locator(`${B} .eb-panel.is-active .eb-note.tone-ok`).waitFor();
	assert.match(await o.page.locator(`${B} .eb-panel.is-active .eb-review-value`).nth(1).textContent(), /^90 HP · Armor: None$/);
	// Saved in: a pill that opens into a folder picker.
	await o.page.locator(`${B} .eb-folder-pill`).click();
	const folder = o.page.locator(`${B} input[data-field="Folder"]`);
	await folder.fill('Bestiary/Undead');
	await folder.press('Enter');
	assert.equal(await o.page.locator(`${B} .eb-folder-name`).textContent(), 'Undead');
	await o.page.screenshot({ path: join(ARTIFACTS, 'showcase-builder-review.png') });
	await o.page.locator(`${B} .eb-next`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	assert.match(await o.eval((app) => app.vault.adapter.read('Bestiary/Undead/Grave Hound.md')), /hp: 90\n/);
});

test('builder asks before discarding: Cancel, Escape and the x, only once something is filled in', async (o) => {
	const B = '.modal.nimble-entity-builder';
	const ask = '.modal:not(.nimble-entity-builder)';
	// Untouched: Cancel just closes.
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-spell'));
	await o.page.locator(`${B} .eb-back`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	assert.equal(await o.page.locator(ask).count(), 0);
	// Something typed: Cancel asks; Keep building stays.
	await o.eval((app) => app.commands.executeCommandById('nimble-gm:new-spell'));
	await o.page.locator(`${B} .eb-panel.is-active input`).first().fill('Half a spell');
	await o.page.locator(`${B} .eb-back`).click();
	await o.page.locator(`${ask} .modal-title`, { hasText: 'Discard this new spell?' }).waitFor();
	await o.page.locator(`${ask} button`, { hasText: 'Keep building' }).click();
	await o.page.locator(ask).waitFor({ state: 'detached' });
	assert.equal(await o.page.locator(`${B} .eb-panel.is-active input`).first().inputValue(), 'Half a spell');
	// Escape asks too; Discard closes it.
	await o.page.locator(`${B} .eb-dot`, { hasText: 'Casting' }).click();
	await o.page.keyboard.press('Escape');
	await o.page.locator(`${ask} button`, { hasText: 'Discard' }).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	assert.equal(await o.eval((app) => app.vault.getFiles().some(f => f.basename === 'Half a spell')), false);
	// Editing a block without changing it: the x just closes.
	await o.openFile('Bestiary/Goblin.md');
	const block = o.page.locator(`${R} .block-language-nimble`).first();
	await block.hover();
	await block.locator('.nimble-block-edit').click();
	await o.page.locator(`${B} .modal-close-button`).click();
	await o.page.locator(B).waitFor({ state: 'detached' });
	assert.equal(await o.page.locator(ask).count(), 0);
});
