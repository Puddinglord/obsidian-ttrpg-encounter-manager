// Builds styles.css, the stylesheet Obsidian loads, from its parts in src/styles/: every .css file there,
// joined in name order (the number in front of each name sets its place). Order is the cascade, so a part
// goes where its rules have to come, not where they'd be tidiest. styles.css is a build output, like main.js.
//
//   node scripts/build-styles.mjs           write styles.css
//   node scripts/build-styles.mjs --check   exit 1 if styles.css is missing or differs from the parts
//
// esbuild.config.mjs calls buildStyles() on every build, and in watch mode whenever a part changes.
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const STYLES_DIR = join(ROOT, 'src', 'styles');
export const STYLES_OUT = join(ROOT, 'styles.css');

/** The part files, in the order they're joined. */
export function styleParts() {
	return readdirSync(STYLES_DIR).filter((f) => f.endsWith('.css')).sort();
}

/** styles.css as the parts make it. */
export function joinStyles() {
	return styleParts().map((f) => readFileSync(join(STYLES_DIR, f), 'utf8')).join('');
}

/** Writes styles.css (only when it changed, so a watcher copying it on is not woken for nothing). Returns whether it wrote. */
export function buildStyles() {
	const css = joinStyles();
	if (existsSync(STYLES_OUT) && readFileSync(STYLES_OUT, 'utf8') === css) return false;
	// Written whole and renamed into place, so nothing copying it (a watcher, e2e Obsidians starting side by side) reads half a file.
	const tmp = `${STYLES_OUT}.${process.pid}.tmp`;
	writeFileSync(tmp, css);
	renameSync(tmp, STYLES_OUT);
	return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	if (process.argv.includes('--check')) {
		const ok = existsSync(STYLES_OUT) && readFileSync(STYLES_OUT, 'utf8') === joinStyles();
		if (!ok) {
			console.error(`styles.css ${existsSync(STYLES_OUT) ? 'differs from' : 'is missing; build it from'} src/styles/: run node scripts/build-styles.mjs`);
			process.exit(1);
		}
		console.log(`styles.css matches its ${styleParts().length} parts`);
	} else {
		buildStyles();
		console.log(`styles.css from ${styleParts().length} parts`);
	}
}
