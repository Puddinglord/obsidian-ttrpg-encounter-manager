// 5e's content packs per campaign: a note sees its own campaign's packs (its
// monsters, spells, classes), never another campaign's, whichever is active;
// a note outside any campaign sees the active one's; a pack for one edition
// stays out of the other.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import type { App } from 'obsidian';
import { ContentLayers } from '../src/core/content/layers';
import { readPack, type KindsFor, type LoadedPack } from '../src/core/content/packs';
import { allHits, compendium5e, contentKey5e, findHit, setContentLayer5e, spellsFor5e } from '../src/systems/dnd5e/compendium';
import { KINDS_5E, packsByEdition5e } from '../src/systems/dnd5e/content';
import { classOf } from '../src/systems/dnd5e/character-draft';
import { Dnd5eIndex } from '../src/systems/dnd5e/monster-index';
import { buildEntries5e } from '../src/systems/dnd5e/compendium-entries';

const kindsFor: KindsFor = () => ({ id: 'dnd5e', name: '5e', kinds: KINDS_5E, editions: ['2024', '2014'] });
const HEARTH = readPack(readFileSync('docs/content/examples/5e-hearth-and-cinder.json', 'utf8'), 'Ember Vault/Content/Hearth.json', kindsFor);
const ASH: LoadedPack = readPack(JSON.stringify({
	pack: 'Ash', system: '5e', edition: '2014',
	entries: [{ kind: 'class', name: 'Ash Warden', hitDie: 10, saves: ['STR', 'CON'], features: [] }],
}), 'Ember Vault/Content/Ash.json', kindsFor);

/** North uses Hearth and Cinder (a 2024-or-any pack with Cinder Hound and Ember Lash); South uses Ash (2014 only); West none. */
function campaigns(active = 'North') {
	const state = { active };
	const uses: Record<string, LoadedPack[]> = { North: [HEARTH], South: [ASH], West: [] };
	const layers = new ContentLayers({
		campaign: (path) => {
			const at = (path && /^(North|South|West)\//.exec(path)?.[1]) || state.active;
			return { folder: at, home: `${at}/${at}.md` };
		},
		packs: (home) => uses[(home ?? state.active).split('/')[0]],
	}, packsByEdition5e);
	setContentLayer5e((ed, path) => layers.for(path)?.(ed) ?? null);
	return state;
}

afterEach(() => setContentLayer5e(null));

describe('5e content packs per campaign', () => {
	it('the pack is whole: a monster, a spell, a subclass', () => {
		expect(HEARTH.error).toBeUndefined();
		expect(HEARTH.entries.map(e => e.kind)).toEqual(expect.arrayContaining(['monster', 'spell', 'subclass']));
	});

	it('a note sees its campaign\'s pack monsters, never another campaign\'s, whichever is active', () => {
		const index = new Dnd5eIndex({} as App);
		const state = campaigns('South');
		expect(index.get('Cinder Hound', '2024', 'North/Fight.md')?.name).toBe('Cinder Hound');
		expect(index.get('Cinder Hound', '2024', 'South/Fight.md')).toBeUndefined();
		expect(index.get('Cinder Hound', '2024', 'West/Fight.md')).toBeUndefined();
		expect(index.all('2024', 'North/Fight.md').some(e => e.name === 'Cinder Hound')).toBe(true);
		expect(index.all('2024', 'South/Fight.md').some(e => e.name === 'Cinder Hound')).toBe(false);
		state.active = 'North';
		expect(index.get('Cinder Hound', '2024', 'South/Fight.md')).toBeUndefined();
		// The book's monsters are everyone's.
		expect(index.get('Goblin Warrior', '2024', 'South/Fight.md')?.name).toBe('Goblin Warrior');
	});

	it('a note outside any campaign, or no note, sees the active campaign\'s', () => {
		const index = new Dnd5eIndex({} as App);
		const state = campaigns('North');
		expect(index.get('Cinder Hound', '2024', 'Loose.md')?.name).toBe('Cinder Hound');
		expect(findHit('2024', 'Ember Lash', 'spell')).toBeDefined();
		state.active = 'West';
		expect(index.get('Cinder Hound', '2024', 'Loose.md')).toBeUndefined();
		expect(findHit('2024', 'Ember Lash', 'spell')).toBeUndefined();
	});

	it('references, cards and pickers read the note\'s campaign: spells, subclasses, classes', () => {
		campaigns('South');
		expect(findHit('2024', 'Ember Lash', 'spell', 'North/Notes.md')).toMatchObject({ spell: { source: 'Hearth and Cinder' } });
		expect(findHit('2024', 'Ember Lash', 'spell', 'South/Notes.md')).toBeUndefined();
		expect(allHits('2024', 'North/a.md').length).toBeGreaterThan(allHits('2024', 'South/a.md').length);
		expect(spellsFor5e('2024', 'North/a.md').some(s => s.name === 'Ember Lash')).toBe(true);
		expect(spellsFor5e('2024', 'West/a.md').some(s => s.name === 'Ember Lash')).toBe(false);
		expect(compendium5e('2024', 'West/a.md')).toBe(compendium5e('2024', 'South/a.md'));
		expect(buildEntries5e('2024', [], false, [], 'North/a.md').some(e => e.name === 'Ember Lash')).toBe(true);
		expect(buildEntries5e('2024', [], false, [], 'South/a.md').some(e => e.name === 'Ember Lash')).toBe(false);
	});

	it('keeps a pack to its edition', () => {
		campaigns('North');
		expect(classOf('2014', 'Ash Warden', 'South/Hero.md')?.hitDie).toBe(10);
		expect(classOf('2024', 'Ash Warden', 'South/Hero.md')).toBeUndefined();
		expect(classOf('2014', 'Ash Warden', 'North/Hero.md')).toBeUndefined();
	});

	it('names each campaign\'s compendium, so caches built from it stay apart', () => {
		campaigns('North');
		expect(contentKey5e('2024', 'North/a.md')).not.toBe(contentKey5e('2024', 'West/a.md'));
		expect(contentKey5e('2024', 'West/a.md')).toBe(contentKey5e('2024', 'South/a.md'));
	});
});
