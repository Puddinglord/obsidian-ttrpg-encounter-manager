// The ```ev-original block (original.ts) in reading view: one quiet line saying
// what it was converted from, folded; opened, the original drawn by its own
// game's block. Behind ⋯, Convert again rebuilds the converted block from the
// original with today's converter, for the note's campaign's game.

import { MarkdownRenderChild, MarkdownRenderer, Menu, Notice, setIcon } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { fence } from '../builder/frame';
import { evIcon } from '../icons';
import { confirmAction } from '../touch';
import { blockHash } from './plan';
import { fencedBlocks } from '../content/blocks';
import { convertedBlock, ORIGINAL_LANG, originalAt, readOriginal, replaceConverted } from './original';

export function registerOriginalBlocks(plugin: EmberVaultPlugin): void {
	plugin.registerMarkdownCodeBlockProcessor(ORIGINAL_LANG, (source, el, ctx) => {
		const o = readOriginal(source);
		const box = el.createDiv({ cls: 'ev-original' });
		if (!o) { box.createDiv({ cls: 'ev-original-head', text: 'An original from a conversion, but it can\'t be read.' }); return; }
		const from = plugin.systems.get(o.game);
		// Only that game's own blocks are drawn: what it says it's written in came from a file.
		const own = !!from && [from.id, ...(from.aliases ?? [])].some(a => o.lang === a || o.lang.startsWith(`${a}-`));
		const child = new MarkdownRenderChild(box);
		ctx.addChild(child);
		// One quiet line, folded: what it was converted from. Opened, the original as its own game draws it.
		// Convert again sits behind ⋯: it runs today's converter, so a better converter fixes older notes.
		const head = box.createDiv({ cls: 'ev-original-head' });
		const toggle = head.createEl('button', { cls: 'ev-original-toggle', attr: { 'aria-expanded': 'false' } });
		setIcon(toggle.createSpan({ cls: 'ev-original-caret' }), evIcon('caret-right'));
		toggle.createSpan({ cls: 'ev-original-text', text: `Converted from ${from?.name ?? o.game}${o.converted ? ` on ${o.converted}` : ''}` });
		const more = head.createEl('button', { cls: 'ev-original-more clickable-icon', attr: { 'aria-label': 'More' } });
		setIcon(more, evIcon('more'));
		const body = box.createDiv({ cls: 'ev-original-body' });
		body.hide();
		const setOpen = (open: boolean) => {
			body.toggle(open);
			toggle.setAttr('aria-expanded', String(open));
			box.toggleClass('is-open', open);
			if (open && !body.childElementCount) void MarkdownRenderer.render(plugin.app, fence(own ? o.lang : 'text', o.body), body, ctx.sourcePath, child);
		};
		toggle.addEventListener('click', () => setOpen(!body.isShown()));
		more.addEventListener('click', (e) => {
			const menu = new Menu();
			menu.addItem(i => i.setTitle(body.isShown() ? 'Hide the original' : 'Show the original').setIcon(evIcon('eye')).onClick(() => setOpen(!body.isShown())));
			menu.addItem(i => i.setTitle('Convert again').setIcon(evIcon('arrows-clockwise')).onClick(() => { void convertAgain(plugin, ctx.sourcePath, ctx.getSectionInfo(el)?.lineStart); }));
			menu.showAtMouseEvent(e);
		});
	});
}

/** Rebuild a note's converted block from its original, for the note's campaign's game. */
export async function convertAgain(plugin: EmberVaultPlugin, path: string, line?: number): Promise<boolean> {
	const file = plugin.app.vault.getFileByPath(path);
	if (!file) return false;
	const text = await plugin.app.vault.read(file);
	const all = fencedBlocks(text, new Set([ORIGINAL_LANG]));
	const block = line !== undefined ? originalAt(text, line) : all.length === 1 ? all[0] : undefined;
	const o = block ? readOriginal(block.body) : null;
	const src = o ? plugin.systems.get(o.game) : undefined;
	const dst = plugin.system(path);
	const out = src?.content?.creatures?.out;
	const into = dst.content?.creatures?.in;
	if (!o || !out || !into) { new Notice(`${dst.name} can't convert this yet.`); return false; }
	const c = out({ statblock: o.body });
	if (!c) { new Notice('The original couldn\'t be read.'); return false; }
	const built = into(c);
	// Under the name it has now: a copy, or one you renamed, keeps its own.
	const named = (value: Record<string, unknown>) => {
		const first = dst.content?.writeEntry?.('monster', value);
		const now = first ? /^name:[ \t]*(.+?)[ \t]*$/im.exec(convertedBlock(text, first.lang, line)?.body ?? '')?.[1] : undefined;
		return now && now !== value.name ? dst.content?.writeEntry?.('monster', { ...value, name: now }) : first;
	};
	const written = named(built.value);
	if (!written) { new Notice(`${dst.name} can't write this yet.`); return false; }
	const ok = await confirmAction(plugin.app, 'Convert again?', `The ${dst.name} stat block is built again from the original, with the converter as it is now. Changes you made to it are replaced.`, 'Convert again', true);
	if (!ok) return false;
	let done = false;
	await plugin.app.vault.process(file, t => {
		const next = replaceConverted(t, written.lang, fence(written.lang, written.body), line);
		done = next !== null;
		return next ?? t;
	});
	// Its block is as the converter writes it again, so a later import doesn't take it for your own change.
	if (done) {
		await plugin.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			if (typeof fm.importHash === 'string') fm.importHash = `${fm.importHash.split('.')[0]}.${blockHash(written.body)}`;
		});
	}
	new Notice(done ? `Converted again. ${built.notes.length ? built.notes[0] : ''}`.trim() : 'There was no stat block above it to replace.');
	return done;
}
