// A playlist note: `nimble: playlist`, an optional `mode:`, and a list of links.
// Pure: no Obsidian imports.
//
//   ---
//   nimble: playlist
//   mode: shuffle        # or: in order (the default)
//   ---
//   - [[Lute by the fire.mp3]]
//   - [[The Gilded Goose.mp3]]
//
// List items are links, so Obsidian rewrites them when a file is renamed. Any
// other line (text above or below, a list item that isn't a link) is left as written.

export type PlaylistMode = 'order' | 'shuffle';

export interface PlaylistItem {
	/** The link as written, brackets and all ("[[Lute.mp3]]"). */
	link: string;
	/** The line it's on, counted in the whole note. */
	line: number;
}

const ITEM = /^(\s*)[-*+]\s+(!?\[\[[^\]]+\]\])\s*$/;

/** `mode:` as written in properties: "shuffle" or "shuffled" shuffle; anything else plays in order. */
export function playlistMode(value: unknown): PlaylistMode {
	return typeof value === 'string' && /^shuffle/i.test(value.trim()) ? 'shuffle' : 'order';
}

/** `mode:` read from the note's own properties block (the metadata cache can lag a write). */
export function playlistModeIn(text: string): PlaylistMode {
	const lines = text.split(/\r?\n/);
	if (lines[0]?.trim() !== '---') return 'order';
	for (let i = 1; i < lines.length && lines[i].trim() !== '---'; i++) {
		const m = /^mode\s*:\s*["']?([^"'#]*)/i.exec(lines[i]);
		if (m) return playlistMode(m[1]);
	}
	return 'order';
}

/** The list items that are links, in order. */
export function playlistItems(text: string): PlaylistItem[] {
	const lines = text.split(/\r?\n/);
	const out: PlaylistItem[] = [];
	let start = 0;
	// Skip the properties block.
	if (lines[0]?.trim() === '---') {
		const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
		if (end > 0) start = end + 1;
	}
	for (let i = start; i < lines.length; i++) {
		const m = ITEM.exec(lines[i]);
		if (m) out.push({ link: m[2].replace(/^!/, ''), line: i });
	}
	return out;
}

/** The link for a file, as a playlist writes it: its name with the extension, or its path when the name is taken. */
export function linkFor(path: string, ambiguous = false): string {
	const name = ambiguous ? path : (path.split('/').pop() ?? path);
	return `[[${name}]]`;
}

/**
 * The note's text with its list of links replaced by `links`: the new list goes
 * where the first link item was (after the properties, or at the end, when there
 * was none), the old link items go, and every other line stays.
 */
export function writePlaylist(text: string, links: readonly string[]): string {
	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const lines = text.split(/\r?\n/);
	const items = playlistItems(text);
	const list = links.map(l => `- ${l}`);
	if (items.length) {
		const drop = new Set(items.map(i => i.line));
		const at = items[0].line;
		const out: string[] = [];
		lines.forEach((l, i) => {
			if (i === at) out.push(...list);
			if (!drop.has(i)) out.push(l);
		});
		return out.join(eol);
	}
	if (!list.length) return text;
	// No list yet: at the end, after the properties and any text.
	let at = lines.length;
	while (at > 0 && lines[at - 1].trim() === '') at--;
	const before = lines.slice(0, at);
	const sep = before.length && before[before.length - 1].trim() !== '---' ? [''] : [];
	return [...before, ...sep, ...list, ''].join(eol);
}

/** A new playlist note's text. */
export function newPlaylistText(mode: PlaylistMode = 'order', links: readonly string[] = []): string {
	const fm = ['---', 'nimble: playlist', ...(mode === 'shuffle' ? ['mode: shuffle'] : []), '---'];
	return [...fm, ...links.map(l => `- ${l}`), ''].join('\n');
}
