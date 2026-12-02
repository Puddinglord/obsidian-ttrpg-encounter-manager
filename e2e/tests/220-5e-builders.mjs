// 5e builders: monsters, spells, items.

import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';
import { ARTIFACTS, R, read } from '../lib/helpers.mjs';

test('5e builders: /new-monster writes a ```5e block with 2024 numbers, Edit reopens it, /new-spell makes a homebrew spell that 5e:spell: and /spell find, New item… is 5e\'s', async (o) => {
	const C = 'Campaigns/Forge Coast';
	const note = `${C}/Forge.md`;
	const B = '.modal.nimble-entity-builder';
	// Create from any step; on the last one it's the Next button.
	const create = async () => {
		const c = o.page.locator(`${B} .eb-create`);
		if (await c.isVisible()) await c.click(); else await o.page.locator(`${B} .eb-next`).click();
	};
	try {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const old = app.vault.getAbstractFileByPath(C); if (old) await app.vault.delete(old, true);
			await plugin.campaigns.createCampaign({ name: 'Forge Coast', level: 3, heroes: 4, starter: false, system: '5e', edition: '2024' });
			await app.vault.create(`${C}/Forge.md`, '# Forge\n\n');
		}, C);
		await o.waitFor(async () => (await o.eval((app, plugin, p) => plugin.system(p).id, note)) === 'dnd5e', { what: '5e campaign' });
		await o.openFile(note, 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; ed.setCursor({ line: 2, ch: 0 }); ed.focus(); });

		// /new-monster: 5e's builder, with 5e's kinds.
		await o.page.keyboard.type('/new-monster', { delay: 20 });
		await o.page.keyboard.press('Enter');
		await o.page.locator(B).waitFor();
		assert.deepEqual(await o.page.locator(`${B} .eb-kind`).allInnerTexts(), ['Monster', 'Spell', 'Item']);
		assert.deepEqual(await o.page.locator(`${B} .eb-dot`).allInnerTexts(), ['Basics', 'Armor', 'Abilities', 'Skills', 'Defenses', 'Actions', 'Spells', 'Reactions', 'Legendary']);
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="Name"]`).fill('Ember Hound');
		await o.page.locator(`${B} .eb-panel.is-active select[data-field="Challenge"]`).selectOption('5');
		assert.match(await o.page.locator(`${B} .eb-panel.is-active [data-key="cr"] .eb-aside`).innerText(), /PB \+3 · 1,800 XP/);
		// Armor: studded leather and a shield make the AC, and 2024 lists them in its gear.
		await o.page.locator(`${B} .eb-next`).click();
		await o.page.locator(`${B} .eb-panel.is-active select[data-field="Armor"]`).selectOption('Studded Leather Armor');
		await o.page.locator(`${B} .eb-panel.is-active [data-key="shield"] .eb-seg-btn`, { hasText: 'Yes' }).click();
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Abilities' }).click();
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="CON"]`).fill('16');
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="DEX"]`).fill('14');
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Armor' }).click();
		await o.waitFor(async () => /4d8 \+ 12/.test(await o.page.locator(`${B} .eb-panel.is-active [data-key="hp"] .eb-aside`).innerText()), { what: 'HP formula hint' });
		assert.equal(await o.page.locator(`${B} .eb-panel.is-active input[data-field="AC"]`).getAttribute('placeholder'), '16');
		// An action that's a saving throw: its DC comes from Con (8 + PB 3 + 3).
		await o.page.locator(`${B} .eb-dot`, { hasText: /^Actions$/ }).click();
		await o.page.locator(`${B} .eb-panel.is-active [data-key="actions"] .eb-list-add`).click();
		const breath = o.page.locator(`${B} .eb-panel.is-active [data-key="actions"] .eb-list-item`).nth(1);
		await breath.locator('input[data-field="Name"]').fill('Cinder Breath');
		await breath.locator('[data-key="kind"] .eb-seg-btn', { hasText: 'Save' }).click();
		await breath.locator('select[data-field="Uses"]').selectOption('Recharge 5–6');
		await breath.locator('input[data-field="Who and where"]').fill('each creature in a 15-foot Cone');
		await breath.locator('input[data-field="Dice"]').fill('4');
		await breath.locator('select[data-field="Die"]').selectOption('6');
		await breath.locator('select[data-field="Damage"]').selectOption('Fire');
		await o.waitFor(async () => /Cinder Breath \(Recharge 5–6\)[\s\S]*Dexterity Saving Throw: DC 14, each creature in a 15-foot Cone\. Failure: 14 \(4d6\) Fire damage\. Success: Half damage\./.test(await o.page.locator(`${B} .eb-preview`).innerText()), { what: 'the breath in the preview' });
		assert.match(await o.page.locator(`${B} .eb-preview`).innerText(), /Ember Hound[\s\S]*AC\s*16[\s\S]*30 \(4d8 \+ 12\)/);
		assert.match(await o.page.locator(`${B} .eb-check .eb-check-head`).innerText(), /CR 5/);
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-builder-monster.png') });
		await create();
		await o.page.locator(B).waitFor({ state: 'detached' });
		const text = await o.eval((app) => app.workspace.activeEditor.editor.getValue());
		assert.match(text, /```5e\nname: Ember Hound\nedition: 2024\nsize: Medium\ntype: humanoid\n[\s\S]*ac: 16\n[\s\S]*hp: 30 \(4d8 \+ 12\)[\s\S]*gear: Shield, Studded Leather Armor\n[\s\S]*cr: 5\n[\s\S]*- Strike: Melee Attack Roll: \+3, reach 5 ft\. Hit: 3 \(1d6\) Slashing damage\.\n- Cinder Breath \(Recharge 5–6\): Dexterity Saving Throw: DC 14/);

		// Edit on the block: the builder opens on it; Save writes it back.
		await o.openFile(note, 'preview');
		const block = o.page.locator(`${R} .block-language-5e`).first();
		await block.waitFor();
		await block.hover();
		await block.locator('.nimble-block-edit').click();
		await o.page.locator(B).waitFor();
		assert.equal(await o.page.locator(`${B} .eb-panel.is-active input[data-field="Name"]`).inputValue(), 'Ember Hound');
		// The block opens as fields again: the armor, and the breath as a saving throw.
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Armor' }).click();
		assert.equal(await o.page.locator(`${B} .eb-panel.is-active select[data-field="Armor"]`).inputValue(), 'Studded Leather Armor');
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="AC"]`).fill('15');
		await create();
		await o.page.locator(B).waitFor({ state: 'detached' });
		await o.waitFor(async () => /\nac: 15\n/.test(await o.eval((app, _p, p) => app.vault.adapter.read(p), note)), { what: 'AC written back' });

		// /new-spell: a homebrew spell block; references and /spell find it before the SRD.
		await o.openFile(note, 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; const n = ed.lineCount(); ed.setCursor({ line: n - 1, ch: ed.getLine(n - 1).length }); ed.replaceSelection('\n'); ed.focus(); });
		await o.page.keyboard.type('/new-spell', { delay: 20 });
		await o.page.keyboard.press('Enter');
		await o.page.locator(B).waitFor();
		assert.equal(await o.page.locator(`${B} .eb-kind.is-active`).innerText(), 'Spell');
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="Name"]`).fill('Ember Lash');
		await o.page.locator(`${B} .eb-panel.is-active .eb-pick[data-value="Wizard"]`).click();
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Effect' }).click();
		// A ranged spell attack for 2d6 Fire, a die more per slot level: the SRD's sentences are written for it.
		await o.page.locator(`${B} .eb-panel.is-active select[data-field="Attack or save"]`).selectOption('ranged');
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="Dice"]`).fill('2');
		await o.page.locator(`${B} .eb-panel.is-active select[data-field="Die"]`).selectOption('6');
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="Dice per slot level"]`).fill('1');
		await o.page.locator(`${B} .eb-panel.is-active textarea[data-field="Text"]`).fill('A whip of fire lashes out.');
		await o.waitFor(async () => /lashes out\. Make a ranged spell attack against the target\. On a hit, the target takes 2d6 Fire damage\.[\s\S]*The damage increases by 1d6 for each spell slot level above 1\./.test(await o.page.locator(`${B} .eb-preview`).innerText()), { what: 'the worded spell' });
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-builder-spell.png') });
		await create();
		await o.page.locator(B).waitFor({ state: 'detached' });
		await o.waitFor(async () => /```5e-spell\nname: Ember Lash\nlevel: 1\nschool: Evocation\n[\s\S]*classes: Wizard\n\nA whip of fire lashes out\. Make a ranged spell attack against the target\. On a hit, the target takes 2d6 Fire damage\.\n\nUsing a Higher-Level Spell Slot: The damage increases by 1d6 for each spell slot level above 1\.\n```/.test(await o.eval((app) => app.workspace.activeEditor.editor.getValue())), { what: 'the spell block' });
		await o.eval(async (app, _p, C) => { await app.vault.create(`${C}/Lash.md`, 'She casts `5e:spell:Ember Lash`.\n'); }, C);
		await o.openFile(`${C}/Lash.md`, 'preview');
		await o.waitFor(async () => (await o.page.locator(`${R} .dnd5e-ref.kind-spell`).count()) === 1, { what: 'the homebrew spell reference' });
		await o.page.locator(`${R} .dnd5e-ref.kind-spell .nimble-inline-name`).hover();
		await o.waitFor(async () => /A whip of fire/.test(await o.page.locator('.nimble-hover-preview .dnd5e-card').innerText().catch(() => '')), { what: 'homebrew card on hover' });
		await o.page.keyboard.press('Escape');

		// New item… in a 5e campaign is 5e's item builder: a weapon with its damage, properties and mastery.
		await o.eval((app) => { app.commands.executeCommandById('nimble-gm:new-item'); });
		await o.page.locator(B).waitFor();
		assert.equal(await o.page.locator(`${B} .eb-kind.is-active`).innerText(), 'Item');
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="Name"]`).fill('Ember Pike');
		await o.page.locator(`${B} .eb-panel.is-active [data-key="kind"] .eb-seg-btn`, { hasText: 'Weapon' }).click();
		await o.waitFor(async () => (await o.page.locator(`${B} .eb-dot`).allInnerTexts()).join() === 'Item,Weapon', { what: 'the weapon step' });
		await o.page.locator(`${B} .eb-panel.is-active input[data-field="Cost"]`).fill('20 gp');
		await o.page.locator(`${B} .eb-dot`, { hasText: 'Weapon' }).click();
		await o.page.locator(`${B} .eb-panel.is-active select[data-field="Die"]`).selectOption('10');
		await o.page.locator(`${B} .eb-panel.is-active select[data-field="Damage"]`).selectOption('Piercing');
		for (const p of ['Heavy', 'Reach', 'Two-Handed']) await o.page.locator(`${B} .eb-panel.is-active [data-key="properties"] .eb-pick[data-value="${p}"]`).click();
		await o.page.locator(`${B} .eb-panel.is-active select[data-field="Mastery"]`).selectOption('Cleave');
		await o.waitFor(async () => /Ember Pike[\s\S]*1d10 piercing[\s\S]*Cleave/i.test(await o.page.locator(`${B} .eb-preview`).innerText()), { what: 'the weapon card' });
		await o.page.screenshot({ path: join(ARTIFACTS, 'dnd5e-builder-item.png') });
		await create();
		await o.page.locator(B).waitFor({ state: 'detached' });
		await o.waitFor(async () => !!(await o.eval((app, _p, C) => !!app.vault.getAbstractFileByPath(`${C}/Homebrew/Ember Pike.md`), C)), { what: 'the weapon note' });
		assert.match(await read(o, `${C}/Homebrew/Ember Pike.md`), /```5e-item\nname: Ember Pike\ncategory: Martial Melee Weapon\ndamage: 1d10 piercing\nproperties: Heavy, Reach, Two-Handed\nmastery: Cleave\ncost: 20 gp\n```/);
	} finally {
		await o.eval(async (app, plugin, C) => {
			document.querySelectorAll('.menu, .modal-container').forEach(n => n.remove());
			const f = app.vault.getAbstractFileByPath(C); if (f) await app.vault.delete(f, true);
			await plugin.campaigns.setActive(null);
		}, C);
	}
});
