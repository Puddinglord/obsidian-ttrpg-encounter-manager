// A note's portrait (its `portrait:` or `image:` property, framed by `portrait-position:`) and the small round
// avatar lists draw from it. Its own module so lists, cards and sheets can show one without importing the NPC
// card. Every portrait is drawn by portraitImage, so each honours `portrait-position` the same way.

import { App, TFile } from 'obsidian';
import { IMAGE_EXTENSIONS, isRemote, portraitLink } from './npc-card-def';
import { initialsOf, portraitPosition } from './portrait-def';

export interface Portrait {
	/** Something an <img> can load. */
	src: string;
	file?: TFile;
	/** Where the picture sits in its frame (`portrait-position:`, a CSS object-position), if the note says. */
	position?: string;
}

/** The portrait a note's properties point at, if it's an image we can show. */
export function resolvePortrait(app: App, fm: Record<string, unknown> | undefined, sourcePath: string): Portrait | null {
	const link = portraitLink(fm?.portrait ?? fm?.image);
	if (!link) return null;
	const position = portraitPosition(fm) || undefined;
	if (isRemote(link)) return { src: link, position };
	const file = app.metadataCache.getFirstLinkpathDest(link, sourcePath);
	if (!file || !IMAGE_EXTENSIONS.includes(file.extension.toLowerCase())) return null;
	return { src: app.vault.getResourcePath(file), file, position };
}

/** Portrait of the note at `path`, from its cached properties. */
export function portraitOf(app: App, path: string): Portrait | null {
	const file = app.vault.getFileByPath(path);
	if (!file) return null;
	return resolvePortrait(app, app.metadataCache.getFileCache(file)?.frontmatter, path);
}

/** The portrait's picture, at its `portrait-position` (styles read `--nimble-portrait-position`, a saved name). */
export function portraitImage(parent: HTMLElement, p: Portrait, alt = '', lazy = false): HTMLImageElement {
	const img = parent.createEl('img', { attr: { src: p.src, alt, draggable: 'false', ...(lazy ? { loading: 'lazy' } : {}) } });
	if (p.position) img.setCssProps({ '--nimble-portrait-position': p.position });
	return img;
}

/** A sheet's portrait frame: the picture, or the name's initials (in a span with `initialsCls`) when there's none. */
export function fillPortrait(frame: HTMLElement, p: Portrait | null, name: string, initialsCls: string): void {
	if (p) portraitImage(frame, p);
	else frame.createSpan({ cls: initialsCls, text: initialsOf(name) });
}

/** A small round avatar, for lists and hover cards. */
export function renderAvatar(parent: HTMLElement, p: Portrait, cls = ''): HTMLElement {
	const el = parent.createSpan({ cls: `ev-npc-avatar ${cls}`.trim() });
	portraitImage(el, p, '', true);
	return el;
}
