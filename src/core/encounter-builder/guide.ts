// What a game adds to the encounter builder (GameSystem.encounterGuide). The builder is core's: naming the fight,
// picking monsters, tuning it, its notes, and where it goes. The game says what its monsters are, how hard a fight
// is, and what else its GMs decide about one. Every member is optional: a game with no guide still gets a builder
// that takes names.

import type { Component } from 'obsidian';
import type { EncounterDef, EncounterDefMonster } from '../encounter-def';
import type { StepDef, BuilderUI } from '../builder/frame';
import type { EncounterRating, FoeChange } from './model';

/** What one line of the encounter fights with. */
export interface Foe {
	/** The name shown (an NPC's own). */
	name: string;
	/** The square before the name: a level, a CR. */
	badge: string;
	badgeTitle?: string;
	/** Classes for the badge, as the game's compendium rows use (`role-minion`). */
	badgeCls?: string;
	/** Short facts under the name: "15 HP", "Medium armor". */
	facts: string[];
	/** What the whole line is worth in the game's own measure: "3 levels", "150 XP". */
	worth?: string;
	/** An NPC note rather than a monster. */
	npc?: boolean;
	/** Draw its stat block, with nothing to press but its dice and rules words (the side shows it). */
	statblock?(el: HTMLElement): void;
}

/** The builder, as a game's browser and controls see it. */
export interface EncounterHost {
	def: EncounterDef;
	/** The note the encounter is for (its campaign decides the monsters seen). */
	path: string;
	/** Add monsters; everything redraws. */
	add(foe: { name: string; written?: string }, count?: number): void;
	/** How many of a name are in. */
	countOf(name: string): number;
	/** The fight's difficulty as it is; undefined with nobody in it. */
	difficulty(): string | undefined;
	/** The fight's difficulty with this many more of a monster in it; undefined when nothing rates it. */
	withAdded(foe: { name: string; written?: string }, count?: number): EncounterRating | undefined;
	/** Show a monster's stat block in the side (again: back to the fight). */
	peek(foe: { name: string; written?: string }): void;
	/** The name whose stat block the side shows. */
	peeked(): string | undefined;
	/** Something about the fight changed: redraw everything that shows it. */
	changed(): void;
}

/** A list of monsters to add from. Core loads and unloads it with the builder. */
export interface FoePicker extends Component {
	focus(): void;
	/** The counts changed: redraw what shows them. */
	update(): void;
}

/** A label a click adds to the notes: "Terrain". */
export interface NotePrompt { label: string; icon: string }

/** A step of the game's own, drawn after one of core's. */
export interface GuideStep extends StepDef {
	after: 'plan' | 'monsters' | 'tune' | 'notes';
	render(el: HTMLElement, host: EncounterHost, ui: BuilderUI): void;
}

export interface EncounterGuide {
	/** What a line fights with; undefined when nothing by that name is known. */
	foe?(m: EncounterDefMonster): Foe | undefined;
	/** How hard the fight is for the party. */
	rate?(def: EncounterDef): EncounterRating;
	/** False for a monster the game's rules can't count (no level): what adding it does isn't rated. */
	counts?(m: EncounterDefMonster): boolean;
	/** "4 heroes, level 2". */
	party?(): string;
	/** Difficulties a GM aims for, easiest first, with what each has to spend ("8 levels"). */
	targets?(): { label: string; budget: string }[];
	/** The one a new encounter aims for. */
	aim?: string;
	/** Small edits that bring the fight to `target`, with what each makes it worth ("8 levels", "750 XP"). */
	suggest?(def: EncounterDef, target: string): { changes: FoeChange[]; worth: string }[];
	/** Its compendium, to add monsters from. Without it, names are typed. */
	picker?(el: HTMLElement, host: EncounterHost): FoePicker;
	/** Its own controls on a monster in the Tune step (Nimble: weaker or tougher). */
	tune?(el: HTMLElement, m: EncounterDefMonster, host: EncounterHost): void;
	/** More to write about, after core's Terrain, Tactics and Treasure. */
	prompts?: NotePrompt[];
	/** Steps of its own. */
	steps?: GuideStep[];
	/** The block as it will look in the note. */
	preview?(el: HTMLElement, def: EncounterDef): void;
	/** Put it in the tracker. False when the GM kept the fight that's there. */
	run?(def: EncounterDef): Promise<boolean>;
}
