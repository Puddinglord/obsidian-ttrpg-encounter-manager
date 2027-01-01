// Shared rule editor UI for the monster builder/editor and the tracker's
// mid-fight rule modal. Lets the GM add rules from shipped or custom presets,
// edit When / Effects / Lasts, reorder, delete, and save any rule as a preset.

import { App, Modal, Notice, setIcon } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { evIcon } from '../../core/icons';
import { applyLook } from '../../core/look';
import { pill } from '../../core/pill';
import { describeRule, RULE_LASTS_LABELS, RULE_WHEN_LABELS } from '../../core/tracker/rules';
import { CreatureRule, RULE_LASTS, RULE_WHEN, RuleEffect, RuleLasts, RuleWhen, uid } from '../../core/types';
import { NIMBLE_RULE_EFFECTS } from './rule-effects';
import { NIMBLE_RULE_PRESETS } from './rule-presets';
import { nimble } from './runtime';
import { NIMBLE_CONDITIONS } from './types';

function cloneRule(r: CreatureRule, freshId = false): CreatureRule {
	const copy = JSON.parse(JSON.stringify(r)) as CreatureRule;
	delete copy.state;
	if (freshId) copy.id = uid();
	return copy;
}

function emptyRule(): CreatureRule {
	return {
		id: uid(),
		name: 'New rule',
		when: 'bloodied',
		effects: [{ kind: 'reminder', text: '' }],
	};
}

function defaultEffect(kind: string): RuleEffect {
	if (kind === 'armor') return { kind, text: 'medium' };
	if (kind === 'hp' || kind === 'regen') return { kind, amount: 5 };
	if (kind === 'temp-hp') return { kind, amount: 10 };
	if (kind === 'damage-mod') return { kind, text: 'zero' };
	if (kind === 'crit-mod') return { kind, text: 'ignore' };
	if (kind === 'reflect') return { kind, amount: 5 };
	if (kind === 'adapt-resist') return { kind };
	if (kind === 'condition' || kind === 'remove-condition') return { kind, text: 'Slowed', target: 'self' };
	if (kind === 'summon') return { kind, text: 'Goblin', amount: 1 };
	if (kind === 'act-first') return { kind };
	return { kind, text: '' };
}

/** Save a copy of `rule` into `plugin.settings.customRulePresets`. */
async function saveAsPreset(plugin: EmberVaultPlugin, rule: CreatureRule): Promise<void> {
	const copy = cloneRule(rule, true);
	const list = plugin.settings.customRulePresets;
	const idx = list.findIndex(p => p.name.toLowerCase() === copy.name.toLowerCase());
	if (idx >= 0) list[idx] = copy;
	else list.push(copy);
	await plugin.saveSettings();
	new Notice(`Saved preset “${copy.name}”.`);
}

/** Render a single rule editor card (name, description, When, Effects, Lasts, actions). */
export function renderRuleForm(
	container: HTMLElement,
	plugin: EmberVaultPlugin,
	rule: CreatureRule,
	onChange: () => void,
	opts: { onRemove?: () => void; onMove?: (dir: -1 | 1) => void; showPresetSave?: boolean } = {},
): void {
	const card = container.createDiv({ cls: 'nimble-rule-card' });

	const head = card.createDiv({ cls: 'nimble-rule-head' });
	const nameInput = head.createEl('input', { type: 'text', cls: 'nimble-rule-name', value: rule.name, attr: { placeholder: 'Rule name', 'aria-label': 'Rule name' } });
	nameInput.oninput = () => { rule.name = nameInput.value; summary.setText(describeRule(rule, NIMBLE_RULE_EFFECTS)); onChange(); };

	const tools = head.createDiv({ cls: 'nimble-rule-tools' });
	if (opts.onMove) {
		const up = tools.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': 'Move rule up' } });
		setIcon(up, 'arrow-up');
		up.onclick = () => opts.onMove!(-1);
		const dn = tools.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': 'Move rule down' } });
		setIcon(dn, 'arrow-down');
		dn.onclick = () => opts.onMove!(1);
	}
	if (opts.showPresetSave !== false) {
		const saveBtn = pill(tools, { tag: 'button', text: 'Save preset', cls: 'nimble-rule-save-preset' });
		saveBtn.setAttr('type', 'button');
		saveBtn.onclick = () => { void saveAsPreset(plugin, rule); };
	}
	if (opts.onRemove) {
		const del = tools.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': 'Remove rule' } });
		setIcon(del, evIcon('x'));
		del.onclick = opts.onRemove;
	}

	const summary = card.createDiv({ cls: 'nimble-rule-summary', text: describeRule(rule, NIMBLE_RULE_EFFECTS) });
	const refreshSummary = () => { summary.setText(describeRule(rule, NIMBLE_RULE_EFFECTS)); onChange(); };

	const descInput = card.createEl('input', {
		type: 'text',
		cls: 'nimble-rule-desc',
		value: rule.description ?? '',
		attr: { placeholder: 'Short description (optional)', 'aria-label': 'Rule description' },
	});
	descInput.oninput = () => { rule.description = descInput.value || undefined; refreshSummary(); };

	// When + Lasts row
	const meta = card.createDiv({ cls: 'nimble-rule-meta' });
	const whenWrap = meta.createDiv({ cls: 'nimble-rule-field' });
	whenWrap.createEl('label', { text: 'When' });
	const whenSel = whenWrap.createEl('select', { attr: { 'aria-label': 'When' } });
	for (const k of RULE_WHEN) {
		const o = whenSel.createEl('option', { value: k, text: RULE_WHEN_LABELS[k] });
		if (rule.when === k) o.selected = true;
	}
	const matchBox = card.createDiv({ cls: 'nimble-rule-match' });
	const drawMatch = () => {
		matchBox.empty();
		if (rule.when !== 'hit' && rule.when !== 'crit') { matchBox.hide(); return; }
		matchBox.show();
		const m = rule.match ?? {};
		const setMatch = (patch: Partial<NonNullable<CreatureRule['match']>>) => {
			const next = { ...(rule.match ?? {}), ...patch };
			for (const k of Object.keys(next) as (keyof typeof next)[]) {
				if (next[k] === undefined || next[k] === '' || next[k] === false) delete next[k];
			}
			rule.match = Object.keys(next).length ? next : undefined;
			refreshSummary();
		};
		const hitN = matchBox.createEl('input', { type: 'number', cls: 'nimble-rule-num', value: m.hitNumber !== undefined ? String(m.hitNumber) : '', attr: { min: '1', placeholder: 'Hit #', 'aria-label': 'Hit number' } });
		hitN.oninput = () => setMatch({ hitNumber: hitN.value ? Math.max(1, Number(hitN.value)) : undefined });

		const perRdLbl = matchBox.createEl('label', { cls: 'nimble-rule-check' });
		const perRd = perRdLbl.createEl('input', { type: 'checkbox' });
		perRd.checked = !!m.perRound;
		perRdLbl.createSpan({ text: 'Per rd' });
		perRd.onchange = () => setMatch({ perRound: perRd.checked || undefined });

		const paritySel = matchBox.createEl('select', { attr: { 'aria-label': 'Parity' } });
		for (const [val, lbl] of [['', 'Any parity'], ['even', 'Even'], ['odd', 'Odd']] as const) {
			const o = paritySel.createEl('option', { value: val, text: lbl });
			if ((m.parity ?? '') === val) o.selected = true;
		}
		paritySel.onchange = () => setMatch({ parity: (paritySel.value || undefined) as 'even' | 'odd' | undefined });

		const parityOfSel = matchBox.createEl('select', { attr: { 'aria-label': 'Parity of' } });
		for (const [val, lbl] of [['hit', 'of hit #'], ['die', 'of Primary Die']] as const) {
			const o = parityOfSel.createEl('option', { value: val, text: lbl });
			if ((m.parityOf ?? 'hit') === val) o.selected = true;
		}
		parityOfSel.onchange = () => setMatch({ parityOf: parityOfSel.value === 'die' ? 'die' : undefined });

		const minDmg = matchBox.createEl('input', { type: 'number', cls: 'nimble-rule-num', value: m.minDamage !== undefined ? String(m.minDamage) : '', attr: { min: '0', placeholder: 'Min dmg', 'aria-label': 'Minimum damage' } });
		minDmg.oninput = () => setMatch({ minDamage: minDmg.value ? Math.max(0, Number(minDmg.value)) : undefined });

		const exactDmg = matchBox.createEl('input', { type: 'number', cls: 'nimble-rule-num', value: m.exactDamage !== undefined ? String(m.exactDamage) : '', attr: { min: '0', placeholder: 'Exact dmg', 'aria-label': 'Exact damage' } });
		exactDmg.oninput = () => setMatch({ exactDamage: exactDmg.value ? Math.max(0, Number(exactDmg.value)) : undefined });

		const dieInp = matchBox.createEl('input', { type: 'number', cls: 'nimble-rule-num', value: m.primaryDie !== undefined ? String(m.primaryDie) : '', attr: { min: '1', max: '20', placeholder: 'Die =', 'aria-label': 'Primary Die' } });
		dieInp.oninput = () => setMatch({ primaryDie: dieInp.value ? Math.max(1, Number(dieInp.value)) : undefined });

		const dmgType = matchBox.createEl('input', { type: 'text', cls: 'nimble-rule-short', value: m.damageType ?? '', attr: { placeholder: 'Damage type', 'aria-label': 'Damage type' } });
		dmgType.oninput = () => setMatch({ damageType: dmgType.value.trim() || undefined });

		const weap = matchBox.createEl('input', { type: 'text', cls: 'nimble-rule-short', value: m.weapon ?? '', attr: { placeholder: 'Weapon', 'aria-label': 'Weapon' } });
		weap.oninput = () => setMatch({ weapon: weap.value.trim() || undefined });

		const notLbl = matchBox.createEl('label', { cls: 'nimble-rule-check' });
		const notCb = notLbl.createEl('input', { type: 'checkbox' });
		notCb.checked = !!m.notMatch;
		notLbl.createSpan({ text: 'Except' });
		notCb.onchange = () => setMatch({ notMatch: notCb.checked || undefined });
	};
	drawMatch();
	whenSel.onchange = () => {
		rule.when = whenSel.value as RuleWhen;
		if (rule.when !== 'hit' && rule.when !== 'crit') delete rule.match;
		drawMatch();
		refreshSummary();
	};

	const lastsWrap = meta.createDiv({ cls: 'nimble-rule-field' });
	lastsWrap.createEl('label', { text: 'Lasts' });
	const lastsSel = lastsWrap.createEl('select', { attr: { 'aria-label': 'Lasts' } });
	const curLasts = rule.lasts?.kind ?? 'removed';
	for (const k of RULE_LASTS) {
		const o = lastsSel.createEl('option', { value: k, text: RULE_LASTS_LABELS[k] });
		if (curLasts === k) o.selected = true;
	}

	const lastsExtra = meta.createDiv({ cls: 'nimble-rule-lasts-extra' });
	const drawLastsExtra = () => {
		lastsExtra.empty();
		const l = rule.lasts;
		if (!l) return;
		if (l.kind === 'rounds' || l.kind === 'uses') {
			const inp = lastsExtra.createEl('input', {
				type: 'number',
				cls: 'nimble-rule-num',
				value: String(l.n ?? 1),
				attr: { min: '1', 'aria-label': l.kind === 'rounds' ? 'Rounds' : 'Uses' },
			});
			inp.oninput = () => { l.n = Math.max(1, Number(inp.value) || 1); refreshSummary(); };
		} else if (l.kind === 'save') {
			const ab = lastsExtra.createEl('input', {
				type: 'text',
				cls: 'nimble-rule-short',
				value: l.ability ?? 'STR',
				attr: { placeholder: 'STR', 'aria-label': 'Save ability' },
			});
			ab.oninput = () => { l.ability = ab.value.trim() || 'STR'; refreshSummary(); };
			const dc = lastsExtra.createEl('input', {
				type: 'number',
				cls: 'nimble-rule-num',
				value: String(l.dc ?? 12),
				attr: { min: '1', placeholder: 'DC', 'aria-label': 'Save DC' },
			});
			dc.oninput = () => { l.dc = Math.max(1, Number(dc.value) || 12); refreshSummary(); };
		}
	};
	drawLastsExtra();
	lastsSel.onchange = () => {
		const k = lastsSel.value as RuleLasts['kind'];
		if (k === 'removed') delete rule.lasts;
		else if (k === 'rounds' || k === 'uses') rule.lasts = { kind: k, n: rule.lasts?.n ?? 2 };
		else if (k === 'save') rule.lasts = { kind: k, ability: rule.lasts?.ability ?? 'STR', dc: rule.lasts?.dc ?? 12 };
		else rule.lasts = { kind: k };
		drawLastsExtra();
		refreshSummary();
	};

	// Effects list
	const effList = card.createDiv({ cls: 'nimble-rule-effects' });
	const drawEffects = () => {
		effList.empty();
		const condNames = [...NIMBLE_CONDITIONS.filter(c => !c.auto).map(c => c.name), ...plugin.settings.customConditions.map(c => c.name)];
		for (const [idx, eff] of rule.effects.entries()) {
			const row = effList.createDiv({ cls: 'nimble-rule-eff-row' });
			const kindSel = row.createEl('select', { cls: 'nimble-rule-eff-kind', attr: { 'aria-label': 'Effect' } });
			const known = NIMBLE_RULE_EFFECTS.some(d => d.kind === eff.kind);
			for (const def of NIMBLE_RULE_EFFECTS) {
				const o = kindSel.createEl('option', { value: def.kind, text: def.label });
				if (eff.kind === def.kind) o.selected = true;
			}
			if (!known) {
				const o = kindSel.createEl('option', { value: eff.kind, text: eff.kind });
				o.selected = true;
			}
			kindSel.onchange = () => {
				rule.effects[idx] = defaultEffect(kindSel.value);
				drawEffects();
				refreshSummary();
			};

			const def = NIMBLE_RULE_EFFECTS.find(d => d.kind === eff.kind);
			const fields = def?.fields ?? ['text'];
			if (fields.includes('armor')) {
				const sel = row.createEl('select', { attr: { 'aria-label': 'Armor' } });
				for (const [val, lbl] of [['none', 'No armor'], ['medium', 'Medium armor'], ['heavy', 'Heavy armor'], ['step-down', 'Strip 1 tier']] as const) {
					const o = sel.createEl('option', { value: val, text: lbl });
					if ((eff.text ?? 'none').toLowerCase() === val) o.selected = true;
				}
				sel.onchange = () => { eff.text = sel.value; refreshSummary(); };
			}
			if (fields.includes('damage-mod')) {
				const sel = row.createEl('select', { attr: { 'aria-label': 'Damage modifier' } });
				for (const [val, lbl] of [
					['zero', 'Ignore damage (0)'],
					['half', 'Half damage (½)'],
					['double', 'Double damage (×2)'],
					['resisted', 'Resisted (−10)'],
					['vulnerable', 'Vulnerable (+10)'],
					['phased', 'Phased (even 0, odd ×2)'],
					['layered', 'Layered Defense (0 → ½ → ×2)'],
				] as const) {
					const o = sel.createEl('option', { value: val, text: lbl });
					if ((eff.text ?? 'zero') === val) o.selected = true;
				}
				sel.onchange = () => { eff.text = sel.value; refreshSummary(); };
			}
			if (fields.includes('crit-mod')) {
				const sel = row.createEl('select', { attr: { 'aria-label': 'Crit modifier' } });
				for (const [val, lbl] of [
					['ignore', 'Ignore crits'],
					['only-on-die', 'Only crit on Primary Die ='],
					['force', 'Treat hit as crit'],
				] as const) {
					const o = sel.createEl('option', { value: val, text: lbl });
					if ((eff.text ?? 'ignore') === val) o.selected = true;
				}
				sel.onchange = () => { eff.text = sel.value; drawEffects(); refreshSummary(); };
			}
			if (fields.includes('condition')) {
				const inp = row.createEl('input', {
					type: 'text',
					cls: 'nimble-rule-short',
					value: eff.text ?? '',
					attr: { placeholder: 'Condition', 'aria-label': 'Condition name', list: 'nimble-rule-conds' },
				});
				inp.oninput = () => { eff.text = inp.value; refreshSummary(); };
				if (!effList.querySelector('#nimble-rule-conds')) {
					const dl = effList.createEl('datalist', { attr: { id: 'nimble-rule-conds' } });
					for (const cn of condNames) dl.createEl('option', { value: cn });
				}
			}
			if (fields.includes('target')) {
				const sel = row.createEl('select', { attr: { 'aria-label': 'Target' } });
				for (const [val, lbl] of [['self', 'Self'], ['hero', 'Hero']] as const) {
					const o = sel.createEl('option', { value: val, text: lbl });
					if ((eff.target ?? 'self') === val) o.selected = true;
				}
				sel.onchange = () => { eff.target = sel.value as 'self' | 'hero'; refreshSummary(); };
			}
			if (fields.includes('monster')) {
				const inp = row.createEl('input', {
					type: 'text',
					cls: 'nimble-rule-short',
					value: eff.text ?? '',
					attr: { placeholder: 'Monster name', 'aria-label': 'Monster name', list: 'nimble-rule-monsters' },
				});
				inp.oninput = () => { eff.text = inp.value; refreshSummary(); };
				if (!effList.querySelector('#nimble-rule-monsters')) {
					const dl = effList.createEl('datalist', { attr: { id: 'nimble-rule-monsters' } });
					const names = [...new Set(nimble().index.all().map(m => m.name))].sort((a, b) => a.localeCompare(b));
					for (const mn of names) dl.createEl('option', { value: mn });
				}
			}
			if (fields.includes('amount') && (eff.kind !== 'crit-mod' || eff.text === 'only-on-die')) {
				const ph = eff.kind === 'condition' ? 'Rounds' : eff.kind === 'crit-mod' ? 'Die (3)' : eff.kind === 'reflect' ? 'Dmg (0=hit)' : eff.kind === 'summon' ? 'Count' : 'Amount';
				const inp = row.createEl('input', {
					type: 'number',
					cls: 'nimble-rule-num',
					value: eff.amount !== undefined ? String(eff.amount) : '',
					attr: { placeholder: ph, 'aria-label': ph },
				});
				inp.oninput = () => { eff.amount = inp.value === '' ? undefined : Number(inp.value); refreshSummary(); };
			}
			if (fields.includes('per-hero')) {
				const lbl = row.createEl('label', { cls: 'nimble-rule-check' });
				const cb = lbl.createEl('input', { type: 'checkbox' });
				cb.checked = !!eff.perHero;
				lbl.createSpan({ text: 'Per hero' });
				cb.onchange = () => { eff.perHero = cb.checked || undefined; refreshSummary(); };
			}
			if (fields.includes('text')) {
				const inp = row.createEl('input', {
					type: 'text',
					cls: 'nimble-rule-text',
					value: eff.text ?? '',
					attr: { placeholder: 'Reminder text', 'aria-label': 'Reminder text' },
				});
				inp.oninput = () => { eff.text = inp.value; refreshSummary(); };
			}

			if (rule.effects.length > 1) {
				const rm = row.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': 'Remove effect' } });
				setIcon(rm, evIcon('x'));
				rm.onclick = () => { rule.effects.splice(idx, 1); drawEffects(); refreshSummary(); };
			}
		}
		const addEff = effList.createEl('button', { cls: 'nimble-rule-add-eff', text: '+ Effect', attr: { type: 'button' } });
		addEff.onclick = () => { rule.effects.push({ kind: 'reminder', text: '' }); drawEffects(); refreshSummary(); };
	};
	drawEffects();
}

/** Render a full Rules section (preset picker + list of rules + Add rule button) inside the monster builder. */
export function renderRulesSection(
	container: HTMLElement,
	plugin: EmberVaultPlugin,
	rules: CreatureRule[],
	onChange: () => void,
): void {
	const wrap = container.createDiv({ cls: 'nimble-rules-editor' });
	const draw = () => {
		wrap.empty();
		for (const [idx, rule] of rules.entries()) {
			renderRuleForm(wrap, plugin, rule, onChange, {
				onRemove: () => { rules.splice(idx, 1); draw(); onChange(); },
				onMove: (dir) => {
					const to = idx + dir;
					if (to < 0 || to >= rules.length) return;
					[rules[idx], rules[to]] = [rules[to], rules[idx]];
					draw();
					onChange();
				},
			});
		}

		const bar = wrap.createDiv({ cls: 'nimble-rules-bar' });
		const addBtn = pill(bar, { tag: 'button', icon: evIcon('plus'), text: 'Add rule', cls: 'nimble-rule-add' });
		addBtn.setAttr('type', 'button');
		addBtn.onclick = () => { rules.push(emptyRule()); draw(); onChange(); };

		const presetSel = bar.createEl('select', { cls: 'nimble-rule-preset-pick', attr: { 'aria-label': 'Add from preset' } });
		presetSel.createEl('option', { value: '', text: 'Add from preset…' });
		if (plugin.settings.customRulePresets.length) {
			const grp = presetSel.createEl('optgroup', { attr: { label: 'Your presets' } });
			for (const [i, p] of plugin.settings.customRulePresets.entries()) {
				grp.createEl('option', { value: `custom:${i}`, text: p.name });
			}
		}
		const liveGrp = presetSel.createEl('optgroup', { attr: { label: 'Shipped presets' } });
		for (const [i, p] of NIMBLE_RULE_PRESETS.entries()) {
			liveGrp.createEl('option', { value: `shipped:${i}`, text: p.reminderOnly ? `${p.rule.name} (Reminder)` : p.rule.name });
		}
		presetSel.onchange = () => {
			const v = presetSel.value;
			if (!v) return;
			const [kind, rawIdx] = v.split(':');
			const i = Number(rawIdx);
			const src = kind === 'custom' ? plugin.settings.customRulePresets[i] : NIMBLE_RULE_PRESETS[i]?.rule;
			if (src) { rules.push(cloneRule(src, true)); draw(); onChange(); }
		};
	};
	draw();
}

/** Modal for adding or editing a single rule on a creature mid-fight in the tracker. */
export class RuleEditModal extends Modal {
	private draft: CreatureRule;

	constructor(
		app: App,
		private plugin: EmberVaultPlugin,
		private titleText: string,
		initial: CreatureRule | null,
		private onSave: (rule: CreatureRule) => void,
	) {
		super(app);
		this.draft = initial ? cloneRule(initial, false) : emptyRule();
	}

	onOpen(): void {
		this.modalEl.addClass('nimble-rule-modal');
		applyLook(this.modalEl, 'nimble');
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: this.titleText });

		const body = contentEl.createDiv();
		const draw = () => {
			body.empty();
			const presetSel = body.createEl('select', { cls: 'nimble-rule-preset-pick', attr: { 'aria-label': 'Load from preset' } });
			presetSel.createEl('option', { value: '', text: 'Load from preset…' });
			for (const [i, p] of this.plugin.settings.customRulePresets.entries()) {
				presetSel.createEl('option', { value: `custom:${i}`, text: `${p.name} (Custom)` });
			}
			for (const [i, p] of NIMBLE_RULE_PRESETS.entries()) {
				presetSel.createEl('option', { value: `shipped:${i}`, text: p.reminderOnly ? `${p.rule.name} (Reminder)` : p.rule.name });
			}
			presetSel.onchange = () => {
				const v = presetSel.value;
				if (!v) return;
				const [kind, rawIdx] = v.split(':');
				const src = kind === 'custom' ? this.plugin.settings.customRulePresets[Number(rawIdx)] : NIMBLE_RULE_PRESETS[Number(rawIdx)]?.rule;
				if (src) {
					const keepId = this.draft.id;
					this.draft = cloneRule(src, false);
					this.draft.id = keepId;
					draw();
				}
			};
			renderRuleForm(body, this.plugin, this.draft, () => { /* live draft */ });
		};
		draw();

		const foot = contentEl.createDiv({ cls: 'nimble-rule-modal-foot' });
		const cancel = foot.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.onclick = () => this.close();
		const ok = foot.createEl('button', { cls: 'mod-cta', text: 'Save rule', attr: { type: 'button' } });
		ok.onclick = () => { this.onSave(cloneRule(this.draft, false)); this.close(); };
	}
}
