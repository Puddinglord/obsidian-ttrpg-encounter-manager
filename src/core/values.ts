// Small readers for values of unknown shape (frontmatter, YAML blocks, JSON from other apps) and a
// few string helpers, shared by core and every game so each module doesn't keep its own copy.
// Pure: no Obsidian imports.

/** A plain object, as read from YAML or JSON. */
export type Obj = Record<string, unknown>;

/** Is `v` a plain object (not null, not a list)? */
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `v` when it's a plain object, else an empty one. */
export const obj = (v: unknown): Obj => (isObj(v) ? v : {});

/** The plain objects in a list (anything else in it skipped); [] when `v` isn't a list. */
export const objs = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** A string with something in it, trimmed, or a finite number as text; undefined otherwise (NaN and Infinity too). */
export const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : undefined);

/** A string as it is, or a number as text; '' otherwise. */
export const text = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** Text on one line (runs of spaces and line breaks as one space, trimmed), or a finite number as text; '' otherwise. */
export const oneLine = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

/** A finite number, or a string that is one ("12", " 3.5 "); undefined otherwise. */
export const num = (v: unknown): number | undefined => {
	const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
	return Number.isFinite(n) ? n : undefined;
};

/** A finite number; undefined for anything else, numeric strings too. */
export const finite = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** The first letter in capitals: "goblin" → "Goblin". */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Text to match as itself inside a RegExp. */
export const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The list without repeats, in first-seen order. */
export const uniq = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

/** A note's name from its path: "Campaign/NPCs/Marta.md" → "Marta". */
export const noteBasename = (path: string): string => path.replace(/^.*\//, '').replace(/\.md$/i, '');
