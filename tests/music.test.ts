import { describe, expect, it } from 'vitest';
import { buildLibrary, findTrack, formatLong, formatTime, isAudioPath, linkTarget, trackAt } from '../src/core/music/library';
import { current, jumpTo, makeQueue, next, nextRepeat, previous, setShuffle } from '../src/core/music/queue';
import { newPlaylistText, playlistItems, playlistMode, playlistModeIn, writePlaylist } from '../src/core/music/playlist-def';
import { musicBlockSource, musicLines, parseMusicBlock, parseMusicLine, propertyLines, withLines } from '../src/core/music/music-def';
import { encounterBlockSource, parseEncounterBlock } from '../src/core/encounter-def';

const F = { music: 'Music', ambience: 'Ambience', effects: 'Effects' };
const C = 'Campaigns/Road/Music';

describe('the library', () => {
	const paths = [
		`${C}/Taverns/Lute.mp3`, `${C}/Taverns/Ale Song.ogg`, `${C}/Heroic Age.mp3`, `${C}/Battle/Clash.mp3`,
		`${C}/ambience/Rain.ogg`, `${C}/Effects/Door.wav`, `${C}/Effects/Monsters/Roar.wav`,
		`${C}/Playlists/Battle.md`, `${C}/cover.png`, 'Campaigns/Other/Music/Theirs.mp3', 'Shared/Bell.mp3',
	];

	it('sorts files into channels by their folder, in any case', () => {
		const lib = buildLibrary(paths, [C], F);
		expect(lib.music.map(t => t.name)).toEqual(['Heroic Age', 'Clash', 'Ale Song', 'Lute']);
		expect(lib.ambience.map(t => t.name)).toEqual(['Rain']);
		expect(lib.effects.map(t => [t.name, t.group])).toEqual([['Door', ''], ['Roar', 'Monsters']]);
		expect(lib.groups.map(g => g.name)).toEqual(['', 'Battle', 'Taverns']);
	});

	it('leaves out notes, pictures and other campaigns, and adds the shared folder', () => {
		const lib = buildLibrary(paths, [C, 'Shared'], F);
		expect(lib.tracks.map(t => t.path)).not.toContain(`${C}/cover.png`);
		expect(lib.tracks.map(t => t.path)).not.toContain('Campaigns/Other/Music/Theirs.mp3');
		expect(lib.music.map(t => t.name)).toContain('Bell');
	});

	it('follows renamed channel folders', () => {
		const t = trackAt(`${C}/Loops/Rain.ogg`, C, { music: 'Music', ambience: 'Loops', effects: 'SFX' });
		expect(t?.channel).toBe('ambience');
	});

	it('resolves links with and without extensions, by path, case-insensitively', () => {
		const lib = buildLibrary(paths, [C], F);
		expect(findTrack('[[Lute.mp3]]', lib.tracks)?.path).toBe(`${C}/Taverns/Lute.mp3`);
		expect(findTrack('[[lute]]', lib.tracks)?.path).toBe(`${C}/Taverns/Lute.mp3`);
		expect(findTrack('[[Taverns/Lute.mp3|My lute]]', lib.tracks)?.path).toBe(`${C}/Taverns/Lute.mp3`);
		expect(findTrack(`[[${C}/Heroic Age.mp3]]`, lib.tracks)?.name).toBe('Heroic Age');
		expect(findTrack('[[Missing.mp3]]', lib.tracks)).toBeUndefined();
		expect(findTrack('[[Lute.ogg]]', lib.tracks)).toBeUndefined();
	});

	it('reads link targets and times', () => {
		expect(linkTarget('![[Rain.ogg|soft]]')).toBe('Rain.ogg');
		expect(linkTarget('[[Battle#top]]')).toBe('Battle');
		expect(isAudioPath('a/b.FLAC')).toBe(true);
		expect(isAudioPath('a/b.md')).toBe(false);
		expect(formatTime(187)).toBe('3:07');
		expect(formatTime(3725)).toBe('1:02:05');
		expect(formatLong(42 * 60)).toBe('42 min');
		expect(formatLong(65 * 60)).toBe('1 h 5 min');
	});
});

/** A fixed sequence of "random" numbers. */
const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

describe('the queue', () => {
	const items = ['a', 'b', 'c', 'd'];

	it('plays in order, stops at the end with repeat off, goes round with repeat all', () => {
		let q = makeQueue(items, { repeat: 'off' });
		const seen = [current(q)];
		for (let n = next(q, { auto: true }); n; n = next(n, { auto: true })) { seen.push(current(n)); q = n; }
		expect(seen).toEqual(items);
		const all = makeQueue(items, { repeat: 'all', start: 3 });
		expect(current(next(all, { auto: true }))).toBe('a');
	});

	it('repeat one plays the track again when it ends, but Next moves on', () => {
		const q = makeQueue(items, { repeat: 'one', start: 1 });
		expect(current(next(q, { auto: true }))).toBe('b');
		expect(current(next(q))).toBe('c');
	});

	it('shuffles without repeats in a pass, starting where asked', () => {
		const q = makeQueue(items, { shuffle: true, start: 2 }, seq(0.9, 0.1, 0.5, 0.3));
		expect(current(q)).toBe('c');
		expect([...q.order].sort()).toEqual([0, 1, 2, 3]);
	});

	it('a new shuffled pass never starts on the track that just ended', () => {
		for (let k = 0; k < 20; k++) {
			let q = makeQueue(items, { shuffle: true, repeat: 'all' });
			q = { ...q, pos: q.order.length - 1 };
			const last = current(q);
			const n = next(q, {}, seq(0, 0, 0, 0.5))!;
			expect(current(n)).not.toBe(last);
		}
	});

	it('previous restarts after 3 s, else steps back (round to the last)', () => {
		const q = makeQueue(items, { start: 1 });
		expect(previous(q, 10).restart).toBe(true);
		expect(current(previous(q, 1).queue)).toBe('a');
		expect(current(previous(makeQueue(items), 1).queue)).toBe('d');
	});

	it('turning shuffle on or off keeps the track that is playing', () => {
		const q = makeQueue(items, { start: 2 });
		const s = setShuffle(q, true);
		expect(current(s)).toBe('c');
		expect(current(setShuffle(s, false))).toBe('c');
		expect(current(jumpTo(q, 3))).toBe('d');
		expect(nextRepeat('off')).toBe('all');
		expect(nextRepeat('all')).toBe('one');
		expect(nextRepeat('one')).toBe('off');
	});
});

describe('playlist notes', () => {
	const note = '---\nnimble: playlist\nmode: shuffle\n---\nFights.\n\n- [[A.mp3]]\n- [[B.mp3]]\n- not a link\n- [[C.mp3]]\n\nThe end.';

	it('reads its links and mode', () => {
		expect(playlistItems(note).map(i => i.link)).toEqual(['[[A.mp3]]', '[[B.mp3]]', '[[C.mp3]]']);
		expect(playlistMode('shuffle')).toBe('shuffle');
		expect(playlistMode('in order')).toBe('order');
		expect(playlistMode(undefined)).toBe('order');
		expect(playlistModeIn('---\nnimble: playlist\nmode: shuffle\n---\n- [[A.mp3]]\n')).toBe('shuffle');
		expect(playlistModeIn('---\nmode: "Shuffled"\n---\n')).toBe('shuffle');
		expect(playlistModeIn('---\nnimble: playlist\n---\nmode: shuffle\n')).toBe('order');
		expect(playlistModeIn('mode: shuffle\n')).toBe('order');
	});

	it('writes a new order and keeps every other line', () => {
		const out = writePlaylist(note, ['[[C.mp3]]', '[[A.mp3]]']);
		expect(out).toBe('---\nnimble: playlist\nmode: shuffle\n---\nFights.\n\n- [[C.mp3]]\n- [[A.mp3]]\n- not a link\n\nThe end.');
		expect(playlistItems(out).map(i => i.link)).toEqual(['[[C.mp3]]', '[[A.mp3]]']);
	});

	it('adds a list to a note without one', () => {
		const empty = newPlaylistText('order');
		expect(empty).toBe('---\nnimble: playlist\n---\n');
		expect(writePlaylist(empty, ['[[A.mp3]]'])).toBe('---\nnimble: playlist\n---\n- [[A.mp3]]\n');
		expect(writePlaylist('# Mine\n', ['[[A.mp3]]'])).toBe('# Mine\n\n- [[A.mp3]]\n');
	});
});

describe('music cards', () => {
	const src = 'title: The Goose\n[[Tavern night]]\nambience: [[Hearth.ogg]]\neffect: [[Door.wav]]\nvolume: 50\n- sfx: [[Bell.mp3]]';

	it('reads the title, links, channel prefixes and keeps unknown lines', () => {
		const def = parseMusicBlock(src);
		expect(def.title).toBe('The Goose');
		expect(musicLines(def)).toEqual([
			{ link: '[[Tavern night]]' }, { link: '[[Hearth.ogg]]', channel: 'ambience' },
			{ link: '[[Door.wav]]', channel: 'effects' }, { link: '[[Bell.mp3]]', channel: 'effects' },
		]);
		expect(musicBlockSource(def)).toBe('title: The Goose\n[[Tavern night]]\nambience: [[Hearth.ogg]]\neffect: [[Door.wav]]\nvolume: 50\neffect: [[Bell.mp3]]');
	});

	it('writes new lines and keeps the title and unknown lines', () => {
		const def = withLines(parseMusicBlock(src), [{ link: '[[Rain.ogg]]', channel: 'ambience' }]);
		expect(musicBlockSource(def)).toBe('title: The Goose\nambience: [[Rain.ogg]]\nvolume: 50');
		expect(parseMusicLine('not a link')).toBeNull();
	});

	it('reads the music property: a link, a list, or a bare name', () => {
		expect(propertyLines('[[Tavern night]]')).toEqual([{ link: '[[Tavern night]]' }]);
		expect(propertyLines(['[[A.mp3]]', '[[B.mp3]]'])).toEqual([{ link: '[[A.mp3]]' }, { link: '[[B.mp3]]' }]);
		expect(propertyLines('Moorland')).toEqual([{ link: '[[Moorland]]' }]);
		expect(propertyLines(undefined)).toEqual([]);
	});
});

describe('encounter sound lines', () => {
	it('reads music and ambience and writes them back', () => {
		const def = parseEncounterBlock('name: Brawl\nparty: true\nmonsters:\n- 2 Bandit\nmusic: [[Battle]]\nambience: [[Rain.ogg]]\nnotes: Chairs.');
		expect(def.music).toBe('[[Battle]]');
		expect(def.ambience).toBe('[[Rain.ogg]]');
		expect(def.extra).toBeUndefined();
		expect(def.notes).toBe('Chairs.');
		expect(encounterBlockSource(def)).toBe('name: Brawl\nparty: true\nmusic: [[Battle]]\nambience: [[Rain.ogg]]\nmonsters:\n- 2 Bandit\nnotes: Chairs.');
	});

	it('leaves blocks without them unchanged', () => {
		const src = 'name: Den\nparty: true\nmonsters:\n- 2 Cultist\nnotes: Dark.';
		const def = parseEncounterBlock(src);
		expect(def.music).toBeUndefined();
		expect(encounterBlockSource(def)).toBe(src);
	});
});

describe('music settings', () => {
	it('stop a playing effect on a tap, unless told otherwise', async () => {
		const { migrateMusic } = await import('../src/core/settings');
		expect(migrateMusic({}).effectTapStops).toBe(true);
		expect(migrateMusic({ effectTapStops: false }).effectTapStops).toBe(false);
		expect(migrateMusic({ effectTapStops: 'no' }).effectTapStops).toBe(true);
		expect(migrateMusic({}).repeat).toBe('all');
	});
});
