// Nimble in the encounter builder (core/encounter-builder): the bestiary to add from, monster levels against the
// party's budget, weaker and tougher monsters, and the block and tracker it ends in.

import type EmberVaultPlugin from '../../../main';
import { setIcon } from 'obsidian';
import { foeBrowser } from '../../core/encounter-builder/foe-browser';
import type { EncounterGuide } from '../../core/encounter-builder/guide';
import type { EncounterDef, EncounterDefMonster } from '../../core/encounter-def';
import { evIcon } from '../../core/icons';
import { partyLevels } from '../../core/party-levels';
import { familyMinions } from './balance-ui';
import { nimbleSource } from './compendium-browser';
import { previewEncounterBlock, runEncounter } from './encounter-block';
import { counts } from './fight-rating';
import { fighterFor } from './fighters';
import {
	BALANCE_TARGETS, BalanceGroup, BalanceTarget, balanceEncounter, DIFFICULTY_BANDS, formatLevel, levelsPhrase, levelValue, monsterRole, monsterValue, partyPhrase, rateEncounter, shiftMonster,
} from './rules';
import { nimble } from './runtime';
import type { NimbleMonster } from './types';
import { glideSegment } from '../../core/segmented';

const TARGETS = Object.keys(BALANCE_TARGETS) as BalanceTarget[];

export function nimbleEncounterGuide(plugin: EmberVaultPlugin, path?: string): EncounterGuide {
	/** A line as it'll be run: an NPC as their own monster, a tougher or weaker one at its shifted level. */
	const fighter = (m: EncounterDefMonster) => {
		const f = fighterFor(plugin, m, path);
		return f ? { ...f, entry: { ...f.entry, monster: shiftMonster(f.entry.monster, m.shift ?? 0) } } : undefined;
	};
	const groups = (def: EncounterDef): BalanceGroup[] => def.monsters
		.map(m => ({ name: m.name, monster: fighter(m)?.entry.monster, count: m.count }))
		.filter((g): g is { name: string; monster: NimbleMonster; count: number } => !!g.monster);
	const levels = () => partyLevels(plugin);
	const average = (l: number[]) => l.reduce((a, b) => a + b, 0) / (l.length || 1);

	return {
		foe(m) {
			const f = fighter(m);
			if (!f) return undefined;
			const mon = f.entry.monster;
			const role = monsterRole(mon);
			const l = levels();
			return {
				name: f.entry.name,
				badge: formatLevel(mon.level) || (role === 'minion' ? 'min' : '–'),
				badgeCls: `role-${role}`,
				badgeTitle: role === 'minion' ? 'Minion' : `Level ${formatLevel(mon.level)}`,
				facts: [
					...(f.npc ? ['NPC'] : []),
					...(role === 'minion' ? ['Minion'] : [mon.hpPerHero ? `${mon.hpPerHero * l.length} HP` : `${mon.hp} HP`]),
					...(role === 'legendary' ? [mon.roleLabel || 'Legendary'] : []),
					...(mon.defense ? [`Defense ${mon.defense}`] : mon.armor === 'medium' ? ['Medium armor'] : mon.armor === 'heavy' ? ['Heavy armor'] : []),
				],
				worth: role !== 'minion' && levelValue(mon.level) === null ? 'No level' : levelsPhrase(monsterValue(mon, m.count, average(l), l.length)),
				npc: !!f.npc,
				statblock: (el) => { nimble().renderStatblock(el, mon, f.entry.filePath, 'inline', undefined, { lore: false }); },
			};
		},
		rate(def) {
			const r = rateEncounter(groups(def), levels());
			return { label: r.label, share: r.pct, bands: DIFFICULTY_BANDS, max: 1.75, total: `${r.value.toFixed(1)} of ${levelsPhrase(r.budget)} · ${partyPhrase(levels(), plugin.settings.party.length > 0)}`, warnings: r.warnings };
		},
		counts: m => { const f = fighter(m); return !f || counts(f.entry.monster); },
		party: () => partyPhrase(levels(), plugin.settings.party.length > 0),
		targets: () => {
			const budget = levels().reduce((a, b) => a + b, 0);
			return TARGETS.map(label => ({ label, budget: levelsPhrase(budget * BALANCE_TARGETS[label]) }));
		},
		aim: 'Hard',
		suggest: (def, target) => {
			const g = groups(def);
			return balanceEncounter(g, levels(), target as BalanceTarget, familyMinions(plugin, g)).map(s => ({ changes: s.changes, worth: levelsPhrase(s.rating.value) }));
		},
		picker: (el, host) => foeBrowser(el, nimbleSource(plugin), host, {
			segment: 'adversaries',
			only: e => !!e.monster,
			name: e => e.monster!.name,
			placeholder: 'Search adversaries… try type:goblin level:1-3',
		}),
		// Weaker, as written or tougher, a level at a time. Minions go by the party's level.
		tune(el, m, host) {
			const base = fighterFor(plugin, m, path)?.entry.monster;
			if (!base || monsterRole(base) === 'minion') return;
			const shift = m.shift ?? 0;
			const row = el.createDiv({ cls: 'xb-strength', attr: { role: 'radiogroup', 'aria-label': 'Strength' } });
			const options: [number, string][] = [[-1, 'Weaker'], [0, 'As written'], [1, 'Tougher']];
			// A block can hold a bigger shift ("+2"): it keeps its place and says what it is.
			for (const [v, label] of options) {
				const on = v === Math.sign(shift);
				const b = row.createEl('button', { cls: `xb-strength-btn${on ? ' is-active' : ''}`, attr: { role: 'radio', 'aria-checked': String(on) } });
				if (v) setIcon(b.createSpan({ cls: 'xb-strength-icon', attr: { 'aria-hidden': 'true' } }), evIcon(v > 0 ? 'trend-up' : 'trend-down'));
				b.createSpan({ cls: 'eb-t', text: on && Math.abs(shift) > 1 ? `${label} ${shift > 0 ? '+' : '−'}${Math.abs(shift)}` : label });
				b.addEventListener('click', () => { if (on) return; if (v) m.shift = v; else delete m.shift; host.changed(); });
			}
			glideSegment(row, { key: `xb-strength:${m.name}` });
		},
		preview: (el, def) => previewEncounterBlock(plugin, el, def, path ?? ''),
		run: def => runEncounter(plugin, def, path),
	};
}
