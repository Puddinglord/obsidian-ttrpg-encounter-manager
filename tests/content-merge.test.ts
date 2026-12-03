// Content on top of the books, the one way every game does it (core/content/merge.ts):
// an entry named like a book's replaces it where it stands, new ones follow in
// pack order, a later pack beats an earlier one, and the vault's homebrew (the
// last pack) beats them all. Then both games' real shapes: Nimble's books and
// 5e's SRD, through each game's own content and merge, and what reads them
// (the compendium's hits, the wizards' spells).
import { afterEach, describe, expect, it } from 'vitest';
import { caseless, mergeLists, onTop, putBy, putByName } from '../src/core/content/merge';
import { contentTag, HOMEBREW, IMPORTED } from '../src/core/content/blocks';
import { Compendium, CompendiumData } from '../src/systems/nimble/compendium';
import { nameKey } from '../src/core/compendium/query';
import { contentNimble, mergeNimbleData, onTop as onTopNimble } from '../src/systems/nimble/content';
import NIMBLE_BOOKS from '../src/systems/nimble/data/compendium.json';
import { allHits, compendium5e, setContentLayer5e, setSpellLibrary5e, Spell5e, spellsFor5e } from '../src/systems/dnd5e/compendium';
import { content5e, mergeCompendium5e } from '../src/systems/dnd5e/content';

type Named = { name: string; from?: string };
const n = (name: string, from?: string): Named => ({ name, ...(from ? { from } : {}) });
const names = (list: Named[]) => list.map(x => x.from ? `${x.name}@${x.from}` : x.name);

/** Packs in the order a campaign uses them, the Homebrew pack last, flattened as each game's runtime does. */
const flatten = (packs: { name: string; entries: { kind: string; name: string; value: Record<string, unknown>; file?: string }[] }[]) =>
	packs.flatMap(p => p.entries.map(e => ({ ...e, pack: p.name })));

describe('onTop: content on top of a list', () => {
	const books = [n('Alpha'), n('Bravo'), n('Charlie')];

	it('replaces an entry of the same name where it stands, ignoring case', () => {
		expect(names(onTop([n('bravo', 'P')], books))).toEqual(['Alpha', 'bravo@P', 'Charlie']);
	});
	it('puts new entries after the books, in the order given', () => {
		expect(names(onTop([n('Zulu', 'P'), n('Delta', 'P')], books))).toEqual(['Alpha', 'Bravo', 'Charlie', 'Zulu@P', 'Delta@P']);
	});
	it('a later entry beats an earlier one of the same name, in the earlier one\'s place', () => {
		expect(names(onTop([n('Echo', 'A'), n('Bravo', 'A'), n('Foxtrot', 'A'), n('echo', 'B'), n('BRAVO', 'B')], books)))
			.toEqual(['Alpha', 'BRAVO@B', 'Charlie', 'echo@B', 'Foxtrot@A']);
	});
	it('leaves the books alone, and hands them back when there\'s nothing on top', () => {
		const copy = books.map(x => ({ ...x }));
		onTop([n('Alpha', 'P')], books);
		expect(books).toEqual(copy);
		expect(onTop([], books)).toBe(books);
		expect(onTop([n('X')], undefined)).toEqual([n('X')]);
		expect(onTop([], undefined)).toEqual([]);
	});
	it('a name the books have twice is replaced once, where the first stood', () => {
		expect(names(onTop([n('Bravo', 'P')], [n('Bravo'), n('Alpha'), n('bravo')]))).toEqual(['Bravo@P', 'Alpha']);
	});
	it('matches names the way the game says: Nimble ignores punctuation, 5e only case', () => {
		const book = [n('Will-o\'-Wisp'), n('Fire Bolt')];
		expect(names(onTop([n('will o wisp', 'P')], book, nameKey))).toEqual(['will o wisp@P', 'Fire Bolt']);
		expect(names(onTop([n('will o wisp', 'P')], book, caseless))).toEqual(['Will-o\'-Wisp', 'Fire Bolt', 'will o wisp@P']);
		expect(names(onTopNimble([n('FIRE-BOLT', 'P')], book))).toEqual(['Will-o\'-Wisp', 'FIRE-BOLT@P']);
	});
});

describe('putBy and putByName: a later pack over an earlier one while content is read', () => {
	it('replaces in place, else appends', () => {
		const list = [n('Alpha', 'A'), n('Bravo', 'A')];
		putByName(list, n('alpha', 'B'));
		putByName(list, n('Charlie', 'B'));
		expect(names(list)).toEqual(['alpha@B', 'Bravo@A', 'Charlie@B']);
	});
	it('keys of the game\'s choosing: a subclass in its class', () => {
		const list: { className: string; name: string }[] = [];
		const key = (s: { className: string; name: string }) => `${s.className.toLowerCase()}|${s.name.toLowerCase()}`;
		putBy(list, { className: 'Wizard', name: 'Ash' }, key);
		putBy(list, { className: 'Druid', name: 'Ash' }, key);
		putBy(list, { className: 'wizard', name: 'ASH' }, key);
		expect(list).toEqual([{ className: 'wizard', name: 'ASH' }, { className: 'Druid', name: 'Ash' }]);
	});
});

describe('mergeLists: every kind at once', () => {
	it('merges each list it\'s given, keeps the rest, and starts a list the books haven\'t got', () => {
		const base = { spells: [n('Fire Bolt'), n('Light')], feats: [n('Alert')], other: 'kept', items: undefined as Named[] | undefined };
		const m = mergeLists(base, { spells: [n('light', 'P'), n('Ember', 'P')], items: [n('Lamp', 'P')], feats: [] });
		expect(names(m.spells)).toEqual(['Fire Bolt', 'light@P', 'Ember@P']);
		expect(m.feats).toBe(base.feats);
		expect(names(m.items!)).toEqual(['Lamp@P']);
		expect(m.other).toBe('kept');
		expect(names(base.spells)).toEqual(['Fire Bolt', 'Light']);
	});
});

describe('Nimble: packs and homebrew on the books', () => {
	const books = NIMBLE_BOOKS as unknown as CompendiumData;
	const spell = (name: string, text: string) => ({ kind: 'spell', name, value: { name, school: 'Fire', tier: 1, text } });
	const bookSpells = new Compendium(books).spells.map(s => s.name);

	it('a pack\'s spell stands where the book\'s did; a later pack beats it; homebrew beats both; new ones follow in order', () => {
		const content = contentNimble(flatten([
			{ name: 'A', entries: [spell('Ignite', 'A.'), spell('Wickflame', 'A new.')] },
			{ name: 'B', entries: [spell('ignite', 'B.'), spell('Cinder Kiss', 'B new.')] },
			{ name: HOMEBREW, entries: [{ ...spell('Wickflame', 'Mine.'), file: 'Content/Wickflame.md' }] },
		]));
		const comp = new Compendium(mergeNimbleData(books, content));
		const list = comp.spells.map(s => s.name);
		expect(list.slice(0, bookSpells.length).map(nameKey)).toEqual(bookSpells.map(nameKey));
		expect(list.slice(bookSpells.length)).toEqual(['Wickflame', 'Cinder Kiss']);
		expect(comp.spell('Ignite')).toMatchObject({ text: 'B.', pack: 'B' });
		expect(comp.spell('Wickflame')).toMatchObject({ text: 'Mine.', pack: HOMEBREW, note: 'Content/Wickflame.md' });
	});
	it('a subclass joins its class in place, and a later pack\'s of the same name replaces it there', () => {
		const berserker = new Compendium(books).classByName('Berserker')!;
		const first = berserker.subclasses![0].name;
		const content = contentNimble(flatten([
			{ name: 'A', entries: [{ kind: 'subclass', name: first, value: { name: first, class: 'Berserker', text: 'A.' } }, { kind: 'subclass', name: 'Path of Ash', value: { name: 'Path of Ash', class: 'Berserker', text: 'A.' } }] },
			{ name: 'B', entries: [{ kind: 'subclass', name: 'path of ash', value: { name: 'path of ash', class: 'berserker', text: 'B.' } }] },
		]));
		const subs = new Compendium(mergeNimbleData(books, content)).classByName('Berserker')!.subclasses!;
		expect(subs.map(s => nameKey(s.name))).toEqual([...berserker.subclasses!.map(s => nameKey(s.name)), 'pathofash']);
		expect(subs[0]).toMatchObject({ name: first, pack: 'A' });
		expect(subs.at(-1)).toMatchObject({ pack: 'B' });
	});
	it('the books\' own data is unchanged', () => {
		const before = JSON.stringify(books.spells);
		mergeNimbleData(books, contentNimble(flatten([{ name: 'A', entries: [spell('Ignite', 'A.')] }])));
		expect(JSON.stringify(books.spells)).toBe(before);
	});
});

describe('5e: packs and homebrew on the SRD, in place as Nimble does', () => {
	afterEach(() => { setContentLayer5e(null); setSpellLibrary5e(null); });
	const spell = (name: string, desc: string, classes = ['Wizard']) => ({ kind: 'spell', name, value: { name, level: 1, school: 'Evocation', castingTime: 'Action', range: '60 feet', components: 'V, S', duration: 'Instantaneous', desc, classes } });
	const feat = (name: string, desc: string) => ({ kind: 'feat', name, value: { name, desc, type: 'general' } });

	it('a pack\'s spell stands where the SRD\'s did (it used to move to the end); a later pack and homebrew beat it', () => {
		const srd = compendium5e('2024').spells.map(s => s.name);
		const at = srd.indexOf('Magic Missile');
		const content = content5e(flatten([
			{ name: 'A', entries: [spell('Magic Missile', 'A.'), spell('Ember Lash', 'A new.')] },
			{ name: 'B', entries: [spell('magic missile', 'B.'), spell('Ash Mote', 'B new.')] },
			{ name: HOMEBREW, entries: [{ ...spell('Ember Lash', 'Mine.'), file: 'Content/Ember Lash.md' }] },
		]));
		setContentLayer5e(() => content);
		const list = compendium5e('2024').spells;
		expect(list.length).toBe(srd.length + 2);
		expect(list[at]).toMatchObject({ name: 'magic missile', desc: 'B.', source: 'B' });
		expect(list.slice(-2).map(s => [s.name, s.desc, s.source])).toEqual([['Ember Lash', 'Mine.', HOMEBREW], ['Ash Mote', 'B new.', 'B']]);
		// The compendium's hits follow: one Magic Missile, the pack's.
		const hits = allHits('2024').filter(h => h.kind === 'spell' && h.name.toLowerCase() === 'magic missile');
		expect(hits).toHaveLength(1);
	});
	it('a pack\'s feat, background and class replace the SRD\'s in place', () => {
		const base = compendium5e('2024');
		const atFeat = base.feats.findIndex(f => f.name === 'Alert');
		const atClass = base.classes.findIndex(c => c.name === 'Wizard');
		const wizard = base.classes[atClass];
		setContentLayer5e(() => content5e(flatten([{ name: 'P', entries: [feat('Alert', 'Mine.'), { kind: 'class', name: 'Wizard', value: { ...wizard, name: 'Wizard', primary: 'Pack' } as unknown as Record<string, unknown> }] }])));
		const m = compendium5e('2024');
		expect(m.feats[atFeat]).toMatchObject({ name: 'Alert', desc: 'Mine.', source: 'P' });
		expect(m.classes.map(c => c.name)).toEqual(base.classes.map(c => c.name));
		expect(m.classes[atClass].primary).toBe('Pack');
	});
	it('subclasses join their class in place; a later pack\'s of the same name wins (it used to show both)', () => {
		const base = compendium5e('2024');
		const fighter = base.classes.find(c => c.name === 'Fighter')!;
		const first = fighter.subclasses[0].name;
		const sub = (name: string, desc: string, cls = 'Fighter') => ({ kind: 'subclass', name, value: { name, class: cls, desc, features: [{ level: 3, name: 'Spark', desc }] } });
		const m = mergeCompendium5e(base, content5e(flatten([
			{ name: 'A', entries: [sub(first, 'A.'), sub('Ember Knight', 'A.')] },
			{ name: 'B', entries: [sub('ember knight', 'B.', 'fighter')] },
		])));
		const subs = m.classes.find(c => c.name === 'Fighter')!.subclasses;
		expect(subs.map(s => s.name.toLowerCase())).toEqual([...fighter.subclasses.map(s => s.name.toLowerCase()), 'ember knight']);
		expect(subs[0]).toMatchObject({ name: first, desc: 'A.' });
		expect(subs.at(-1)).toMatchObject({ desc: 'B.', source: 'B' });
		expect(fighter.subclasses[0].desc).not.toBe('A.');
	});
	it('the wizards\' spells: your ```5e-spell blocks on top of the SRD and packs, by name', () => {
		const lib: Spell5e[] = [{ ...spell('Magic Missile', 'Mine.').value, source: HOMEBREW } as unknown as Spell5e, { ...spell('Ember Lash', 'Mine.').value } as unknown as Spell5e];
		setSpellLibrary5e(() => lib);
		const srd = compendium5e('2024').spells.map(s => s.name);
		const list = spellsFor5e('2024');
		expect(list.map(s => s.name)).toEqual([...srd, 'Ember Lash']);
		expect(list.find(s => s.name === 'Magic Missile')?.desc).toBe('Mine.');
	});
});


describe('the tag on content, every game', () => {
	it('a note that says where it was imported from is tagged Imported; a pack entry keeps its pack', () => {
		expect(contentTag({ pack: 'Homebrew', file: 'Content/Wren.md', value: { imported: 'D&D Beyond' } })).toBe(IMPORTED);
		expect(contentTag({ pack: 'Homebrew', file: 'Content/Wren.md', value: { imported: ' ' } })).toBe('Homebrew');
		expect(contentTag({ pack: 'Lantern Road', value: { imported: 'D&D Beyond' } })).toBe('Lantern Road');
	});
	it('Nimble tags an imported spell note Imported, as 5e does', () => {
		const c = contentNimble([{ kind: 'spell', name: 'Ember Lash', pack: 'Homebrew', file: 'Content/Ember Lash.md', value: { name: 'Ember Lash', school: 'Fire', tier: 1, text: 'Lash.', imported: 'Nimble Nexus' } } as never]);
		expect(c.spells[0]).toMatchObject({ name: 'Ember Lash', pack: IMPORTED, source: IMPORTED, note: 'Content/Ember Lash.md' });
	});
});
