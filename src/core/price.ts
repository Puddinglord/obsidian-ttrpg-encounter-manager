// A price as people write it, in gold pieces, the same in every game: the
// first amount with a coin anywhere in the text ("12 gp", "Varies (50 gp)",
// "5–50 gp" as its lower end, "25,000+ gp"), else a plain number as gold.
// The compendiums sort and filter items by it.
// Pure: no Obsidian imports.

const COIN: Record<string, number> = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 };
const AMOUNT = String.raw`\d[\d,]*(?:\.\d+)?`;
const PRICED = new RegExp(String.raw`(${AMOUNT})\s*\+?\s*(?:[–—-]\s*${AMOUNT}\s*\+?\s*)?(cp|sp|ep|gp|pp)\b`, 'i');
const BARE = new RegExp(String.raw`^\s*(${AMOUNT})\s*\+?\s*$`);

const amount = (s: string): number => Number(s.replace(/,/g, ''));

/** "12 gp" → 12, "5 sp" → 0.5, "50 cp" → 0.5, "1,500 gp" → 1500, "12" → 12; undefined when it names no price. */
export function priceGp(cost: string | number | undefined | null): number | undefined {
	if (typeof cost === 'number') return Number.isFinite(cost) ? cost : undefined;
	const text = String(cost ?? '');
	const m = PRICED.exec(text);
	if (m) return amount(m[1]) * COIN[m[2].toLowerCase()];
	const bare = BARE.exec(text);
	return bare ? amount(bare[1]) : undefined;
}
