// Text from outside, made safe to preview before anything is approved: the
// same words, but nothing that loads from the network (pictures, frames) and
// nothing another plugin would run (code fences, inline queries). Links stay
// links: they do nothing until they're clicked.
// Pure: no Obsidian imports.

const isRemote = (s: string): boolean => /^\s*(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(s.replace(/^\s*!?\[[^\]]*\]\(/, ''));

/** Markdown that only shows its words. Our own inline references (`nimble:Goblin`, `5e:spell:Light`) and ```box fences keep their look. */
export function quietMarkdown(text: string): string {
	return text
		.replace(/\r\n?/g, '\n')
		// Fences: shown as code, whatever language they name.
		.replace(/(`{3,}|~{3,})([^\n`]*)/g, (m, f: string, lang: string) => (/^\s*box\b/.test(lang) ? m : f))
		// Inline code a plugin would run (`= …`, `$= …`).
		.replace(/(`+)(\s*\$?=)/g, (_m, _t: string, rest: string) => `\`·${rest}`)
		// Embedded pictures: the link without loading it. A vault note's embed (![[…]]) stays a link too.
		.replace(/!(?=\[)/g, '')
		// HTML: as typed.
		.replace(/<(?=[a-z/!?%])/gi, '&lt;')
		.replace(/<%/g, '&lt;%');
}

/** A note's properties with pictures from the network left out. */
export function quietFields(fields: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(Object.entries(fields).map(([k, v]) => {
		if (typeof v !== 'string') return [k, v];
		return [k, /^(image|banner|portrait|art|picture|cover)$/i.test(k) && isRemote(v) ? '' : quietMarkdown(v)];
	}));
}

/** An https address, for a link drawn from a file's own words; undefined for anything else ("javascript:…"). */
export function httpsLink(url: string | undefined): string | undefined {
	if (!url) return undefined;
	try { return new URL(url).protocol === 'https:' ? url : undefined; } catch { return undefined; }
}
