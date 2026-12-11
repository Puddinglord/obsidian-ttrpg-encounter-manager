// Nimble's character wizard: New character and Level up, on core's builder
// (core/builder/frame.ts) like 5e's, as two hidden kinds opened on purpose. The
// frame gives the steps, Back and Next, the keys, the swipe, the phone layout
// and the side; this file draws each step in the sheet's look (Vollkorn names,
// the sheet's stat boxes and save triangles, Phosphor icons) and the hero in
// brief beside them.
//
// New character (Core Rules 3.3, Character Creation): who they are, then the
// stat array placed by tapping two stats to swap them (the class's key stats
// take the highest numbers; its ▲ and ▼ saves show on the boxes), then, for a
// hero who starts above level 1, the same steps as levelling up for each level.
// Level up: what the level brings, Hit points, the subclass, the class's picks,
// spells, stat increases, an Epic Boon, skill points, then a review.
//
// What the wizard keeps and its rules are hero-draft.ts (pure, tested); what each
// level asks for is level-plan.ts. Nothing is written until the last step's
// button: new-character.ts makes the note, applyLevelChoices writes a level up.

import { rollLabel } from '../../core/dice-click';
import { Menu, Notice, setIcon, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { BuilderUI, KindBuilder, openBuilder, Output, registerKind, StepDef, statTiles } from '../../core/builder/frame';
import { Compendium, STATS, StatKey, Subclass } from './compendium';
import { nameKey } from '../../core/compendium/query';
import { heroCompendium } from './compendium-data';
import { renderRulesText, renderSource } from './compendium-card';
import { CharacterSheet, fmtMod, Frontmatter, keyStatsOf, keyStatsShort, NewCharacterOptions, sizesOf, skilledHeroMods, bonusLines, traitBonuses, startingGold, statArray, statArrays, swapStats, assignStats } from './character-def';
import { increaseKey, PickGroup, RepeatableOption, subclassTimeline, utilitySpells } from './level-plan';
import { newCharacterFrontmatter } from './new-character';
import { createCharacterNote, defaultCharacterFolder } from './character-modals';
import { HeroDraft, HeroStep, HeroStepKind, heroStepId, HEROIC_MAX, HpDraft } from './hero-draft';
import { plainMod, saveTriangle } from './sheet-marks';
import { dialogLabel } from '../../core/dialog';
import { damageIcon, evIcon, EvIconName } from '../../core/icons';
import { pill } from '../../core/pill';
import { renderSwitch } from '../../core/switch';
import { cluster } from '../../core/cluster';
import { slideThumb } from '../../core/segmented';
import { drawSvg } from '../../core/svg';
import { dieShape } from '../../core/die-shape';
import { isTouch } from '../../core/touch';
import { rollDie } from '../../core/dice';
import { accentPalette, confettiBurst } from '../../core/celebrate';

const STAT_NAME: Record<StatKey, string> = { STR: 'Strength', DEX: 'Dexterity', INT: 'Intelligence', WIL: 'Will' };

/** A subclass's name as a title: "Path of the Red Mist" → small "Path of the", big "Red Mist" (any "X of (the)" lead). */
function splitTitle(name: string): { lead: string; main: string } {
	const m = name.match(/^(\S+\s+of(?:\s+the)?)\s+(.+)$/i);
	return m ? { lead: m[1], main: m[2] } : { lead: '', main: name };
}

/** A spell school's icon: its damage type's (Ice is cold), Wind its own. */
function schoolIcon(school: string): string {
	if (/wind/i.test(school)) return evIcon('wind');
	return damageIcon(/ice/i.test(school) ? 'cold' : school)?.icon ?? evIcon('spell');
}

/** The sheet being levelled up, and how its changes are written (the sheet's own mutate). */
export interface LevelTarget { s: CharacterSheet; fm: Frontmatter; mutate: (fn: (fm: Frontmatter, s: CharacterSheet) => void) => Promise<void> }
/** Where a new hero's note goes, and what happens once it's made (else it opens). */
export interface NewTarget { folder?: string; onCreated?: (f: TFile) => void; initial?: Partial<NewCharacterOptions> }
/** What the builder opens the wizard on. */
interface WizardSeed { comp?: Compendium; level?: LevelTarget; make?: NewTarget }

/** Steps that show what the others decided, drawn again as they come up. */
const REDRAWN: HeroStepKind[] = ['review', 'skill', 'increase', 'stats', 'spells'];

export class HeroWizard implements KindBuilder {
	readonly kind: string;
	readonly noun: string;
	readonly icon: string;
	readonly cls: string;
	readonly edits: boolean;
	readonly side = { label: 'Your hero', icon: 'eye' };
	private d: HeroDraft;
	private ui?: BuilderUI;
	private list: HeroStep[] = [];
	private panels = new Map<string, HTMLElement>();
	/** The step on show. */
	private current?: string;
	/** The stat tapped first, waiting for the one to swap with. */
	private picked: StatKey | null = null;
	/** The two stats that just swapped, to animate. */
	private swapped: StatKey[] = [];
	private subclassView: 'cards' | 'compare' = 'cards';
	private viewSub = -1;
	private stopShow: (() => void) | null = null;

	constructor(private plugin: EmberVaultPlugin, private seed: WizardSeed) {
		const level = seed.level ?? null;
		const comp = seed.comp ?? heroCompendium({ path: seed.make?.folder, className: level?.s.className });
		this.d = new HeroDraft(comp, level ? { s: level.s, fm: level.fm } : null, seed.make?.initial ?? {});
		this.kind = level ? 'level-up' : 'character';
		this.noun = level ? 'level up' : 'character';
		this.icon = level ? 'trending-up' : 'user-round';
		this.cls = `nimble-wizard ${level ? 'nimble-levelup' : 'nimble-newchar-modal'}`;
		this.edits = !!level;
		const die = this.d.gained[0]?.hitDie;
		if (die) plugin.warmDice([die, die]);
	}

	private get comp(): Compendium { return this.d.comp; }

	// ------------------------------------------------------------------------
	// What the frame asks

	steps(): StepDef[] {
		this.list = this.d.steps();
		return this.list.map(st => ({ id: heroStepId(st), label: st.label, icon: st.icon }));
	}

	private step(id: string): HeroStep | undefined { return this.list.find(st => heroStepId(st) === id); }
	private idOf(kind: HeroStepKind, group?: string): string { return heroStepId(this.list.find(st => st.kind === kind && (group === undefined || st.group === group))); }

	renderStep(id: string, panel: HTMLElement, ui: BuilderUI): void {
		this.ui = ui;
		this.panels.set(id, panel);
		this.draw(id);
	}

	onStep(id: string): void {
		this.d.seen.add(this.current ?? id);
		this.current = id;
		this.picked = null;
		const st = this.step(id);
		if (st && REDRAWN.includes(st.kind)) this.draw(id);
	}

	stepDone(id: string): boolean {
		const st = this.step(id);
		return !!st && this.d.done(st, this.current);
	}

	holds(id: string): boolean {
		// Levelling up, Hit points are settled before going past them.
		return !this.d.isNew && this.step(id)?.kind === 'hp' && this.d.gain() === null;
	}

	finishLabel(): { text: string; icon: string } {
		return this.d.isNew ? { text: 'Create', icon: evIcon('user-plus') } : { text: `Reach level ${this.d.nextLevel}`, icon: evIcon('crown') };
	}

	verb(): string { return this.d.isNew ? 'Create' : 'Finish'; }

	renderHead(el: HTMLElement): void {
		const d = this.d;
		el.createDiv({ cls: 'eb-title-text', text: d.isNew ? (d.hero.mine === false ? 'New party member' : 'New character') : `${d.level!.s.name} reaches level\u00a0${d.nextLevel}` });
		// The line under the title: who, and what's chosen (a subclass).
		const sub = el.createDiv({ cls: 'lu-sub' });
		if (d.level) {
			const s = d.level.s;
			const badge = sub.createSpan({ cls: 'lu-badge', attr: { 'aria-label': `Level ${s.level} to ${d.nextLevel}` } });
			badge.createSpan({ cls: 'lu-badge-from', text: String(s.level) });
			setIcon(badge.createSpan({ cls: 'lu-badge-arrow' }), evIcon('arrow-right'));
			badge.createSpan({ cls: 'lu-badge-to', text: String(d.nextLevel) });
			sub.createSpan({ cls: 'lu-sub-text', text: [s.className, s.subclass || d.choices.subclass].filter(Boolean).join(' · ') });
		} else {
			const h = d.hero;
			sub.createSpan({ cls: 'lu-sub-text', text: [h.ancestry, h.className, d.choices.subclass].filter(Boolean).join(' · ') || ' ' });
			if ((h.level ?? 1) > 1) pill(sub, { cls: 'lu-level-tag', text: `Level ${h.level}` });
		}
	}

	renderCheck(): void { /* the hero in brief is the side */ }

	checkChip(): { text: string; tone: 'ok' | 'high' | 'low' | 'none' } { return { text: '', tone: 'none' }; }

	missing(): string | null { return this.d.missing()?.why ?? null; }

	missingStep(): string | undefined {
		const m = this.d.missing();
		return m ? this.idOf(m.step) : undefined;
	}

	/** What it would write: the new hero's properties, or the sheet's after the level up (so closing asks only when something changed). */
	output(): Output {
		const d = this.d;
		let properties: Frontmatter;
		if (d.level) { properties = d.baseFm(); d.applyLevelUp(properties); } else properties = newCharacterFrontmatter(d.newHero(), this.comp);
		return { lang: 'nimble-sheet', body: '', name: d.level?.s.name ?? d.hero.name.trim(), frontmatter: {}, folder: this.seed.make?.folder ?? '', properties };
	}

	async finish(): Promise<boolean> {
		const d = this.d;
		if (this.seed.level) {
			await this.seed.level.mutate((fm) => d.applyLevelUp(fm));
			this.celebrate();
			return false;
		}
		try {
			const file = await createCharacterNote(this.plugin, d.newHero(), this.seed.make?.folder, this.comp);
			if (this.seed.make?.onCreated) this.seed.make.onCreated(file);
			else await this.plugin.app.workspace.getLeaf(false).openFile(file);
			return true;
		} catch (e) {
			console.error('Ember Vault: could not create the character', e);
			new Notice('Couldn\'t create the character note.');
			return false;
		}
	}

	destroy(): void { this.stopShow?.(); }

	// ------------------------------------------------------------------------
	// Drawing a step again

	/** A choice changed the run (a class, level, subclass or school): work the steps out again and redraw them. */
	private rebuild(): void {
		this.d.replan();
		this.ui?.rebuild();
	}

	/** Redraw one step, keeping its scroll position and focus, and everything around it. */
	private refresh(id = this.current ?? ''): void {
		const panel = this.panels.get(id);
		if (panel) {
			const top = panel.scrollTop;
			const focus = activeDocument.activeElement?.getAttribute('data-k') ?? null;
			this.draw(id);
			panel.scrollTop = top;
			if (focus) panel.querySelector<HTMLElement>(`[data-k="${CSS.escape(focus)}"]`)?.focus();
		}
		this.ui?.changed();
	}

	private draw(id: string): void {
		const panel = this.panels.get(id);
		const st = this.step(id);
		if (!panel || !st) return;
		panel.empty();
		switch (st.kind) {
			case 'hero': this.renderHero(panel); break;
			case 'stats': this.renderStats(panel); break;
			case 'overview': this.renderOverview(panel); break;
			case 'hp': this.renderHp(panel); break;
			case 'subclass': this.renderSubclass(panel); break;
			case 'pick': this.renderPick(panel, this.d.groups.find(g => g.name === st.group)); break;
			case 'spells': this.renderSpells(panel); break;
			case 'increase': this.renderIncreases(panel); break;
			case 'boon': this.renderBoon(panel); break;
			case 'skill': this.renderSkills(panel); break;
			case 'review': this.renderReview(panel); break;
		}
	}

	/** The step's title, and a counter tag ("0 / 1") when the step has a number to reach. */
	private stepHead(panel: HTMLElement, title: string, count?: { have: number; need: number }): HTMLElement {
		const h = panel.createDiv({ cls: 'lu-step-head' });
		h.createDiv({ cls: 'lu-step-title', text: title });
		if (count) pill(h, { cls: `lu-count${count.have >= count.need ? ' is-done' : ''}`, icon: count.have >= count.need ? evIcon('check') : undefined, text: `${count.have} / ${count.need}` });
		return h;
	}

	/** Go on to the step after this one (Enter in a field). */
	private next(): void {
		const at = this.list.findIndex(st => heroStepId(st) === this.current);
		const after = this.list[at + 1];
		if (after) this.ui?.go(heroStepId(after));
	}

	// ------------------------------------------------------------------------
	// The side: the hero as they'll be

	renderPreview(el: HTMLElement): void {
		const d = this.d;
		const s = d.previewSheet();
		const card = el.createDiv({ cls: 'lu-brief' });
		const head = card.createDiv({ cls: 'lu-brief-head' });
		head.createDiv({ cls: 'lu-brief-name', text: d.level?.s.name ?? (d.hero.name.trim() || 'New hero') });
		const what = [s.ancestry, s.className].filter(Boolean).join(' ');
		head.createDiv({ cls: 'lu-brief-line', text: [`Level ${s.level}${what ? ` ${what}` : ''}`, s.subclass, s.background].filter(Boolean).join(' · ') });

		// The sheet's own boxes, as they'll be: the array placed, the increases taken.
		const sheet = card.createDiv({ cls: 'ev-sheet ns-sheet lu-sheet lu-brief-sheet' });
		const row = sheet.createDiv({ cls: 'ns-stats' });
		for (const stat of STATS) {
			const save = s.saves[stat];
			const cell = row.createDiv({ cls: `ns-stat${save ? ` is-${save}` : ''}` });
			const box = cell.createDiv({ cls: 'ns-stat-box', attr: { 'aria-label': `${STAT_NAME[stat]} ${fmtMod(s.stats[stat])}` } });
			const face = box.createSpan({ cls: 'ns-stat-face' });
			face.createSpan({ cls: 'ns-stat-value', text: plainMod(s.stats[stat]) });
			face.createSpan({ cls: 'ns-stat-label', text: stat });
			for (const dir of ['up', 'down'] as const) drawSvg(box, saveTriangle(dir), 22, 10, `ns-tri is-${dir}${(dir === 'up' ? save === 'adv' : save === 'dis') ? ' is-on' : ''}`);
		}

		const gain = d.gained.length ? d.gain() : null;
		statTiles(card, [
			{ label: 'HP', value: String(s.hpMax), sub: gain ? `+${gain}` : undefined, lead: true },
			{ label: 'Hit Dice', value: String(s.hitDiceMax), sub: `d${s.hitDie}` },
			{ label: 'Armor', value: String(s.armor) },
			{ label: 'Speed', value: String(s.speed) },
		], 'lu-brief-tiles');

		const part = (title: string) => {
			const box = card.createDiv({ cls: 'lu-brief-part' });
			dialogLabel(box, title).el.addClass('lu-brief-label');
			return box.createDiv({ cls: 'lu-chips' });
		};
		const placed = d.choices.skills;
		const skills = s.skills.filter(sk => sk.points + (placed[sk.key] ?? 0) > 0);
		if (skills.length) {
			const box = part('Skills');
			for (const sk of skills) pill(box, { cls: 'lu-chip', text: `${sk.name} ${fmtMod(sk.total + (placed[sk.key] ?? 0))}` });
		}
		const gained = [...new Set([
			...d.featuresNow().map(f => f.name),
			...Object.values(d.choices.picks).flat(),
			...(d.choices.boon ? [d.choices.boon] : []),
		])];
		if (gained.length) {
			const box = part(d.isNew ? 'Features' : `New at level ${d.nextLevel}`);
			for (const n of gained) pill(box, { cls: 'lu-chip', icon: evIcon('sparkle'), text: n });
		}
		// Spells: all of a new hero's; the ones a level up adds.
		const had = new Set(d.isNew ? [] : d.baseSheet().spells.map(sp => nameKey(sp.name)));
		const spells = s.spells.filter(sp => !had.has(nameKey(sp.name)));
		if (spells.length) {
			const box = part(d.isNew ? 'Spells' : 'New spells');
			// A caster high enough knows whole schools: the first dozen, then how many more.
			for (const sp of spells.slice(0, 12)) pill(box, { cls: 'lu-chip is-spell', icon: schoolIcon(sp.school), text: sp.name });
			if (spells.length > 12) pill(box, { cls: 'lu-chip', text: `+${spells.length - 12} more` });
		}
	}

	// ------------------------------------------------------------------------
	// New character: who they are

	private renderHero(panel: HTMLElement): void {
		const d = this.d;
		const h = d.hero;
		const comp = this.comp;
		const form = panel.createDiv({ cls: 'lu-form' });
		const field = (label: string, cls = '') => { const f = form.createDiv({ cls: `lu-field ${cls}`.trim() }); dialogLabel(f, label); return f; };

		const name = field('Name', 'is-wide').createEl('input', { type: 'text', cls: 'lu-input lu-name-input', attr: { placeholder: 'Thorga Ironbrow', 'data-k': 'name', 'aria-label': 'Name', autocomplete: 'off' } });
		name.value = h.name;
		name.addEventListener('input', () => { h.name = name.value; this.ui?.changed(); });
		name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.next(); } });

		const select = (label: string, key: string, options: { value: string; label: string }[], value: string | undefined, set: (v: string) => void, cls = '') => {
			const f = field(label, cls);
			const el = f.createEl('select', { cls: 'dropdown lu-select', attr: { 'data-k': key, 'aria-label': label } });
			el.createEl('option', { value: '', text: '—' });
			for (const o of options) el.createEl('option', { value: o.value, text: o.label });
			el.value = value ?? '';
			el.addEventListener('change', () => set(el.value));
			return f;
		};
		select('Ancestry', 'ancestry', comp.ancestries.map(a => ({ value: a.name, label: a.name })), h.ancestry, v => {
			h.ancestry = v || undefined;
			if (!sizesOf(comp.ancestry(v)?.size).includes(h.size ?? '')) h.size = undefined;
			this.rebuild();
		});
		select('Class', 'class', comp.classes.map(c => ({ value: c.name, label: `${c.name}${c.draft ? ' (draft)' : ''}` })), h.className, v => {
			d.setClass(v || undefined);
			this.ui?.rebuild();
		});
		const bgField = select('Background', 'background', comp.backgrounds.map(b => ({ value: b.name, label: b.name })), h.background, v => { h.background = v || undefined; this.rebuild(); });
		const bgNote = d.backgroundNote();
		if (bgNote) bgField.createDiv({ cls: `lu-field-note${bgNote.unmet ? ' is-warn' : ''}`, text: bgNote.text });

		// Level: the keypad's − / + around the number.
		const lv = field('Level', 'is-level');
		const keys = lv.createDiv({ cls: 'ev-keys lu-level-keys' });
		const minus = keys.createEl('button', { attr: { 'aria-label': 'One level lower', 'data-k': 'level-minus' } });
		setIcon(minus, evIcon('minus'));
		const num = keys.createEl('input', { type: 'number', cls: 'lu-level-input', attr: { min: '1', max: '20', inputmode: 'numeric', 'aria-label': 'Level', 'data-k': 'level' } });
		num.value = String(h.level ?? 1);
		const plus = keys.createEl('button', { attr: { 'aria-label': 'One level higher', 'data-k': 'level-plus' } });
		setIcon(plus, evIcon('plus'));
		const setLevel = (n: number) => { h.level = Math.max(1, Math.min(20, Math.floor(n) || 1)); this.rebuild(); };
		minus.disabled = (h.level ?? 1) <= 1;
		plus.disabled = (h.level ?? 1) >= 20;
		minus.addEventListener('click', () => setLevel((h.level ?? 1) - 1));
		plus.addEventListener('click', () => setLevel((h.level ?? 1) + 1));
		num.addEventListener('change', () => setLevel(Number(num.value)));

		const player = field('Player').createEl('input', { type: 'text', cls: 'lu-input', attr: { placeholder: 'Who plays them', 'data-k': 'player', 'aria-label': 'Player' } });
		player.value = h.player ?? '';
		player.addEventListener('input', () => { h.player = player.value.trim() || undefined; this.ui?.changed(); });

		// Small or Medium, for an ancestry that can be either.
		const sizes = sizesOf(comp.ancestry(h.ancestry)?.size);
		if (sizes.length > 1) {
			const f = field('Size', 'is-wide');
			this.segments(f, sizes.map(x => ({ value: x, label: x })), h.size ?? '', v => { h.size = v; this.refresh(); }, 'size');
		}

		const cls = d.cls;
		if (cls) this.classCard(panel, cls.name);

		// The ancestry and background picked: what each does, and the numbers it changes on the sheet.
		const anc = comp.ancestry(h.ancestry);
		const bg = comp.background(h.background);
		if (anc || bg) {
			const origins = panel.createDiv({ cls: 'lu-origins' });
			if (anc) this.originCard(origins, 'Ancestry', anc.name, (anc.traits ?? []).map(t => ({ name: t.name, text: t.text ?? '' })), anc.size);
			if (bg) this.originCard(origins, 'Background', bg.name, [{ text: bg.text ?? '' }]);
		}

		// Starting gear, or the gold to buy it (25 gp a level).
		const gear = (cls?.startingGear ?? []).filter(g => typeof g === 'string' && g.trim());
		const gf = panel.createDiv({ cls: 'lu-field lu-gear' });
		dialogLabel(gf, 'Starting gear');
		this.segments(gf, [{ value: 'gear', label: cls ? 'Class gear' : 'Gear' }, { value: 'gold', label: `${startingGold(h.level)} gp` }], h.gold ? 'gold' : 'gear', v => { h.gold = v === 'gold'; this.refresh(); }, 'gear');
		if (!h.gold && gear.length) {
			const chips = gf.createDiv({ cls: 'lu-chips' });
			for (const g of gear) pill(chips, { cls: 'lu-chip', icon: evIcon('backpack'), text: g });
		}
	}

	/** The class at a glance: its Hit Die, HP, key stats, saves, armor and weapons. */
	private classCard(parent: HTMLElement, className: string): void {
		const cls = this.comp.classByName(className);
		if (!cls) return;
		const card = parent.createDiv({ cls: 'lu-class' });
		const top = card.createDiv({ cls: 'lu-class-top' });
		top.createDiv({ cls: 'lu-class-name', text: cls.name });
		if (cls.tagline) top.createDiv({ cls: 'lu-class-tagline', text: cls.tagline });
		const facts = card.createDiv({ cls: 'lu-facts' });
		const fact = (label: string, draw: (v: HTMLElement) => void, cls2 = '') => {
			const f = facts.createDiv({ cls: `lu-fact ${cls2}`.trim() });
			f.createDiv({ cls: 'lu-fact-label', text: label });
			draw(f.createDiv({ cls: 'lu-fact-value' }));
		};
		fact('Hit Die', v => { dieShape(v, cls.hitDie ?? 8); v.createSpan({ text: `d${cls.hitDie ?? 8}` }); });
		fact('HP', v => { setIcon(v.createSpan({ cls: 'lu-fact-icon is-hp' }), evIcon('heart')); v.createSpan({ text: String(cls.startingHp ?? 10) }); });
		fact('Key', v => { for (const k of keyStatsOf(cls)) pill(v, { cls: 'lu-key-tag', text: k }); });
		fact('Saves', v => {
			const adv = (cls.saves?.adv ?? '').toUpperCase();
			const dis = (cls.saves?.dis ?? '').toUpperCase();
			if (adv) { const s = v.createSpan({ cls: 'lu-save' }); drawSvg(s, saveTriangle('up'), 22, 10, 'lu-tri is-on'); s.createSpan({ text: adv }); }
			if (dis) { const s = v.createSpan({ cls: 'lu-save' }); drawSvg(s, saveTriangle('down'), 22, 10, 'lu-tri is-on'); s.createSpan({ text: dis }); }
		});
		if (cls.armor) fact('Armor', v => v.setText(cls.armor ?? ''), 'is-wide');
		if (cls.weapons) fact('Weapons', v => v.setText(cls.weapons ?? ''), 'is-wide');
	}

	/** An ancestry or background at a glance: its name, the sheet changes its words make, then the words. */
	private originCard(parent: HTMLElement, kind: 'Ancestry' | 'Background', name: string, parts: { name?: string; text: string }[], size?: string): void {
		const card = parent.createDiv({ cls: 'lu-feature lu-origin', attr: { 'data-k': `origin-${kind.toLowerCase()}` } });
		const top = card.createDiv({ cls: 'lu-feature-top' });
		top.createSpan({ cls: 'lu-feature-name', text: name });
		pill(top, { cls: 'lu-tag is-quiet', text: kind });
		if (size) pill(top, { cls: 'lu-tag is-quiet', text: size });
		const changes = bonusLines(traitBonuses(parts.map(p => p.text)));
		if (changes.length) {
			const chips = card.createDiv({ cls: 'lu-chips lu-origin-changes', attr: { 'aria-label': 'On your sheet' } });
			for (const c of changes) pill(chips, { cls: 'lu-chip', text: c });
		}
		for (const p of parts) if (p.text) renderRulesText(card.createDiv({ cls: 'lu-feature-text' }), p.name ? `**${p.name}.** ${p.text}` : p.text);
	}

	/** A row of equal segments (the keypad's), its thumb sliding to the one picked. */
	private segments(parent: HTMLElement, options: { value: string; label: string; sub?: string }[], value: string, set: (v: string) => void, key: string): HTMLElement {
		const seg = parent.createDiv({ cls: 'ev-seg lu-seg', attr: { role: 'radiogroup' } });
		const at = options.findIndex(o => o.value === value);
		options.forEach((o, i) => {
			const on = i === at;
			const b = seg.createEl('button', { cls: on ? 'is-on' : '', attr: { role: 'radio', 'aria-checked': String(on), 'data-k': `${key}-${o.value}` } });
			b.createSpan({ cls: 'lu-seg-label', text: o.label });
			if (o.sub) b.createSpan({ cls: 'lu-seg-sub', text: o.sub });
			b.addEventListener('click', () => { if (!on) set(o.value); });
		});
		if (at >= 0) slideThumb(seg, at, options.length);
		return seg;
	}

	// ------------------------------------------------------------------------
	// New character: the stat array, placed

	private renderStats(panel: HTMLElement): void {
		const d = this.d;
		const h = d.hero;
		const cls = d.cls;
		const stats = d.placement();
		const keys = keyStatsOf(cls);
		const suggested = assignStats(statArray(this.comp, h.array).values, cls);

		const arr = panel.createDiv({ cls: 'lu-field' });
		dialogLabel(arr, 'Array');
		this.segments(arr, statArrays(this.comp).map(a => ({ value: a.name, label: a.name, sub: a.values.map(plainMod).join(' ') })), statArray(this.comp, h.array).name, v => {
			h.array = v;
			h.stats = undefined;
			this.picked = null;
			this.refresh();
		}, 'array');

		const place = panel.createDiv({ cls: 'lu-field' });
		const label = dialogLabel(place, 'Stats', this.picked ? `Swap ${this.picked} with…` : 'Tap two to swap', 'lu-place-hint');
		label.el.addClass('lu-place-label');
		const sheet = place.createDiv({ cls: 'ev-sheet ns-sheet lu-sheet' });
		const row = sheet.createDiv({ cls: 'ns-stats lu-place-row eb-noswipe' });
		for (const stat of STATS) {
			const save = cls?.saves?.adv?.toUpperCase() === stat ? 'adv' : cls?.saves?.dis?.toUpperCase() === stat ? 'dis' : null;
			const key = keys.includes(stat);
			const cell = row.createDiv({ cls: `ns-stat lu-place${save ? ` is-${save}` : ''}${key ? ' is-key' : ''}${this.picked === stat ? ' is-picked' : ''}${this.swapped.includes(stat) ? ' is-swapped' : ''}` });
			const box = cell.createEl('button', {
				cls: 'ns-stat-box',
				attr: {
					'data-k': `stat-${stat}`, 'aria-pressed': String(this.picked === stat),
					'aria-label': `${STAT_NAME[stat]} ${fmtMod(stats[stat])}${key ? ', a key stat' : ''}${save === 'adv' ? ', advantaged save' : save === 'dis' ? ', disadvantaged save' : ''}`,
				},
			});
			const face = box.createSpan({ cls: 'ns-stat-face' });
			face.createSpan({ cls: 'ns-stat-value', text: plainMod(stats[stat]) });
			face.createSpan({ cls: 'ns-stat-label', text: stat });
			for (const dir of ['up', 'down'] as const) drawSvg(box, saveTriangle(dir), 22, 10, `ns-tri is-${dir}${(dir === 'up' ? save === 'adv' : save === 'dis') ? ' is-on' : ''}`);
			box.addEventListener('click', () => this.tapStat(stat));
			cell.createDiv({ cls: 'lu-key-mark', text: key ? 'Key' : '' });
		}
		this.swapped = [];

		const short = keyStatsShort(stats, cls);
		const bg = d.backgroundNote();
		const notes = place.createDiv({ cls: 'lu-place-notes' });
		if (short.length) {
			notes.createDiv({ cls: 'lu-warn', text: `${short.join(' and ')} ${short.length > 1 ? 'are key stats' : 'is a key stat'}: give ${short.length > 1 ? 'them' : 'it'} your highest numbers.` });
		}
		if (bg?.unmet) notes.createDiv({ cls: 'lu-warn', text: `${h.background}: ${bg.text.toLowerCase()}.` });
		if (STATS.some(k => stats[k] !== suggested[k])) {
			const reset = pill(notes, { tag: 'button', cls: 'lu-reset', icon: evIcon('undo'), text: 'Class’s placement', attr: { 'data-k': 'reset' } });
			reset.addEventListener('click', () => { h.stats = undefined; this.picked = null; this.refresh(); });
		}
	}

	/** Tap a stat, then another: they trade numbers. Tapping the first again lets it go. */
	private tapStat(stat: StatKey): void {
		if (!this.picked) this.picked = stat;
		else if (this.picked === stat) this.picked = null;
		else {
			this.d.hero.stats = swapStats(this.d.placement(), this.picked, stat);
			this.swapped = [this.picked, stat];
			this.picked = null;
		}
		this.refresh();
	}

	// ------------------------------------------------------------------------
	// Level up: what it brings

	private renderOverview(panel: HTMLElement): void {
		const d = this.d;
		const p = d.plans[0];
		this.stepHead(panel, `Level ${d.nextLevel}`);
		const gains = panel.createDiv({ cls: 'lu-gains' });
		const gain = (icon: EvIconName, text: string, tone = '') => pill(gains, { cls: `lu-gain ${tone}`.trim(), icon: evIcon(icon), text });
		gain('heart', `More HP (d${p?.hitDie ?? d.level?.s.hitDie})`, 'is-hp');
		gain('dice', '+1 Hit Die');
		if (p?.subclasses.length) gain('path', 'Your subclass', 'is-big');
		for (const g of d.groups) gain('list', `${g.name} ×${g.count}`);
		if (d.slots.length) gain('spell', 'Spells to learn');
		for (const inc of p?.stats ?? []) gain('trend-up', inc.count > 1 ? `+1 to ${inc.count} stats` : `+1 ${inc.options.join(' or ')}`);
		if (p?.boons.length) gain('gem', 'An Epic Boon', 'is-big');
		gain('target', 'Skill point');
		const feats = d.featuresNow();
		if (!feats.length) {
			panel.createDiv({ cls: 'lu-empty', text: d.level?.s.cls ? 'No new class features are listed for this level.' : 'Pick a class on the sheet to see what each level brings.' });
			return;
		}
		dialogLabel(panel, 'New features').el.addClass('lu-section-label');
		const list = panel.createDiv({ cls: 'lu-features' });
		for (const f of feats) this.featureCard(list, f);
	}

	private featureCard(parent: HTMLElement, f: { name: string; text: string; from?: string; level?: number }): void {
		const card = parent.createDiv({ cls: `lu-feature${f.from === 'subclass' ? ' is-subclass' : ''}` });
		const top = card.createDiv({ cls: 'lu-feature-top' });
		top.createSpan({ cls: 'lu-feature-name', text: f.name });
		if (f.from === 'subclass') pill(top, { cls: 'lu-tag', text: 'Subclass' });
		if (this.d.isNew && f.level) pill(top, { cls: 'lu-tag is-quiet', text: `Level ${f.level}` });
		renderRulesText(card.createDiv({ cls: 'lu-feature-text' }), f.text);
	}

	// ------------------------------------------------------------------------
	// Hit points

	private renderHp(panel: HTMLElement): void {
		const d = this.d;
		const n = d.gained.length;
		const die = d.gained[0]?.hitDie ?? 8;
		const avg = d.gained.reduce((a, p) => a + p.average, 0);
		const hp = d.hp;
		this.stepHead(panel, 'Hit points');
		const opts = panel.createDiv({ cls: 'lu-hp-options' });
		const card = (how: HpDraft['how'], icon: EvIconName, title: string) => {
			const c = opts.createDiv({ cls: `lu-hp-option${hp.how === how ? ' is-picked' : ''}`, attr: { role: 'button', tabindex: '0', 'aria-pressed': String(hp.how === how), 'data-k': `hp-${how}` } });
			setIcon(c.createDiv({ cls: 'lu-hp-icon' }), evIcon(icon));
			c.createDiv({ cls: 'lu-hp-title', text: title });
			return c;
		};

		// Roll ▲: two of the Hit Die, the higher kept, for each level.
		const roll = card('roll', 'dice', n > 1 ? `Roll ${n} × d${die} ▲` : `Roll d${die} ▲`);
		const dice = roll.createDiv({ cls: `lu-dice${n > 1 ? ' is-many' : ''}` });
		if (hp.how === 'roll' && hp.rolls.length === n) {
			for (const pair of hp.rolls) {
				const kept = pair.indexOf(Math.max(...pair));
				const g = dice.createSpan({ cls: 'lu-dice-pair' });
				pair.forEach((v, k) => dieShape(g, die, { value: v, cls: `lu-die${k === kept ? ' is-kept' : ' is-dropped'}` }));
			}
			roll.createDiv({ cls: 'lu-hp-value', text: `+${hp.rolls.reduce((a, r) => a + Math.max(...r), 0)}` });
			const more = roll.createEl('button', { cls: 'clickable-icon lu-hp-more', attr: { 'aria-label': 'Roll options' } });
			setIcon(more, evIcon('more'));
			more.addEventListener('click', (e) => {
				e.stopPropagation();
				const m = new Menu();
				m.addItem(it => it.setTitle('Roll again').setIcon('dices').onClick(() => { hp.rolls = []; doRoll(); }));
				m.addItem(it => it.setTitle('Clear roll').setIcon('rotate-ccw').onClick(() => { d.hp = { how: d.isNew ? 'average' : null, rolls: [], manual: hp.manual }; this.refresh(); }));
				const r = more.getBoundingClientRect();
				m.showAtPosition({ x: r.right, y: r.bottom });
			});
		} else {
			const g = dice.createSpan({ cls: 'lu-dice-pair' });
			dieShape(g, die, { cls: 'lu-die is-blank' });
			dieShape(g, die, { cls: 'lu-die is-blank' });
		}
		const doRoll = () => {
			if (hp.rolls.length === n) { hp.how = 'roll'; this.refresh(); return; } // one roll per level
			const who = d.who;
			if (n === 1) {
				const r = this.plugin.rollWithAdvantage(die, `${who} · Level ${d.gained[0].level} HP`);
				hp.rolls = [r.rolls];
			} else {
				hp.rolls = d.gained.map(() => [rollDie(die), rollDie(die)]);
				const total = hp.rolls.reduce((a, r) => a + Math.max(...r), 0);
				this.plugin.logRoll({ label: rollLabel(who, `Levels ${d.gained[0].level}–${d.gained[n - 1].level} HP`), expression: `${n} × 1d${die} ▲`, total, detail: hp.rolls.map(r => `[${r.join(', ')}] keep ${Math.max(...r)}`).join('; ') });
			}
			hp.how = 'roll';
			this.refresh();
		};

		// The flat bonus (Core Rules 3.3 "Hit Die Size" table).
		const flat = card('average', 'scales', 'Take the flat bonus');
		flat.createDiv({ cls: 'lu-hp-value', text: `+${avg}` });
		const doAvg = () => { hp.how = 'average'; this.refresh(); };

		// Rolled at the table: the kept die (or the total, over several levels).
		const man = card('manual', 'edit', n > 1 ? 'I rolled them' : 'I rolled it');
		const input = man.createEl('input', { type: 'number', cls: 'lu-hp-input', attr: { min: String(n), max: String(n * die), inputmode: 'numeric', placeholder: `${n}–${n * die}`, 'aria-label': n > 1 ? 'Your total' : 'Your roll', 'data-k': 'hp-input' } });
		input.value = hp.manual;
		const takeManual = () => {
			hp.manual = input.value;
			hp.how = d.manualTotal() !== null ? 'manual' : hp.how === 'manual' ? null : hp.how;
			if (d.isNew && hp.how === null) hp.how = 'average';
			man.toggleClass('is-invalid', !!input.value && d.manualTotal() === null);
			opts.querySelectorAll('.lu-hp-option').forEach(o => o.toggleClass('is-picked', o.getAttribute('data-k') === `hp-${hp.how}`));
			this.drawHpResult(result);
			this.ui?.changed();
		};
		input.addEventListener('input', takeManual);
		input.addEventListener('click', (e) => e.stopPropagation());
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && d.gain() !== null) this.next(); });

		const wire = (el: HTMLElement, fn: () => void) => {
			el.addEventListener('click', fn);
			el.addEventListener('keydown', (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(); } });
		};
		wire(roll, doRoll);
		wire(flat, doAvg);
		wire(man, () => { input.focus(); if (input.value) takeManual(); });

		const result = panel.createDiv({ cls: 'lu-hp-result' });
		this.drawHpResult(result);
	}

	private drawHpResult(el: HTMLElement): void {
		el.empty();
		const before = this.d.hpBefore();
		const g = this.d.gain();
		el.toggleClass('is-set', g !== null);
		dialogLabel(el, 'Max HP');
		const nums = el.createDiv({ cls: 'lu-hp-result-nums' });
		nums.createSpan({ cls: 'lu-hp-old', text: String(before) });
		setIcon(nums.createSpan({ cls: 'lu-hp-arrow' }), evIcon('arrow-right'));
		nums.createSpan({ cls: `lu-hp-new${g === null ? ' is-pending' : ''}`, text: g === null ? '—' : String(before + g) });
		const bar = el.createDiv({ cls: 'lu-hp-bar' });
		const total = before + (g ?? 0);
		bar.createDiv({ cls: 'lu-hp-bar-old' }).setCssProps({ '--w': `${(before / Math.max(1, total)) * 100}%` });
		bar.createDiv({ cls: 'lu-hp-bar-new' }).setCssProps({ '--w': `${((g ?? 0) / Math.max(1, total)) * 100}%` });
	}

	// ------------------------------------------------------------------------
	// Subclass

	private renderSubclass(panel: HTMLElement): void {
		const d = this.d;
		const subs = d.plans.find(p => p.subclasses.length)?.subclasses ?? [];
		const head = this.stepHead(panel, 'Choose your subclass');
		const seg = cluster(head, { joined: true, cls: 'lu-view-toggle', label: 'View' });
		for (const [v, label, icon] of [['cards', 'One at a time', 'tabs'], ['compare', 'Compare', 'list']] as const) {
			const b = pill(seg, { tag: 'button', icon: evIcon(icon), text: label, cls: `lu-view-btn${this.subclassView === v ? ' is-on' : ''}`, attr: { 'aria-pressed': String(this.subclassView === v) } });
			b.addEventListener('click', () => { this.subclassView = v; this.refresh(); });
		}
		const pick = (sc: Subclass) => {
			d.choices.subclass = d.choices.subclass === sc.name ? undefined : sc.name;
			this.rebuild();
		};
		if (this.subclassView === 'compare') { this.renderCompare(panel, subs, pick); return; }

		if (this.viewSub < 0 || this.viewSub >= subs.length) this.viewSub = Math.max(0, subs.findIndex(sc => sc.name === d.choices.subclass));
		const tabs = panel.createDiv({ cls: 'lu-sub-tabs', attr: { role: 'tablist', 'aria-label': 'Subclasses' } });
		subs.forEach((sc, k) => {
			const on = k === this.viewSub;
			const chosen = d.choices.subclass === sc.name;
			const tab = pill(tabs, { tag: 'button', icon: chosen ? evIcon('check') : undefined, text: splitTitle(sc.name).main, cls: `lu-sub-tab${on ? ' is-active' : ''}${chosen ? ' is-chosen' : ''}`, attr: { role: 'tab', 'aria-selected': String(on) } });
			tab.addEventListener('click', () => { this.viewSub = k; this.refresh(); });
		});

		const sc = subs[this.viewSub] ?? subs[0];
		if (!sc) return;
		const chosen = d.choices.subclass === sc.name;
		const view = panel.createDiv({ cls: `lu-sub-view${chosen ? ' is-chosen' : ''}` });
		const band = view.createDiv({ cls: 'lu-sub-band' });
		const titles = band.createDiv({ cls: 'lu-sub-titles' });
		const t = splitTitle(sc.name);
		if (t.lead) titles.createDiv({ cls: 'lu-sub-lead', text: t.lead });
		titles.createDiv({ cls: 'lu-sub-name', text: t.main });
		const meta = titles.createDiv({ cls: 'lu-sub-meta' });
		if (sc.story) pill(meta, { cls: 'lu-tag is-light', text: 'Story-based' });
		if (sc.draft) pill(meta, { cls: 'lu-tag is-light', text: 'Draft' });
		if (sc.complexity) {
			const cx = meta.createSpan({ cls: 'lu-complexity', attr: { 'aria-label': `Complexity ${sc.complexity} of 4` } });
			cx.createSpan({ cls: 'lu-complexity-label', text: 'Complexity' });
			for (let n = 1; n <= 4; n++) cx.createSpan({ cls: `lu-pip${n <= (sc.complexity ?? 0) ? ' is-on' : ''}` });
		}
		const choose = pill(band, { tag: 'button', icon: evIcon(chosen ? 'check' : 'plus'), text: chosen ? 'Chosen' : `Choose ${t.main}`, cls: `lu-sub-band-choose${chosen ? ' is-chosen' : ''}`, attr: { 'aria-pressed': String(chosen) } });
		choose.addEventListener('click', () => pick(sc));
		if (sc.flavor) band.createDiv({ cls: 'lu-sub-flavor', text: sc.flavor });

		const body = view.createDiv({ cls: 'lu-sub-body' });
		if (sc.intro) renderRulesText(body.createDiv({ cls: 'lu-sub-intro' }), sc.intro);
		const now = new Set(d.plans.map(p => p.level));
		const grid = body.createDiv({ cls: 'lu-sub-levels' });
		for (const lv of subclassTimeline(sc)) {
			const block = grid.createDiv({ cls: `lu-sub-level${now.has(lv.level) ? ' is-now' : ''}` });
			const lh = block.createDiv({ cls: 'lu-sub-level-head' });
			pill(lh, { cls: 'lu-tag lu-level-pill', text: `Level ${lv.level}` });
			if (now.has(lv.level)) pill(lh, { cls: 'lu-tag lu-now-pill', text: d.isNew ? 'Yours' : 'Now' });
			for (const f of lv.features) {
				const fe = block.createDiv({ cls: 'lu-sub-feat' });
				fe.createDiv({ cls: 'lu-feature-name', text: f.name });
				renderRulesText(fe.createDiv({ cls: 'lu-feature-text' }), f.text);
			}
		}
		if (!grid.childElementCount) grid.remove();
		renderSource(body, sc);
	}

	/** Every subclass side by side, level by level. */
	private renderCompare(panel: HTMLElement, subs: Subclass[], pick: (sc: Subclass) => void): void {
		const d = this.d;
		const wrap = panel.createDiv({ cls: 'lu-compare eb-noswipe' });
		const table = wrap.createEl('table');
		const head = table.createEl('thead').createEl('tr');
		head.createEl('th', { cls: 'lu-compare-corner', text: 'Level' });
		for (const sc of subs) {
			const th = head.createEl('th');
			th.createDiv({ cls: 'lu-compare-name', text: splitTitle(sc.name).main });
			if (sc.complexity) {
				const cx = th.createDiv({ cls: 'lu-complexity' });
				for (let n = 1; n <= 4; n++) cx.createSpan({ cls: `lu-pip${n <= (sc.complexity ?? 0) ? ' is-on' : ''}` });
			}
			const chosen = d.choices.subclass === sc.name;
			const b = pill(th, { tag: 'button', icon: chosen ? evIcon('check') : undefined, text: chosen ? 'Chosen' : 'Choose', cls: `lu-compare-choose${chosen ? ' is-chosen' : ''}` });
			b.addEventListener('click', () => pick(sc));
		}
		const now = new Set(d.plans.map(p => p.level));
		const levels = [...new Set(subs.flatMap(sc => subclassTimeline(sc).map(l => l.level)))].sort((a, b) => a - b);
		const body = table.createEl('tbody');
		for (const lv of levels) {
			const tr = body.createEl('tr', { cls: now.has(lv) ? 'is-now' : '' });
			tr.createEl('th', { cls: 'lu-compare-level', text: String(lv) });
			for (const sc of subs) {
				const td = tr.createEl('td', { cls: d.choices.subclass === sc.name ? 'is-chosen' : '' });
				for (const f of subclassTimeline(sc).find(l => l.level === lv)?.features ?? []) {
					const fe = td.createDiv({ cls: 'lu-sub-feat' });
					fe.createDiv({ cls: 'lu-feature-name', text: f.name });
					renderRulesText(fe.createDiv({ cls: 'lu-feature-text' }), f.text);
				}
			}
		}
	}

	// ------------------------------------------------------------------------
	// Picks from a list (Savage Arsenal, Sacred Decrees…), and spells

	private renderPick(panel: HTMLElement, g: PickGroup | undefined): void {
		if (!g) return;
		const d = this.d;
		const chosen = (d.choices.picks[g.name] ??= []);
		const known = d.knownFeatures();
		this.stepHead(panel, g.name, { have: chosen.length, need: g.count });
		if (d.isNew && g.from.length > 1) panel.createDiv({ cls: 'lu-from', text: g.from.map(f => `Level ${f.level}${f.count > 1 ? ` ×${f.count}` : ''}`).join(' · ') });
		if (g.group.intro) renderRulesText(panel.createDiv({ cls: 'lu-intro' }), g.group.intro);
		const grid = panel.createDiv({ cls: 'lu-options' });
		const full = chosen.length >= g.count;
		for (const o of g.group.options as RepeatableOption[]) {
			const times = chosen.filter(n => n === o.name).length;
			this.optionCard(grid, o, {
				taken: !o.repeatable && known.has(nameKey(o.name)),
				chosen: times > 0,
				times: o.repeatable ? times : undefined,
				full,
				toggle: () => {
					const at = chosen.indexOf(o.name);
					if (o.repeatable && !full) chosen.push(o.name);
					else if (at >= 0) chosen.splice(at, 1);
					else { if (full) chosen.shift(); chosen.push(o.name); }
					this.refresh();
				},
				less: o.repeatable && times > 0 ? () => { chosen.splice(chosen.indexOf(o.name), 1); this.refresh(); } : undefined,
			});
		}
	}

	private optionCard(grid: HTMLElement, o: { name: string; text?: string; cost?: string; requirement?: string; school?: string }, st: { taken: boolean; chosen: boolean; full: boolean; times?: number; toggle: () => void; less?: () => void }): void {
		const card = grid.createDiv({
			cls: `lu-option${st.chosen ? ' is-chosen' : ''}${st.taken ? ' is-taken' : ''}${st.full && !st.chosen ? ' is-dim' : ''}`,
			attr: { role: 'button', tabindex: st.taken ? '-1' : '0', 'aria-pressed': String(st.chosen), 'data-k': `opt-${o.name}` },
		});
		const top = card.createDiv({ cls: 'lu-option-top' });
		top.createDiv({ cls: 'lu-option-name', text: o.name });
		const tags = top.createDiv({ cls: 'lu-option-tags' });
		if (st.taken) pill(tags, { cls: 'lu-tag is-quiet', text: 'Known' });
		else if (o.cost) pill(tags, { cls: 'lu-tag', text: o.cost });
		if (o.school) pill(tags, { cls: 'lu-tag is-school', icon: schoolIcon(o.school), text: o.school });
		if (st.times !== undefined && st.times > 0) pill(tags, { cls: 'lu-tag is-count', text: `×${st.times}` });
		if (st.chosen) setIcon(top.createSpan({ cls: 'lu-option-check' }), evIcon('check'));
		if (o.requirement) card.createDiv({ cls: 'lu-option-req', text: o.requirement });
		renderRulesText(card.createDiv({ cls: 'lu-option-text' }), o.text ?? '');
		if (st.less) {
			const less = pill(card, { tag: 'button', cls: 'lu-option-less', icon: evIcon('minus'), text: 'One fewer' });
			less.addEventListener('click', (e) => { e.stopPropagation(); st.less?.(); });
		}
		if (st.taken) return;
		card.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a, button')) return; st.toggle(); });
		card.addEventListener('keydown', (e) => { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); st.toggle(); } });
	}

	private renderSpells(panel: HTMLElement): void {
		const d = this.d;
		const c = d.choices;
		const need = d.slots.reduce((a, s) => a + Math.min(s.count, s.options.length), 0);
		const have = d.slots.reduce((a, s) => a + Math.min(c.spells[s.key]?.length ?? 0, s.count), 0);
		this.stepHead(panel, 'Spells', { have, need });
		const known = new Set(d.baseSheet().spells.map(sp => nameKey(sp.name)));
		for (const g of d.granted) known.add(nameKey(g));
		for (const slot of d.slots) {
			const chosen = (c.spells[slot.key] ??= []);
			const box = panel.createDiv({ cls: 'lu-spell-box' });
			const label = dialogLabel(box, [d.isNew ? `Level ${slot.level}` : '', slot.feature, slot.school ?? ''].filter(Boolean).join(' · '), `${chosen.length} / ${Math.min(slot.count, slot.options.length)}`, 'lu-spell-count');
			label.el.addClass('lu-spell-label');
			const set = (name: string) => {
				const at = chosen.indexOf(name);
				if (at >= 0) chosen.splice(at, 1);
				else { if (chosen.length >= slot.count) chosen.shift(); chosen.push(name); }
				// A school chosen here changes what later picks offer ("each spell school you know").
				if (slot.kind === 'school') this.rebuild(); else this.refresh();
			};
			if (slot.kind === 'school' || slot.kind === 'utilities') {
				const chips = box.createDiv({ cls: 'lu-chips' });
				for (const sc of slot.options) {
					const on = chosen.includes(sc);
					const b = pill(chips, { tag: 'button', icon: schoolIcon(sc), text: sc, cls: `lu-chip lu-school${on ? ' is-on' : ''}`, attr: { 'aria-pressed': String(on), 'data-k': `${slot.key}-${sc}` } });
					b.addEventListener('click', () => set(sc));
				}
				if (!slot.options.length) box.createDiv({ cls: 'lu-empty', text: 'Every school you know is taken.' });
				// Every Utility Spell of the school chosen, to read.
				if (slot.kind === 'utilities') for (const sc of chosen) {
					const grid = box.createDiv({ cls: 'lu-options is-compact' });
					for (const name of utilitySpells(this.comp, sc)) this.spellCard(grid, name, { taken: known.has(nameKey(name)), chosen: true, full: true, toggle: () => undefined });
				}
			} else {
				const grid = box.createDiv({ cls: 'lu-options is-compact' });
				for (const name of slot.options) {
					this.spellCard(grid, name, { taken: known.has(nameKey(name)), chosen: chosen.includes(name), full: chosen.length >= slot.count, toggle: () => set(name) });
				}
			}
		}
		if (d.granted.length) {
			dialogLabel(panel, 'You also learn').el.addClass('lu-section-label');
			const chips = panel.createDiv({ cls: 'lu-chips' });
			for (const name of d.granted) pill(chips, { cls: 'lu-chip', icon: schoolIcon(this.comp.spell(name)?.school ?? ''), text: name });
		}
	}

	private spellCard(grid: HTMLElement, name: string, st: { taken: boolean; chosen: boolean; full: boolean; toggle: () => void }): void {
		const sp = this.comp.spell(name);
		this.optionCard(grid, { name, text: sp?.text, cost: sp?.actions, school: sp?.school }, st);
	}

	// ------------------------------------------------------------------------
	// Stat increases, the Epic Boon, skills

	private renderIncreases(panel: HTMLElement): void {
		const d = this.d;
		this.stepHead(panel, 'Stat increases');
		// Each increase shows the stat as it will be by then (a level 8 hero's second +1 DEX starts where the first left it).
		const running = { ...(d.isNew ? d.placement() : d.level!.s.stats) };
		for (const p of d.plans) for (const inc of p.stats) {
			const key = increaseKey(p.level, inc);
			const chosen = (d.choices.stats[key] ??= []);
			const box = panel.createDiv({ cls: 'lu-stat-box' });
			const label = dialogLabel(box, d.isNew ? `Level ${p.level} · ${inc.feature}` : inc.feature, `${chosen.length} / ${inc.count}`, `lu-stat-count${chosen.length >= inc.count ? ' is-done' : ''}`);
			label.el.addClass('lu-stat-label');
			const row = box.createDiv({ cls: 'lu-stats' });
			for (const k of inc.options) {
				const on = chosen.includes(k);
				const b = row.createEl('button', { cls: `lu-stat${on ? ' is-chosen' : ''}`, attr: { 'aria-pressed': String(on), 'data-k': `${key}-${k}` } });
				b.createDiv({ cls: 'lu-stat-key', text: k });
				const nums = b.createDiv({ cls: 'lu-stat-nums' });
				nums.createSpan({ cls: 'lu-stat-old', text: plainMod(running[k]) });
				setIcon(nums.createSpan({ cls: 'lu-stat-arrow' }), evIcon('arrow-right'));
				nums.createSpan({ cls: 'lu-stat-new', text: plainMod(running[k] + 1) });
				b.addEventListener('click', () => {
					const at = chosen.indexOf(k);
					if (at >= 0) chosen.splice(at, 1);
					else { if (chosen.length >= inc.count) chosen.shift(); chosen.push(k); }
					this.refresh();
				});
			}
			for (const k of chosen) running[k] += 1;
		}
	}

	private renderBoon(panel: HTMLElement): void {
		const d = this.d;
		const boons = d.plans.flatMap(p => p.boons);
		this.stepHead(panel, 'Epic Boon', { have: d.choices.boon ? 1 : 0, need: 1 });
		const known = d.knownFeatures();
		const grid = panel.createDiv({ cls: 'lu-options' });
		for (const b of boons) this.optionCard(grid, { name: b.name, text: b.text, requirement: b.requirement }, {
			taken: known.has(nameKey(b.name)),
			chosen: d.choices.boon === b.name,
			full: !!d.choices.boon,
			toggle: () => { d.choices.boon = d.choices.boon === b.name ? undefined : b.name; this.refresh(); },
		});
	}

	private renderSkills(panel: HTMLElement): void {
		const dr = this.d;
		const d = dr.choices;
		const budget = dr.skillBudget();
		const moves = dr.movesLeft();
		const head = this.stepHead(panel, 'Skills');
		const status = head.createDiv({ cls: 'lu-skill-status' });
		pill(status, { cls: `lu-skill-budget${budget > 0 ? ' is-open' : ''}`, icon: evIcon('plus'), text: `${budget} to place`, attr: { 'aria-label': `${budget} to place` } });
		if (!dr.isNew) pill(status, { cls: `lu-skill-move${moves ? '' : ' is-used'}`, icon: evIcon('arrows-down-up'), text: `${moves} ${moves === 1 ? 'move' : 'moves'} left` });
		if (Object.keys(d.skills).length) {
			const reset = pill(status, { tag: 'button', cls: 'lu-skill-reset', icon: evIcon('undo'), text: 'Reset' });
			reset.addEventListener('click', () => { d.skills = {}; this.refresh(); });
		}
		// Heroic Skills (Core Rules 3.3, optional): the GM may give 1–4 more points at level 1.
		if (dr.isNew) {
			const hs = panel.createDiv({ cls: 'lu-heroic' });
			dialogLabel(hs, 'Heroic Skills', dr.heroic ? `+${dr.heroic}` : 'None');
			const keys = hs.createDiv({ cls: 'ev-keys' });
			const minus = keys.createEl('button', { attr: { 'aria-label': 'One fewer Heroic Skill point', 'data-k': 'heroic-minus' } });
			setIcon(minus, evIcon('minus'));
			const plus = keys.createEl('button', { attr: { 'aria-label': 'One more Heroic Skill point', 'data-k': 'heroic-plus' } });
			setIcon(plus, evIcon('plus'));
			minus.disabled = dr.heroic <= 0;
			plus.disabled = dr.heroic >= HEROIC_MAX;
			minus.addEventListener('click', () => { dr.setHeroic(dr.heroic - 1); this.refresh(); });
			plus.addEventListener('click', () => { dr.setHeroic(dr.heroic + 1); this.refresh(); });
		}
		// Skilled Hero (the 3.1 class books' level 1 line): on as printed; a table that plays without it turns it off.
		const mods = skilledHeroMods(dr.cls);
		if (dr.isNew && mods.length) {
			const on = dr.hero.skilledHero !== false;
			const sh = panel.createDiv({ cls: 'lu-heroic lu-skilled' });
			dialogLabel(sh, 'Skilled Hero');
			renderSwitch(sh, { on, label: 'Skilled Hero', key: 'skilled', onChange: v => { dr.hero.skilledHero = v ? undefined : false; this.refresh(); } });
			// The class's spread, while it counts.
			if (on) {
				const chips = sh.createDiv({ cls: 'lu-chips lu-skilled-mods' });
				for (const m of mods) pill(chips, { cls: 'lu-chip', text: `${m.skill} ${fmtMod(m.value)}` });
			}
		}

		const before = dr.baseSheet();
		const after = dr.previewSheet();
		const list = panel.createDiv({ cls: 'lu-skill-list' });
		for (const sk of after.skills) {
			const delta = d.skills[sk.key] ?? 0;
			const points = before.skills.find(x => x.key === sk.key)?.points ?? 0;
			const row = list.createDiv({ cls: `lu-skill-row${delta > 0 ? ' is-up' : delta < 0 ? ' is-down' : ''}` });
			const label = row.createDiv({ cls: 'lu-skill-label' });
			label.createSpan({ cls: 'lu-skill-stat', text: sk.stat });
			label.createSpan({ cls: 'lu-skill-name', text: sk.name });
			const nums = row.createDiv({ cls: 'lu-stat-nums' });
			nums.createSpan({ cls: 'lu-stat-old', text: fmtMod(sk.total) });
			if (delta) {
				setIcon(nums.createSpan({ cls: 'lu-stat-arrow' }), evIcon('arrow-right'));
				nums.createSpan({ cls: 'lu-stat-new', text: fmtMod(sk.total + delta) });
			}
			const step = row.createDiv({ cls: 'ev-keys lu-skill-step' });
			// − takes back a placed point, or (levelling up) moves one off a skill you put points in.
			const canMinus = delta > 0 || (delta <= 0 && moves > 0 && points + delta > 0);
			const minus = step.createEl('button', { cls: 'lu-step-btn', attr: { 'aria-label': delta > 0 ? `Take the point back from ${sk.name}` : `Move a point off ${sk.name}`, 'data-k': `sk-${sk.key}-minus` } });
			setIcon(minus, evIcon('minus'));
			minus.disabled = !canMinus;
			const plus = step.createEl('button', { cls: 'lu-step-btn is-plus', attr: { 'aria-label': `Put a point in ${sk.name}`, 'data-k': `sk-${sk.key}-plus` } });
			setIcon(plus, evIcon('plus'));
			plus.disabled = !(delta < 0 || budget > 0);
			const set = (n: number) => { if (n) d.skills[sk.key] = n; else delete d.skills[sk.key]; this.refresh(); };
			minus.addEventListener('click', () => set(delta - 1));
			plus.addEventListener('click', () => set(delta + 1));
		}
	}

	// ------------------------------------------------------------------------
	// Review

	private renderReview(panel: HTMLElement): void {
		const dr = this.d;
		const c = dr.choices;
		this.stepHead(panel, 'Review');
		const list = panel.createDiv({ cls: 'lu-review' });
		const line = (icon: EvIconName, label: string, value: string, kind: HeroStepKind, group?: string, missing = false) => {
			const r = list.createEl('button', { cls: `lu-review-row${missing ? ' is-missing' : ''}` });
			setIcon(r.createSpan({ cls: 'lu-review-icon' }), evIcon(icon));
			r.createSpan({ cls: 'lu-review-label', text: label });
			r.createSpan({ cls: 'lu-review-value', text: value });
			setIcon(r.createSpan({ cls: 'lu-review-go' }), evIcon('chevron-right'));
			r.addEventListener('click', () => this.ui?.go(this.idOf(kind, group)));
		};
		const after = dr.previewSheet();
		if (dr.isNew) {
			const h = dr.hero;
			line('user', 'Hero', [h.name.trim() || 'No name yet', h.ancestry, h.className, h.background].filter(Boolean).join(' · '), 'hero', undefined, !h.name.trim() || !h.className);
			const st = dr.placement();
			line('chart', 'Stats', STATS.map(k => `${k} ${plainMod(st[k])}`).join(' · '), 'stats', undefined, keyStatsShort(st, dr.cls).length > 0);
			const gear = (dr.cls?.startingGear ?? []).filter(Boolean);
			line('backpack', 'Starting gear', h.gold ? `${startingGold(h.level)} gp` : gear.join(', ') || 'None', 'hero');
		}
		const g = dr.gain();
		if (dr.gained.length) {
			const before = dr.hpBefore();
			const how = dr.hp.how === 'roll' ? 'rolled' : dr.hp.how === 'average' ? 'flat bonus' : 'your roll';
			line('heart', 'Max HP', g === null ? 'Not set' : `${before} → ${before + g} (+${g}, ${how})`, 'hp', undefined, g === null);
			if (!dr.isNew) line('dice', 'Hit Dice', `${dr.level!.s.hitDiceMax} → ${dr.level!.s.hitDiceMax + dr.gained.length} d${dr.level!.s.hitDie}`, 'overview');
		}
		if (dr.plans.some(p => p.subclasses.length)) line('path', 'Subclass', c.subclass || 'Choose later', 'subclass', undefined, !c.subclass);
		for (const gp of dr.groups) line('list', gp.name, c.picks[gp.name]?.length ? c.picks[gp.name].join(', ') : 'Choose later', 'pick', gp.name, (c.picks[gp.name]?.length ?? 0) < gp.count);
		if (dr.slots.length) {
			const names = dr.slots.flatMap(s => c.spells[s.key] ?? []);
			const spells = this.list.find(s => s.kind === 'spells');
			line('spell', 'Spells', names.length ? names.join(', ') : 'Choose later', 'spells', undefined, !!spells && !dr.done(spells, this.current));
		}
		const incs = dr.plans.flatMap(p => p.stats.map(inc => ({ inc, chosen: c.stats[increaseKey(p.level, inc)] ?? [] })));
		if (incs.length) {
			const { base, raised } = dr.statLine(after);
			line('trend-up', 'Increases', raised.length ? raised.map(k => `${k} ${plainMod(base[k])} → ${plainMod(after.stats[k])}`).join(', ') : 'Not chosen', 'increase', undefined, incs.some(x => x.chosen.length < x.inc.count));
		}
		if (dr.plans.some(p => p.boons.length)) line('gem', 'Epic Boon', c.boon || 'Choose later', 'boon', undefined, !c.boon);
		const skills = Object.entries(c.skills).map(([k, n]) => { const sk = after.skills.find(x => x.key === k); return sk ? `${sk.name} ${fmtMod(sk.total)} → ${fmtMod(sk.total + n)}` : ''; }).filter(Boolean).join(', ');
		line('target', 'Skills', skills || (dr.skillBudget() ? 'Not placed' : 'No points'), 'skill', undefined, dr.skillBudget() !== 0);
		if (dr.isNew && skilledHeroMods(dr.cls).length) line('target', 'Skilled Hero', dr.hero.skilledHero === false ? 'Off' : 'On', 'skill');
		// Features that were a step of their own are in the list above already.
		if (!dr.isNew) {
			const stepped = new Set([...dr.plans.flatMap(p => p.picks.map(x => x.feature)), ...dr.plans.flatMap(p => p.stats.map(x => x.feature)), ...dr.slots.map(s => s.feature)]);
			const feats = dr.featuresNow().filter(f => !stepped.has(f.name));
			if (feats.length) {
				dialogLabel(panel, 'You also gain').el.addClass('lu-section-label');
				const fl = panel.createDiv({ cls: 'lu-features' });
				for (const f of feats) this.featureCard(fl, f);
			}
		}
	}

	// ------------------------------------------------------------------------
	// Finishing

	/** A moment of glory: the level bubble pops in, and a burst of confetti comes out from behind it. */
	private celebrate(): void {
		const d = this.d;
		const c = d.choices;
		const g = d.gain();
		const name = d.level?.s.name;
		this.ui?.conclude((el, close) => {
			const done = el.createDiv({ cls: 'lu-celebrate' });
			const canvas = done.createEl('canvas', { cls: 'lu-confetti', attr: { 'aria-hidden': 'true' } });
			const inner = done.createDiv({ cls: 'lu-celebrate-inner' });
			const bubble = inner.createDiv({ cls: 'lu-celebrate-level', text: String(d.nextLevel) });
			inner.createDiv({ cls: 'lu-celebrate-text', text: `${name} is now level ${d.nextLevel}!` });
			const gains = inner.createDiv({ cls: 'lu-celebrate-gains' });
			const chip = (icon: EvIconName, text: string) => pill(gains, { cls: 'lu-celebrate-chip', icon: evIcon(icon), text });
			if (g) chip('heart', `+${g} HP`);
			if (c.subclass) chip('path', c.subclass);
			for (const list of Object.values(c.picks)) for (const n of list) chip('sparkle', n);
			for (const list of Object.values(c.spells)) for (const n of list) chip('spell', n);
			for (const list of Object.values(c.stats)) for (const k of list) chip('trend-up', `+1 ${k}`);
			if (c.boon) chip('gem', c.boon);
			if (!gains.childElementCount) gains.remove();
			const ok = pill(inner, { tag: 'button', cls: 'ev-dialog-btn is-main mod-cta lu-celebrate-ok', text: 'Back to the sheet' });
			ok.addEventListener('click', close);
			if (!isTouch()) window.setTimeout(() => ok.focus(), 0);
			window.requestAnimationFrame(() => {
				const box = canvas.getBoundingClientRect();
				const b = bubble.getBoundingClientRect();
				this.stopShow = confettiBurst(canvas, accentPalette(done), { x: b.left + b.width / 2 - box.left, y: b.top + b.height / 2 - box.top, delayMs: 420 });
			});
		});
		new Notice(`${name} is now level ${d.nextLevel}.`);
	}
}

/** Nimble's wizards in core's builder: opened from New character and a sheet's Level up, never the kind bar. */
export function registerHeroWizards(): void {
	registerKind('nimble', 'character', { label: 'Character', icon: 'user-round', hidden: true }, (plugin, seed) => new HeroWizard(plugin, seed ?? {}));
	registerKind('nimble', 'level-up', { label: 'Level up', icon: 'trending-up', hidden: true }, (plugin, seed) => new HeroWizard(plugin, seed ?? {}));
}

/** New character: `initial` pre-fills it (a party member is `{ mine: false }`, a name typed elsewhere carries over). */
export function openNewCharacter(plugin: EmberVaultPlugin, folder?: string, onCreated?: (f: TFile) => void, initial: Partial<NewCharacterOptions> = {}): void {
	const where = folder ?? defaultCharacterFolder(plugin);
	openBuilder(plugin, { system: 'nimble', kind: 'character', seed: { make: { folder: where, onCreated, initial } } satisfies WizardSeed, sourcePath: where });
}

/** Level up: one level, from the sheet's Camp (or the party editor). */
export function openLevelUp(plugin: EmberVaultPlugin, s: CharacterSheet, mutate: LevelTarget['mutate'], fm: Frontmatter = {}, comp?: Compendium, sourcePath?: string): void {
	openBuilder(plugin, { system: 'nimble', kind: 'level-up', seed: { comp, level: { s, fm, mutate } } satisfies WizardSeed, sourcePath });
}
