// The ```music block: a music card in any note. Pure: no Obsidian imports.
//
//   ```music
//   title: The Gilded Goose
//   [[Tavern night]]                 a playlist, or a track: music
//   ambience: [[Crackling hearth.ogg]]
//   effect: [[Door creak.ogg]]
//   ```
//
// A line without a prefix plays on the channel its file's folder gives it
// (Music/Ambience is ambience, Music/Effects effects, else music). Lines the
// format doesn't know are kept where they are, so an edit doesn't lose them.

import type { Channel } from './library';

export interface MusicLine {
	/** The link as written ("[[Rain.ogg]]"). */
	link: string;
	/** Set by a prefix ("ambience: [[…]]"); otherwise the file's folder decides. */
	channel?: Channel;
}

export type MusicEntry = { kind: 'link'; line: MusicLine } | { kind: 'extra'; text: string };

export interface MusicDef {
	title?: string;
	entries: MusicEntry[];
}

const PREFIX: Record<string, Channel> = {
	music: 'music', track: 'music', playlist: 'music',
	ambience: 'ambience', ambient: 'ambience', loop: 'ambience',
	effect: 'effects', effects: 'effects', sfx: 'effects', sound: 'effects',
};

const LINK = /^!?\[\[[^\]]+\]\]$/;

/** One line of a card (or an encounter's `music:` value): a link, with or without a channel prefix. */
export function parseMusicLine(raw: string): MusicLine | null {
	let s = raw.trim().replace(/^[-*+]\s+/, '');
	let channel: Channel | undefined;
	const m = s.match(/^([a-z]+)\s*:\s*(.+)$/i);
	if (m && PREFIX[m[1].toLowerCase()]) { channel = PREFIX[m[1].toLowerCase()]; s = m[2].trim(); }
	if (!LINK.test(s)) return null;
	const line: MusicLine = { link: s.replace(/^!/, '') };
	if (channel) line.channel = channel;
	return line;
}

export function parseMusicBlock(source: string): MusicDef {
	const def: MusicDef = { entries: [] };
	for (const raw of source.split(/\r?\n/)) {
		const t = raw.trim();
		if (!t) continue;
		const title = t.match(/^(?:title|name)\s*:\s*(.*)$/i);
		if (title && def.title === undefined && !LINK.test(title[1].trim())) { def.title = title[1].trim(); continue; }
		const line = parseMusicLine(t);
		if (line) def.entries.push({ kind: 'link', line });
		else def.entries.push({ kind: 'extra', text: raw.trimEnd() });
	}
	return def;
}

/** The links of a card, in order. */
export function musicLines(def: MusicDef): MusicLine[] {
	return def.entries.flatMap(e => (e.kind === 'link' ? [e.line] : []));
}

const WORD: Record<Channel, string> = { music: 'music', ambience: 'ambience', effects: 'effect' };

export function musicLineText(l: MusicLine): string {
	return l.channel ? `${WORD[l.channel]}: ${l.link}` : l.link;
}

export function musicBlockSource(def: MusicDef): string {
	const lines: string[] = [];
	if (def.title) lines.push(`title: ${def.title}`);
	for (const e of def.entries) lines.push(e.kind === 'link' ? musicLineText(e.line) : e.text);
	return lines.join('\n');
}

/** A card with new links, keeping its title and the lines it didn't understand (after the links). */
export function withLines(def: MusicDef, lines: readonly MusicLine[]): MusicDef {
	const extra = def.entries.filter(e => e.kind === 'extra');
	return { title: def.title, entries: [...lines.map(line => ({ kind: 'link' as const, line })), ...extra] };
}

export function musicFence(def: MusicDef): string {
	return `\`\`\`music\n${musicBlockSource(def)}\n\`\`\``;
}

/** A note's `music:` property ("[[Tavern night]]", or a list of them) as card lines. */
export function propertyLines(value: unknown): MusicLine[] {
	const vals = Array.isArray(value) ? value : value == null ? [] : [value];
	const out: MusicLine[] = [];
	for (const v of vals) {
		if (typeof v !== 'string') continue;
		for (const part of v.split(/,(?![^[]*\]\])/)) {
			const t = part.trim();
			if (!t) continue;
			const line = parseMusicLine(t) ?? (/[[\]]/.test(t) ? null : { link: `[[${t}]]` });
			if (line) out.push(line);
		}
	}
	return out;
}
