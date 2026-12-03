// Both games' text importers are core's one template (core/import/text-importer.ts)
// with their own fence, keys and readers. This checks the template scores and
// reads every input exactly as each game's own importer did before it was
// shared: the old importers are kept here, word for word, as the reference.
import { readdirSync, readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { emptyBundle, BundleEntry } from '../src/core/import/bundle';
import type { Importer } from '../src/core/import/importer';
import { inputText } from '../src/core/import/importer';
import { statblockText, textImporter, TEXT_SCORES } from '../src/core/import/text-importer';
import { looksLikeNimbleText, readNimbleText, splitNimbleText, textNimbleImporter } from '../src/systems/nimble/import-text';
import { looksLike5eText, read5eText, split5eText, text5eImporter } from '../src/systems/dnd5e/import-text';
import { parseStatblock, toStatblockSource } from '../src/systems/nimble/parser';
import { parseStatblock5e, toStatblockSource5e } from '../src/systems/dnd5e/parser';
import { bundledMonsters } from '../src/systems/dnd5e/bestiary';
import { bestiaryEntries } from '../src/systems/nimble/bestiary';
import BESTIARY from '../src/systems/nimble/data/bestiary.json';

// ---------------------------------------------------------------------------------------------
// The importers as they were, before the template.

function oldNimbleBlock(text: string): string | null {
	const fenced = /^\s*(`{3,}|~{3,})\s*nimble\s*\n([\s\S]*?)\n\s*\1\s*$/m.exec(text);
	const body = fenced ? fenced[2] : text;
	return /^\s*name\s*:/im.test(body) && parseStatblock(body) ? body : null;
}
const oldNimble: Importer = {
	id: 'nimble-text',
	label: 'A Nimble stat block (text)',
	system: 'nimble',
	detect: (input) => {
		const t = inputText(input);
		if (!t || /^\s*[[{]/.test(t)) return 0;
		if (oldNimbleBlock(t)) {
			const fence = /^\s*(?:`{3,}|~{3,})\s*([\w-]+)/m.exec(t)?.[1]?.toLowerCase();
			if (fence) return fence === 'nimble' ? 0.9 : 0;
			return /^\s*(level|armor|attacks|movement)\s*:/im.test(t) && !/^\s*(ac|cr|armor class|challenge|hit points)\s*:/im.test(t) ? 0.7 : 0.3;
		}
		return looksLikeNimbleText(t) ? 0.55 : 0;
	},
	read: (input) => {
		const t = inputText(input) ?? '';
		const block = oldNimbleBlock(t);
		if (block) {
			const m = parseStatblock(block)!;
			return { bundle: emptyBundle({ system: 'nimble', source: { name: 'Pasted text' }, content: [{ kind: 'monster', name: m.name, statblock: block }] }) };
		}
		const content: BundleEntry[] = [];
		const notes: string[] = [];
		for (const part of splitNimbleText(t)) {
			const r = readNimbleText(part);
			if (!r) { notes.push('A stat block without its level header or HP was left out.'); continue; }
			content.push(r.entry);
			notes.push(...r.notes.map(n => `${r.entry.name}: ${n}`));
		}
		return content.length ? { bundle: emptyBundle({ system: 'nimble', source: { name: 'Pasted text' }, content }), notes } : { error: 'No stat block with a level and HP was found in this.' };
	},
};

function old5eBlock(text: string): string | null {
	const fenced = /^\s*(`{3,}|~{3,})\s*5e\s*\n([\s\S]*?)\n\s*\1\s*$/m.exec(text);
	const body = fenced ? fenced[2] : text;
	return /^\s*name\s*:/im.test(body) && parseStatblock5e(body) ? body : null;
}
const old5e: Importer = {
	id: '5e-text',
	label: 'A 5e stat block (text)',
	system: 'dnd5e',
	detect: (input) => {
		const t = inputText(input);
		if (!t || /^\s*[[{]/.test(t)) return 0;
		if (old5eBlock(t)) {
			const fence = /^\s*(?:`{3,}|~{3,})\s*([\w-]+)/m.exec(t)?.[1]?.toLowerCase();
			if (fence) return fence === '5e' ? 0.9 : 0;
			return /^\s*(ac|cr|armor class|challenge|hit points)\s*:/im.test(t) && !/^\s*(level|armor|attacks|movement)\s*:/im.test(t) ? 0.7 : 0.3;
		}
		return looksLike5eText(t) ? 0.55 : 0;
	},
	read: (input) => {
		const t = inputText(input) ?? '';
		const block = old5eBlock(t);
		if (block) {
			const m = parseStatblock5e(block)!;
			return { bundle: emptyBundle({ system: 'dnd5e', source: { name: 'Pasted text' }, content: [{ kind: 'monster', name: m.name, statblock: block }] }) };
		}
		const content: BundleEntry[] = [];
		const notes: string[] = [];
		for (const part of split5eText(t)) {
			const r = read5eText(part);
			if (!r) { notes.push('A stat block without its AC or HP was left out.'); continue; }
			content.push(r.entry);
			notes.push(...r.notes.map(n => `${r.entry.name}: ${n}`));
		}
		return content.length ? { bundle: emptyBundle({ system: 'dnd5e', source: { name: 'Pasted text' }, content }), notes } : { error: 'No stat block with an AC and HP was found in this.' };
	},
};

// ---------------------------------------------------------------------------------------------
// What gets pasted: the existing tests' fixtures, every sample-vault block, bundled monsters as
// blocks (fenced, bare, with ~~~), printed stat blocks alone and together, and things that aren't.

const hag = `Mire Hag
lvl 3, Medium Fey
[hp]30 [ar]M [mv]6 [swm]8 [sv]WIL+
Bog-born. Ignores difficult terrain in water and
mud.
Actions: Choose one.
• Claw. Reach 1. 1d8+2.
• Hex. Range 8. The target is Dazed until the
hag's next turn.
Bloodied: She sinks into the mud and gains [ar]H until her next turn.`;
const king = `The Drowned King
Lvl 6 Legendary Large Undead
[hp]40/hero [ar]H [mv]6 [sv]ALL++
ACTIONS: After each hero's turn, choose one:
• Tide. 2d10 to everything within Reach 3.
Last Stand: He regains 20 HP per hero and acts twice.`;
const rat = 'Cave Rat\nLvl 2 Small Beast\n[HP] 20 [AR] M [MV] 6\nActions: choose one\nBite: 1d6+2\nClaw: 2d4\nKeen Nose: advantage to find hidden things';
const goblin2014 = `Goblin
Small humanoid (goblinoid), neutral evil
Armor Class 15 (leather armor, shield)
Hit Points 7 (2d6)
Speed 30 ft.
STR DEX CON INT WIS CHA
8 (−1) 14 (+2) 10 (+0) 10 (+0) 8 (−1) 8 (−1)
Skills Stealth +6
Senses darkvision 60 ft., passive Perception 9
Languages Common, Goblin
Challenge 1/4 (50 XP)
Nimble Escape. The goblin can take the Disengage or
Hide action as a bonus action on each of its turns.
Actions
Scimitar. Melee Weapon Attack: +4 to hit, reach 5 ft., one
target. Hit: 5 (1d6 + 2) slashing damage.`;
const goblin2024 = `Goblin Warrior
Small Fey (Goblinoid), Chaotic Neutral
AC 15 Initiative +2 (12)
HP 10 (3d6)
Speed 30 ft.
MOD SAVE MOD SAVE MOD SAVE
Str 8 −1 −1 Dex 15 +2 +2 Con 10 +0 +0
Int 10 +0 +0 Wis 8 −1 −1 Cha 8 −1 −1
CR 1/4 (XP 50; PB +2)
Actions
Scimitar. Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.`;

const fence = (lang: string, body: string, mark = '```') => `${mark}${lang}\n${body}\n${mark}`;
const sampleBlocks = (() => {
	const out: string[] = [];
	const walk = (dir: string) => {
		for (const e of readdirSync(dir, { withFileTypes: true })) {
			const p = `${dir}/${e.name}`;
			if (e.isDirectory()) walk(p);
			else if (p.endsWith('.md')) for (const m of readFileSync(p, 'utf8').matchAll(/```(nimble|5e)\n[\s\S]*?\n```/g)) out.push(m[0]);
		}
	};
	walk('sample-vault');
	return out;
})();
const nimbleBodies = bestiaryEntries(BESTIARY as never).slice(0, 25).map(e => toStatblockSource(e.monster));
const dnd5eBodies = [...bundledMonsters('2014').slice(0, 15), ...bundledMonsters('2024').slice(0, 15)].map(e => toStatblockSource5e(e.monster));

const INPUTS: [string, string][] = [
	['hag', hag], ['king', king], ['rat', rat], ['hag and king', `${hag}\n\n${king}`], ['king, no HP', king.replace(/\[hp\]40\/hero /, '')],
	['goblin 2014', goblin2014], ['goblin 2024', goblin2024], ['both goblins', `${goblin2014}\n\n${goblin2024}`], ['goblin, no AC', goblin2014.replace(/^Armor Class.*\n/m, '')],
	['5e block', fence('5e', 'name: Bog Wisp\nac: 13\nhp: 9\ncr: 1/2')], ['5e block, bare', 'name: Bog Wisp\nac: 13\nhp: 9\ncr: 1/2'],
	['nimble fence on 5e keys', fence('nimble', 'name: X\nac: 12\nhp: 9')], ['5e fence on nimble keys', fence('5e', 'name: X\nlevel: 1\nhp: 9')],
	['bare, mixed keys', 'name: X\nlevel: 1\nac: 12\nhp: 9'], ['bare, nobody\'s keys', 'name: X\nhp: 9'],
	['json', '{"name": "X"}'], ['json list', '[1, 2]'], ['empty', ''], ['spaces', '   \n  '],
	['prose', 'The goblins attack at dawn. Bring rope.'], ['prose with a level', 'Level 3 of the dungeon has a hag.'],
	['tilde fence', fence('nimble', 'name: Wisp\nlevel: 2\nhp: 12', '~~~')], ['other fence', fence('js', 'name: x')],
	...sampleBlocks.map((b, i): [string, string] => [`sample block ${i}`, b]),
	...sampleBlocks.map((b, i): [string, string] => [`sample block ${i}, bare`, b.replace(/^```\w+\n|\n```$/g, '')]),
	...nimbleBodies.flatMap((b, i): [string, string][] => [[`bestiary ${i}`, fence('nimble', b)], [`bestiary ${i}, bare`, b], [`bestiary ${i}, ~~~`, fence('nimble', b, '~~~~')]]),
	...dnd5eBodies.flatMap((b, i): [string, string][] => [[`SRD ${i}`, fence('5e', b)], [`SRD ${i}, bare`, b]]),
];

const ctx = { plugin: null, sourcePath: '' };
const PAIRS: [string, Importer, Importer][] = [['Nimble', oldNimble, textNimbleImporter], ['5e', old5e, text5eImporter]];

describe('the text importers, made from core\'s template, are the importers they were', () => {
	it('the corpus has blocks of both games and printed text', () => {
		expect(sampleBlocks.some(b => b.startsWith('```nimble'))).toBe(true);
		expect(INPUTS.length).toBeGreaterThan(150);
	});
	for (const [game, before, now] of PAIRS) {
		it(`${game}: the same id, label and game`, () => {
			expect([now.id, now.label, now.system]).toEqual([before.id, before.label, before.system]);
		});
		it(`${game}: the same score for every input`, () => {
			const scores = (imp: Importer) => INPUTS.map(([name, text]) => [name, imp.detect({ files: [], text })]);
			expect(scores(now)).toEqual(scores(before));
			// The corpus reaches every score the template gives.
			expect(new Set(scores(now).map(([, s]) => s))).toEqual(new Set([0, ...Object.values(TEXT_SCORES)]));
		});
		it(`${game}: the same read for every input`, async () => {
			for (const [name, text] of INPUTS) {
				const a = await before.read({ files: [], text }, ctx);
				const b = await now.read({ files: [], text }, ctx);
				expect([name, b]).toEqual([name, a]);
			}
		});
	}
	it('files are read as text the same way', () => {
		const input = { files: [{ name: 'hag.txt', text: hag }] };
		expect(textNimbleImporter.detect(input)).toBe(oldNimble.detect(input));
		expect(text5eImporter.detect({ files: [{ name: 'g.txt', text: goblin2014 }] })).toBe(old5e.detect({ files: [{ name: 'g.txt', text: goblin2014 }] }));
	});
	it('a fence name with regex characters is taken literally', () => {
		expect(statblockText('```a+b\nname: X\n```', 'a+b', () => true)).toBe('name: X');
		expect(statblockText('```aab\nname: X\n```', 'a+b', () => true)).toBe('```aab\nname: X\n```');
	});
});

describe('the text importers tell bare blocks apart by each other\'s keys', () => {
	it('each game\'s keys are the other\'s "other keys", with none written twice', () => {
		const both = 'name: X\nlevel: 1\nac: 12\nhp: 9';
		expect(textNimbleImporter.detect({ files: [], text: both })).toBe(TEXT_SCORES.bare);
		expect(text5eImporter.detect({ files: [], text: both })).toBe(TEXT_SCORES.bare);
		expect(textNimbleImporter.detect({ files: [], text: 'name: X\nlevel: 1\nhp: 9' })).toBe(TEXT_SCORES.ownKeys);
		expect(text5eImporter.detect({ files: [], text: 'name: X\nac: 12\nhp: 9' })).toBe(TEXT_SCORES.ownKeys);
	});
	// Runs last: the importer it makes is one more game for every test after it in this file.
	it('a third game\'s keys count against both games', () => {
		textImporter({
			id: 'third-text', label: 'Third', system: 'third', fence: 'third', parseBlock: () => null, ownKeys: /^\s*(threat)\s*:/im,
			looksLike: () => false, split: t => [t], read: () => null, leftOut: '', none: '',
		});
		expect(textNimbleImporter.detect({ files: [], text: 'name: Wisp\nlevel: 2\nthreat: 3\nhp: 12' })).toBe(TEXT_SCORES.bare);
		expect(text5eImporter.detect({ files: [], text: 'name: Wisp\nac: 12\nthreat: 3\nhp: 12' })).toBe(TEXT_SCORES.bare);
	});
});
