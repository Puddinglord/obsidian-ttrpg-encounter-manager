// What a tracker calls another of the same monster, in every game. Pure.

export interface LabelStyle {
	/** Between the name and its number: "-" (Goblin-2), " " (Goblin 2). */
	sep: string;
	/** The first goes by the name alone ("Goblin", then "Goblin 2"); the bare name counts as 1. */
	bare?: boolean;
}

/**
 * The label for one more of `name` in a fight: one past the highest number it has ever given that name, so
 * a number always means the same creature for the whole fight (remove Goblin 3 of three, and the next is
 * Goblin 4). `used` is the fight's memory of those numbers (lowercase name → highest); it's updated here.
 * A fight saved before it existed falls back to the labels still listed. Names match in any case.
 */
export function numberedLabel(existing: readonly string[], name: string, style: LabelStyle, used?: Record<string, number>): string {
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
	max = Math.max(max, used?.[base] ?? 0);
	if (used) used[base] = max + 1;
	if (style.bare && max === 0) return name;
	return `${name}${style.sep}${max + 1}`;
}
