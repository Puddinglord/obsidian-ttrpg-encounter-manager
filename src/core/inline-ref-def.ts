// The pure parts of inline references (`nimble:Goblin`, `5e:spell:Fireball`), the
// same in every game: reading one, what it names, where its autocomplete starts and
// what picking a suggestion writes. No Obsidian, so it's unit-tested
// (tests/inline-ref-def.test.ts); core/inline-refs.ts draws the pills.

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The reference in inline code with this prefix (`nimble:Goblin` → "Goblin"), trimmed, or null. */
export function parseRef(code: string, prefix: string, ignoreCase = false): string | null {
	const m = new RegExp(`^\\s*${escape(prefix)}([^]*)$`, ignoreCase ? 'i' : '').exec(code);
	return m?.[1].trim() || null;
}

/** What a reference names: a monster, or a compendium entry (a spell, an item, a condition…). */
export type RefResolved<M, H> = { monster: M } | { hit: H } | undefined;

/**
 * What a reference resolves to, in every game's order. One that names a kind
 * (`spell:Fireball`) is only that kind's entry. A bare name is a monster first;
 * until the vault's monsters are indexed it resolves to nothing (the pill says
 * "Indexing…"), so a monster named like a spell never shows as the spell first.
 * Once they are, it's any compendium entry by that name.
 */
export function resolveRef<M, H>(o: {
	/** The reference names a kind (`spell:`, `item:`…). */
	kinded: boolean;
	/** The monster by that name (bare references only). */
	monster(): M | undefined;
	/** The compendium entry: of the kind named, else anything by that name. */
	hit(): H | undefined;
	/** Are the vault's monsters indexed yet? */
	ready: boolean;
}): RefResolved<M, H> {
	if (o.kinded) {
		const hit = o.hit();
		return hit ? { hit } : undefined;
	}
	const monster = o.monster();
	if (monster) return { monster };
	if (!o.ready) return undefined;
	const hit = o.hit();
	return hit ? { hit } : undefined;
}

/** Autocomplete for a reference: typing after "`prefix" on this line (the text before the cursor). */
export function refTrigger(before: string, prefix: string, ignoreCase = false): { query: string; start: number } | null {
	const m = new RegExp(`\`${escape(prefix)}([^\`]*)$`, ignoreCase ? 'i' : '').exec(before);
	return m ? { query: m[1], start: before.length - m[1].length } : null;
}

/**
 * What picking a suggestion writes: the reference and its closing backtick, over
 * any partial name typed after the cursor up to a closing backtick already there
 * (`after` is the rest of the line). `consume` is how much of `after` it replaces,
 * `cursor` where the cursor goes, from the start of what was typed.
 */
export function refInsertion(after: string, ref: string): { text: string; consume: number; cursor: number } {
	const tail = after.match(/^[^`\s]*`?/)?.[0] ?? '';
	return { text: `${ref}\``, consume: tail.endsWith('`') ? tail.length : 0, cursor: ref.length + 1 };
}
