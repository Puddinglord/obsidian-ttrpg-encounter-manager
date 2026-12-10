// Sounds written inline, in any text: a read-aloud, a callout, the middle of a sentence.
//
//   `sound:Door creak`                      by name: the file's (or playlist's) own channel
//   `effect:Door creak`                     music:, ambience:, effect: play it on that channel
//   `effect:The old door (Door creak.wav)`  your words shown, the file pinned in brackets
//
// Inline code isn't a link, so Obsidian won't update it when a file is renamed or moved;
// renameSoundRefs does it instead (pure, tested).

import type { Channel } from './library';

export type SoundWord = 'sound' | 'music' | 'ambience' | 'effect';

export interface SoundRef {
	word: SoundWord;
	/** What the pill shows: the name, or your words before the brackets. */
	label: string;
	/** What it plays: a name, a file name or a path. */
	target: string;
	/** Written as `label (target)`. */
	pinned: boolean;
}

const REF = /^(sound|music|ambience|effect):\s*(\S.*?)\s*$/i;
const PIN = /^(.*\S)\s*\(([^()]*\S[^()]*)\)$/;

/** The sound in an inline code, or null when it isn't one. */
export function parseSoundRef(code: string): SoundRef | null {
	const m = REF.exec(code);
	if (!m) return null;
	const word = m[1].toLowerCase() as SoundWord;
	const body = m[2];
	const pin = PIN.exec(body);
	if (pin) return { word, label: pin[1].trim(), target: pin[2].trim(), pinned: true };
	return { word, label: body, target: body, pinned: false };
}

/** The inline code for a sound (without its backticks). */
export function soundRefText(r: SoundRef): string {
	return `${r.word}:${r.pinned ? `${r.label} (${r.target})` : r.target}`;
}

/** The channel a word plays on; `sound:` plays on the file's own. */
export function soundChannel(word: SoundWord): Channel | undefined {
	return word === 'music' ? 'music' : word === 'ambience' ? 'ambience' : word === 'effect' ? 'effects' : undefined;
}

const lower = (s: string) => s.toLowerCase();
const extOf = (s: string) => /\.[a-z0-9]+$/i.exec(s.split('/').pop() ?? '')?.[0] ?? '';
const fileOf = (p: string) => p.split('/').pop() ?? p;
const nameOf = (p: string) => fileOf(p).replace(/\.[a-z0-9]+$/i, '');

/** Does `target`, as written, name the file at `path`: the path, its tail, the file name, or the bare name? */
function names(target: string, path: string): boolean {
	const t = lower(target), p = lower(path);
	if (t === p || p.endsWith(`/${t}`)) return true;
	if (t.includes('/')) return false;
	return t === lower(fileOf(path)) || (!extOf(target) && t === lower(nameOf(path)));
}

/** `target` rewritten for the file's new path, in the form it was written: a path, a file name or a bare name. */
function renamed(target: string, to: string): string {
	if (target.includes('/')) return to.replace(/\.md$/i, extOf(target) ? '.md' : '');
	return extOf(target) ? fileOf(to) : nameOf(to);
}

/** Fenced blocks whose body is note text (a read-aloud box): their sounds are read like the note's. */
const TEXT_FENCES = new Set(['box']);

/**
 * A note's text with its sound refs to the file that was at `from` pointing at `to`. Only inline
 * code is read, and code blocks are left alone (a box's text isn't code). Returns the text unchanged
 * when nothing named it.
 */
export function renameSoundRefs(text: string, from: string, to: string): string {
	let fence: { mark: string; text: boolean } | null = null;
	return text.split('\n').map((line) => {
		const f = /^\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(line);
		if (f) {
			if (!fence) fence = { mark: f[1][0], text: TEXT_FENCES.has(f[2].toLowerCase()) };
			else if (f[1][0] === fence.mark) fence = null;
			return line;
		}
		if (fence && !fence.text) return line;
		// A run of backticks opens inline code; only single ones hold a ref (``…`` is code about code).
		return line.replace(/(`+)([^`\n]+?)\1(?!`)/g, (whole, ticks: string, code: string) => {
			if (ticks.length !== 1) return whole;
			const r = parseSoundRef(code);
			if (!r || !names(r.target, from)) return whole;
			const target = renamed(r.target, to);
			if (target === r.target) return whole;
			return `\`${soundRefText({ ...r, target, label: r.pinned ? r.label : target })}\``;
		});
	}).join('\n');
}
