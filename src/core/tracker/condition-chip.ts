// A condition on a combatant in a tracker, as a chip: what it does each turn (a mark), its name,
// the rounds left, and its × to take it off. Tap or Enter opens its details; Delete takes it off.
// The same chip in every game; each game passes its own class names, so it keeps its look.

import { setIcon } from 'obsidian';
import { evIcon } from '../icons';
import type { AppliedCondition } from '../types';
import { conditionLabel } from './conditions';
import { chipSummary, EffectWords, triggerMark } from './effects';

/** A game's class names for the chip's parts. */
export interface ConditionChipClasses {
	chip: string;
	mark: string;
	name: string;
	rounds: string;
	roundsIcon: string;
	remove: string;
}

export interface ConditionChipOptions {
	cls: ConditionChipClasses;
	/** The name as shown; by default its name and value ("Bleeding 2", conditionLabel). */
	label?: string;
	/** More classes on the chip ("is-minor"). */
	extraCls?: string;
	words?: EffectWords;
	/** Opens the condition's details (core/tracker/condition-editor.ts openConditionDetails). */
	open: (chip: HTMLElement) => void;
	remove: () => void;
}

/** The icon for what a condition does each turn: damage, a save, or a reminder. */
export function triggerMarkIcon(mark: NonNullable<ReturnType<typeof triggerMark>>): string {
	return mark === 'damage' ? evIcon('flame') : mark === 'save' ? evIcon('save') : evIcon('clock');
}

/** The × on a chip (a condition, or something like it). */
export function chipRemoveButton(chip: HTMLElement, cls: string, label: string, run: () => void): HTMLElement {
	const x = chip.createSpan({ cls, attr: { role: 'button', 'aria-label': label } });
	setIcon(x, evIcon('x'));
	x.onclick = (e) => { e.stopPropagation(); run(); };
	return x;
}

export function renderConditionChip(parent: HTMLElement, applied: AppliedCondition, o: ConditionChipOptions): HTMLElement {
	const mark = triggerMark(applied);
	const label = o.label ?? conditionLabel(applied);
	const cls = [o.cls.chip, mark ? 'is-acts' : '', o.extraCls ?? ''].filter(Boolean).join(' ');
	const chip = parent.createSpan({ cls, attr: { role: 'button', tabindex: '0', 'aria-haspopup': 'dialog' } });
	if (mark) setIcon(chip.createSpan({ cls: `${o.cls.mark} is-${mark}`, attr: { 'aria-hidden': 'true' } }), triggerMarkIcon(mark));
	chip.createSpan({ cls: o.cls.name, text: label });
	if (applied.rounds) {
		const t = chip.createSpan({ cls: o.cls.rounds, attr: { 'aria-label': `${applied.rounds} round${applied.rounds === 1 ? '' : 's'} left` } });
		setIcon(t.createSpan({ cls: o.cls.roundsIcon, attr: { 'aria-hidden': 'true' } }), evIcon('hourglass'));
		t.createSpan({ text: String(applied.rounds) });
	}
	const summary = chipSummary(applied, o.words ?? { save: 'save' });
	if (summary) chip.setAttr('aria-label', `${label}: ${summary}`);
	chipRemoveButton(chip, o.cls.remove, `Remove ${applied.name}`, o.remove);
	chip.onclick = () => o.open(chip);
	chip.onkeydown = (e) => {
		if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); o.open(chip); }
		else if (e.key === 'Delete' || e.key === 'Backspace') o.remove();
	};
	return chip;
}

/** A condition in a queue row's quiet line: what it does each turn (a mark), its name and value, the rounds left ("Poisoned · 2 rd"). */
export function renderRowCondition(parent: HTMLElement, applied: AppliedCondition, cls: { item: string; icon: string }): HTMLElement {
	const mark = triggerMark(applied);
	const s = parent.createSpan({ cls: [cls.item, mark ? 'is-acts' : ''].filter(Boolean).join(' ') });
	if (mark) setIcon(s.createSpan({ cls: cls.icon, attr: { 'aria-hidden': 'true' } }), triggerMarkIcon(mark));
	s.createSpan({ text: `${conditionLabel(applied)}${applied.rounds ? ` · ${applied.rounds} rd` : ''}` });
	return s;
}
