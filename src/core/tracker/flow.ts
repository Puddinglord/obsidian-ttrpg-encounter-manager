// The parts every tracker's card and queue share, as the design study draws them
// (prototypes/design-study: Ticker, TurnControl, Focus actions, the Row's turn mark,
// sections and the keys). A game draws its own card and rows with these, in its own
// look (`.ev-sys-<id>` on the tracker); who acts when stays the game's.
//
//   ticker      round and turn, a muted strip above the card
//   turnMark    the 20px mark at the left of a row: to act, next, acted, out, a moment
//   flowSection "Still to act" / "Acted", with a count and an optional hint
//   cardActions Damage | Heal (one joined 50/50 pair), then Condition and the stat block or sheet
//   trackerFoot Back, and the one primary button that says what comes next
//   flowKeys    ↑↓ move through the participants, Enter (or →) makes one active, Space done, Z undo

import { setIcon, setTooltip } from 'obsidian';
import { cluster, clusters } from '../cluster';
import { evIcon } from '../icons';
import { pill } from '../pill';

export interface TickerSpec {
	/** A round number ("Round 3"), or a word ("Setting up"). */
	round: number | string;
	/** Whose turn: "Goblin Boss's turn". */
	turn?: string;
	/** A quiet note at the end ("2024", "2 of 6 acted"). */
	note?: string;
	cls?: string;
}

/** The round and the turn, as one quiet line above the card. */
export function renderTicker(parent: HTMLElement, t: TickerSpec): HTMLElement {
	const el = parent.createDiv({ cls: ['ev-ticker', ...(t.cls ? t.cls.split(/\s+/) : [])], attr: { role: 'status' } });
	const round = el.createSpan({ cls: 'ev-ticker-round round-label' });
	if (typeof t.round === 'number') {
		round.appendText('Round ');
		round.createEl('b', { text: String(t.round) });
	} else round.createEl('b', { text: t.round });
	if (t.turn) el.createSpan({ cls: 'ev-ticker-turn', text: t.turn });
	if (t.note) el.createSpan({ cls: 'ev-ticker-note', text: t.note });
	return el;
}

export type MarkState = 'todo' | 'next' | 'acted' | 'out' | 'moment';

/**
 * The turn mark at the left of a row: a ring (still to act), an accent ring (next), a check
 * (acted), a cross (out of the fight) or a sparkle (a moment, not a creature). With `onClick`
 * it's a button that marks the turn done or not.
 */
export function turnMark(parent: HTMLElement, state: MarkState, o: { onClick?: () => void; label?: string; cls?: string } = {}): HTMLElement {
	const cls = ['ev-mark', `is-${state}`, ...(o.cls ? o.cls.split(/\s+/) : [])];
	const el = o.onClick ? parent.createEl('button', { cls }) : parent.createSpan({ cls });
	if (state === 'acted') setIcon(el, evIcon('check'));
	else if (state === 'out') setIcon(el, evIcon('x'));
	else if (state === 'moment') setIcon(el, evIcon('sparkle'));
	const label = o.label ?? (state === 'acted' ? 'Acted this round' : state === 'next' ? 'Next up' : state === 'out' ? 'Out of the fight' : state === 'moment' ? 'Not a turn of its own' : 'Still to act');
	el.setAttr('aria-label', label);
	if (o.onClick) {
		el.setAttr('aria-pressed', String(state === 'acted'));
		el.addEventListener('click', (e) => { e.stopPropagation(); o.onClick?.(); });
	}
	return el;
}

/** A section of the queue: "Still to act · 3 this round", then an optional hint line. */
export function flowSection(parent: HTMLElement, title: string, o: { small?: string; acted?: boolean; hint?: string; cls?: string } = {}): HTMLElement {
	const el = parent.createDiv({ cls: ['ev-sec', ...(o.acted ? ['is-acted'] : []), ...(o.cls ? o.cls.split(/\s+/) : [])] });
	el.createSpan({ cls: 'ev-sec-title', text: title });
	if (o.small) el.createEl('small', { text: o.small });
	if (o.hint) parent.createDiv({ cls: 'ev-sec-hint', text: o.hint });
	return el;
}

export interface CardActionSpec {
	damage: (anchor: HTMLElement) => void;
	heal: (anchor: HTMLElement) => void;
	condition: (anchor: HTMLElement) => void;
	/** The stat block (monsters) or the character sheet (heroes); `short` names it beside its icon on a narrow card. */
	sheet?: { label: string; short?: string; run: (anchor: HTMLElement, e: MouseEvent) => void };
	/** Extra icon buttons after these (a game's own). */
	extra?: { icon: string; label: string; short?: string; cls?: string; run: (anchor: HTMLElement) => void }[];
}

/** The card's buttons: Damage | Heal joined and equal, then Condition and the stat block at the right edge.
 *  On a narrow card (src/styles/20-core-tracker.css) the pair takes the whole row and the others share a row below, each named. */
export function cardActions(parent: HTMLElement, a: CardActionSpec): HTMLElement {
	const row = clusters(parent, 'ev-card-acts');
	const pair = cluster(row, { joined: true, fill: true, cls: 'ev-card-pair', label: 'HP' });
	const dmg = pill(pair, { tag: 'button', icon: evIcon('drop'), text: 'Damage', cls: 'ev-card-btn ev-card-damage' });
	dmg.addEventListener('click', () => a.damage(dmg));
	const heal = pill(pair, { tag: 'button', icon: evIcon('first-aid'), text: 'Heal', cls: 'ev-card-btn ev-card-heal' });
	heal.addEventListener('click', () => a.heal(heal));
	const side = cluster(row, { cls: 'ev-card-tools' });
	// An icon, with its name beside it only when the card is narrow and these get a row of their own.
	const iconBtn = (icon: string, label: string, text: string, cls: string, run: (b: HTMLElement, e: MouseEvent) => void) => {
		const b = pill(side, { tag: 'button', icon, text, cls: `ev-card-icon ${cls}`, attr: { 'aria-label': label } });
		setTooltip(b, label, { delay: 350 });
		b.addEventListener('click', (e) => run(b, e));
		return b;
	};
	iconBtn(evIcon('tag-bold'), 'Add a condition', 'Condition', 'ev-card-condition add-condition-btn', (b) => a.condition(b));
	if (a.sheet) { const s = a.sheet; iconBtn(evIcon('book-bold'), s.label, s.short ?? s.label, 'ev-card-sheet', (b, e) => s.run(b, e)); }
	for (const x of a.extra ?? []) iconBtn(x.icon, x.label, x.short ?? x.label, x.cls ?? '', (b) => x.run(b));
	return row;
}

export interface FootButton {
	text: string;
	icon: string;
	run: () => void;
	disabled?: boolean;
	cls?: string;
}

/** The turn control: Back on the left of the one primary button that says what comes next. */
export function trackerFoot(parent: HTMLElement, o: { back?: { run: () => void; disabled?: boolean; label?: string }; primary: FootButton; second?: FootButton }): HTMLElement {
	const foot = parent.createDiv({ cls: 'ev-foot' });
	if (o.back) {
		const back = foot.createEl('button', { cls: 'ev-foot-back', attr: { 'aria-label': o.back.label ?? 'Back a step' } });
		setIcon(back, evIcon('undo'));
		setTooltip(back, o.back.label ?? 'Back a step (Z)', { delay: 350 });
		back.disabled = !!o.back.disabled;
		back.addEventListener('click', () => o.back?.run());
	}
	if (o.second) {
		const b = pill(foot, { tag: 'button', icon: o.second.icon, text: o.second.text, cls: `ev-foot-second ${o.second.cls ?? ''}` }) as HTMLButtonElement;
		b.disabled = !!o.second.disabled;
		b.addEventListener('click', () => o.second?.run());
	}
	const p = pill(foot, { tag: 'button', icon: o.primary.icon, text: o.primary.text, cls: `mod-cta ev-foot-primary ${o.primary.cls ?? ''}` }) as HTMLButtonElement;
	p.disabled = !!o.primary.disabled;
	p.addEventListener('click', () => o.primary.run());
	return foot;
}

export interface FlowKeyHandlers {
	/** Make this row's participant the active one. */
	select(row: HTMLElement): void;
	/** Done / Next: what the footer's primary button does. */
	done(): void;
	undo(): void;
}

/** An event's target as an element (in any window, popouts too). */
const elementOf = (t: EventTarget | null): HTMLElement | null => (t && 'instanceOf' in t && (t as Node).instanceOf(HTMLElement) ? t as HTMLElement : null);
const typing = (t: EventTarget | null) => { const el = elementOf(t); return !!el && (el.isContentEditable || !!el.closest('input, textarea, select, [contenteditable="true"]')); };

/**
 * The tracker's keys, live only while focus is inside it (typing in a note never triggers them):
 * ↑ ↓ move through the participants (`[data-flow-row]`), Enter or → makes the focused one active,
 * Space is Done (the footer's primary), Z undoes the last step. Buttons keep their own Space and Enter.
 */
export function flowKeys(scope: HTMLElement, h: FlowKeyHandlers): void {
	scope.addEventListener('keydown', (e) => {
		if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
		const rows = Array.from(scope.querySelectorAll<HTMLElement>('[data-flow-row]'));
		const t = elementOf(e.target);
		const row = t?.closest<HTMLElement>('[data-flow-row]') ?? null;
		const onButton = !!t && t !== row && !!t.closest('button, a, [role="button"]');
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			if (!rows.length) return;
			const at = row ? rows.indexOf(row) : -1;
			const to = e.key === 'ArrowDown' ? Math.min(rows.length - 1, at + 1) : Math.max(0, at < 0 ? rows.length - 1 : at - 1);
			rows[to]?.focus();
			rows[to]?.scrollIntoView({ block: 'nearest' });
			e.preventDefault();
		} else if ((e.key === 'Enter' || e.key === 'ArrowRight') && row && !onButton) {
			h.select(row);
			e.preventDefault();
		} else if (e.key === ' ' && !onButton) {
			h.done();
			e.preventDefault();
		} else if (e.key.toLowerCase() === 'z' && !onButton) {
			h.undo();
			e.preventDefault();
		}
	});
}

/** Make `row` a participant the keys and a tap can pick: focusable, and a click (not on its buttons) selects it. */
export function selectableRow(row: HTMLElement, id: string, label: string, select: () => void): void {
	row.dataset.flowRow = id;
	row.setAttr('tabindex', '0');
	row.setAttr('aria-label', label);
	row.addEventListener('click', (e) => {
		const t = elementOf(e.target);
		if (t && t !== row && t.closest('button, a, input, [role="button"]')) return;
		select();
	});
}

/** Alt+↑/↓ on a row moves it one place up or down the order (the row menu's Move up and Move down). */
export function moveKeys(row: HTMLElement, move: (by: -1 | 1) => void): void {
	row.addEventListener('keydown', (e) => {
		if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
		e.preventDefault();
		move(e.key === 'ArrowUp' ? -1 : 1);
	});
}

/** One of the icon buttons in the tracker's head (Add monster, Add the party, the fight's menu). */
export function headButton(parent: HTMLElement, icon: string, label: string, cls: string): HTMLButtonElement {
	const b = parent.createEl('button', { cls: `clickable-icon ${cls}`, attr: { 'aria-label': label } });
	setIcon(b, icon);
	return b;
}

/** Who's in a fight before it starts, for the ticker: "4 heroes, 3 monsters". */
export function sidesText(heroes: number, monsters: number): string {
	const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
	return [heroes ? count(heroes, 'hero', 'heroes') : '', monsters ? count(monsters, 'monster', 'monsters') : ''].filter(Boolean).join(', ');
}

/** The thin HP bar on a card or a row: HP, then temp HP beyond it; low at half, zero at 0. The game's class names. */
export function renderHpBar(parent: HTMLElement, hp: { hp: number; maxHp: number; tempHp?: number }, cls: { bar: string; fill: string; temp: string }): HTMLElement {
	const bar = parent.createDiv({ cls: `ev-bar ${cls.bar}${hp.hp <= 0 ? ' is-zero' : hp.maxHp > 0 && hp.hp <= hp.maxHp / 2 ? ' is-low' : ''}`, attr: { 'aria-hidden': 'true' } });
	const temp = hp.tempHp ?? 0;
	const scale = Math.max(1, hp.maxHp, hp.hp + temp);
	bar.createEl('i', { cls: cls.fill }).setCssStyles({ width: `${(100 * Math.max(0, hp.hp)) / scale}%` });
	if (temp) bar.createEl('i', { cls: cls.temp }).setCssStyles({ width: `${(100 * temp) / scale}%` });
	return bar;
}

/**
 * A fold under the queue ("Defeated · 2", "Combat log · 14"): a <details> that remembers whether it was
 * open through `open` and `toggle`. Returns the details; put the content in it.
 */
export function flowFold(parent: HTMLElement, label: string, count: number, o: { cls?: string; countCls?: string; open: boolean; toggle: (open: boolean) => void }): HTMLDetailsElement {
	const box = parent.createEl('details', { cls: ['ev-fold', ...(o.cls ? o.cls.split(/\s+/) : [])] });
	box.open = o.open;
	box.addEventListener('toggle', () => o.toggle(box.open));
	const sum = box.createEl('summary');
	sum.createSpan({ cls: 'ev-fold-label', text: label });
	sum.createSpan({ cls: ['ev-fold-count', ...(o.countCls ? [o.countCls] : [])], text: String(count) });
	return box;
}

/** A fight's log as a fold: the newest `max` lines first, each with its round ("R2", or "–" before round 1). */
export function renderFightLog(parent: HTMLElement, newestFirst: readonly { round?: number; text: string }[], o: { label: string; max: number; cls?: string; countCls?: string; open: boolean; toggle: (open: boolean) => void }): void {
	if (!newestFirst.length) return;
	const box = flowFold(parent, o.label, newestFirst.length, { cls: ['ev-log', o.cls].filter(Boolean).join(' '), countCls: o.countCls, open: o.open, toggle: o.toggle });
	const lines = box.createDiv({ cls: 'ev-log-lines' });
	for (const l of newestFirst.slice(0, o.max)) {
		const line = lines.createDiv({ cls: 'ev-log-line' });
		line.createSpan({ cls: 'ev-log-round', text: l.round ? `R${l.round}` : '–' });
		line.appendText(' ');
		line.createSpan({ cls: 'ev-log-text', text: l.text });
	}
}
