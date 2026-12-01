// The encounter builder's arithmetic, for every game: adding and changing monsters, the smallest
// edits that bring a fight to a difficulty, and the notes' prompts. Pure: no Obsidian imports.

import type { EncounterDef, EncounterDefMonster } from '../encounter-def';

/** A fight's difficulty, as its game rates it. `share` is of whatever the game's meter measures (1 = the full budget). */
export interface EncounterRating {
	/** "Hard", "Moderate". */
	label: string;
	share: number;
	/** Where each difficulty starts on the meter, easiest first. */
	bands: { label: string; from: number }[];
	/** The meter's right end. */
	max: number;
	/** "3.0 of 8 monster levels", "450 of 900 XP". */
	total: string;
	/** Things the GM should know ("more than 3 monsters a hero"). */
	warnings: string[];
}

// ----------------------------------------------------------------------------
// The monsters in the fight

/** The block's format has one line a name (parseEncounterBlock adds up repeats), so a line is found by its name. */
export function sameFoe(a: Pick<EncounterDefMonster, 'name'>, b: Pick<EncounterDefMonster, 'name'>): boolean {
	return a.name.toLowerCase() === b.name.toLowerCase();
}

/** Add `count` of a monster: to its line, or a new one. Returns the line. */
export function addFoe(def: EncounterDef, foe: Pick<EncounterDefMonster, 'name' | 'written'>, count = 1): EncounterDefMonster {
	const ex = def.monsters.find(m => sameFoe(m, foe));
	if (ex) { ex.count += count; return ex; }
	const m: EncounterDefMonster = { name: foe.name, count, ...(foe.written ? { written: foe.written } : {}) };
	def.monsters.push(m);
	return m;
}

/** Set a line's count; none left takes the line out. */
export function setCount(def: EncounterDef, m: EncounterDefMonster, count: number): void {
	if (count > 0) { m.count = Math.min(99, Math.round(count)); return; }
	const i = def.monsters.indexOf(m);
	if (i >= 0) def.monsters.splice(i, 1);
}

export function foeCount(def: EncounterDef): number {
	return def.monsters.reduce((n, m) => n + m.count, 0);
}

// ----------------------------------------------------------------------------
// Balancing: the smallest edits that bring a fight to a difficulty

export interface FoeChange { name: string; written?: string; from: number; to: number }

export interface Suggestion<R = { label: string; share: number }> {
	changes: FoeChange[];
	rating: R;
}

/** A monster the search may have more or fewer of. `span`: how far its count may move; 0 keeps it as it is. */
export interface BalanceItem { name: string; written?: string; count: number; span: number }

/** English plural for a monster name's last word: Wolf → Wolves, Harpy → Harpies. */
export function pluralName(name: string): string {
	const m = name.match(/^(.*?)(\w+)(\s*\(.*\))?$/);
	if (!m) return `${name}s`;
	const [, head, word, tail = ''] = m;
	const lower = word.toLowerCase();
	let out: string;
	if (/(?:wolf|elf|dwarf|thief|half)$/.test(lower)) out = word.replace(/f$/i, 'ves');
	else if (/[^aeiou]y$/.test(lower)) out = word.slice(0, -1) + 'ies';
	else if (/(?:s|x|z|ch|sh)$/.test(lower)) out = word + 'es';
	else if (/(?:man)$/.test(lower)) out = word.slice(0, -3) + 'men';
	else out = word + 's';
	return head + out + tail;
}

/** "Remove 3 Goblin Minions", "Add 1 Wolf". */
export function describeChange(c: Pick<FoeChange, 'name' | 'from' | 'to'>): string {
	const plural = (n: number, name: string) => `${n} ${n === 1 ? name : pluralName(name)}`;
	if (c.from === 0) return `Add ${plural(c.to, c.name)}`;
	if (c.to === 0) return `Remove ${c.from === 1 ? 'the' : 'all'} ${c.from === 1 ? c.name : plural(c.from, c.name)}`;
	return c.to > c.from ? `Add ${plural(c.to - c.from, c.name)}` : `Remove ${plural(c.from - c.to, c.name)}`;
}

/**
 * Small edits to the counts (and optional extras, at count 0) that land a fight in the target difficulty.
 * `rate` is the game's rating of a set of counts, `goal` the share in the middle of the target, `penalty` what
 * a rating costs beyond that (its warnings). One suggestion per set of monsters touched; [] when the fight is
 * already there.
 */
export function balanceCounts<R>(items: BalanceItem[], target: string, goal: number, rate: (counts: number[]) => R, read: (r: R) => { label: string; share: number; penalty?: number }, limit = 3): Suggestion<R>[] {
	const here = read(rate(items.map(i => i.count)));
	if (here.label === target) return [];
	const ranges = items.map(i => {
		const out: number[] = [];
		for (let n = Math.max(0, i.count - i.span); n <= i.count + i.span; n++) out.push(n);
		return out;
	});
	// Keep the search bounded: big encounters only vary the first few groups.
	let combos = ranges.reduce((a, r) => a * r.length, 1);
	for (let i = ranges.length - 1; combos > 150_000 && i >= 0; i--) {
		combos /= ranges[i].length;
		ranges[i] = [items[i].count];
	}
	const scored: { s: Suggestion<R>; label: string; score: number }[] = [];
	const counts = new Array<number>(items.length).fill(0);
	const visit = (i: number) => {
		if (i < items.length) {
			for (const n of ranges[i]) { counts[i] = n; visit(i + 1); }
			return;
		}
		if (counts.every(c => c === 0)) return;
		const changes: FoeChange[] = [];
		items.forEach((g, k) => { if (counts[k] !== g.count) changes.push({ name: g.name, ...(g.written ? { written: g.written } : {}), from: g.count, to: counts[k] }); });
		if (!changes.length) return;
		const rating = rate([...counts]);
		const r = read(rating);
		let score = Math.abs(r.share - goal) * 10;
		if (r.label !== target) score += 4;
		score += changes.length * 0.6;
		score += changes.reduce((a, c) => a + Math.abs(c.to - c.from), 0) * 0.08;
		score += changes.filter(c => c.to === 0).length * 0.4;
		score += r.penalty ?? 0;
		scored.push({ score, label: r.label, s: { changes, rating } });
	};
	visit(0);
	scored.sort((a, b) => a.score - b.score);
	const out: Suggestion<R>[] = [];
	const seen = new Set<string>();
	for (const { s, label } of scored) {
		if (label !== target) continue;
		const key = s.changes.map(c => c.name).sort().join('|');
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(s);
		if (out.length >= limit) break;
	}
	return out;
}

/** Put a suggestion's changes into the fight. */
export function applyChanges(def: EncounterDef, changes: FoeChange[]): void {
	for (const c of changes) {
		const ex = def.monsters.find(m => sameFoe(m, c));
		if (ex) setCount(def, ex, c.to);
		else if (c.to > 0) addFoe(def, c, c.to);
	}
}

// ----------------------------------------------------------------------------
// Notes: one text, with bold labels the prompts write ("**Terrain:** reeds")

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where a label's text starts in the notes, or -1 when it isn't there yet. */
export function labelAt(notes: string, label: string): number {
	const m = new RegExp(`(^|\\n)[ \\t]*\\*\\*${escape(label)}:?\\*\\*:?[ \\t]*`, 'i').exec(notes);
	return m ? m.index + m[0].length : -1;
}

/** The notes with a label ready to write after, and where the cursor goes. A label that's there is found, not doubled. */
export function withLabel(notes: string, label: string): { text: string; at: number } {
	const at = labelAt(notes, label);
	if (at >= 0) {
		const end = notes.indexOf('\n', at);
		return { text: notes, at: end < 0 ? notes.length : end };
	}
	const head = notes.trimEnd();
	const text = `${head}${head ? '\n' : ''}**${label}:** `;
	return { text, at: text.length };
}

/** The notes as the block draws them: a line each, bullets together. */
export function noteLines(notes: string): { text: string; bullet: boolean }[] {
	return notes.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
		const b = /^[-*+]\s+(.*)$/.exec(l);
		return b ? { text: b[1], bullet: true } : { text: l, bullet: false };
	});
}
