// 5e as a game system: the 2024 rules (SRD 5.2) and the 2014 rules (SRD 5.1).
// Only what the SRDs publish under CC-BY-4.0 ships with the plugin.

import { encounterGuide5e } from './encounter-guide';
import type { ConditionDef } from '../../core/types';
import { openNoteQuickLook } from '../../core/note-quick-look';
import type { GameSystem } from '../contract';
import { DND5E_ATTRIBUTION } from './attribution';
import { trackerConditionsFor } from './conditions';
import { DEFAULT_EDITION, EDITIONS } from './editions';
import { dnd5e, registerDnd5e } from './runtime';
import { isRunning } from './combat';
import { dnd5eTokens } from './map-tokens';
import { characterBase5e, readSheet5e } from './character';
import { asEdition } from './editions';
import { createCharacterNote5e } from './new-character';
import { openNewCharacter5e } from './character-wizard';
import { dnd5eSlashCommands } from './slash';
import { dnd5eOmnisearch } from './omnisearch';
import { dnd5eActions } from './actions';
import { BLOCKS_5E, KINDS_5E } from './content';
import { draw5eContent } from './content-blocks';
import { ddbImporter, fantasyStatblocksImporter } from './importers';
import { open5eImporter, toolsImporter } from './import-5etools';
import { text5eImporter } from './import-text';
import { writeEntry5e } from './import-write';
import { creatureOut5e } from './creature';
import { NPC_FIELDS_5E } from './npc';
import { drawNpc5e } from './npc-card';
import { ruleTerms5e, termPage5e } from './rule-terms';
import { DND5E_SETTINGS } from './settings';
import { settingsSections5e } from './settings-ui';
import { ruleTerms } from '../../core/rule-terms';
import { DND5E_TRACKER_VIEW } from './tracker-view';
import { drawLocation5e, LOCATION_FIELDS_5E } from './location-card';
import { starterMonster5e } from './builder-model';

export const dnd5eSystem: GameSystem = {
	id: 'dnd5e',
	name: '5e',
	aliases: ['5e', '5.5e', 'dnd 5e', 'd&d 5e', 'dnd5e 2024', 'dnd5e 2014', 'fifth edition'],
	editions: EDITIONS,
	attribution: DND5E_ATTRIBUTION,
	vocabulary: { defense: 'AC' },
	// A block's pencil opens 5e's builder on the fields that checked out (content-builders.ts keeps the rest as written).
	content: { kinds: KINDS_5E, blocks: BLOCKS_5E, card: draw5eContent, writeEntry: writeEntry5e,
		mine: () => [
			...dnd5e().homebrew.spells.every().map(e => ({ kind: 'spell', name: e.name, file: e.filePath })),
			...dnd5e().homebrew.items.every().map(e => ({ kind: e.item.item ? 'item' : 'equipment', name: e.name, file: e.filePath })),
		],
		 creatures: { out: creatureOut5e }, editSeed: (e) => ({ entry: e.value }) },
	importers: [ddbImporter, fantasyStatblocksImporter, toolsImporter, open5eImporter, text5eImporter],
	slashCommands: dnd5eSlashCommands,
	omnisearch: dnd5eOmnisearch,
	settings: DND5E_SETTINGS,
	actions: () => dnd5eActions(dnd5e()),
	settingsSections: settingsSections5e,
	ruleTerms: (_plugin, path) => ruleTerms(ruleTerms5e(dnd5e().edition(path), path)),
	ruleTermPage(_plugin, term, path) {
		const rt = dnd5e();
		const hit = termPage5e(rt.edition(path), term, path);
		return hit ? () => { rt.openCard(hit, path ?? ''); } : undefined;
	},
	noteKinds: {
		npc: { fields: NPC_FIELDS_5E, card: (el, ctx) => drawNpc5e(dnd5e(), el, ctx) },
		// A place opens on its boxed read-aloud, as 5e adventures key their areas.
		location: { fields: LOCATION_FIELDS_5E, card: drawLocation5e },
	},
	// The builder's defaults under the new name, worded for the campaign's edition.
	monsterStarter: (name, edition) => `\`\`\`5e\n${starterMonster5e(name, asEdition(edition ?? DEFAULT_EDITION))}\n\`\`\``,
	conditions: (edition?: string): readonly ConditionDef[] => trackerConditionsFor(edition ?? DEFAULT_EDITION),
	ruleEffects: [],
	quickLook(plugin, target) {
		return openNoteQuickLook(plugin.app, { ...target, system: 'dnd5e' });
	},
	characters: {
		promptNew(_plugin, r) {
			openNewCharacter5e(dnd5e(), r);
		},
		async createFromPartyMember(plugin, h, folder) {
			const rt = dnd5e();
			const edition = rt.edition(folder);
			const fm: Record<string, unknown> = { ...characterBase5e(edition), class: h.className ?? '', level: h.level, hp: h.maxHp, hp_max: h.maxHp };
			if (h.defense !== undefined) fm.ac = h.defense;
			return createCharacterNote5e(rt, fm, h.name, folder);
		},
		partyMember(plugin, fm, file) {
			const edition = fm.edition !== undefined ? asEdition(fm.edition as string) : dnd5e().edition(file.path);
			const s = readSheet5e(fm, edition, file.basename, dnd5e().homebrew.library(file.path), file.path);
			return { id: `sheet:${file.path}`, name: s.name, level: s.level, maxHp: s.hpMax, defense: s.ac, ...(s.className ? { className: s.className } : {}) };
		},
	},
	register(plugin) {
		registerDnd5e(plugin);
	},
	encounterGuide: (_plugin, path) => encounterGuide5e(dnd5e(), path),
	encounterBlock(_plugin, def, el, ctx, source) {
		dnd5e().encounterBlock(def, el, ctx, source);
	},
	async openTracker(_plugin, place) {
		await dnd5e().openTracker(place);
	},
	async openCompendium() {
		await dnd5e().openCompendium();
	},
	combatTokens: (plugin) => dnd5eTokens(plugin),
	inCombat() {
		return isRunning(dnd5e().fights.fight);
	},
	campaignState: {
		take: () => dnd5e().fights.take(),
		put: (_plugin, state) => dnd5e().fights.put(state),
	},
	trackerView: DND5E_TRACKER_VIEW,
};
