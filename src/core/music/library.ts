// A campaign's sound: every audio file under its Music folder, by channel and by
// folder. Pure: no Obsidian imports. The player gives it the vault's audio paths
// and the folders to look in (core/music/player.ts).
//
//   <campaign>/Music/Taverns/Lute.mp3      music, in the Taverns group
//   <campaign>/Music/Heroic Age.mp3        music, no group
//   <campaign>/Music/Ambience/Rain.ogg     ambience (loops)
//   <campaign>/Music/Effects/Door.wav      effects (one-shots)
//   <campaign>/Music/Playlists/Battle.md   a playlist note (not audio; found by its `nimble: playlist`)

export type Channel = 'music' | 'ambience' | 'effects';

/** What an audio element plays in Obsidian, on desktop and phones. */
export const AUDIO_EXTS = ['mp3', 'm4a', 'ogg', 'oga', 'opus', 'wav', 'flac', 'webm', 'aac'];

const AUDIO = new RegExp(`\\.(${AUDIO_EXTS.join('|')})$`, 'i');

export function isAudioPath(path: string): boolean {
	return AUDIO.test(path);
}

export interface Track {
	path: string;
	/** The file's name without its extension: what rows show. */
	name: string;
	ext: string;
	channel: Channel;
	/** The folder it's grouped under in the library ("Taverns"), '' for one loose in the root. */
	group: string;
}

export interface LibraryFolders {
	/** The folder inside a campaign that holds its sound ("Music"). */
	music: string;
	/** Subfolders of it whose files play as ambience and as effects. */
	ambience: string;
	effects: string;
}

export const DEFAULT_FOLDERS: LibraryFolders = { music: 'Music', ambience: 'Ambience', effects: 'Effects' };

export interface Library {
	/** Every track, music first, then ambience, then effects, each by group then name. */
	tracks: Track[];
	music: Track[];
	ambience: Track[];
	effects: Track[];
	/** Music by folder, in the library's order: loose tracks first (group ''), then groups by name. */
	groups: { name: string; tracks: Track[] }[];
}

const lower = (s: string) => s.trim().toLowerCase();
const byName = (a: Track, b: Track) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

/** A file's name without folder or extension. */
export function baseName(path: string): string {
	const file = path.split('/').pop() ?? path;
	const dot = file.lastIndexOf('.');
	return dot > 0 ? file.slice(0, dot) : file;
}

function extOf(path: string): string {
	const file = path.split('/').pop() ?? path;
	const dot = file.lastIndexOf('.');
	return dot > 0 ? file.slice(dot + 1).toLowerCase() : '';
}

/** The track for a file under `root` (a Music folder), or null when it isn't audio or isn't under it. */
export function trackAt(path: string, root: string, folders: LibraryFolders): Track | null {
	if (!isAudioPath(path)) return null;
	const prefix = root ? `${root.replace(/\/+$/, '')}/` : '';
	if (prefix && !path.startsWith(prefix)) return null;
	const parts = path.slice(prefix.length).split('/');
	const dirs = parts.slice(0, -1);
	const first = dirs[0] ?? '';
	let channel: Channel = 'music';
	let group = first;
	if (first && lower(first) === lower(folders.ambience)) { channel = 'ambience'; group = dirs[1] ?? ''; }
	else if (first && lower(first) === lower(folders.effects)) { channel = 'effects'; group = dirs[1] ?? ''; }
	return { path, name: baseName(path), ext: extOf(path), channel, group };
}

/**
 * The library from every audio path in the vault: the files under each root
 * (the campaign's Music folder, then the shared one). A path under two roots
 * counts once, for the first.
 */
export function buildLibrary(paths: readonly string[], roots: readonly string[], folders: LibraryFolders = DEFAULT_FOLDERS): Library {
	const seen = new Set<string>();
	const tracks: Track[] = [];
	for (const root of roots) {
		if (!root) continue;
		for (const p of paths) {
			if (seen.has(p)) continue;
			const t = trackAt(p, root, folders);
			if (t) { tracks.push(t); seen.add(p); }
		}
	}
	const sortGroup = (list: Track[]) => list.sort((a, b) => (a.group === b.group ? byName(a, b) : !a.group ? -1 : !b.group ? 1 : a.group.localeCompare(b.group, undefined, { numeric: true, sensitivity: 'base' })));
	const music = sortGroup(tracks.filter(t => t.channel === 'music'));
	const ambience = sortGroup(tracks.filter(t => t.channel === 'ambience'));
	const effects = sortGroup(tracks.filter(t => t.channel === 'effects'));
	const groups: Library['groups'] = [];
	for (const t of music) {
		const g = groups.find(x => x.name === t.group);
		if (g) g.tracks.push(t);
		else groups.push({ name: t.group, tracks: [t] });
	}
	return { tracks: [...music, ...ambience, ...effects], music, ambience, effects, groups };
}

/** What a `[[link]]` names: its target without the brackets, alias or heading ("Battle", "Rain.ogg", "Music/Rain.ogg"). */
export function linkTarget(link: string): string {
	let s = link.trim();
	const m = s.match(/^!?\[\[([^\]]*)\]\]$/);
	if (m) s = m[1];
	s = s.split('|')[0].split('#')[0].trim();
	return s;
}

/** Does `target` have an audio extension? */
export function namesAudio(target: string): boolean {
	return isAudioPath(target);
}

/**
 * The library track a link names: a path ("Music/Travel/Lost Frontier.mp3"),
 * a file name with its extension, or without one ("Moorland"). Case-insensitive.
 * Undefined when the library has none (the caller may still find the file in the vault).
 */
export function findTrack(link: string, tracks: readonly Track[]): Track | undefined {
	const target = lower(linkTarget(link));
	if (!target) return undefined;
	const exact = tracks.find(t => lower(t.path) === target);
	if (exact) return exact;
	const tail = tracks.find(t => lower(t.path).endsWith(`/${target}`));
	if (tail) return tail;
	if (namesAudio(target)) return undefined;
	const bare = target.split('/').pop() ?? target;
	return tracks.find(t => lower(t.name) === bare);
}

/** A file's track when it's outside the library (a card's link to any audio file): music unless told otherwise. */
export function looseTrack(path: string, channel: Channel = 'music'): Track {
	return { path, name: baseName(path), ext: extOf(path), channel, group: '' };
}

/** "3:07", "1:02:05". */
export function formatTime(secs: number): string {
	if (!Number.isFinite(secs) || secs < 0) return '0:00';
	const s = Math.floor(secs);
	const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
	return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** "42 min", "1 h 5 min": a playlist's length. */
export function formatLong(secs: number): string {
	const m = Math.round(secs / 60);
	if (m < 60) return `${m} min`;
	return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
