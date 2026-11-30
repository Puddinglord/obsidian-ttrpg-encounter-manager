// Writing an import's plan into the vault: content entries as the game's
// blocks (a monster as a monster note in the campaign's Monsters folder, the
// rest in the content folder), NPCs, places and quests from the campaign's
// starters with their properties filled in, and maps with their picture and
// pins. Every written thing says where it came from (`imported`, `importId`),
// which is how a later import finds it.

import { normalizePath, TFile } from 'obsidian';
import type EmberVaultPlugin from '../../../main';
import { fence } from '../builder/frame';
import type { Campaign } from '../campaign-model';
import { blockLang, fencedBlocks, safeFileName } from '../content/blocks';
import { contentFolderFor } from '../content/new-entry';
import { mapBlockSource, MapPin, PIN_KINDS, PinKind } from '../map-def';
import { NPC_CARD_BLOCK } from '../npc-card-def';
import { toYaml } from '../yaml-lite';
import { ORIGINAL_LANG, originalBody } from './original';
import type { BundleFile, BundlePin, CheckedBundle, CheckedRecord } from './bundle';
import { blockFields } from './facts';
import { blockHash, sourceHash, sourceName } from './plan';
import type { Have, PlanItem } from './plan';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined);

const NOTE_KIND_OF: Record<string, CheckedRecord['type'] | undefined> = { monster: 'content', npc: 'note', location: 'note', quest: 'note', map: 'map' };

/** A note's first fenced block that isn't a kept original: what an import wrote in it. */
export function importedBlock(text: string): string | undefined {
	for (const m of text.replace(/\r\n?/g, '\n').matchAll(/^ {0,3}(`{3,}|~{3,})[ \t]*([\w-]+)[ \t]*\n([\s\S]*?)(?:\n)? {0,3}\1[ \t]*$/gm)) if (m[2] !== ORIGINAL_LANG) return m[3];
	return undefined;
}

/** The folder of the campaign an import writes into; undefined outside any (or in one you play in). */
const targetFolder = (c: Campaign | undefined): string | undefined => (c && c.role !== 'player' ? c.folder : undefined);

/** Where a kind of note goes: the campaign's folder for it, else a vault-level one (as the builders' homeFolder). */
const homeFolder = (c: Campaign | undefined, sub: string, vaultFolder: string): string => {
	const f = targetFolder(c);
	return f ? `${f}/${sub}` : vaultFolder;
};

/**
 * What the vault already has that an import could match. Campaigns don't share monsters, NPCs, places or maps, so
 * only the target campaign's count; the content folder is every campaign's.
 */
export async function vaultHave(plugin: EmberVaultPlugin, system: string | undefined, campaign: Campaign | undefined): Promise<Have[]> {
	const out: Have[] = [];
	const app = plugin.app;
	const target = targetFolder(campaign);
	const game = system ? plugin.systems.get(system) : undefined;
	const taken = new Set<string>();
	for (const f of app.vault.getMarkdownFiles()) {
		const fm = app.metadataCache.getFileCache(f)?.frontmatter;
		if (!fm) continue;
		const kind = str(fm.nimble)?.toLowerCase();
		const written = str(fm.importKind)?.toLowerCase();
		const imported = !!str(fm.imported);
		const type = kind ? NOTE_KIND_OF[kind] : written === 'note' ? 'note' : written ? 'content' : undefined;
		if (!type) continue;
		const shared = !kind && type === 'content';
		if (shared ? str(fm.importGame) !== game?.id : plugin.campaigns.of(f.path)?.folder !== target) continue;
		const have: Have = { type, kind: kind ?? written!, name: f.basename, importId: str(fm.importId), imported, from: str(fm.imported), file: f.path };
		const [sh, bh] = (str(fm.importHash) ?? '').split('.');
		if (imported && sh && type === 'content') {
			have.sourceHash = sh;
			have.block = importedBlock(await app.vault.cachedRead(f));
			have.edited = have.block === undefined || blockHash(have.block) !== bh;
			have.also = /^name:[ \t]*["']?(.*?)["']?[ \t]*$/im.exec(have.block ?? '')?.[1] || undefined;
			have.game = str(fm.importGame);
		}
		out.push(have);
		if (shared) taken.add(f.path);
	}
	if (game) {
		for (const e of plugin.content.entriesOf(game.id)) if (e.file && !taken.has(e.file)) out.push({ type: 'content', kind: e.kind, name: e.name, importId: str(e.value.importId), imported: !!str(e.value.imported), from: str(e.value.imported), file: e.file });
		for (const e of game.content?.mine?.(plugin) ?? []) if (!taken.has(e.file)) out.push({ type: 'content', kind: e.kind, name: e.name, imported: false, file: e.file });
	}
	return out;
}

/** The import fields a written thing carries. */
function importFields(r: CheckedRecord, bundle: CheckedBundle): Record<string, string> {
	return { imported: sourceName(r, bundle.source?.name), ...(r.source?.id ? { importId: r.source.id } : {}) };
}

/** A note's text with its ```lang block replaced by `fenced`: the only one, else the one that says this name; null when neither. */
export function replaceImportedBlock(content: string, lang: string, name: string, fenced: string): string | null {
	const lines = content.split('\n');
	const blocks = fencedBlocks(content, new Set([lang]));
	const says = (body: string) => body.split('\n').some(l => {
		const m = /^name:\s*(.*)$/i.exec(l.trim());
		return !!m && m[1].replace(/^["']|["']$/g, '').trim().toLowerCase() === name.toLowerCase();
	});
	const b = blocks.length === 1 ? blocks[0] : blocks.find(x => says(x.body));
	if (!b) return null;
	const end = b.line + (b.body ? b.body.split('\n').length : 0) + 1;
	return [...lines.slice(0, b.line), ...fenced.split('\n'), ...lines.slice(end + 1)].join('\n');
}

async function ensureFolder(plugin: EmberVaultPlugin, folder: string): Promise<void> {
	const app = plugin.app;
	if (!folder || app.vault.getFolderByPath(folder)) return;
	const parts = folder.split('/');
	for (let i = 1; i <= parts.length; i++) {
		const p = parts.slice(0, i).join('/');
		if (!app.vault.getFolderByPath(p)) await app.vault.createFolder(p);
	}
}

/** Base64 to bytes. */
export function base64Bytes(data: string): Uint8Array {
	const clean = data.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
	const bin = atob(clean);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

/** A frontmatter value as YAML, plainly: text quoted when it needs to be. */
const yamlValue = (v: string) => (/^[A-Za-z][\w .,'()&-]*$/.test(v) && v === v.trim() && !/^(true|false|null|yes|no|on|off|y|n)$/i.test(v) ? v : JSON.stringify(v));

export interface WriteResult {
	added: number;
	updated: number;
	files: TFile[];
	/** Things that couldn't be written, said plainly. */
	failed: string[];
}

export interface WriteOptions {
	/** The campaign it was reviewed for: where it's written, whichever is active by now. */
	campaign?: Campaign;
	/** Pictures given alongside the bundle, by lower-case file name. */
	files?: ReadonlyMap<string, Uint8Array>;
}

/** Write what's ticked. Each thing is written on its own: one that fails is said, and the rest still go in. */
export async function writePlan(plugin: EmberVaultPlugin, bundle: CheckedBundle, items: readonly PlanItem[], o: WriteOptions = {}): Promise<WriteResult> {
	const out: WriteResult = { added: 0, updated: 0, files: [], failed: [] };
	const files = new Map<string, BundleFile | Uint8Array>();
	for (const f of bundle.files) files.set(f.name.toLowerCase(), f);
	for (const [k, v] of o.files ?? []) if (!files.has(k)) files.set(k, v);
	for (let item of items) {
		// Yours, as a copy: the same record under a name that says where it's from.
		const r = item.copy ? copyOf(item.record, bundle) : item.record;
		item = r === item.record ? item : { ...item, record: r, status: 'new' };
		try {
			let file: TFile | null = null;
			if (r.type === 'content') file = await writeContent(plugin, bundle, item, o.campaign);
			else if (r.type === 'note') file = await writeNote(plugin, bundle, r, o.campaign);
			else file = await writeMap(plugin, bundle, r, files, !!item.roomNotes, o.campaign);
			if (!file) { out.failed.push(`${r.name}: this game can't write a ${r.kind} as a note`); continue; }
			out.files.push(file);
			if (item.status === 'update') out.updated++; else out.added++;
		} catch (e) {
			console.error('Ember Vault: could not import', r.at, e);
			out.failed.push(`${r.name || r.at}: ${e instanceof Error ? e.message : 'couldn\'t be written'}`);
		}
	}
	return out;
}

/** A converted record's original, as an ```ev-original block under it (original.ts); '' when it wasn't converted. */
function originalOf(plugin: EmberVaultPlugin, r: CheckedRecord): string {
	if (!r.convertedFrom || !r.original) return '';
	const { kind, ...value } = r.original;
	const w = plugin.systems.get(r.convertedFrom)?.content?.writeEntry?.(typeof kind === 'string' ? kind : r.kind, value);
	if (!w) return '';
	return `\n${fence(ORIGINAL_LANG, originalBody({ game: r.convertedFrom, lang: w.lang, converted: new Date().toISOString().slice(0, 10), body: w.body }))}\n`;
}

/** A record renamed for a copy beside your own: "Mire Hag (Nimble Nexus)". */
export function copyOf(r: CheckedRecord, bundle: CheckedBundle): CheckedRecord {
	const from = str(r.source?.name) ?? str(bundle.source?.name) ?? 'Imported';
	const name = `${r.name} (${from})`;
	return { ...r, name, value: r.value ? { ...r.value, name } : r.value, source: r.source?.id ? { ...r.source, id: `${r.source.id}#copy` } : r.source };
}

/** The block a content record is written as, with where it came from; null when the game can't write it. */
export function contentBlock(plugin: EmberVaultPlugin, bundle: CheckedBundle, r: CheckedRecord): { lang: string; body: string; props?: Record<string, unknown> } | null {
	const game = bundle.system ? plugin.systems.get(bundle.system) : undefined;
	if (!game || !r.value) return null;
	const value = { ...r.value, ...importFields(r, bundle) };
	return game.content?.writeEntry?.(r.kind, value, bundle.edition)
		?? (game.content?.blocks?.kinds.includes(r.kind) ? { lang: blockLang(game.content.blocks.prefix, r.kind), body: toBlockYaml(value) } : null);
}

async function writeContent(plugin: EmberVaultPlugin, bundle: CheckedBundle, item: PlanItem, c: Campaign | undefined): Promise<TFile | null> {
	const r = item.record;
	const game = bundle.system ? plugin.systems.get(bundle.system) : undefined;
	const written = contentBlock(plugin, bundle, r);
	if (!game || !written) return null;
	const meta = importFields(r, bundle);
	const fenced = fence(written.lang, written.body);
	const app = plugin.app;
	const monster = r.kind === 'monster';
	// Converted: from which game, to which.
	const conv = r.convertedFrom ? { convertedFrom: r.convertedFrom, convertedTo: game.id } : {};
	const all: Record<string, unknown> = {
		...(monster ? { nimble: 'monster', ...(written.props ?? {}) } : {}), ...meta,
		...(monster ? {} : { importKind: r.kind }), importGame: game.id, importHash: `${sourceHash(r)}.${blockHash(written.body)}`, ...conv,
	};
	const props = Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined && v !== ''));
	const original = originalOf(plugin, r);
	// An update: the earlier import's block (and its kept original) brought up to date in its own note. Never a second note.
	if (item.status === 'update' && item.file) {
		const old = app.vault.getFileByPath(item.file);
		if (!old) throw new Error('its note is gone');
		let done = false;
		await app.vault.process(old, text => {
			let next = replaceImportedBlock(text, written.lang, r.name, fenced);
			done = next !== null;
			if (next !== null && original) next = replaceImportedBlock(next, ORIGINAL_LANG, r.name, original.trim()) ?? `${next.replace(/\s*$/, '')}\n${original}`;
			return next ?? text;
		});
		if (!done) throw new Error(`its block wasn't found in ${old.basename}, so the note was left alone`);
		await app.fileManager.processFrontMatter(old, (fm: Record<string, unknown>) => {
			const was = blockFields(item.before ?? '');
			for (const [k, v] of Object.entries(props)) {
				// A property of the game's (cr, level, source) that isn't what the block said is yours.
				if (written.props && k in written.props && fm[k] !== undefined && str(fm[k]) !== was[k]) continue;
				fm[k] = v;
			}
		});
		return old;
	}
	const front = Object.entries(props).map(([k, v]) => `${k}: ${typeof v === 'string' ? yamlValue(v) : JSON.stringify(v)}`).join('\n');
	// A monster note, as Copy to vault writes one: the bestiary, the panel and links read it as a monster.
	const folder = monster ? normalizePath(homeFolder(c, 'Monsters', 'Bestiary')) : contentFolderFor(plugin, game.id, r.kind);
	await ensureFolder(plugin, folder);
	const path = plugin.campaigns.available(normalizePath(`${folder}/${safeFileName(r.name)}.md`));
	return app.vault.create(path, `---\n${front}\n---\n\n${fenced}\n${original}`);
}

/** An entry as a content block's YAML: name first, then the rest. */
function toBlockYaml(value: Record<string, unknown>): string {
	const { name, ...rest } = value;
	return toYaml({ name, ...rest });
}

const SECTION: Record<string, [string, string]> = { npc: ['NPCs', 'NPCs'], location: ['Locations', 'Locations'], quest: ['Quests', 'Quests'], note: ['Notes', 'Notes'] };

async function writeNote(plugin: EmberVaultPlugin, bundle: CheckedBundle, r: CheckedRecord, c: Campaign | undefined): Promise<TFile> {
	const [sub, vaultFolder] = SECTION[r.kind] ?? SECTION.note;
	const folder = normalizePath(homeFolder(c, sub, vaultFolder));
	await ensureFolder(plugin, folder);
	const file = await plugin.campaigns.createStarter(folder, r.kind === 'note' ? 'note' : r.kind as 'npc' | 'location' | 'quest', r.name);
	return wholeNote(plugin, file, () => fillNote(plugin, bundle, r, file));
}

async function fillNote(plugin: EmberVaultPlugin, bundle: CheckedBundle, r: CheckedRecord, file: TFile): Promise<void> {
	const v = r.value!;
	const app = plugin.app;
	const card = isObj(v.card) ? v.card as Record<string, string> : undefined;
	const body = str(v.body);
	if (card || body) {
		await app.vault.process(file, text => {
			let next = text;
			if (card && next.includes(NPC_CARD_BLOCK)) {
				const lines = ['look', 'wants', 'voice', 'secret'].map(k => `${k}: ${oneLine(card[k] ?? '')}`);
				for (const [k, val] of Object.entries(card)) if (!['look', 'wants', 'voice', 'secret'].includes(k)) lines.push(`${oneLine(k)}: ${oneLine(val)}`);
				next = next.replace(NPC_CARD_BLOCK, () => fence('nimble-npc', lines.join('\n')));
			}
			if (body) next = `${next.replace(/\s*$/, '')}\n\n${body.trim()}\n`;
			return next;
		});
	}
	const fields = isObj(v.fields) ? v.fields : {};
	await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
		for (const [k, val] of Object.entries(fields)) if (val !== undefined && val !== null && k !== 'nimble') fm[k] = val;
		Object.assign(fm, importFields(r, bundle));
		if (r.kind === 'note') fm.importKind = 'note';
	});
}

/** A note just made, filled in; one that can't be goes to the trash, so nothing half-made is left for a retry to trip on. */
async function wholeNote(plugin: EmberVaultPlugin, file: TFile, fill: () => Promise<void>): Promise<TFile> {
	try {
		await fill();
		return file;
	} catch (e) {
		await plugin.app.fileManager.trashFile(file).catch(() => undefined);
		throw e;
	}
}

/** On one line: text from outside can't add lines to a block. */
const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, ' ');

/** A heading's text a link can point at: no characters a link or heading would read as syntax. */
const headingText = (s: string) => s.replace(/[#|[\]^\\]/g, '').replace(/\s+/g, ' ').trim();

async function writeMap(plugin: EmberVaultPlugin, bundle: CheckedBundle, r: CheckedRecord, files: ReadonlyMap<string, BundleFile | Uint8Array>, roomNotes: boolean, c: Campaign | undefined): Promise<TFile> {
	const v = r.value!;
	const folder = normalizePath(homeFolder(c, 'Maps', 'Maps'));
	await ensureFolder(plugin, folder);
	// The picture read before anything is made, so one that can't be leaves nothing behind.
	const imageName = isObj(v.image) ? str(v.image.file) : undefined;
	const found = imageName ? files.get(imageName.replace(/^.*[\\/]/, '').toLowerCase()) ?? files.get(imageName.toLowerCase()) : undefined;
	let bytes: Uint8Array | undefined;
	try {
		bytes = !found || found instanceof Uint8Array ? found : found.bytes ?? (found.data ? base64Bytes(found.data) : undefined);
	} catch {
		throw new Error(`its picture, ${imageName}, can't be read (it isn't base64)`);
	}
	// Then the note, so the picture can go where the vault keeps a note's attachments.
	const file = await plugin.campaigns.createStarter(folder, 'map', r.name);
	return wholeNote(plugin, file, () => fillMap(plugin, bundle, r, file, imageName, bytes, roomNotes, c));
}

async function fillMap(plugin: EmberVaultPlugin, bundle: CheckedBundle, r: CheckedRecord, file: TFile, imageName: string | undefined, bytes: Uint8Array | undefined, roomNotes: boolean, c: Campaign | undefined): Promise<void> {
	const v = r.value!;
	const app = plugin.app;
	let imageLink = '';
	if (imageName && bytes) {
		const path = await app.fileManager.getAvailablePathForAttachment(imageName.replace(/^.*[\\/]/, ''), file.path);
		await ensureFolder(plugin, path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
		const img = await app.vault.createBinary(path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
		imageLink = app.metadataCache.fileToLinktext(img, file.path, false);
	}
	const pins = Array.isArray(v.pins) ? v.pins as BundlePin[] : [];
	const key: string[] = [];
	const used = new Set<string>();
	const mapPins: MapPin[] = [];
	for (const p of pins) {
		const kind: PinKind = (PIN_KINDS as readonly string[]).includes(String(p.kind)) ? p.kind as PinKind : 'place';
		let link: string | undefined;
		if (p.note) link = p.note.replace(/[[\]|\r\n]/g, ' ').trim();
		else if (p.text && roomNotes) {
			// A location note for the room, its text in the note, the pin linking to it.
			const lfolder = normalizePath(homeFolder(c, 'Locations', 'Locations'));
			await ensureFolder(plugin, lfolder);
			const room = await plugin.campaigns.createStarter(lfolder, 'location', `${r.name} ${headingText(p.label) || 'room'}`);
			await app.vault.process(room, text => `${text.replace(/\s*$/, '')}\n\n${p.text!.trim()}\n`);
			await app.fileManager.processFrontMatter(room, (fm: Record<string, unknown>) => { Object.assign(fm, importFields(r, bundle)); });
			link = room.basename;
		} else if (p.text) {
			let h = headingText(p.label) || 'Pin';
			for (let n = 2; used.has(h.toLowerCase()); n++) h = `${headingText(p.label)} (${n})`;
			used.add(h.toLowerCase());
			key.push(`### ${h}\n\n${p.text.trim()}`);
			link = `${file.basename}#${h}`;
		}
		mapPins.push({ x: p.x, y: p.y, label: oneLine(p.label), kind, ...(link ? { link } : {}) });
	}
	const g = /^(\d+)x(\d+)$/.exec(str(v.grid) ?? '');
	const source = mapBlockSource({ image: imageLink, ...(g ? { grid: { cols: Number(g[1]), rows: Number(g[2]) } } : {}), pins: mapPins });
	const body = str(v.body);
	await app.vault.process(file, text => {
		const block = fencedBlocks(text, new Set(['nimble-map']))[0];
		let next = text;
		if (block) {
			const lines = text.split('\n');
			const end = block.line + (block.body ? block.body.split('\n').length : 0) + 1;
			next = [...lines.slice(0, block.line), ...fence('nimble-map', imageLink ? source : source.replace(/^image: \[\[\]\]/, 'image: ')).split('\n'), ...lines.slice(end + 1)].join('\n');
		}
		if (body) next = next.replace(/^\*What this map shows\. Click a pin to open its note\.\*$/m, () => body.trim());
		if (key.length) next = `${next.replace(/\s*$/, '')}\n\n## Key\n\n${key.join('\n\n')}\n`;
		return next;
	});
	await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => { Object.assign(fm, importFields(r, bundle)); });
}
