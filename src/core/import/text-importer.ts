// A game's stat block pasted as text, the one way every game takes it: our own
// ```<fence> block (fenced, or its bare "name: …" lines), else the stat block
// as the books print it, one or several pasted one after another. The game
// brings what's its own: its fence and block parser, the keys of its bare
// blocks (any other text importer's keys are another game's), and how it
// finds, splits and reads printed text (nimble/import-text.ts,
// dnd5e/import-text.ts). Lines a page wrapped are joined back by wrapped.ts.
// Pure: no Obsidian imports.

import { emptyBundle, BundleEntry } from './bundle';
import type { Importer } from './importer';
import { inputText } from './importer';

export interface TextImporterSpec {
	/** Stable: "nimble-text", "5e-text". */
	id: string;
	label: string;
	/** The game's id: "nimble", "dnd5e". */
	system: string;
	/** The game's stat block fence: "nimble", "5e". */
	fence: string;
	/** A stat block's body as the game reads it; null when it isn't one. */
	parseBlock: (body: string) => { name: string } | null;
	/** In a bare block, keys that are this game's ("level:", "armor:"). Every other text importer's are another game's. */
	ownKeys: RegExp;
	/** Does this read like the game's stat block as printed? Cheap: it's asked on every paste. */
	looksLike: (text: string) => boolean;
	/** Printed stat blocks pasted one after another, one text each. */
	split: (text: string) => string[];
	/** One printed stat block as a content entry, with anything worth a look; null when it can't be read. */
	read: (text: string) => { entry: BundleEntry; notes: string[] } | null;
	/** Said when a stat block was left out ("A stat block without its AC or HP was left out."). */
	leftOut: string;
	/** Said when none could be read. */
	none: string;
}

/** How sure a text importer is: its fence, a bare block with its keys, a bare block with nobody's, printed text. */
export const TEXT_SCORES = { fenced: 0.9, ownKeys: 0.7, bare: 0.3, printed: 0.55 } as const;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The body of a ```<fence> block in the text (else the text itself), when it reads as one: "name: …" lines the parser takes. */
export function statblockText(text: string, fence: string, parse: (body: string) => unknown): string | null {
	const fenced = new RegExp(`^\\s*(\`{3,}|~{3,})\\s*${escape(fence)}\\s*\\n([\\s\\S]*?)\\n\\s*\\1\\s*$`, 'm').exec(text);
	const body = fenced ? fenced[2] : text;
	return /^\s*name\s*:/im.test(body) && parse(body) ? body : null;
}

/** Each text importer's own keys, by id: a bare block with another game's keys isn't only this one's. */
const KEYS = new Map<string, RegExp>();

/** Does the text use keys of a text importer other than `id`? */
const othersKeys = (id: string, text: string): boolean => [...KEYS].some(([other, keys]) => other !== id && keys.test(text));

/** A game's text importer, from what's its own. Its keys count as another game's for every other one made here. */
export function textImporter(spec: TextImporterSpec): Importer {
	KEYS.set(spec.id, spec.ownKeys);
	const pasted = (content: BundleEntry[]) => emptyBundle({ system: spec.system, source: { name: 'Pasted text' }, content });
	return {
		id: spec.id,
		label: spec.label,
		system: spec.system,
		detect: (input) => {
			const t = inputText(input);
			if (!t || /^\s*[[{]/.test(t)) return 0;
			if (statblockText(t, spec.fence, spec.parseBlock)) {
				// Fenced, the fence says which game; bare, its keys do.
				const fence = /^\s*(?:`{3,}|~{3,})\s*([\w-]+)/m.exec(t)?.[1]?.toLowerCase();
				if (fence) return fence === spec.fence ? TEXT_SCORES.fenced : 0;
				return spec.ownKeys.test(t) && !othersKeys(spec.id, t) ? TEXT_SCORES.ownKeys : TEXT_SCORES.bare;
			}
			return spec.looksLike(t) ? TEXT_SCORES.printed : 0;
		},
		read: (input) => {
			const t = inputText(input) ?? '';
			const block = statblockText(t, spec.fence, spec.parseBlock);
			if (block) return { bundle: pasted([{ kind: 'monster', name: spec.parseBlock(block)!.name, statblock: block }]) };
			const content: BundleEntry[] = [];
			const notes: string[] = [];
			for (const part of spec.split(t)) {
				const r = spec.read(part);
				if (!r) { notes.push(spec.leftOut); continue; }
				content.push(r.entry);
				notes.push(...r.notes.map(n => `${r.entry.name}: ${n}`));
			}
			return content.length ? { bundle: pasted(content), notes } : { error: spec.none };
		},
	};
}
