// Copy reference and Insert in note (core/compendium/refs.ts): the buttons under a compendium page in every game.
import { describe, expect, it } from 'vitest';
import type { App } from 'obsidian';
import { refActions } from '../src/core/compendium/refs';

describe('refActions', () => {
	const app = {} as App;

	it('copies or inserts the reference, saying which in the tooltip', () => {
		const a = refActions(app, '`5e:spell:Fireball`', 'Fireball');
		expect(a.map(x => x.label)).toEqual(['Copy reference', 'Insert in note']);
		expect(a.map(x => x.icon)).toEqual(['copy', 'at-sign']);
		expect(a[0].title).toBe('Copy `5e:spell:Fireball` to paste into any note');
		expect(a[1].title).toBe('Insert `5e:spell:Fireball` into the note you were editing (copies it when no note is open)');
	});

	it('has no buttons for what can\'t be referenced', () => {
		expect(refActions(app, undefined, 'Nothing')).toEqual([]);
	});
});
