// Builds the style guide from content.mjs: ../style-guide.html (the page, drawn with the design study's and the
// music study's own parts) and GUIDE.md (the same words as text, for agents and for reading a diff).
//
//   node prototypes/style-guide/build.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { INTRO, RULES, SURFACES, THEMING } from './content.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const study = join(here, '../design-study/src');
const music = join(here, '../music-study/src');
const own = join(here, 'src');

// Only what draws Nimble and 5e. The other games' files, the research and the study's own pages stay out: they
// hold reference pictures of other products, which we look at but don't publish.
const LEAVE_OUT = /^(29b|45|46|5[5-9]|6\d|72|73|74|75|79|9[1-9])/;
const MUSIC = ['10-music-icons.js', '10-music.css', '20-music-data.js', '30-music-parts.js'];
// What the files above expect from the ones left out.
const STAND_INS = "const S = (label, url) => ({ label, url });\nconst RESEARCH = { '5e': {}, nimble: {} };\nfor (const id of ['coc', 'dh', 'pf']) DEFS[id] = {};";

const parts = (ext) => [
	...readdirSync(study).sort().filter((f) => !LEAVE_OUT.test(f)).map((f) => [study, f]),
	...MUSIC.map((f) => [music, f]),
].filter(([, f]) => f.endsWith(ext)).map(([dir, f]) => {
	let text = readFileSync(join(dir, f), 'utf8');
	// The research boards' reference pictures, by the one function that draws them.
	text = text.replace(/^const REF5 = .*$/m, "const REF5 = () => '';");
	// The game-icons.net glyphs (CC BY, credited one by one in the study): nothing here draws them.
	text = text.replace(/^const ICON_WORLD = \{\n[\s\S]*?^\};$/m, 'const ICON_WORLD = {};');
	if (f === '40-model.js') text += `\n${STAND_INS}`;
	return `/* ---- ${f} ---- */\n${text}`;
}).join('\n');

const list = (items) => items.map((t) => `- ${t}`).join('\n');

function markdown() {
	const rel = (p) => `../../${p}`;
	const out = [
		'<!-- Built from content.mjs by build.mjs. Edit that, not this. -->',
		'# Ember Vault style guide',
		INTRO,
		'This is the text of the [style guide](../style-guide.html). Look at the page too: most of it is pictures. Without a browser, `node prototypes/style-guide/check.mjs --shots=<folder> <section>` saves a section as images you can open.',
		'## Rules',
		...RULES.map((r) => `### ${r.title}\n\n${r.text}\n\n- Do: ${r.good}\n- Don’t: ${r.bad}`),
		'The full list, with the reasons, is in the [design study’s README](../design-study/README.md#the-rules).',
		...SURFACES.map((s) => [
			`## ${s.title}`,
			`Section \`${s.id}\`. ${s.lede}`,
			`The same in every game:\n\n${list(s.same)}`,
			`Up to the game:\n\n${list(s.differs)}`,
			`Build it with:\n\n${list(s.reuse.map(([p, what]) => `[${p}](${rel(p)}): ${what}`))}`,
			`Styles: ${s.look.map((p) => `[${p.split('/').pop()}](${rel(p)})`).join(', ')}`,
			`Check:\n\n${list([...s.checks, `\`npm run build && node e2e/visual.mjs ${s.visual}\` (needs Obsidian installed)`])}`,
		].join('\n\n')),
		`## ${THEMING.title}`,
		THEMING.lede,
		`Choose:\n\n${list(THEMING.choose.map(([t, text, how]) => `**${t}.** ${text} (${how})`))}`,
		`Leave alone:\n\n${list(THEMING.never)}`,
		`Before you open the PR:\n\n${list(THEMING.checklist)}`,
		`Where it goes:\n\n${THEMING.steps.map(([p, text], i) => `${i + 1}. [${p}](${rel(p)}): ${text}`).join('\n')}`,
	];
	return `${out.join('\n\n')}\n`;
}

export function buildGuide() {
	const read = (f) => readFileSync(join(own, f), 'utf8');
	// "<" is escaped so no text can close the script it sits in.
	const content = JSON.stringify({ INTRO, RULES, SURFACES, THEMING }).replace(/</g, '\\u003c');
	const guide = read('guide.js');
	const html = [
		read('head.html'), '<style>\n', parts('.css'), read('guide.css'), '</style>\n</head>\n', read('body.html'),
		'<script>\n', parts('.js'), `\nconst GUIDE = ${content};\n`, guide, '</script>\n</body>\n</html>\n',
	].join('');
	const images = [...new Set([...guide.matchAll(/'(design-study\/shots\/[\w.-]+)'/g)].map((m) => m[1]))];
	return { html, md: markdown(), images };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const { html, md, images } = buildGuide();
	writeFileSync(join(here, '../style-guide.html'), html);
	writeFileSync(join(here, 'GUIDE.md'), md);
	console.log(`built style-guide.html (${Math.round(html.length / 1024)} kB, ${images.length} pictures) and GUIDE.md`);
}
