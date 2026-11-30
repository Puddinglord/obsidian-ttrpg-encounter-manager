// What an import will do with each record: add it (new), bring an earlier
// import of the same thing up to date (update), leave it (same: imported
// before and unchanged), or leave it because the vault already has its own by
// that name (yours: never touched). Earlier imports are found by the source's
// id, else by name among imports from the same place; an update is offered when
// the source has changed since, and starts unticked when you've edited yours.
// Pure: no Obsidian imports.

import type { CheckedRecord, RecordType } from './bundle';

export type PlanStatus = 'new' | 'update' | 'same' | 'yours' | 'unusable';

/** Something the vault has, for matching: a content entry, a monster note, an NPC, a map. */
export interface Have {
	type: RecordType;
	kind: string;
	name: string;
	/** Its import's id (`importId`), when it was imported. */
	importId?: string;
	/** It was imported (it says `imported:`), so an import may update it. */
	imported: boolean;
	/** The note it's in. */
	file: string;
	/** Where it was imported from ("Nimble Nexus"): a name alone only matches another import from the same place. */
	from?: string;
	/** The source as it was when imported (`sourceHash`): an update is offered only when the source has changed since. */
	sourceHash?: string;
	/** Its block isn't as the import wrote it: you've changed it, so an update starts unticked. */
	edited?: boolean;
	/** Its block now, for what an update changes. */
	block?: string;
	/** The name its block says, when the note has been renamed. */
	also?: string;
	/** The game its block is for, when that's known: another game's is never brought up to date from this one. */
	game?: string;
}

export interface PlanItem {
	record: CheckedRecord;
	status: PlanStatus;
	/** The note it updates, or the one that's already yours. */
	file?: string;
	/** Ticked to start with: new things and updates. */
	on: boolean;
	/** For an update: the vault's block as it is now, for what changes. */
	before?: string;
	/** For an update: you've changed the vault's copy since it was imported. */
	edited?: boolean;
	/** Matched by name alone, so it may be another thing by that name: an update starts unticked, and a copy is offered. */
	byName?: boolean;
	/** Left as it is, but a copy can be imported beside it. */
	canCopy?: boolean;
	/** It repeats something earlier in the list: what it was planned as before that was seen. */
	repeat?: { status: PlanStatus; on: boolean };
	/** Yours: written as a copy under another name ("Mire Hag (Nimble Nexus)"), when ticked. */
	copy?: boolean;
	/** A map: a location note for each pin with text, the pin linking to it (instead of the map's key). */
	roomNotes?: boolean;
}

const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** A value with its keys sorted and its import fields gone, as text, for "has it changed?". */
export function stableText(v: unknown): string {
	const norm = (x: unknown): unknown => {
		if (Array.isArray(x)) return x.map(norm);
		if (x && typeof x === 'object') {
			return Object.fromEntries(Object.keys(x).filter(k => k !== 'imported' && k !== 'importId').sort().map(k => [k, norm((x as Record<string, unknown>)[k])]));
		}
		return x;
	};
	return JSON.stringify(norm(v));
}

/** A short, stable hash of text (two FNV-1a passes): for "has this changed?", never for security. */
export function hashText(t: string): string {
	let a = 0x811c9dc5, b = 0x01000193;
	for (let i = 0; i < t.length; i++) {
		a = Math.imul(a ^ t.charCodeAt(i), 0x01000193);
		b = Math.imul(b ^ t.charCodeAt(t.length - 1 - i), 0x811c9dc5);
	}
	return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** A record's source as it came in (a converted one: before it was converted, so a better converter isn't a change). */
export const sourceHash = (r: CheckedRecord): string => hashText(stableText(r.original ?? r.value ?? {}));

/** Where a record is from, as its note says it: its own source, else its import's, else "Import". */
export const sourceName = (r: CheckedRecord, from?: string): string => r.source?.name?.trim() || from?.trim() || 'Import';

/** What makes a record the same thing as another: its source's id, else its name and where it's from. */
export const recordKey = (r: CheckedRecord, from?: string): string => `${r.type}|${key(r.kind)}|${r.source?.id ? `#${r.source.id}` : `${key(r.name)}|${key(sourceName(r, from))}`}`;

/** A block's body, for "is it as the import wrote it?": trailing spaces and blank ends aside. */
export const blockHash = (body: string): string => hashText(body.replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/\s+$/, '')).join('\n').trim());

/** Content entries of a kind, monsters, NPCs…: what a record can be matched against. */
const sameGroup = (r: CheckedRecord, h: Have) => r.type === h.type && (r.type === 'map' || key(r.kind) === key(h.kind));

/**
 * Each record's plan. `from`: where the whole import came from, for records that don't say; `system`: its game's id. Only content is ever
 * updated: an NPC or a map imported before is left as it is (you may have written in it since).
 */
export function planRecords(records: readonly CheckedRecord[], have: readonly Have[], from?: string, system?: string): PlanItem[] {
	const seen = new Set<string>();
	return records.map((record): PlanItem => {
		if (!record.value) return { record, status: 'unusable', on: false };
		// The same thing twice in one bundle (its id, else its name): the first one counts.
		const id = record.source?.id;
		const self = recordKey(record, from);
		if (seen.has(self)) return { record, status: 'unusable', on: false };
		seen.add(self);
		const group = have.filter(h => sameGroup(record, h));
		const named = group.filter(h => [h.name, h.also].some(n => n !== undefined && key(n) === key(record.name)));
		const place = key(sourceName(record, from));
		// By id; by name only among imports from the same place that one of the two has no id for.
		const byId = id ? group.find(h => h.importId === id) : undefined;
		const earlier = byId ?? named.find(h => h.imported && key(h.from ?? '') === place && (!id || !h.importId));
		// Imported before as another game's (converted, or not): that one stays, and this can come in beside it.
		if (earlier?.game && system && earlier.game !== system) return { record, status: 'yours', file: earlier.file, on: false };
		if (earlier) {
			const name = byId ? {} : { byName: true };
			if (record.type !== 'content') return { record, status: 'same', file: earlier.file, on: false, ...name, ...(byId ? {} : { canCopy: true }) };
			if (!earlier.sourceHash || earlier.sourceHash === sourceHash(record)) return { record, status: 'same', file: earlier.file, on: false };
			return { record, status: 'update', file: earlier.file, on: !!byId && !earlier.edited, before: earlier.block, ...name, ...(earlier.edited ? { edited: true } : {}) };
		}
		// A copy of it, made beside yours before.
		const copied = id ? group.find(h => h.importId === `${id}#copy`) : undefined;
		if (copied) return { record, status: 'same', file: copied.file, on: false };
		if (named.length) return { record, status: 'yours', file: named[0].file, on: false };
		return { record, status: 'new', on: true };
	});
}

/** "Added 3, updated 1." */
export function planResultText(r: { added: number; updated: number }): string {
	const parts = [r.added ? `added ${r.added}` : '', r.updated ? `updated ${r.updated}` : ''].filter(Boolean);
	if (!parts.length) return 'Nothing was added.';
	const s = parts.join(', ');
	return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}

/** The same thing from two sources (a collection and one of its monsters): the first that can be imported counts. */
export function markRepeats(lists: readonly { items: PlanItem[]; from?: string; system?: string }[]): void {
	const seen = new Set<string>();
	for (const l of lists) for (const p of l.items) {
		if (p.repeat) { p.status = p.repeat.status; p.on = p.repeat.on; p.repeat = undefined; }
		if (p.status !== 'new' && p.status !== 'update' && p.status !== 'yours') continue;
		const k = `${l.system ?? ''}|${recordKey(p.record, l.from)}`;
		if (!seen.has(k)) { seen.add(k); continue; }
		p.repeat = { status: p.status, on: p.on };
		p.status = 'unusable';
		p.on = false;
		p.copy = false;
	}
}
