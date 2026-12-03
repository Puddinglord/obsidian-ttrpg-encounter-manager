import { describe, expect, it } from 'vitest';
import { fighterFor, FighterEntry, FighterGame, npcFighter, NpcSource } from '../src/core/fighters';
import type { NpcInfo } from '../src/core/campaigns';
import { buildCampaigns, freePath } from '../src/core/campaign-model';
import { monsterCopyFolder, monsterFileName } from '../src/core/copy-to-vault';

// A game whose monsters are just their HP, and NPCs the way both games' are found.
type Mon = { name: string; hp: number; from?: string };

const BOOK: Record<string, FighterEntry<Mon>> = {
	goblin: { name: 'Goblin', filePath: '', monster: { name: 'Goblin', hp: 7 }, bundled: true },
	'bandit captain': { name: 'Bandit Captain', filePath: 'Bestiary/Bandit Captain.md', monster: { name: 'Bandit Captain', hp: 65 } },
	// A monster that shares an NPC's name.
	'mira vale': { name: 'Mira Vale', filePath: '', monster: { name: 'Mira Vale', hp: 1 }, bundled: true },
};

const NPCS: (NpcInfo & { props: Record<string, unknown> })[] = [
	{ path: 'Camp/NPCs/Mira Vale.md', name: 'Mira Vale', aliases: ['Captain Vale'], campaign: 'Camp', props: { statblock: '`game:Bandit Captain`', hp: 40, hp_now: 12 } },
	{ path: 'Camp/NPCs/Old Bram.md', name: 'Old Bram', aliases: [], campaign: 'Camp', props: { title: 'Bram the Elder', hp: 9 } },
	{ path: 'Camp/NPCs/Quiet Sal.md', name: 'Quiet Sal', aliases: [], campaign: 'Camp', props: {} },
	{ path: 'Other/NPCs/Hidden.md', name: 'Hidden', aliases: [], campaign: 'Other', props: { hp: 3 } },
];

const seen: { name: string; from?: string }[] = [];
const npcs: NpcSource = {
	npcNamed(name, from) {
		const want = (/^\[\[([^\]|#]+)/.exec(name.trim())?.[1] ?? name).trim().toLowerCase();
		const visible = (n: NpcInfo) => !n.campaign || !from || from.startsWith(`${n.campaign}/`);
		return NPCS.find(n => visible(n) && (n.name.toLowerCase() === want || n.aliases.some(a => a.toLowerCase() === want)));
	},
	npcProps: (npc) => NPCS.find(n => n.path === npc.path)?.props ?? {},
};

const game: FighterGame<Mon> = {
	monster(name, from) {
		seen.push({ name, from });
		return BOOK[name.toLowerCase()];
	},
	statblock: (v) => String(v ?? '').replace(/^`?game:/, '').replace(/`$/, '').trim(),
	npc(name, props, base, ref) {
		const hp = Number(props.hp) || base?.monster.hp;
		if (!hp) return undefined;
		const now = Number(props.hp_now);
		return { monster: { name, hp, from: base ? ref : undefined }, hpNow: Number.isFinite(now) && props.hp_now !== undefined ? now : undefined };
	},
};

const FROM = 'Camp/Session 1.md';

describe('what a line of an encounter block fights with (both games)', () => {
	it('a plain name is a monster first', () => {
		expect(fighterFor(npcs, game, { name: 'Goblin' }, FROM)).toEqual({ entry: BOOK.goblin });
		// A monster beats an NPC of the same name…
		expect(fighterFor(npcs, game, { name: 'Mira Vale' }, FROM)?.npc).toBeUndefined();
	});

	it('…and a [[link]] means the NPC, even when a monster has the name', () => {
		const f = fighterFor(npcs, game, { name: 'Mira Vale', written: '[[Mira Vale]]' }, FROM);
		expect(f?.npc?.path).toBe('Camp/NPCs/Mira Vale.md');
		expect(f?.entry).toEqual({ name: 'Mira Vale', filePath: 'Camp/NPCs/Mira Vale.md', monster: { name: 'Mira Vale', hp: 40, from: 'Bandit Captain' } });
		expect(f?.hpNow).toBe(12);
	});

	it('a name no monster has is an NPC, found by alias too', () => {
		expect(fighterFor(npcs, game, { name: 'Captain Vale' }, FROM)?.npc?.name).toBe('Mira Vale');
	});

	it('a [[link]] to no NPC falls back to the monster', () => {
		expect(fighterFor(npcs, game, { name: 'Goblin', written: '[[Goblin]]' }, FROM)).toEqual({ entry: BOOK.goblin });
	});

	it('an NPC shows as its title, else its note\'s name, and keeps no hpNow when the note has none', () => {
		const f = npcFighter(npcs, game, 'Old Bram', FROM);
		expect(f?.entry.name).toBe('Bram the Elder');
		expect(f?.entry.filePath).toBe('Camp/NPCs/Old Bram.md');
		expect(f && 'hpNow' in f).toBe(false);
	});

	it('looks the NPC\'s block up from the NPC\'s own note, and monsters from the block\'s note', () => {
		seen.length = 0;
		fighterFor(npcs, game, { name: 'Captain Vale' }, FROM);
		expect(seen).toEqual([{ name: 'Captain Vale', from: FROM }, { name: 'Bandit Captain', from: 'Camp/NPCs/Mira Vale.md' }]);
	});

	it('an NPC with nothing to fight with, or one the note can\'t see, is nothing', () => {
		expect(fighterFor(npcs, game, { name: 'Quiet Sal' }, FROM)).toBeUndefined();
		expect(fighterFor(npcs, game, { name: 'Hidden' }, FROM)).toBeUndefined();
		expect(fighterFor(npcs, game, { name: 'Hidden' }, 'Other/x.md')?.entry.monster.hp).toBe(3);
		expect(fighterFor(npcs, game, { name: 'Nobody' }, FROM)).toBeUndefined();
	});
});

describe('Copy to vault (both games): where the note goes and what it is called', () => {
	const n = (path: string, fm: Record<string, unknown> = {}) => ({ path, fm });
	const all = buildCampaigns([
		n('Campaigns/Vecna/Vecna.md', { nimble: 'campaign' }),
		n('Campaigns/Vecna/Prelude/Prelude.md', { nimble: 'chapter' }),
		n('Campaigns/Lantern/Lantern.md', { nimble: 'campaign', system: '5e' }),
		n('Campaigns/Lantern/Bestiary/Owlbear.md', { nimble: 'monster' }),
	]);
	const named = (name: string) => all.find(c => c.name === name);

	it('goes in the campaign\'s Monsters folder, or the one it already keeps monsters in', () => {
		expect(monsterCopyFolder(named('Vecna'))).toBe('Campaigns/Vecna/Monsters');
		expect(monsterCopyFolder(named('Lantern'))).toBe('Campaigns/Lantern/Bestiary');
	});

	it('outside any campaign, in Bestiary', () => {
		expect(monsterCopyFolder(undefined)).toBe('Bestiary');
	});

	it('names files the way every note is named (safeName: "-" for what no file system takes), "Monster" when nothing is left', () => {
		expect(monsterFileName('Goblin')).toBe('Goblin');
		expect(monsterFileName('Krogg, Goblin King')).toBe('Krogg, Goblin King');
		expect(monsterFileName(' Ooze: Grey [Huge]? ')).toBe('Ooze- Grey -Huge--');
		expect(monsterFileName('  ')).toBe('Monster');
	});

	it('takes the first free name: Name, Name 2, Name 3…', () => {
		const taken = new Set(['Bestiary/Goblin.md', 'Bestiary/Goblin 2.md']);
		expect(freePath('Bestiary/Goblin.md', p => taken.has(p))).toBe('Bestiary/Goblin 3.md');
		expect(freePath('Bestiary/Orc.md', p => taken.has(p))).toBe('Bestiary/Orc.md');
		// A dot in a folder's name isn't an extension.
		expect(freePath('v1.2/Goblin', p => p === 'v1.2/Goblin', true)).toBe('v1.2/Goblin 2');
	});
});

import { statblockRef } from '../src/core/note-kinds';

describe('the monster an NPC\'s statblock: names, every game', () => {
	it('reads a plain name, a link, an alias link and the game\'s reference', () => {
		expect(statblockRef('Veteran', '5e')).toBe('Veteran');
		expect(statblockRef('[[Veteran]]', '5e')).toBe('Veteran');
		expect(statblockRef('[[Veteran|the old soldier]]', 'nimble')).toBe('Veteran');
		expect(statblockRef('`5e:Veteran`', '5e')).toBe('Veteran');
		expect(statblockRef('`nimble:Goblin Boss`', 'nimble')).toBe('Goblin Boss');
		expect(statblockRef('`NIMBLE:Goblin`', 'nimble')).toBe('Goblin');
	});
});
