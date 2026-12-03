// What a line of an encounter block fights with, in every game: a monster from the game's index, or
// one of the campaign's NPC notes with stats, made into a monster the way Add to fight on the NPC's
// card makes it (its stat block under its own name, its own numbers on top, the HP its note says
// are left). The game supplies its monster lookup and how an NPC's properties become its monster;
// the rest (a [[link]] means the NPC, any other name is a monster first, the NPC's block is looked
// up from the NPC's own note) is here, once. Pure: the NPCs come in through `NpcSource`.

import { fmText } from './campaign-model';
import type { NpcInfo } from './campaigns';

/** A monster as a game's index holds it (Nimble's MonsterIndexEntry and 5e's Dnd5eEntry are both this). */
export interface FighterEntry<M> {
	name: string;
	/** Vault path, or '' for monsters bundled with the plugin. */
	filePath: string;
	monster: M;
	bundled?: boolean;
	/** From a content pack (its name). */
	pack?: string;
}

/** What a line fights with: the monster, and for an NPC its note and the HP it has left (when the game tracks that). */
export interface Fighter<M> {
	entry: FighterEntry<M>;
	/** Set when the line is an NPC note. */
	npc?: NpcInfo;
	hpNow?: number;
}

/** Where NPCs come from (the campaign store; tests pass a list). */
export interface NpcSource {
	/** The NPC a name or [[link]] means, as the note `from` sees it. */
	npcNamed(name: string, from?: string): NpcInfo | undefined;
	/** An NPC note's properties. */
	npcProps(npc: NpcInfo): Record<string, unknown>;
}

/** What a game supplies. */
export interface FighterGame<M> {
	/** A monster by name, as the note `from` sees it. */
	monster(name: string, from?: string): FighterEntry<M> | undefined;
	/** The monster an NPC's `statblock:` property names ('' when none). */
	statblock(value: unknown): string;
	/**
	 * The NPC as a monster: `name` is what it's shown as (its `title:`, else its note's name),
	 * `base` the block its `statblock:` names (looked up from its own note), `ref` that name.
	 * Undefined when there's nothing to fight with.
	 */
	npc(name: string, props: Record<string, unknown>, base: FighterEntry<M> | undefined, ref: string): { monster: M; hpNow?: number } | undefined;
}

/** An NPC note seen from `from`, as what fights; undefined when there's no such NPC or nothing to fight with. */
export function npcFighter<M>(npcs: NpcSource, game: FighterGame<M>, name: string, from?: string): Fighter<M> | undefined {
	const npc = npcs.npcNamed(name, from);
	if (!npc) return undefined;
	const props = npcs.npcProps(npc);
	const ref = game.statblock(props.statblock);
	// The block it uses, found the way its card finds it: from the NPC's own note.
	const base = ref ? game.monster(ref, npc.path) : undefined;
	const shown = fmText(props.title).trim() || npc.name;
	const made = game.npc(shown, props, base, ref);
	if (!made) return undefined;
	const out: Fighter<M> = { entry: { name: shown, filePath: npc.path, monster: made.monster }, npc };
	if (made.hpNow !== undefined) out.hpNow = made.hpNow;
	return out;
}

/** A line of a block: a [[link]] to an NPC means the NPC; any other name is a monster first, then an NPC (only NPCs `from` can see). */
export function fighterFor<M>(npcs: NpcSource, game: FighterGame<M>, line: { name: string; written?: string }, from?: string): Fighter<M> | undefined {
	const link = line.written?.startsWith('[[') ? line.written : undefined;
	const monster = (): Fighter<M> | undefined => {
		const e = game.monster(line.name, from);
		return e ? { entry: e } : undefined;
	};
	const npc = () => npcFighter(npcs, game, link ?? line.name, from);
	return link ? npc() ?? monster() : monster() ?? npc();
}
