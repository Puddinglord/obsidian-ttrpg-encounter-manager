// Fails when the plugin's own modules import each other in a loop (a imports b, b imports a,
// through any number of steps). A loop makes load order decide what's defined when, and a change
// in one corner breaks another. Part of `npm run lint`.
//
// Only imports that run count: `import type` and `export type` are erased, and dynamic import()
// is loaded later. Fix a loop by moving what both sides need into a module of its own, or by
// handing one side what it needs at load (as Nimble's register.ts hands its runtime its views).
//
//   node scripts/check-imports.mjs            check (exit 1 on a loop)
//   node scripts/check-imports.mjs --stats    also list the modules most imported and importing most

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function sources() {
	const out = [join(root, 'main.ts')];
	const walk = (dir) => {
		for (const e of readdirSync(dir, { withFileTypes: true })) {
			const p = join(dir, e.name);
			if (e.isDirectory()) walk(p);
			else if (p.endsWith('.ts')) out.push(p);
		}
	};
	walk(join(root, 'src'));
	return out;
}

const IMPORT = /^\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;

/** file (repo-relative) → the repo files it imports at run time. */
export function importGraph() {
	const graph = new Map();
	for (const file of sources()) {
		const src = readFileSync(file, 'utf8');
		const deps = new Set();
		for (const m of src.matchAll(IMPORT)) {
			if (m[1] || !m[2].startsWith('.')) continue;
			const base = resolve(dirname(file), m[2]);
			const hit = [`${base}.ts`, join(base, 'index.ts'), base].find(c => c.endsWith('.ts') && existsSync(c));
			if (hit) deps.add(relative(root, hit));
		}
		graph.set(relative(root, file), deps);
	}
	return graph;
}

/** Groups of files that import each other in a loop (Tarjan's strongly connected components). */
export function importLoops(graph) {
	let index = 0;
	const stack = [], on = new Set(), idx = new Map(), low = new Map(), loops = [];
	const visit = (v) => {
		idx.set(v, index); low.set(v, index); index++;
		stack.push(v); on.add(v);
		for (const w of graph.get(v) ?? []) {
			if (!graph.has(w)) continue;
			if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
			else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
		}
		if (low.get(v) === idx.get(v)) {
			const group = [];
			let w;
			do { w = stack.pop(); on.delete(w); group.push(w); } while (w !== v);
			if (group.length > 1 || graph.get(v)?.has(v)) loops.push(group.sort());
		}
	};
	for (const v of graph.keys()) if (!idx.has(v)) visit(v);
	return loops;
}

/** One path around a loop, for the message: a → b → c → a. */
function cycleIn(graph, group) {
	const inGroup = new Set(group);
	const start = group[0];
	const path = [start];
	const seen = new Set([start]);
	const step = (v) => {
		for (const w of graph.get(v) ?? []) {
			if (w === start && path.length > 1) return true;
			if (!inGroup.has(w) || seen.has(w)) continue;
			seen.add(w); path.push(w);
			if (step(w)) return true;
			path.pop();
		}
		return false;
	};
	step(start);
	return [...path, start].join(' → ');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const graph = importGraph();
	if (process.argv.includes('--stats')) {
		const fanIn = new Map();
		for (const deps of graph.values()) for (const d of deps) fanIn.set(d, (fanIn.get(d) ?? 0) + 1);
		console.log('Most imported:');
		for (const [f, n] of [...fanIn].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  ${String(n).padStart(3)}  ${f}`);
		console.log('Importing most:');
		for (const [f, d] of [...graph].sort((a, b) => b[1].size - a[1].size).slice(0, 12)) console.log(`  ${String(d.size).padStart(3)}  ${f}`);
	}
	const loops = importLoops(graph);
	if (!loops.length) {
		console.log(`check-imports: ${graph.size} modules, no import loops.`);
	} else {
		console.error(`check-imports: ${loops.length} import loop${loops.length === 1 ? '' : 's'}:\n`);
		for (const g of loops) console.error(`  ${cycleIn(graph, g)}\n    (${g.length} files: ${g.join(', ')})\n`);
		console.error('Move what both sides need into a module of its own, or hand one side what it needs at load. See scripts/check-imports.mjs.');
		process.exit(1);
	}
}
