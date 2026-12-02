// A note's portrait (its `portrait:` or `image:` property) and the small round avatar lists draw from
// it. Its own module so lists, cards and sheets can show one without importing the NPC card.

import { App, TFile } from 'obsidian';
import { IMAGE_EXTENSIONS, isRemote, portraitLink } from './npc-card-def';

export interface Portrait {
	/** Something an <img> can load. */
	src: string;
	file?: TFile;
}

/** The portrait a note's properties point at, if it's an image we can show. */
export function resolvePortrait(app: App, fm: Record<string, unknown> | undefined, sourcePath: string): Portrait | null {
	const link = portraitLink(fm?.portrait ?? fm?.image);
	if (!link) return null;
	if (isRemote(link)) return { src: link };
	const file = app.metadataCache.getFirstLinkpathDest(link, sourcePath);
	if (!file || !IMAGE_EXTENSIONS.includes(file.extension.toLowerCase())) return null;
	return { src: app.vault.getResourcePath(file), file };
}

/** Portrait of the note at `path`, from its cached properties. */
export function portraitOf(app: App, path: string): Portrait | null {
	const file = app.vault.getFileByPath(path);
	if (!file) return null;
	return resolvePortrait(app, app.metadataCache.getFileCache(file)?.frontmatter, path);
}

/** A small round avatar, for lists and hover cards. */
export function renderAvatar(parent: HTMLElement, p: Portrait, cls = ''): HTMLElement {
	const el = parent.createSpan({ cls: `nimble-npc-avatar ${cls}`.trim() });
	el.createEl('img', { attr: { src: p.src, alt: '', draggable: 'false', loading: 'lazy' } });
	return el;
}
