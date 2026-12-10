// The encounter builder, for every game: the builder's frame (core/builder/frame.ts) with five steps. Plan names the
// fight and what it aims for, Monsters is the game's compendium with the fight beside it, Tune changes each monster
// (its stat block beside it) and offers edits that reach the aim, Notes is a page to write on with the block beside
// it, and Review says where it goes. What a monster is, how hard the fight is and the game's own controls come from
// the game's guide (GameSystem.encounterGuide); without one, names are typed and nothing is rated.

import { MarkdownView, Notice, setIcon } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import {
	BuilderUI, checkHead, createBuiltNote, EntityBuilder, fence, field, homeFolder, KindBuilder, openBuilder, Output, pill as verdictPill, registerKind, section, segmented, StepDef, textArea, textInput,
} from '../builder/frame';
import { EncounterDef, EncounterDefMonster, encounterBlockSource } from '../encounter-def';
import { evIcon } from '../icons';
import { pill, setPill } from '../pill';
import { placeBlock } from '../markdown';
import { partyLevels } from '../party-levels';
import { isTouch } from '../touch';
import type { EncounterGuide, EncounterHost, Foe, FoePicker, NotePrompt } from './guide';
import { drawMakes, makes } from './makes';
import { addFoe, applyChanges, describeChange, EncounterRating, foeCount, labelAt, setCount, withLabel } from './model';
import { startEncounterSound } from '../music/encounter';

export const ENCOUNTER_KIND = 'encounter';
const LANG = 'nimble-encounter';

/** What a fight's notes are usually about; a game adds its own. */
const PROMPTS: NotePrompt[] = [
	{ label: 'Setup', icon: 'eye' },
	{ label: 'Terrain', icon: 'map-pin' },
	{ label: 'Tactics', icon: 'target' },
	{ label: 'Goal', icon: 'flag' },
	{ label: 'Treasure', icon: 'treasure' },
];

/** Where a finished encounter goes. */
type Place = 'insert' | 'note' | 'run' | 'copy';

export interface EncounterSeed {
	def?: EncounterDef;
	/** The note it's for. */
	path: string;
	/** Put the block in a note: where the GM asked for it (a slash, the cursor), or, `end`, after what it says. */
	insert?: { into: string; write: (block: string) => void | Promise<void>; end?: boolean };
	/** Editing a block in a note: write it back. */
	save?: (def: EncounterDef) => void;
}

export class EncounterKind implements KindBuilder, EncounterHost {
	readonly kind = ENCOUNTER_KIND;
	readonly noun = 'encounter';
	readonly icon = 'swords';
	readonly side = { label: 'The fight', icon: 'swords' };
	readonly def: EncounterDef;
	readonly path: string;
	/** The difficulty the GM is going for. */
	aim?: string;
	place: Place;
	readonly edits: boolean;
	private guide: EncounterGuide;
	private at = 'plan';
	private ui: BuilderUI | null = null;
	private picker: FoePicker | null = null;
	private npcs: (() => void) | null = null;
	/** The monster whose stat block Tune shows. */
	private chosen: EncounterDefMonster | null = null;
	/** Each step's own redraw. Only the step on show is kept current; another is drawn again when it opens. */
	/** The monster being looked at: its stat block has the side. */
	private peeking: { name: string; written?: string } | null = null;
	/** It just opened: slide it in, once. */
	private peekNew = false;
	private untrap: (() => void) | null = null;
	private redraw = new Map<string, () => void>();
	private off: (() => void)[] = [];

	constructor(private plugin: EmberVaultPlugin, private seed: EncounterSeed) {
		this.path = seed.path;
		this.edits = !!seed.save;
		this.def = seed.def ? JSON.parse(JSON.stringify(seed.def)) as EncounterDef : { name: 'New encounter', party: plugin.settings.party.length > 0, monsters: [] };
		this.guide = plugin.system(seed.path).encounterGuide?.(plugin, seed.path) ?? {};
		const targets = this.targets();
		// An encounter being edited aims for what it is; a new one for the game's usual.
		const now = this.def.monsters.length ? this.guide.rate?.(this.def).label : undefined;
		this.aim = targets.find(t => t.label === now)?.label ?? targets.find(t => t.label === this.guide.aim)?.label ?? targets[Math.floor(targets.length / 2)]?.label;
		this.place = seed.insert && !seed.insert.end ? 'insert' : 'note';
		const again = () => this.changed();
		for (const ref of [plugin.events.on('party-changed', again)]) this.off.push(() => plugin.events.offref(ref));
	}

	destroy(): void {
		this.untrap?.();
		this.untrap = null;
		this.ui = null;
		this.picker?.unload();
		this.picker = null;
		this.off.forEach(f => f());
		this.off = [];
	}

	private targets() { return this.guide.targets?.() ?? []; }
	private rating(): EncounterRating | undefined { return this.guide.rate?.(this.def); }
	private foe(m: EncounterDefMonster): Foe | undefined { return this.guide.foe?.(m); }

	// ------------------------------------------------------------------------
	// EncounterHost

	add(foe: { name: string; written?: string }, count = 1): void {
		const ex = this.def.monsters.find(m => m.name.toLowerCase() === foe.name.toLowerCase());
		if (count < 0) { if (ex) setCount(this.def, ex, ex.count + count); } else addFoe(this.def, foe, count);
		this.changed();
	}

	countOf(name: string): number {
		return this.def.monsters.filter(m => m.name.toLowerCase() === name.toLowerCase()).reduce((n, m) => n + m.count, 0);
	}

	difficulty(): string | undefined { return foeCount(this.def) ? this.rating()?.label : undefined; }

	withAdded(foe: { name: string; written?: string }, count = 1): EncounterRating | undefined {
		const m = { ...foe, count };
		if (!this.guide.rate || !this.foe(m) || this.guide.counts?.(m) === false) return undefined;
		const def = { ...this.def, monsters: this.def.monsters.map(x => ({ ...x })) };
		addFoe(def, foe, count);
		return this.guide.rate(def);
	}

	peeked(): string | undefined { return this.peeking?.name; }

	/** Look at a monster's stat block beside the step; the same one again goes back to the fight. */
	peek(foe: { name: string; written?: string }): void {
		if (this.peeking?.name.toLowerCase() === foe.name.toLowerCase()) { this.unpeek(); return; }
		this.peeking = { name: foe.name, written: foe.written };
		this.peekNew = true;
		this.untrap ??= this.ui?.onEscape(() => this.unpeek()) ?? null;
		this.ui?.openSide(true);
		this.looked();
	}

	private unpeek(): void {
		if (!this.peeking) return;
		this.peeking = null;
		this.untrap?.();
		this.untrap = null;
		this.looked();
	}

	/** What's being looked at changed: the rows mark it and the side draws it. */
	private looked(): void {
		this.picker?.update();
		this.npcs?.();
		this.ui?.changed();
	}

	sideClosed(): void { this.unpeek(); }

	changed(): void {
		if (this.chosen && !this.def.monsters.includes(this.chosen)) this.chosen = null;
		this.redraw.get(this.at)?.();
		this.picker?.update();
		this.npcs?.();
		this.ui?.changed();
	}

	// ------------------------------------------------------------------------
	// KindBuilder

	steps(): StepDef[] {
		const own = (after: string) => (this.guide.steps ?? []).filter(s => s.after === after);
		return [
			{ id: 'plan', label: 'Plan', icon: 'target' }, ...own('plan'),
			{ id: 'monsters', label: 'Monsters', icon: 'skull' }, ...own('monsters'),
			{ id: 'tune', label: 'Tune', icon: 'sliders' }, ...own('tune'),
			{ id: 'notes', label: 'Notes', icon: 'note' }, ...own('notes'),
			{ id: 'review', label: 'Review', icon: 'check-check' },
		].map(({ id, label, icon }) => ({ id, label, icon }));
	}

	renderStep(id: string, panel: HTMLElement, ui: BuilderUI): void {
		this.ui = ui;
		panel.addClass('xb-panel', `xb-${id}`);
		if (id === 'plan') this.renderPlan(panel, ui);
		else if (id === 'monsters') this.renderMonsters(panel);
		else if (id === 'tune') this.renderTune(panel);
		else if (id === 'notes') this.renderNotes(panel, ui);
		else if (id === 'review') this.renderReview(panel);
		else this.guide.steps?.find(s => s.id === id)?.render(panel, this, ui);
	}

	onStep(step: string, panel: HTMLElement): void {
		this.at = step;
		this.unpeek();
		this.ui?.openSide(false);
		if (step === 'tune') this.chosen ??= this.def.monsters[0] ?? null;
		this.redraw.get(step)?.();
		if (isTouch()) return;
		// After the slide, so the browser doesn't scroll the carousel to the field.
		if (step === 'monsters') window.setTimeout(() => { if (this.at === 'monsters') this.picker?.focus(); }, 360);
		if (step === 'notes') window.setTimeout(() => { if (this.at === 'notes') panel.querySelector('textarea')?.focus({ preventScroll: true }); }, 360);
	}

	missing(): string | null {
		if (!this.def.name.trim()) return 'Name the encounter first.';
		if (this.place === 'run' && !this.def.monsters.some(m => this.foe(m))) return 'Add a monster to run it.';
		return null;
	}

	missingStep(): string { return this.def.name.trim() ? 'monsters' : 'plan'; }

	output(): Output {
		const def = { ...this.def, name: this.def.name.trim() || 'Encounter', notes: this.def.notes?.trim() || undefined };
		return { lang: LANG, body: encounterBlockSource(def), name: def.name, frontmatter: {}, folder: homeFolder(this.plugin, 'Encounters', 'Encounters') };
	}

	/** Where a new note goes, said short: "The Old Quarter / Encounters". */
	private home(): string {
		return `In ${this.output().folder.split('/').slice(-2).join(' / ')}`;
	}

	verb(): string {
		if (this.edits) return 'Save';
		return { insert: 'Insert', note: 'Create', run: 'Run', copy: 'Copy' }[this.place];
	}

	/** Finish where the Review step says. */
	async finish(out: Output): Promise<boolean> {
		if (this.seed.save) { this.seed.save({ ...this.def, name: out.name, notes: this.def.notes?.trim() || undefined }); return true; }
		const block = fence(out.lang, out.body);
		switch (this.place) {
			case 'run': {
				const def = { ...this.def, name: out.name };
				const ok = await this.guide.run?.(def) ?? false;
				if (ok) void startEncounterSound(this.plugin, def, this.seed.path);
				return ok;
			}
			case 'copy':
				await navigator.clipboard.writeText(`${block}\n`);
				new Notice(`Copied ${out.name}`);
				return true;
			case 'insert':
				if (this.seed.insert) { await this.seed.insert.write(block); return true; }
		}
		const file = await createBuiltNote(this.plugin, out, block);
		await this.plugin.app.workspace.getLeaf(false).openFile(file);
		new Notice(`Created ${file.path}.`);
		return true;
	}

	// ------------------------------------------------------------------------
	// The side: how hard it is, then the fight, a stat block or the block

	renderCheck(el: HTMLElement): void {
		el.addClass('xb-check');
		const r = this.rating();
		if (!r) return;
		const any = foeCount(this.def) > 0;
		const head = checkHead(el, { kicker: 'Difficulty', value: any ? r.label : 'No fight yet' });
		const v = this.verdict(r);
		if (v) verdictPill(head, v.text, `eb-verdict tone-${v.tone}`);
		const meter = el.createDiv({ cls: 'xb-meter', attr: { role: 'img', 'aria-label': `${r.label}: ${r.total}` } });
		// Each difficulty is a stretch of the bar; the fight fills it from the left.
		const bands = r.bands;
		bands.forEach((b, i) => {
			const to = bands[i + 1]?.from ?? r.max;
			const part = meter.createDiv({ cls: `xb-band${b.label && b.label === this.aim ? ' is-aim' : ''}${any && b.label === r.label ? ' is-here' : ''}` });
			part.setCssProps({ '--w': String(Math.max(0.01, to - b.from)), '--fill': `${Math.max(0, Math.min(1, (r.share - b.from) / (to - b.from))) * 100}%` });
			part.createDiv({ cls: 'xb-band-bar' });
			part.createSpan({ cls: 'xb-band-label', text: b.label });
		});
		const line = el.createDiv({ cls: 'xb-total' });
		line.createSpan({ text: r.total });
	}

	private verdict(r: EncounterRating): { text: string; tone: 'ok' | 'high' | 'low' } | null {
		if (!foeCount(this.def) || !this.aim) return null;
		if (r.label === this.aim) return { text: 'On target', tone: 'ok' };
		const order = r.bands.map(b => b.label);
		const over = order.indexOf(r.label) > order.indexOf(this.aim);
		return { text: `${over ? 'Over' : 'Under'} ${this.aim}`, tone: over ? 'high' : 'low' };
	}

	checkChip(): { text: string; tone: 'ok' | 'high' | 'low' | 'none' } {
		const r = this.rating();
		if (!r || !foeCount(this.def)) return { text: '', tone: 'none' };
		return { text: r.label, tone: this.verdict(r)?.tone ?? 'ok' };
	}

	renderPreview(el: HTMLElement): void {
		if (this.peeking) { this.renderPeek(el, this.peeking); return; }
		el.toggleClass('is-block', this.at === 'notes' || this.at === 'review');
		if (this.at === 'tune' && this.chosen) {
			const f = this.foe(this.chosen);
			if (f?.statblock) { f.statblock(el); return; }
		}
		if ((this.at === 'notes' || this.at === 'review') && this.guide.preview) {
			this.guide.preview(el, { ...this.def, name: this.def.name.trim() || 'Encounter' });
			return;
		}
		this.renderRoster(el);
	}

	/** A stat block in the side: back to the fight, and add it (or change how many) without leaving it. */
	private renderPeek(el: HTMLElement, foe: { name: string; written?: string }): void {
		const line = this.def.monsters.find(m => m.name.toLowerCase() === foe.name.toLowerCase());
		const f = this.foe(line ?? { ...foe, count: 1 });
		const head = el.createDiv({ cls: 'xb-peek-head' });
		const back = pill(head, { tag: 'button', cls: 'xb-chip xb-peek-back', icon: evIcon('chevron-left'), text: 'The fight' });
		back.addEventListener('click', () => this.unpeek());
		if (line) this.counter(head, line);
		else {
			const add = pill(head, { tag: 'button', cls: 'xb-chip is-main xb-peek-add', icon: evIcon('plus'), text: 'Add' });
			add.addEventListener('mousedown', (e) => e.preventDefault()); // keep typing in the search
			add.addEventListener('click', () => this.add(foe));
		}
		const body = el.createDiv({ cls: `xb-peek${this.peekNew ? ' is-new' : ''}` });
		if (this.peekNew) el.scrollTop = 0;
		this.peekNew = false;
		if (f?.statblock) f.statblock(body);
		else body.createDiv({ cls: 'xb-empty', text: `No stat block for ${foe.name}` });
	}

	/** The eye on a monster's row. Nothing to see for a name nobody knows. */
	private eye(row: HTMLElement, m: EncounterDefMonster, f: Foe | undefined): void {
		if (!f?.statblock) return;
		// With the count's keys when there are any, so the two wrap together.
		const on = this.peeking?.name.toLowerCase() === m.name.toLowerCase();
		const b = row.createEl('button', { cls: `xb-eye${on ? ' is-on' : ''}`, attr: { 'aria-label': 'Stat block', 'aria-pressed': String(on) } });
		setIcon(b, evIcon('eye'));
		row.prepend(b);
		b.addEventListener('mousedown', (e) => e.preventDefault());
		b.addEventListener('click', (e) => { e.stopPropagation(); this.peek(m); });
	}

	/** The fight beside the list: every monster with its count, in easy reach. */
	private renderRoster(el: HTMLElement): void {
		const n = foeCount(this.def);
		const head = el.createDiv({ cls: 'xb-roster-head' });
		head.createSpan({ cls: 'xb-label', text: 'In this fight' });
		if (n) head.createSpan({ cls: 'xb-roster-n', text: `${n} ${n === 1 ? 'monster' : 'monsters'}` });
		if (!n) {
			const empty = el.createDiv({ cls: 'xb-empty' });
			setIcon(empty.createSpan({ cls: 'xb-empty-icon', attr: { 'aria-hidden': 'true' } }), evIcon('skull'));
			empty.createSpan({ text: 'No monsters yet' });
			return;
		}
		const list = el.createDiv({ cls: 'xb-roster' });
		for (const m of this.def.monsters) {
			const row = list.createDiv({ cls: 'xb-foe' });
			const f = this.foeHead(row, m);
			this.eye(this.counter(row, m), m, f);
			// The row itself opens it too: there's nothing else a click there could mean.
			if (f?.statblock) { row.addClass('can-peek'); row.addEventListener('click', () => this.peek(m)); }
		}
	}

	/** A monster's badge, name and facts. */
	private foeHead(row: HTMLElement, m: EncounterDefMonster): Foe | undefined {
		const f = this.foe(m);
		const badge = row.createSpan({ cls: `xb-badge ev-cmpx-row-badge is-level ${f?.badgeCls ?? ''}`.trim() });
		badge.createSpan({ cls: 'xb-badge-text', text: f?.badge || '?' });
		if (f?.badgeTitle) badge.setAttr('title', f.badgeTitle);
		const t = row.createDiv({ cls: 'xb-foe-text' });
		t.createDiv({ cls: `xb-foe-name${this.guide.foe && !f ? ' is-missing' : ''}`, text: f?.name ?? m.name });
		const facts = !this.guide.foe ? [] : f ? [...f.facts, ...(f.worth ? [f.worth] : [])] : ['Not in the bestiary or your notes'];
		if (facts.length) t.createDiv({ cls: 'xb-foe-facts', text: facts.join(' · ') });
		return f;
	}

	private counter(row: HTMLElement, m: EncounterDefMonster): HTMLElement {
		const keys = row.createDiv({ cls: 'xb-keys' });
		const key = (icon: 'minus' | 'plus' | 'trash', label: string, run: () => void) => {
			const b = keys.createEl('button', { cls: 'xb-key', attr: { 'aria-label': label } });
			setIcon(b, evIcon(icon));
			b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
		};
		// The last one's minus is a bin: it takes the line out.
		if (m.count > 1) key('minus', `One fewer ${m.name}`, () => { setCount(this.def, m, m.count - 1); this.changed(); });
		else key('trash', `Remove ${m.name}`, () => { setCount(this.def, m, 0); this.changed(); });
		keys.createSpan({ cls: 'xb-n', text: String(m.count) });
		key('plus', `One more ${m.name}`, () => { setCount(this.def, m, m.count + 1); this.changed(); });
		return keys;
	}

	// ------------------------------------------------------------------------
	// Plan

	private renderPlan(panel: HTMLElement, ui: BuilderUI): void {
		section(panel, 'What\'s the fight?');
		const name = field(panel, 'Name', { wide: true });
		const input = textInput(name.control, { value: this.def.name, placeholder: 'Goblin ambush', labelledBy: name.labelId, label: 'Name', words: true, cls: 'xb-name', onInput: (v) => { this.def.name = v; ui.changed(); } });
		// A new one is named by typing over its placeholder name.
		input.addEventListener('focus', () => { if (input.value === 'New encounter') input.select(); });

		const aims = this.targets().length ? field(panel, 'Aim for', { wide: true }) : null;
		const drawAims = () => { if (aims) this.renderAims(aims.control, aims.labelId, true); };

		const who = field(panel, 'Party', { wide: true, cls: 'xb-party-field' });
		const party = who.control.createDiv({ cls: 'xb-party' });
		const drawParty = () => {
			party.empty();
			const heroes = this.plugin.settings.party;
			if (heroes.length) {
				for (const h of heroes) {
					const p = pill(party, { icon: evIcon('user'), text: h.name, cls: 'xb-hero' });
					p.createSpan({ cls: 'xb-hero-lvl ev-pill-text', text: `Lvl ${h.level || 1}` });
				}
			} else {
				const levels = partyLevels(this.plugin);
				party.createSpan({ cls: 'xb-party-none', text: this.guide.party?.() ?? `${levels.length} level-${levels[0] ?? 1} heroes` });
				const set = pill(party, { tag: 'button', cls: 'xb-chip xb-party-set', icon: evIcon('user-plus'), text: 'Set up the party' });
				set.addEventListener('click', () => this.plugin.openParty());
			}
		};
		const join = pill(panel, { tag: 'button', cls: 'xb-chip xb-join', attr: { role: 'switch' } });
		const drawJoin = () => {
			setPill(join, { icon: evIcon(this.def.party ? 'check' : 'users'), text: 'Add the party when run' });
			join.toggleClass('is-on', this.def.party);
			join.setAttr('aria-checked', String(this.def.party));
		};
		join.addEventListener('click', () => { this.def.party = !this.def.party; drawJoin(); ui.changed(); });

		const draw = () => { drawAims(); drawParty(); drawJoin(); };
		this.redraw.set('plan', draw);
		draw();
	}

	/** The difficulties to aim for, one picked; with what each has to spend when there's room for it. */
	private renderAims(parent: HTMLElement, labelId: string, budgets: boolean): void {
		parent.empty();
		const row = parent.createDiv({ cls: `xb-aims${budgets ? '' : ' is-compact'}`, attr: { role: 'radiogroup', 'aria-labelledby': labelId } });
		for (const t of this.targets()) {
			const on = t.label === this.aim;
			const b = row.createEl('button', { cls: `xb-aim${on ? ' is-active' : ''}`, attr: { role: 'radio', 'aria-checked': String(on), 'data-aim': t.label } });
			b.createSpan({ cls: 'xb-aim-label eb-t', text: t.label });
			if (budgets) b.createSpan({ cls: 'xb-aim-budget', text: t.budget });
			b.addEventListener('click', () => { this.aim = t.label; this.changed(); });
		}
	}

	// ------------------------------------------------------------------------
	// Monsters

	private renderMonsters(panel: HTMLElement): void {
		this.picker?.unload();
		this.picker = null;
		this.npcs = null;
		const people = this.people();
		const top = panel.createDiv({ cls: 'xb-sources' });
		const list = panel.createDiv({ cls: 'xb-browse eb-noswipe' });
		const folk = panel.createDiv({ cls: 'xb-people eb-noswipe' });
		if (this.guide.picker) {
			this.picker = this.guide.picker(list, this);
			this.picker.load();
		} else this.renderTyped(list);
		if (!people.length || !this.ui) { top.remove(); folk.remove(); return; }
		let on = 'monsters';
		const draw = () => { list.toggle(on === 'monsters'); folk.toggle(on === 'npcs'); };
		segmented(top, [{ value: 'monsters', label: 'Monsters', icon: 'skull' }, { value: 'npcs', label: 'NPCs', icon: 'user' }], () => on, (v) => { on = v; draw(); }, { label: 'Add from', ui: this.ui, cls: 'is-compact' });
		this.npcs = () => {
			folk.empty();
			for (const p of people) {
				const m = { name: p.name, written: p.written, count: 1 };
				const n = this.countOf(p.name);
				const row = folk.createDiv({ cls: `xb-foe xb-person${n ? ' is-in' : ''}` });
				const f = this.foeHead(row, m);
				const then = this.withAdded(m);
				const text = row.querySelector<HTMLElement>('.xb-foe-text');
				if (then && text) drawMakes(text.createSpan(), makes(then, this.difficulty(), `1 × ${f?.name ?? p.name}`));
				const line = this.def.monsters.find(x => x.name.toLowerCase() === p.name.toLowerCase());
				if (line) this.eye(this.counter(row, line), m, f);
				else {
					const keys = row.createDiv({ cls: 'xb-keys' });
					this.eye(keys, m, f);
					const add = pill(keys, { tag: 'button', cls: 'xb-chip', icon: evIcon('plus'), text: 'Add' });
					add.addEventListener('click', () => this.add(m));
				}
			}
		};
		this.npcs();
		draw();
	}

	/** The campaign's NPCs with stats to fight with. */
	private people(): { name: string; written: string }[] {
		const { app, campaigns } = this.plugin;
		const out: { name: string; written: string }[] = [];
		for (const n of campaigns.npcs) {
			if (!this.plugin.canSee(n.path, this.path || undefined)) continue;
			const file = app.vault.getFileByPath(n.path);
			if (!file) continue;
			const link = app.metadataCache.fileToLinktext(file, this.path, true);
			const written = `[[${link}]]`;
			if (this.foe({ name: link, written, count: 1 })?.npc) out.push({ name: link, written });
		}
		return out.sort((a, b) => a.name.localeCompare(b.name));
	}

	/** A game with no compendium to offer: names, typed. */
	private renderTyped(el: HTMLElement): void {
		const f = field(el, 'Add a monster', { wide: true });
		const input = textInput(f.control, { placeholder: 'Goblin', labelledBy: f.labelId, label: 'Add a monster', words: true, onInput: () => {} });
		const add = () => { const v = input.value.trim(); if (!v) return; this.add({ name: v }); input.value = ''; input.focus(); };
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); add(); } }, { capture: true });
		pill(f.control, { tag: 'button', cls: 'xb-chip', icon: evIcon('plus'), text: 'Add' }).addEventListener('click', add);
	}

	// ------------------------------------------------------------------------
	// Tune

	private renderTune(panel: HTMLElement): void {
		const body = panel.createDiv({ cls: 'xb-tune-body' });
		const draw = () => {
			body.empty();
			section(body, 'Tune the fight');
			if (!this.def.monsters.length) {
				const empty = body.createDiv({ cls: 'xb-empty' });
				empty.createSpan({ text: 'No monsters yet' });
				pill(empty, { tag: 'button', cls: 'xb-chip', icon: evIcon('skull'), text: 'Add monsters' }).addEventListener('click', () => this.ui?.go('monsters'));
				return;
			}
			const list = body.createDiv({ cls: 'xb-tune-list' });
			for (const m of this.def.monsters) {
				const card = list.createDiv({ cls: `xb-tune-card${m === this.chosen ? ' is-chosen' : ''}`, attr: { 'data-foe': m.name } });
				const row = card.createDiv({ cls: 'xb-foe' });
				const f = this.foeHead(row, m);
				// Beside the steps, the chosen card's stat block is already on show; on a phone the eye opens it.
				const keys = this.counter(row, m);
				if (this.ui?.phone) this.eye(keys, m, f);
				if (this.guide.tune) {
					const own = card.createDiv({ cls: 'xb-tune-own' });
					this.guide.tune(own, m, this);
					if (!own.hasChildNodes()) own.remove();
				}
				card.addEventListener('click', () => {
					if (this.chosen === m) return;
					this.chosen = m;
					list.querySelectorAll('.xb-tune-card').forEach(c => c.toggleClass('is-chosen', c === card));
					this.ui?.changed();
				});
			}
			this.renderSuggestions(body);
			const warnings = this.rating()?.warnings ?? [];
			if (warnings.length) {
				const box = body.createDiv({ cls: 'xb-warnings' });
				for (const w of warnings) {
					const line = box.createDiv({ cls: 'xb-warning' });
					setIcon(line.createSpan({ cls: 'xb-warning-icon', attr: { 'aria-hidden': 'true' } }), evIcon('warning'));
					line.createSpan({ text: w });
				}
			}
		};
		this.redraw.set('tune', draw);
		draw();
	}

	private renderSuggestions(el: HTMLElement): void {
		if (!this.guide.suggest || !this.targets().length || !this.aim) return;
		const box = el.createDiv({ cls: 'xb-suggest' });
		const f = field(box, 'Bring it to', { wide: true });
		this.renderAims(f.control, f.labelId, false);
		const list = box.createDiv({ cls: 'xb-suggest-list' });
		const r = this.rating();
		if (r?.label === this.aim) { list.createDiv({ cls: 'xb-suggest-none', text: `It's ${this.aim} now.` }); return; }
		const ideas = this.guide.suggest(this.def, this.aim);
		if (!ideas.length) { list.createDiv({ cls: 'xb-suggest-none', text: `No small change makes it ${this.aim}.` }); return; }
		for (const s of ideas) {
			const b = list.createEl('button', { cls: 'xb-idea' });
			setIcon(b.createSpan({ cls: 'xb-idea-icon', attr: { 'aria-hidden': 'true' } }), evIcon('swap'));
			b.createSpan({ cls: 'xb-idea-text', text: s.changes.map((c, i) => { const t = describeChange(c); return i ? t[0].toLowerCase() + t.slice(1) : t; }).join(', ') });
			b.createSpan({ cls: 'xb-idea-share', text: s.worth });
			b.addEventListener('click', () => { applyChanges(this.def, s.changes); this.changed(); });
		}
	}

	// ------------------------------------------------------------------------
	// Notes

	private renderNotes(panel: HTMLElement, ui: BuilderUI): void {
		section(panel, 'Notes');
		const chips = panel.createDiv({ cls: 'xb-prompts' });
		const area = textArea(panel, { value: this.def.notes ?? '', rows: 12, label: 'Notes', placeholder: 'What the heroes see, where everyone stands, how it might end…', onInput: (v) => { this.def.notes = v; draw(); ui.changed(); } });
		area.addClass('xb-notes-area', 'eb-noswipe');
		const draw = () => {
			chips.empty();
			for (const p of [...PROMPTS, ...(this.guide.prompts ?? [])]) {
				const there = labelAt(this.def.notes ?? '', p.label) >= 0;
				const b = pill(chips, { tag: 'button', cls: `xb-chip${there ? ' is-on' : ''}`, icon: evIcon(there ? 'check' : 'plus'), text: p.label });
				// Keep the cursor's place: focus moves by what the click does.
				b.addEventListener('mousedown', (e) => e.preventDefault());
				b.addEventListener('click', () => {
					const { text, at } = withLabel(area.value, p.label);
					area.value = text;
					this.def.notes = text;
					area.focus({ preventScroll: true });
					area.setSelectionRange(at, at);
					draw();
					ui.changed();
				});
			}
		};
		draw();
	}

	// ------------------------------------------------------------------------
	// Review

	private renderReview(panel: HTMLElement): void {
		const body = panel.createDiv({ cls: 'xb-review-body' });
		const draw = () => {
			body.empty();
			section(body, this.edits ? 'Ready to save' : 'Where does it go?');
			if (!this.edits) {
				const places: { id: Place; icon: 'arrow-right' | 'file' | 'play' | 'copy'; label: string; sub: string }[] = [];
				if (this.seed.insert) places.push({ id: 'insert', icon: 'arrow-right', label: 'This note', sub: this.seed.insert.end ? `At the end of ${this.seed.insert.into}` : this.seed.insert.into });
				places.push({ id: 'note', icon: 'file', label: 'A new note', sub: this.home() });
				if (this.guide.run) places.push({ id: 'run', icon: 'play', label: 'Run it now', sub: 'Straight to the tracker' });
				places.push({ id: 'copy', icon: 'copy', label: 'Clipboard', sub: 'Paste it anywhere' });
				const list = body.createDiv({ cls: 'xb-places', attr: { role: 'radiogroup' } });
				for (const p of places) {
					const on = p.id === this.place;
					const b = list.createEl('button', { cls: `xb-place${on ? ' is-active' : ''}`, attr: { role: 'radio', 'aria-checked': String(on), 'data-place': p.id } });
					setIcon(b.createSpan({ cls: 'xb-place-icon', attr: { 'aria-hidden': 'true' } }), evIcon(p.icon));
					const t = b.createDiv({ cls: 'xb-place-text' });
					t.createDiv({ cls: 'xb-place-label', text: p.label });
					t.createDiv({ cls: 'xb-place-sub', text: p.sub });
					b.addEventListener('click', () => { this.place = p.id; draw(); this.ui?.changed(); });
				}
			}
			const r = this.rating();
			const missing = this.guide.foe ? this.def.monsters.filter(m => !this.foe(m)).map(m => m.name) : [];
			const notes = [...(missing.length ? [`Not found: ${missing.join(', ')}`] : []), ...(r?.warnings ?? [])];
			if (!this.def.monsters.length) notes.unshift('No monsters yet');
			if (notes.length) {
				const box = body.createDiv({ cls: 'xb-warnings' });
				box.createDiv({ cls: 'xb-label', text: 'Worth a look' });
				for (const w of notes) {
					const line = box.createDiv({ cls: 'xb-warning' });
					setIcon(line.createSpan({ cls: 'xb-warning-icon', attr: { 'aria-hidden': 'true' } }), evIcon('warning'));
					line.createSpan({ text: w });
				}
			}
		};
		this.redraw.set('review', draw);
		draw();
	}
}

// ----------------------------------------------------------------------------
// Ways in

/** Every game has an encounter builder; a game's guide makes it its own. */
export function registerEncounterBuilder(plugin: EmberVaultPlugin): void {
	for (const s of plugin.systems.all()) {
		registerKind(s.id, ENCOUNTER_KIND, { label: 'Encounter', icon: 'swords', hidden: true }, (p, seed) => new EncounterKind(p, seed as EncounterSeed));
	}
	plugin.addCommand({
		id: 'build-encounter', name: 'Build an encounter…', icon: 'swords',
		checkCallback: (checking) => {
			if (plugin.playerView()) return false;
			if (!checking) buildEncounter(plugin);
			return true;
		},
	});
}

export interface BuildEncounterOptions {
	def?: EncounterDef;
	path?: string;
	/** Put the block somewhere of the caller's own (where a slash was). */
	insert?: (block: string) => void;
	/** Write an edited block back. */
	save?: (def: EncounterDef) => void;
}

/** Open the encounter builder: for the note you're in, on a block being edited, or where a slash was. */
export function buildEncounter(plugin: EmberVaultPlugin, o: BuildEncounterOptions = {}): EntityBuilder | null {
	const path = o.path ?? plugin.app.workspace.getActiveFile()?.path ?? '';
	const seed: EncounterSeed = { def: o.def, path, save: o.save };
	if (o.insert) seed.insert = { into: plugin.app.vault.getFileByPath(path)?.basename ?? 'Where you were typing', write: o.insert };
	else if (!o.save && !o.path) {
		// Only the note the GM was last in: where the cursor is, or at its end when it's being read and there's none.
		const view = plugin.app.workspace.getMostRecentLeaf()?.view;
		if (view instanceof MarkdownView && view.getMode() !== 'source' && view.file) {
			const { file } = view;
			seed.insert = {
				into: file.basename, end: true,
				write: async (block) => {
					await plugin.app.vault.process(file, text => `${text.trimEnd()}\n\n${block}\n`);
					new Notice(`Added to ${file.basename}`);
				},
			};
		} else if (view instanceof MarkdownView && view.file) {
			const { editor, file } = view;
			seed.insert = {
				into: file.basename,
				write: (block) => {
					const at = editor.getCursor('from');
					editor.replaceSelection(placeBlock(editor.getLine(at.line).slice(0, at.ch), block));
					new Notice(`Inserted into ${file.basename}`);
				},
			};
		}
	}
	return openBuilder(plugin, { kind: ENCOUNTER_KIND, system: plugin.system(path).id, sourcePath: path, seed });
}
