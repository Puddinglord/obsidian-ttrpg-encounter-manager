// Every game's blocks: Edit is the GM's (core's addEditButton), and a block that
// can't be read shows core's error box.
import { describe, expect, it } from 'vitest';
import type { MarkdownPostProcessorContext } from 'obsidian';
import type EmberVaultPlugin from '../main';
import { addEditButton } from '../src/core/builder/commands';
import { registerKind } from '../src/core/builder/frame';
import { blockError, needsName } from '../src/core/block-error';

describe('Edit on a block', () => {
	registerKind('test', 'spell', { label: 'Spell', icon: 'wand-2' }, () => { throw new Error('not opened here'); });
	const ctx = { sourcePath: 'Camp/Note.md', getSectionInfo: () => ({ lineStart: 0, lineEnd: 2, text: '' }) } as unknown as MarkdownPostProcessorContext;
	const edit = (player: boolean) => {
		const el = document.body.createDiv();
		const plugin = { playerView: (path?: string) => player && path === 'Camp/Note.md' } as unknown as EmberVaultPlugin;
		addEditButton(plugin, el, ctx, { system: 'test', kind: 'spell', lang: 'test-spell', source: 'name: X', seed: {} });
		return el.querySelector('button.ev-block-edit');
	};
	it('shows for the GM', () => expect(edit(false)).not.toBeNull());
	it('never shows in a campaign you play in', () => expect(edit(true)).toBeNull());
});

describe('a block that can\'t be read', () => {
	it('shows core\'s error box: what\'s wrong, then the fix', () => {
		const el = document.body.createDiv();
		const err = blockError(el, 'Map image not found.', 'Add a line like image: [[My map.png]].');
		expect(err.className).toBe('ev-error');
		expect(err.querySelector('strong')?.textContent).toBe('Map image not found. ');
		expect(err.textContent).toBe('Map image not found. Add a line like image: [[My map.png]].');
	});
	it('says what to name it', () => {
		const el = document.body.createDiv();
		expect(needsName(el, 'spell', 'Ember Lash').textContent).toBe('This spell needs a name. Add a line like "name: Ember Lash" to this block.');
	});
});
