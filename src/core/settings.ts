// The plugin's settings (data.json). Core owns the fields every game shares:
// the party and campaigns, dice and the roll log, Omnisearch, reading options.
// Each game system adds its own fields to this interface (TypeScript module
// augmentation, see nimble/settings.ts) and gives their defaults and
// migration through the contract's `settings`. data.json stays one flat
// object, so nothing users already have moves. Pure: no Obsidian imports.

import { DEFAULT_DICE, DiceSettings, migrateDice } from './dice3d/styles';
import { normalizeRules, type ConditionDef, type CreatureRule, type PartyMember, type RollLogEntry } from './types';

 
export interface EmberVaultSettings {
	customConditions: ConditionDef[];
	/** Opt-in: custom rules on monsters (form, presets, tracker prompts). Off by default; saved rules stay in notes. */
	creatureRules: boolean;
	/** GM's reusable creature rule presets. */
	customRulePresets: CreatureRule[];
	mobileTapToPreview: boolean;
	/** Phones and tablets: keep the screen on while combat is running. */
	keepScreenOn: boolean;
	clickableDice: boolean;
	rollLog: RollLogEntry[];
	/** Roll 3D dice on screen when you click a dice expression. */
	dice3d: boolean;
	/** 3D dice on phones too (off by default until tested on more devices). */
	dice3dOnPhone: boolean;
	/** How the 3D dice look and move: styles, presets, imported sets, size, speed, effects. */
	dice: DiceSettings;
	/** 1.0.3 and before: per-role colours and looks. Read once to fill in `dice`, then removed. */
	dicePrimaryColor?: string;
	diceColor?: string;
	diceExplosionColor?: string;
	diceMaterialPrimary?: string;
	diceMaterialNormal?: string;
	diceMaterialCrit?: string;
	/** Extra dice added to a roll (a class's, a feature's): their colour on the sheet and in 3D, and their 3D finish. */
	classDice: { color: string; finish: string };
	party: PartyMember[];
	/** Used for per-hero HP when no party is set up. */
	defaultPartySize: number;
	/** "/" commands in the editor. */
	slashCommands: boolean;
	/** Cmd/Ctrl+K opens Omnisearch instead of inserting an empty Markdown link (selected text still becomes a link). Saved under Omnisearch's first name. */
	spotlightKey: boolean;
	/** The one-time "Use Cmd/Ctrl+K for Omnisearch?" offer has been shown. Saved under Omnisearch's first name. */
	spotlightOffered: boolean;
	/** All of Obsidian (notes, sidebars, tabs) in the active campaign's game's colours and headings (core/app-look.ts). */
	appLook: boolean;
	/** Give every table in notes the plugin's look (tables in boxes always have it). */
	styleTables: boolean;
	/** Link plain mentions of NPC names in reading view. */
	autoLinkNpcs: boolean;
	/** Folder new campaigns are created in. */
	campaignsFolder: string;
	/** Campaign pages (characters, chapters, scenes, NPCs…) open in reading view; editing is Obsidian's edit toggle. */
	readingView: boolean;
	/** Campaign notes show their properties as tags in reading view. */
	tagProperties: boolean;
	/** In player campaigns, show full stat blocks instead of lore cards (for GMs who don't mind spoilers). */
	playerStatblocks: boolean;
	/** Folder of the active campaign (see campaigns.ts). `party` above is always its party. */
	activeCampaign: string | null;
	/** Per-campaign data, keyed by campaign folder: its party and the last scene opened. */
	campaigns: Record<string, { party: PartyMember[]; last?: string; games?: Record<string, unknown> }>;
	/** Set once the Campaign panel has been opened for the user the first time. */
	campaignPanelShown?: boolean;
	/** Set once the right sidebar has been given its Music and Encounter tracker tabs (closing them sticks). */
	sidebarTabsShown?: boolean;
	/** The party used when no campaign is active. */
	looseParty?: PartyMember[];
	/** Each game's per-campaign state (its fight) when no campaign is active; a campaign's is in `campaigns[folder].games`. */
	looseGames?: Record<string, unknown>;
	/** Token positions on GM maps: map key → combatant id → percent position. */
	mapTokens?: Record<string, Record<string, { x: number; y: number }>>;
	/**
	 * Up to 2.3, 5e's saved state (`dnd5e: { fight, options }`). Now every game declares its fields like Nimble does
	 * (SettingsPart); 5e's migration reads this once and leaves it in place for an older release to find. Never reused.
	 */
	systemData?: Record<string, Record<string, unknown>>;
	/** Where content packs (JSON) live; empty means Ember Vault/Content. */
	contentFolder?: string;
	/** The music player: its folders and preferences, and where it was (core/music). */
	music: MusicSettings;
	settingsVersion: number;
}

/** The music player's settings and memory. Volumes are 0–1. */
export interface MusicSettings {
	/** The folder inside each campaign that holds its sound, and its two channel subfolders. */
	folder: string;
	ambienceFolder: string;
	effectsFolder: string;
	/** A folder outside every campaign that all of them can play from; '' for none. */
	sharedFolder: string;
	/** Seconds a crossfade takes (music and ambience). */
	crossfade: number;
	/** An encounter's music and ambience start with Run. */
	encounterMusic: boolean;
	/** End combat brings back what the fight's sound replaced. */
	comeBack: boolean;
	volume: { master: number; music: number; ambience: number; effects: number };
	shuffle: boolean;
	repeat: 'off' | 'all' | 'one';
	/** A tap on an effect that's still playing stops it; off, the tap starts it again from the beginning. */
	effectTapStops: boolean;
	/** What was playing, so it comes back (paused) after a reload. */
	last?: { music?: string; playlist?: string; position?: number; ambience?: string; campaign?: string };
}

export const MUSIC_DEFAULTS: MusicSettings = {
	folder: 'Music', ambienceFolder: 'Ambience', effectsFolder: 'Effects', sharedFolder: '',
	crossfade: 3, encounterMusic: true, comeBack: true,
	volume: { master: 1, music: 0.8, ambience: 0.6, effects: 0.9 },
	shuffle: false, repeat: 'all', effectTapStops: true,
};

/** Music settings from whatever was saved: wrong types fall back to the defaults. */
export function migrateMusic(saved: unknown): MusicSettings {
	const m = (saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) as Record<string, unknown>;
	const name = (v: unknown, d: string) => (typeof v === 'string' && v.trim() ? v.trim().replace(/^\/+|\/+$/g, '') : d);
	const unit = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : d);
	const vol = (m.volume && typeof m.volume === 'object' ? m.volume : {}) as Record<string, unknown>;
	const last = m.last && typeof m.last === 'object' && !Array.isArray(m.last) ? m.last as MusicSettings['last'] : undefined;
	return {
		folder: name(m.folder, MUSIC_DEFAULTS.folder),
		ambienceFolder: name(m.ambienceFolder, MUSIC_DEFAULTS.ambienceFolder),
		effectsFolder: name(m.effectsFolder, MUSIC_DEFAULTS.effectsFolder),
		sharedFolder: typeof m.sharedFolder === 'string' ? m.sharedFolder.trim().replace(/^\/+|\/+$/g, '') : '',
		crossfade: typeof m.crossfade === 'number' && Number.isFinite(m.crossfade) ? Math.max(0, Math.min(10, m.crossfade)) : MUSIC_DEFAULTS.crossfade,
		encounterMusic: typeof m.encounterMusic === 'boolean' ? m.encounterMusic : MUSIC_DEFAULTS.encounterMusic,
		comeBack: typeof m.comeBack === 'boolean' ? m.comeBack : MUSIC_DEFAULTS.comeBack,
		volume: {
			master: unit(vol.master, MUSIC_DEFAULTS.volume.master), music: unit(vol.music, MUSIC_DEFAULTS.volume.music),
			ambience: unit(vol.ambience, MUSIC_DEFAULTS.volume.ambience), effects: unit(vol.effects, MUSIC_DEFAULTS.volume.effects),
		},
		shuffle: typeof m.shuffle === 'boolean' ? m.shuffle : MUSIC_DEFAULTS.shuffle,
		repeat: m.repeat === 'off' || m.repeat === 'one' || m.repeat === 'all' ? m.repeat : MUSIC_DEFAULTS.repeat,
		effectTapStops: typeof m.effectTapStops === 'boolean' ? m.effectTapStops : MUSIC_DEFAULTS.effectTapStops,
		...(last ? { last } : {}),
	};
}

/** A game system's part of the settings: its fields' defaults, and how to read an older or damaged save. */
export interface SettingsPart {
	defaults: Record<string, unknown>;
	/** `saved` is data.json as read (its `settingsVersion` is the one it was saved under); `s` is filled in and checked. */
	migrate?(saved: Record<string, unknown>, s: EmberVaultSettings): void;
}

export const CORE_DEFAULTS = {
	customConditions: [] as ConditionDef[],
	creatureRules: false,
	customRulePresets: [] as CreatureRule[],
	mobileTapToPreview: true,
	keepScreenOn: true,
	clickableDice: true,
	rollLog: [] as RollLogEntry[],
	dice3d: true,
	dice3dOnPhone: false,
	dice: DEFAULT_DICE,
	classDice: { color: '#d4a72c', finish: 'metal' },
	party: [] as PartyMember[],
	defaultPartySize: 4,
	slashCommands: true,
	spotlightKey: false,
	spotlightOffered: false,
	appLook: true,
	campaignsFolder: 'Campaigns',
	playerStatblocks: false,
	readingView: true,
	tagProperties: true,
	autoLinkNpcs: true,
	styleTables: true,
	activeCampaign: null as string | null,
	campaigns: {} as Record<string, { party: PartyMember[]; last?: string }>,
	music: MUSIC_DEFAULTS,
	// 3: 5e's fight and options moved from systemData.dnd5e to its own fields (dnd5e/settings.ts).
	settingsVersion: 3,
};

/**
 * Settings from whatever data.json holds (nothing yet, an older version, or a
 * file that was damaged or edited by hand). Lists that aren't lists become
 * empty and entries that aren't objects are dropped, so one bad value can't
 * stop the plugin loading. Each system's part fills in and checks its own
 * fields. Throws if the file's top level isn't an object.
 */
export function migrateSettings(saved: unknown, parts: readonly SettingsPart[] = []): EmberVaultSettings {
	if (saved != null && (typeof saved !== 'object' || Array.isArray(saved))) throw new Error('Saved settings are not an object');
	const data = (saved ?? {}) as Record<string, unknown>;
	const s = Object.assign({}, CORE_DEFAULTS, ...parts.map(p => p.defaults), data) as EmberVaultSettings;
	const items = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
	const record = <T extends object>(v: T | undefined): T => (v && typeof v === 'object' && !Array.isArray(v) ? v : {} as T);
	s.customConditions = items(s.customConditions).filter(c => typeof c.name === 'string');
	s.creatureRules = data.creatureRules === true;
	s.customRulePresets = normalizeRules(s.customRulePresets);
	s.rollLog = items(s.rollLog);
	s.party = items(s.party);
	s.campaigns = record(s.campaigns);
	s.activeCampaign = typeof s.activeCampaign === 'string' ? s.activeCampaign : null;
	if (s.systemData !== undefined) s.systemData = Object.fromEntries(Object.entries(record(s.systemData)).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v)));
	const cd = record(data.classDice as Record<string, unknown> | undefined);
	s.classDice = {
		color: typeof cd.color === 'string' && /^#[0-9a-f]{6}$/i.test(cd.color) ? cd.color : CORE_DEFAULTS.classDice.color,
		finish: typeof cd.finish === 'string' && cd.finish ? cd.finish : CORE_DEFAULTS.classDice.finish,
	};
	// 1.0.4 dice styles; older saves only have per-role colours, which carry over.
	s.dice = migrateDice(data.dice, data);
	s.music = migrateMusic(data.music);
	for (const k of ['dicePrimaryColor', 'diceColor', 'diceExplosionColor', 'diceMaterialPrimary', 'diceMaterialNormal', 'diceMaterialCrit'] as const) delete s[k];
	for (const p of parts) p.migrate?.(data, s);
	s.settingsVersion = CORE_DEFAULTS.settingsVersion;
	return s;
}
