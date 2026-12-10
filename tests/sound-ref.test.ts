import { describe, expect, it } from 'vitest';
import { parseSoundRef, renameSoundRefs, soundChannel, soundRefText } from '../src/core/music/sound-ref-def';

describe('parseSoundRef', () => {
	it('reads a name, and the channel word', () => {
		expect(parseSoundRef('sound:Door creak')).toEqual({ word: 'sound', label: 'Door creak', target: 'Door creak', pinned: false });
		expect(parseSoundRef('Music: Tavern night ')).toEqual({ word: 'music', label: 'Tavern night', target: 'Tavern night', pinned: false });
		expect(soundChannel('effect')).toBe('effects');
		expect(soundChannel('sound')).toBeUndefined();
	});
	it('reads your words with the file pinned in brackets', () => {
		expect(parseSoundRef('effect:The old door (Effects/Door creak.wav)')).toEqual({ word: 'effect', label: 'The old door', target: 'Effects/Door creak.wav', pinned: true });
	});
	it('leaves other inline code alone', () => {
		expect(parseSoundRef('nimble:Goblin')).toBeNull();
		expect(parseSoundRef('sound:')).toBeNull();
		expect(parseSoundRef('sounds:Door')).toBeNull();
	});
	it('writes a ref back as it was read', () => {
		for (const s of ['sound:Door creak', 'effect:The old door (Door creak.wav)']) expect(soundRefText(parseSoundRef(s)!)).toBe(s);
	});
});

describe('renameSoundRefs', () => {
	const from = 'Camp/Music/Effects/Door creak.wav';
	const to = 'Camp/Music/Effects/Door groan.wav';
	it('follows a renamed file in the form it was written', () => {
		const text = 'It opens `sound:Door creak`, `effect:The door (Door creak.wav)` and `sound:x (Music/Effects/Door creak.wav)`.';
		expect(renameSoundRefs(text, from, to)).toBe('It opens `sound:Door groan`, `effect:The door (Door groan.wav)` and `sound:x (Camp/Music/Effects/Door groan.wav)`.');
	});
	it('follows a renamed playlist note', () => {
		expect(renameSoundRefs('`music:Tavern night`', 'Camp/Music/Playlists/Tavern night.md', 'Camp/Music/Playlists/Tavern nights.md')).toBe('`music:Tavern nights`');
	});
	it('leaves other sounds, other code and fenced blocks alone', () => {
		const text = ['`sound:Rain` `nimble:Door creak`', '```music', '`sound:Door creak`', '```', '``sound:Door creak``'].join('\n');
		expect(renameSoundRefs(text, from, to)).toBe(text);
	});
	it('reads a read-aloud box as text', () => {
		expect(renameSoundRefs('```box read-aloud\nThe door `sound:Door creak` opens.\n```', from, to)).toBe('```box read-aloud\nThe door `sound:Door groan` opens.\n```');
	});
	it('keeps your words when the file is pinned', () => {
		expect(renameSoundRefs('`effect:Door creak (Door creak.wav)`', from, to)).toBe('`effect:Door creak (Door groan.wav)`');
	});
});
