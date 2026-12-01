// 5e in the encounter builder (core/encounter-builder): the edition's monsters to add from, XP against the party's
// budget (2014's thresholds and multiplier, 2024's budget), XP per hero, and the block and tracker it ends in.

import { foeBrowser } from '../../core/encounter-builder/foe-browser';
import type { EncounterGuide } from '../../core/encounter-builder/guide';
import { balanceCounts } from '../../core/encounter-builder/model';
import type { EncounterDef } from '../../core/encounter-def';
import { confirmAction } from '../../core/touch';
import { source5e } from './compendium-view';
import { drawEncounter5e, runEncounter5e } from './encounter-block';
import { counts5e } from './fight-rating';
import { bands5e, crValue, rateEncounter5e, Rating5e, xpOf } from './rules';
import type { Dnd5eRuntime } from './runtime';
import type { Dnd5eEntry, Dnd5eMonster } from './types';

const xp = (n: number) => `${n.toLocaleString('en-US')} XP`;

/** Words two monsters share when they belong together: Goblin Warrior and Goblin Boss. */
const words = (name: string) => new Set(name.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3));

/** Up to two kin of what's in the fight (a name's word in common), no stronger than its strongest: what a suggestion may add. */
export function kin5e(all: Dnd5eEntry[], inFight: Dnd5eMonster[]): Dnd5eEntry[] {
	if (!inFight.length) return [];
	const mine = new Set(inFight.flatMap(m => [...words(m.name)]));
	const have = new Set(inFight.map(m => m.name.toLowerCase()));
	const top = Math.max(...inFight.map(m => crValue(m.cr) ?? 0));
	return all
		.filter(e => !have.has(e.name.toLowerCase()) && (crValue(e.monster.cr) ?? 0) <= top && xpOf(e.monster) > 0 && [...words(e.name)].some(w => mine.has(w)))
		.sort((a, b) => (crValue(b.monster.cr) ?? 0) - (crValue(a.monster.cr) ?? 0) || a.name.localeCompare(b.name))
		.slice(0, 2);
}

/** Things worth a look: one monster far above the heroes, or more than they can face at once. */
export function warnings5e(groups: { monster: Dnd5eMonster; count: number }[], levels: number[], r: Rating5e): string[] {
	const out: string[] = [];
	const level = levels.length ? Math.round(levels.reduce((a, b) => a + b, 0) / levels.length) : 1;
	for (const g of groups) if (g.count > 0 && (crValue(g.monster.cr) ?? 0) > level) out.push(`${g.monster.name} is CR ${g.monster.cr}, above the party's level: it may take a hero down in one turn.`);
	const count = groups.reduce((n, g) => n + g.count, 0);
	if (r.edition === '2024' && levels.length && count > levels.length * 2) out.push(`${count} monsters for ${levels.length} hero${levels.length === 1 ? '' : 'es'}: more than two each is a lot of turns.`);
	const top = r.thresholds[r.thresholds.length - 1];
	if (top && r.adjusted > top.xp * 1.5) out.push(`Well past ${top.label}.`);
	return out;
}

export function encounterGuide5e(rt: Dnd5eRuntime, path?: string): EncounterGuide {
	const plugin = rt.plugin;
	const edition = () => rt.edition(path);
	const groups = (def: EncounterDef) => def.monsters
		.map(m => ({ name: m.name, monster: rt.fighter(m, path)?.entry.monster, count: m.count }))
		.filter((g): g is { name: string; monster: Dnd5eMonster; count: number } => !!g.monster);
	const rate = (g: { monster: Dnd5eMonster; count: number }[]) => rateEncounter5e(g, rt.partyLevels(), edition());
	const party = () => {
		const l = rt.partyLevels();
		return `${l.length} hero${l.length === 1 ? '' : 'es'}, level ${[...new Set(l)].join('/')}`;
	};

	return {
		foe(m) {
			const f = rt.fighter(m, path);
			if (!f) return undefined;
			const mon = f.entry.monster;
			return {
				name: f.entry.name,
				badge: mon.cr,
				badgeTitle: `CR ${mon.cr}`,
				facts: [...(f.npc ? ['NPC'] : []), `AC ${mon.ac}`, `HP ${f.hpNow ?? mon.hp}`],
				worth: xp(xpOf(mon) * m.count),
				npc: !!f.npc,
				statblock: (el) => { rt.render(el, mon, { sourcePath: path ?? '', variant: 'block' }); },
			};
		},
		rate(def) {
			const g = groups(def);
			const r = rate(g);
			const top = r.thresholds[r.thresholds.length - 1]?.xp || 1;
			return {
				label: r.label, share: r.pct, max: 1.25,
				bands: bands5e(r).map(b => ({ label: b.label, from: b.from / top })),
				total: `${r.multiplier !== 1 ? `${r.xp.toLocaleString('en-US')} × ${r.multiplier} = ` : ''}${xp(r.adjusted)}${r.xp ? ` · ${Math.floor(r.xp / Math.max(1, rt.partyLevels().length)).toLocaleString('en-US')} each` : ''} · ${party()}`,
				warnings: warnings5e(g, rt.partyLevels(), r),
			};
		},
		counts: m => { const mon = rt.fighter(m, path)?.entry.monster; return !mon || counts5e(mon); },
		party,
		targets: () => rate([]).thresholds.map(t => ({ label: t.label, budget: xp(t.xp) })),
		get aim() { return edition() === '2014' ? 'Hard' : 'Moderate'; },
		suggest(def, target) {
			const g = groups(def);
			const extras = kin5e(rt.index.all(edition(), path || undefined), g.map(x => x.monster)).map(e => ({ name: e.name, monster: e.monster, count: 0 }));
			const all = [...g, ...extras];
			const r = rate(g);
			const i = r.thresholds.findIndex(t => t.label === target);
			const top = r.thresholds[r.thresholds.length - 1]?.xp || 1;
			// 2014: a little past the threshold. 2024: as much of the budget as fits, without going over.
			const goal = ((r.thresholds[i]?.xp ?? 0) * (r.edition === '2014' ? 1.08 : 0.96)) / top;
			const lone = (m: Dnd5eMonster) => (m.legendaryActions?.length ?? 0) > 0;
			return balanceCounts(all.map(x => ({ name: x.name, count: x.count, span: lone(x.monster) ? 0 : 4 })), target, goal,
				counts => rate(all.map((x, k) => ({ monster: x.monster, count: counts[k] }))),
				x => ({ label: x.label, share: x.pct }))
				.map(s => ({ changes: s.changes, worth: xp(s.rating.adjusted) }));
		},
		picker: (el, host) => foeBrowser(el, source5e(rt, edition, () => path ?? ''), host, {
			segment: 'monsters',
			only: e => !!e.monster,
			name: e => e.monster!.name,
			placeholder: 'Search monsters… try type:undead cr:1-4',
		}),
		prompts: [{ label: 'Read aloud', icon: 'book' }],
		preview: (el, def) => { drawEncounter5e(rt, el, def, path ?? ''); },
		async run(def) {
			const now = rt.fights.fight;
			if (now.combatants.length && !await confirmAction(plugin.app, `Replace "${now.name}"?`, `The tracker holds "${now.name}". Running "${def.name}" replaces it, along with its HP, conditions and turns.`, 'Replace', true)) return false;
			await runEncounter5e(rt, def, path, true);
			return true;
		},
	};
}
