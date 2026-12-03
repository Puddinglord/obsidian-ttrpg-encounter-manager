import { describe, expect, it } from 'vitest';
import { GAME_COMMANDS, gameCommandStep, registerGameCommands, type GameActions } from '../src/core/game-commands';
import type EmberVaultPlugin from '../main';

type Cmd = { id: string; name: string; checkCallback: (checking: boolean) => boolean | void; editorCheckCallback?: (checking: boolean, editor: unknown, ctx: unknown) => boolean | void };

/** A plugin whose active campaign's game has these actions. */
function fake(actions: GameActions | undefined, o: { player?: boolean; party?: number; refs?: boolean } = {}) {
	const commands: Cmd[] = [];
	const log: string[] = [];
	const plugin = {
		playerView: () => !!o.player,
		system: () => ({ id: 'dnd5e', actions: actions && (() => actions) }),
		inlineRefs: { prefix: (id: string) => (id === 'dnd5e' && o.refs !== false ? '5e:' : undefined) },
		settings: { party: Array.from({ length: o.party ?? 0 }, (_, i) => ({ name: `Hero ${i}` })) },
		openParty: () => { log.push('party editor'); },
		addCommand: (c: Cmd) => { commands.push(c); },
	} as unknown as EmberVaultPlugin;
	registerGameCommands(plugin);
	const cmd = (id: string) => commands.find(c => c.id === id)!;
	return { plugin, commands, cmd, log };
}

describe('game commands', () => {
	it('keep the ids Nimble registered first, so hotkeys still work', () => {
		const ids = GAME_COMMANDS.map(c => c.id);
		for (const id of ['search-compendium', 'add-monster', 'add-party', 'start-combat', 'next-round', 'end-combat', 'resume-combat']) expect(ids).toContain(id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('never say "command" in a name (Obsidian review rule)', () => {
		for (const c of GAME_COMMANDS) expect(c.name.toLowerCase()).not.toContain('command');
	});

	it('are offered only where the game has the action', () => {
		const { cmd } = fake({ nextTurn: { can: () => true, run: () => {} } });
		expect(cmd('next-turn').checkCallback(true)).toBe(true);
		expect(cmd('next-round').checkCallback(true)).toBe(false);
		expect(cmd('search-compendium').checkCallback(true)).toBe(false);
		expect(fake(undefined).cmd('next-turn').checkCallback(true)).toBe(false);
	});

	it('a step runs only when it can', () => {
		const ran: string[] = [];
		let running = false;
		const { cmd } = fake({
			startCombat: { can: () => !running, run: () => { running = true; ran.push('start'); } },
			endCombat: { can: () => running, run: () => { running = false; ran.push('end'); } },
		});
		expect(cmd('end-combat').checkCallback(true)).toBe(false);
		expect(cmd('start-combat').checkCallback(true)).toBe(true);
		expect(ran).toEqual([]);
		cmd('start-combat').checkCallback(false);
		expect(cmd('start-combat').checkCallback(true)).toBe(false);
		cmd('end-combat').checkCallback(false);
		expect(ran).toEqual(['start', 'end']);
	});

	it('fight commands are the GM\'s; searching the compendium is everyone\'s', () => {
		const actions: GameActions = { searchCompendium: () => {}, addMonster: () => {}, startCombat: { can: () => true, run: () => {} } };
		const { plugin } = fake(actions, { player: true });
		const step = (id: string) => gameCommandStep(plugin, GAME_COMMANDS.find(c => c.id === id)!);
		expect(step('search-compendium')).toBeDefined();
		expect(step('add-monster')).toBeUndefined();
		expect(step('start-combat')).toBeUndefined();
	});

	it('Add the party opens the party editor when there is no party yet', () => {
		let added = 0;
		const none = fake({ addParty: () => { added++; return 0; } });
		none.cmd('add-party').checkCallback(false);
		expect(none.log).toEqual(['party editor']);
		expect(added).toBe(0);
		const some = fake({ addParty: () => { added++; return 2; } }, { party: 2 });
		some.cmd('add-party').checkCallback(false);
		expect(added).toBe(1);
		expect(some.log).toEqual([]);
	});

	it('Insert monster reference starts a reference in the note\'s game', () => {
		let typed = '';
		const editor = { replaceSelection: (t: string) => { typed += t; } };
		const insert = fake(undefined).cmd('insert-reference');
		expect(insert.editorCheckCallback!(true, editor, { file: { path: 'x.md' } })).toBe(true);
		insert.editorCheckCallback!(false, editor, { file: { path: 'x.md' } });
		expect(typed).toBe('`5e:');
		expect(fake(undefined, { refs: false }).cmd('insert-reference').editorCheckCallback!(true, editor, {})).toBe(false);
	});
});
