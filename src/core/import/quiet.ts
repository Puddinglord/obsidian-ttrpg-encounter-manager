// Text from outside, made safe to preview before anything is approved: the
// same words, but nothing that loads from the network (pictures, frames) and
// nothing another plugin would run (code fences, inline queries). Links stay
// links: they do nothing until they're clicked.
// Pure: no Obsidian imports.

/** Markdown that only shows its words. Our own inline references (`nimble:Goblin`, `5e:spell:Light`) and ```box fences keep their look. */
export function quietMarkdown(text: string): string {
	return text
		.replace(/\r\n?/g, '\n')
		// Fences: shown as code, whatever language they name.
		.replace(/^([ \t>*+\-\d.]*)(`{3,}|~{3,})([^\n`]*)$/gm, (m, lead: string, f: string, lang: string) => (/^\s*box\b/.test(lang) ? m : `${lead}${f}`))
		// Inline code a plugin would run (`= …`, `$= …`).
		.replace(/(`+)([^`\n]+)\1/g, (m, t: string, code: string) => (/^\s*\$?=/.test(code) ? `${t}·${code}${t}` : m))
		// Embedded pictures: the link without loading it. A vault note's embed (![[…]]) stays a link too.
		.replace(/!(?=\[)/g, '')
		// HTML: as typed.
		.replace(/<(?=[a-z/!?%])/gi, '&lt;')
		.replace(/<%/g, '&lt;%');
}

/** A note's properties with pictures from the network left out: a picture is a vault file's link or path, or nothing. */
export function quietFields(fields: Record<string, unknown>): Record<string, unknown> {
	const quiet = (v: unknown): unknown => {
		if (typeof v === 'string') return quietMarkdown(v);
		if (Array.isArray(v)) return v.map(quiet);
		if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, quiet(x)]));
		return v;
	};
	return Object.fromEntries(Object.entries(fields).map(([k, v]) => {
		if (!/^(image|banner|portrait|art|picture|cover)$/i.test(k)) return [k, quiet(v)];
		return [k, typeof v === 'string' && !/[:]|\/\/|\\\\|%3a|&/i.test(v) ? v : ''];
	}));
}

/** An https address, for a link drawn from a file's own words; undefined for anything else ("javascript:…"). */
export function httpsLink(url: string | undefined): string | undefined {
	if (!url) return undefined;
	try { return new URL(url).protocol === 'https:' ? url : undefined; } catch { return undefined; }
}
