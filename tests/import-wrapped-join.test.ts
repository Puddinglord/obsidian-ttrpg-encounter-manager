import { describe, expect, it } from 'vitest';
import { joinWrapped } from '../src/core/import/wrapped';
import { readNimbleText } from '../src/systems/nimble/import-text';
import { read5eText } from '../src/systems/dnd5e/import-text';

describe('joinWrapped: a line a page wrapped, joined back the same way in both games', () => {
	it.each([
		['The goblin can', 'hide.', 'The goblin can hide.'],
		['a hyphen-', 'ated word', 'a hyphenated word'],
		['a 10-', 'foot pole', 'a 10-foot pole'],
		['a Half-', 'Orc', 'a Half-Orc'],
		['range 20–', '40 feet', 'range 20–40 feet'],
		['and then—', 'nothing', 'and then—nothing'],
		['a 1- or 2-handed', 'weapon', 'a 1- or 2-handed weapon'],
		['', 'first', 'first'],
	])('%s + %s', (text, line, want) => {
		expect(joinWrapped(text, line)).toBe(want);
	});

	const nimble = (feature: string) => `Mire Hag
lvl 3, Medium Fey
[hp]30 [ar]M [mv]6
${feature}`;
	const dnd5e = (feature: string) => `Goblin
Small humanoid (goblinoid), neutral evil
Armor Class 15
Hit Points 7 (2d6)
Speed 30 ft.
${feature}`;
	const nimbleText = (f: string) => (readNimbleText(nimble(f))?.entry.traits as { text: string }[])[0].text;
	const dnd5eText = (f: string) => (read5eText(dnd5e(f))?.entry.traits as { desc: string }[])[0].desc;

	it('both games read a wrapped en dash, hyphen and plain break alike', () => {
		for (const [feature, want] of [
			['Bog Step. Moves 20–\n40 feet through mud.', 'Moves 20–40 feet through mud.'],
			['Bog Step. Sinks into the hyphen-\nated mud.', 'Sinks into the hyphenated mud.'],
			['Bog Step. Wields a 1- or 2-handed\nclub.', 'Wields a 1- or 2-handed club.'],
		]) {
			expect(nimbleText(feature)).toBe(want);
			expect(dnd5eText(feature)).toBe(want);
		}
	});
});
