// What a tracker calls another of the same monster, in every game. Pure.

export interface LabelStyle {
	/** Between the name and its number: "-" (Goblin-2), " " (Goblin 2). */
	sep: string;
	/** The first goes by the name alone ("Goblin", then "Goblin 2"); the bare name counts as 1. */
	bare?: boolean;
}

/**
 * The label for one more of `name` in a fight: one past the highest number in it, so a number is never
 * reused for a different creature while its namesakes are still listed (remove Goblin 2 of three, and the
 * next is Goblin 4, not a second Goblin 3 or a new Goblin 2). Names match in any case.
 */
export function numberedLabel(existing: readonly string[], name: string, style: LabelStyle): string {
	const base = name.toLowerCase();
	const prefix = `${base}${style.sep}`;
	let max = 0;
	for (const label of existing) {
		const l = label.toLowerCase();
		if (style.bare && l === base) max = Math.max(max, 1);
		if (!l.startsWith(prefix)) continue;
		const rest = l.slice(prefix.length);
		if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest));
	}
	if (style.bare && max === 0) return name;
	return `${name}${style.sep}${max + 1}`;
}
