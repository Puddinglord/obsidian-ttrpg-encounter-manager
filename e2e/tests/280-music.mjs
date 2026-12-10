// Music (core/music): the library by channel, the panel, playing, crossfades, effects, playlists,
// music cards, the music property, and encounter sound. Every sound here is a short silent WAV the test
// writes, and the master volume is at zero: the tests check the player's state, not what you'd hear.

import assert from 'node:assert/strict';
import { test } from '../lib/suite.mjs';

const C = 'Campaigns/Bard Hall';
const M = `${C}/Music`;

/** Make a small GM campaign with a Music folder: two groups of music, two loops, three effects, a playlist. */
async function setUp(o) {
	await o.eval(async (app, plugin, [C, M]) => {
		const old = app.vault.getAbstractFileByPath(C);
		if (old) await app.vault.delete(old, true);
		await plugin.campaigns.createCampaign({ name: 'Bard Hall', level: 1, heroes: 4, starter: false, role: 'gm' });
		// One second of silence (8 kHz, 8-bit mono), or `secs` of it.
		const wav = (secs = 1) => {
			const n = Math.round(8000 * secs), b = new ArrayBuffer(44 + n), v = new DataView(b);
			const s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
			s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
			v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true);
			new Uint8Array(b, 44).fill(128);
			return b;
		};
		for (const d of ['', '/Taverns', '/Battle', '/Ambience', '/Effects', '/Playlists']) await plugin.campaigns.ensureFolder(M + d);
		for (const [p, secs] of [['Taverns/Lute.wav', 30], ['Taverns/Ale Song.wav', 30], ['Battle/Clash.wav', 30], ['Battle/Drums.wav', 30], ['Ambience/Rain.wav', 20], ['Ambience/Hearth.wav', 20], ['Effects/Door.wav', 1], ['Effects/Bell.wav', 1], ['Effects/Roar.wav', 1]]) {
			await app.vault.createBinary(`${M}/${p}`, wav(secs));
		}
		await app.vault.create(`${M}/Playlists/Tavern night.md`, '---\nnimble: playlist\n---\n- [[Lute.wav]]\n- [[Ale Song.wav]]\n');
		await app.vault.create(`${M}/Playlists/Battle.md`, '---\nnimble: playlist\nmode: shuffle\n---\n- [[Clash.wav]]\n- [[Missing.wav]]\n- [[Drums.wav]]\n');
		await app.vault.create(`${C}/Inn.md`, '---\nnimble: location\nmusic: "[[Tavern night]]"\n---\n# Inn\n\n```music\ntitle: The Inn\n[[Tavern night]]\nambience: [[Hearth.wav]]\neffect: [[Door.wav]]\neffect: [[Bell.wav]]\n```\n');
		await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath(`${C}/Inn.md`));
		await plugin.campaigns.setActive(C);
		plugin.music.setVolume('master', 0);
		plugin.music.invalidate();
	}, [C, M]);
	await o.page.waitForTimeout(500);
}

async function tearDown(o) {
	await o.eval(async (app, plugin, C) => {
		plugin.music.stopAll();
		plugin.music.setVolume('master', 1);
		const f = app.vault.getAbstractFileByPath(C);
		if (f) await app.vault.delete(f, true);
		await plugin.campaigns.setActive(null);
		app.workspace.getLeavesOfType('ember-music').forEach(l => l.detach());
	}, C);
}

test('music: the library sorts a campaign\'s files into music, ambience and effects', async (o) => {
	await setUp(o);
	try {
		const lib = await o.eval((_app, plugin) => {
			const l = plugin.music.library();
			return { music: l.music.map(t => `${t.group}/${t.name}`), amb: l.ambience.map(t => t.name), fx: l.effects.map(t => t.name), lists: plugin.music.playlists().map(p => p.name) };
		});
		assert.deepEqual(lib.music, ['Battle/Clash', 'Battle/Drums', 'Taverns/Ale Song', 'Taverns/Lute']);
		assert.deepEqual(lib.amb, ['Hearth', 'Rain']);
		assert.deepEqual(lib.fx, ['Bell', 'Door', 'Roar']);
		assert.deepEqual(lib.lists, ['Battle', 'Tavern night']);
	} finally { await tearDown(o); }
});

test('music: the panel plays a playlist, pauses, goes to the next track, and skips a missing one', async (o) => {
	await setUp(o);
	try {
		await o.eval(async (_app, plugin) => { await plugin.openMusic(); });
		await o.page.waitForTimeout(400);
		// A playlist row's ▶.
		await o.page.locator('.ev-mu-view .ev-mu-lrow', { hasText: 'Tavern night' }).locator('.ev-mu-lplay').click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.isPlaying() && plugin.music.nowPlaying()?.track.name === 'Lute'), { what: 'Tavern night playing from Lute' });
		await o.waitFor(async () => (await o.page.locator('.ev-mu-view .ev-mu-now-t b').textContent()) === 'Lute', { what: 'Now playing says Lute' });
		// Pause in Now playing.
		await o.page.locator('.ev-mu-view .ev-mu-play').click();
		await o.waitFor(() => o.eval((_a, plugin) => !plugin.music.isPlaying()), { what: 'paused' });
		// Next.
		await o.page.locator('.ev-mu-view .ev-mu-controls [aria-label="Next"]').click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.nowPlaying()?.track.name === 'Ale Song' && plugin.music.isPlaying()), { what: 'next track' });
		// A playlist with a missing file plays what's there.
		const items = await o.eval(async (_a, plugin, M) => { await plugin.music.playPlaylist(`${M}/Playlists/Battle.md`); return plugin.music.queueItems().map(p => p.split('/').pop()).sort(); }, M);
		assert.deepEqual(items, ['Clash.wav', 'Drums.wav']);
		// The mini player at the Campaign panel's foot shows what plays.
		await o.eval(async (_a, plugin) => { await plugin.openCampaignView(); });
		await o.waitFor(async () => (await o.page.locator('.ev-campaign-view .ev-mu-mini').count()) === 1, { what: 'mini player' });
	} finally { await tearDown(o); }
});

test('music: ambience crossfades from one loop to the next, and effects overlap', async (o) => {
	await setUp(o);
	try {
		await o.eval((_a, plugin) => { plugin.settings.music.crossfade = 1; const lib = plugin.music.library(); plugin.music.playAmbience(lib.ambience.find(t => t.name === 'Rain')); });
		await o.page.waitForTimeout(1300);
		await o.eval((_a, plugin) => { const lib = plugin.music.library(); plugin.music.playAmbience(lib.ambience.find(t => t.name === 'Hearth')); });
		await o.page.waitForTimeout(450);
		// Half way: the new loop coming up, the old one going down.
		const mid = await o.eval((_a, plugin) => plugin.music.mixer.levels());
		assert.ok(mid.ambience > 0.1 && mid.ambience < 0.9, `incoming at ${mid.ambience}`);
		assert.ok(mid['ambience-out'] > 0.1 && mid['ambience-out'] < 0.9, `outgoing at ${mid['ambience-out']}`);
		await o.page.waitForTimeout(900);
		const end = await o.eval((_a, plugin) => ({ l: plugin.music.mixer.levels(), name: plugin.music.ambienceTrack()?.name, on: plugin.music.ambiencePlaying() }));
		assert.equal(end.name, 'Hearth');
		assert.ok(end.on);
		assert.ok(end.l.ambience > 0.95 && end.l['ambience-out'] < 0.05, JSON.stringify(end.l));
		// Two effects at once.
		const fx = await o.eval(async (_a, plugin) => {
			const lib = plugin.music.library();
			plugin.music.fire(lib.effects.find(t => t.name === 'Door'));
			plugin.music.fire(lib.effects.find(t => t.name === 'Bell'));
			await new Promise(r => setTimeout(r, 150));
			return plugin.music.effects().map(f => f.path.split('/').pop());
		});
		assert.deepEqual(fx, ['Door.wav', 'Bell.wav']);
		// Stop all sound.
		await o.eval((_a, plugin) => plugin.music.stopAll());
		await o.page.waitForTimeout(500);
		const after = await o.eval((_a, plugin) => ({ amb: plugin.music.ambienceTrack(), fx: plugin.music.effects().length, music: plugin.music.nowPlaying() }));
		assert.deepEqual(after, { amb: null, fx: 0, music: null });
	} finally { await o.eval((_a, plugin) => { plugin.settings.music.crossfade = 3; }); await tearDown(o); }
});

test('music: New playlist, Add tracks, take one out, Done writes the note; In order / Shuffle writes mode', async (o) => {
	await setUp(o);
	try {
		await o.eval(async (_app, plugin) => { await plugin.openMusic(); });
		await o.page.locator('.ev-mu-view .ev-mu-pill', { hasText: 'New playlist' }).click();
		await o.page.locator('.ev-mu-name-input').fill('Road');
		await o.page.locator('.ev-mu-name-input').press('Enter');
		// The new playlist opens in Edit, empty.
		await o.waitFor(async () => (await o.page.locator('.ev-mu-view .ev-mu-edit').count()) === 1, { what: 'the playlist in Edit' });
		await o.page.locator('.ev-mu-view .ev-mu-foot .ev-mu-pill', { hasText: 'Add tracks' }).click();
		await o.page.locator('.ev-mu-picker .ev-mu-sec', { hasText: 'Taverns' }).locator('.ev-mu-link').click();
		await o.page.locator('.ev-mu-picker .ev-mu-row', { hasText: 'Clash' }).click();
		await o.page.locator('.ev-mu-picker button.mod-cta').click();
		await o.waitFor(async () => (await o.page.locator('.ev-mu-view .ev-mu-erow').count()) === 3, { what: 'three tracks in Edit' });
		// Take Ale Song out, then Done.
		await o.page.locator('.ev-mu-view .ev-mu-erow', { hasText: 'Ale Song' }).locator('.ev-mu-ib').click();
		await o.page.locator('.ev-mu-view .ev-mu-pl-top [aria-label="Done"]').click();
		const path = `${M}/Playlists/Road.md`;
		await o.waitFor(() => o.eval(async (app, _p, path) => { const f = app.vault.getAbstractFileByPath(path); return !!f && (await app.vault.read(f)).includes('[[Clash.wav]]'); }, path), { what: 'Road.md written' });
		const text = await o.eval(async (app, _p, path) => app.vault.read(app.vault.getAbstractFileByPath(path)), path);
		assert.equal(text, '---\nnimble: playlist\n---\n- [[Lute.wav]]\n- [[Clash.wav]]\n');
		// Shuffle writes mode: shuffle; In order takes it away.
		await o.page.locator('.ev-mu-view .ev-mu-seg button', { hasText: 'Shuffle' }).click();
		await o.waitFor(() => o.eval(async (app, _p, path) => (await app.vault.read(app.vault.getAbstractFileByPath(path))).includes('mode: shuffle'), path), { what: 'mode: shuffle' });
		await o.page.locator('.ev-mu-view .ev-mu-seg button', { hasText: 'In order' }).click();
		await o.waitFor(() => o.eval(async (app, _p, path) => !(await app.vault.read(app.vault.getAbstractFileByPath(path))).includes('mode:'), path), { what: 'mode gone' });
	} finally { await tearDown(o); }
});

test('music: a playlist note reads as a card; Play and a track row play it, and /playlist links it', async (o) => {
	await setUp(o);
	try {
		await o.eval(async (app, _p, M) => {
			await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath(`${M}/Playlists/Battle.md`), { state: { mode: 'preview' } });
		}, M);
		const card = o.page.locator('.workspace-leaf.mod-active .markdown-reading-view .ev-mu-note');
		await o.waitFor(async () => (await card.locator('.ev-mu-row').count()) === 3, { what: 'three rows on the card' });
		assert.equal(await card.locator('.ev-mu-row.is-missing').count(), 1);
		assert.equal(await o.page.locator('.workspace-leaf.mod-active .markdown-reading-view ul a.internal-link').count(), 0, 'the list of links is replaced');
		assert.equal(await card.locator('.ev-mu-seg button.is-on').textContent(), 'Shuffle');
		// A track row plays the playlist from it.
		await card.locator('.ev-mu-row', { hasText: 'Drums' }).click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.nowPlaying()?.track.name === 'Drums' && plugin.music.nowPlaying()?.playlist?.name === 'Battle'), { what: 'Battle from Drums' });
		await o.waitFor(async () => (await card.locator('.ev-mu-pill', { hasText: 'Pause' }).count()) === 1, { what: 'the card says Pause' });
		// /playlist offers the campaign's playlists, and writes a link to the one picked.
		await o.openFile(`${C}/Inn.md`, 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; const n = ed.lineCount(); ed.setCursor({ line: n - 1, ch: ed.getLine(n - 1).length }); ed.replaceSelection('\n'); ed.focus(); });
		await o.page.keyboard.type('/playlist tav', { delay: 15 });
		const items = o.page.locator('.suggestion-container .ev-slash-item .ev-slash-title');
		await o.waitFor(async () => (await items.allInnerTexts()).join('|') === 'Tavern night|New playlist: tav', { what: '/playlist rows' });
		await o.page.keyboard.press('Enter');
		await o.waitFor(() => o.eval((app) => /\n\[\[Tavern night\]\]\s*$/.test(app.workspace.activeEditor?.editor?.getValue() ?? '')), { what: 'the link written' });
	} finally { await tearDown(o); }
});

test('music: a music card plays its scene and fires its effects; its pencil rewrites the block; the place shows its music property', async (o) => {
	await setUp(o);
	try {
		await o.openFile(`${C}/Inn.md`, 'preview');
		const card = o.page.locator('.workspace-leaf.mod-active .markdown-reading-view .block-language-music .ev-mu-card');
		await o.waitFor(async () => (await card.locator('.ev-mu-fxrow').count()) === 2, { what: 'the card with two effect rows' });
		assert.equal(await card.locator('.ev-mu-card-t').textContent(), 'The Inn');
		assert.equal(await card.locator('.ev-mu-lrow').count(), 1);
		assert.equal(await card.locator('.ev-mu-arow').count(), 1);
		// The place's own card shows its music property as a row.
		await o.waitFor(async () => (await o.page.locator('.workspace-leaf.mod-active .ev-mu-card-prop .ev-mu-lrow', { hasText: 'Tavern night' }).count()) === 1, { what: 'the music property row' });
		// Play: the playlist and the hearth together.
		await card.locator('.ev-mu-card-h .ev-mu-pill', { hasText: 'Play' }).click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.nowPlaying()?.playlist?.name === 'Tavern night' && plugin.music.ambienceTrack()?.name === 'Hearth' && plugin.music.ambiencePlaying()), { what: 'the scene playing' });
		await o.waitFor(async () => (await card.locator('.ev-mu-card-h .ev-mu-pill', { hasText: 'Pause' }).count()) === 1, { what: 'Play turned to Pause' });
		// An effect row fires its effect.
		await card.locator('.ev-mu-fxrow', { hasText: 'Door' }).click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.effects().some(f => f.path.endsWith('Door.wav'))), { what: 'Door fired' });
		// The pencil: take Bell out, add Rain. The ambience prefix and the title stay.
		await card.locator('.ev-mu-card-h [aria-label="Edit the music"]').click();
		await o.page.locator('.ev-mu-picker .ev-mu-row', { hasText: 'Bell' }).click();
		await o.page.locator('.ev-mu-picker .ev-mu-row', { hasText: 'Rain' }).click();
		await o.page.locator('.ev-mu-picker button.mod-cta').click();
		const want = '```music\ntitle: The Inn\n[[Tavern night]]\nambience: [[Hearth.wav]]\neffect: [[Door.wav]]\n[[Rain.wav]]\n```';
		await o.waitFor(() => o.eval(async (app, _p, [path, want]) => (await app.vault.read(app.vault.getAbstractFileByPath(path))).includes(want), [`${C}/Inn.md`, want]), { what: 'the block rewritten' });
	} finally { await tearDown(o); }
});

test('music: /music writes a card from the picker, and Omnisearch plays a loop', async (o) => {
	await setUp(o);
	try {
		await o.openFile(`${C}/Inn.md`, 'source');
		await o.eval((app) => { const ed = app.workspace.activeEditor.editor; const n = ed.lineCount(); ed.setCursor({ line: n - 1, ch: ed.getLine(n - 1).length }); ed.replaceSelection('\n'); ed.focus(); });
		await o.page.keyboard.type('/music', { delay: 15 });
		await o.waitFor(async () => (await o.page.locator('.suggestion-container .ev-slash-item .ev-slash-title').allInnerTexts()).includes('/music'), { what: '/music in the menu' });
		await o.page.keyboard.press('Enter');
		await o.page.locator('.ev-mu-picker .ev-mu-row', { hasText: 'Battle' }).first().click();
		await o.page.locator('.ev-mu-picker .ev-mu-row', { hasText: 'Rain' }).click();
		await o.page.locator('.ev-mu-picker button.mod-cta').click();
		await o.waitFor(() => o.eval((app) => (app.workspace.activeEditor?.editor?.getValue() ?? '').includes('```music\n[[Battle]]\n[[Rain.wav]]\n```')), { what: 'the card written' });
		// Omnisearch: a loop, by name.
		await o.eval((app) => { document.querySelectorAll('.modal-container').forEach(n => n.remove()); app.commands.executeCommandById('nimble-gm:spotlight'); });
		const SP = '.modal-container .prompt.ev-omnisearch';
		await o.page.locator(`${SP} .prompt-input`).fill('hearth');
		let rows = [];
		await o.waitFor(async () => { rows = await o.page.locator(`${SP} .suggestion-item`).allInnerTexts(); return /ambience/i.test(rows[0] ?? ''); }, { what: 'Hearth on top' });
		await o.page.keyboard.press('Enter');
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.ambienceTrack()?.name === 'Hearth'), { what: 'Hearth playing' });
	} finally { await tearDown(o); }
});

test('music: an encounter\'s Run plays its music and ambience; End combat brings back what was playing', async (o) => {
	await setUp(o);
	try {
		await o.eval(async (app, plugin, C) => {
			const enc = plugin.runtime('nimble').encounters;
			if (enc.active) enc.clear(enc.active.id);
			await app.vault.create(`${C}/Ambush.md`, '```nimble-encounter\nname: Ambush\nmonsters:\n- 2 Goblin\nmusic: [[Battle]]\nambience: [[Rain.wav]]\n```\n\n```nimble-encounter\nname: Quiet\nmonsters:\n- 1 Goblin\n```\n');
			await plugin.music.playPlaylist(`${C}/Music/Playlists/Tavern night.md`);
		}, C);
		await o.openFile(`${C}/Ambush.md`, 'preview');
		const blocks = o.page.locator('.workspace-leaf.mod-active .markdown-reading-view .ev-encounter-block');
		const block = blocks.first();
		await o.waitFor(async () => (await block.locator('.ev-mu-enc-line').count()) === 2, { what: 'two sound lines' });
		assert.deepEqual(await block.locator('.ev-mu-enc-line .ev-mu-row-t b').allInnerTexts(), ['Battle', 'Rain']);
		// A block without sound offers Add music.
		assert.equal(await blocks.nth(1).locator('.ev-mu-add').count(), 1);
		// Run: Battle and Rain, and a toast with Undo.
		await block.locator('button', { hasText: 'Run' }).click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.nowPlaying()?.playlist?.name === 'Battle' && plugin.music.ambienceTrack()?.name === 'Rain' && !!plugin.music.fightSound()), { what: 'the fight\'s sound' });
		await o.waitFor(async () => /Tavern night comes back/.test((await o.page.locator('.ev-mu-toast').allInnerTexts()).join()), { what: 'the Run toast' });
		// The tracker shows the mini player while the fight's music plays.
		await o.eval(async (_a, plugin) => { await plugin.openTracker(); });
		await o.waitFor(async () => (await o.page.locator('.ev-tracker .ev-mu-mini').count()) === 1, { what: 'the tracker\'s mini player' });
		// Start, then end combat: Tavern night comes back, the rain fades out, and a toast offers to keep Battle.
		await o.eval((_a, plugin) => { const enc = plugin.runtime('nimble').encounters; enc.start(enc.active.id); });
		await o.page.waitForTimeout(200);
		await o.eval((_a, plugin) => { const enc = plugin.runtime('nimble').encounters; enc.end(enc.active.id); });
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.nowPlaying()?.playlist?.name === 'Tavern night' && !plugin.music.fightSound()), { what: 'Tavern night back' });
		await o.waitFor(async () => /Keep Battle/.test((await o.page.locator('.ev-mu-toast').allInnerTexts()).join()), { what: 'the End combat toast' });
		await o.waitFor(async () => (await o.page.locator('.ev-tracker .ev-mu-mini').count()) === 0, { what: 'the tracker\'s mini player gone' });
	} finally {
		await o.eval((_a, plugin) => { const enc = plugin.runtime('nimble').encounters; if (enc.active) enc.clear(enc.active.id); });
		await tearDown(o);
	}
});

test('music: the first run gives the right sidebar a Music tab and a tracker tab, once, without taking the note', async (o) => {
	await setUp(o);
	try {
		const got = await o.eval(async (app, plugin) => {
			const ws = app.workspace;
			const tracker = plugin.system().trackerView;
			for (const t of ['ember-music', tracker]) for (const l of ws.getLeavesOfType(t)) l.detach();
			const before = ws.getActiveFile()?.path;
			plugin.settings.sidebarTabsShown = false;
			await plugin.placeSidebarTabs();
			const inRight = (t) => ws.getLeavesOfType(t).filter(l => l.getRoot() === ws.rightSplit).length;
			const first = { music: inRight('ember-music'), tracker: inRight(tracker), note: ws.getActiveFile()?.path === before, saved: plugin.settings.sidebarTabsShown };
			// Closed afterwards, they stay closed.
			for (const t of ['ember-music', tracker]) for (const l of ws.getLeavesOfType(t)) l.detach();
			await plugin.placeSidebarTabs();
			return { ...first, again: inRight('ember-music') + inRight(tracker) };
		});
		assert.deepEqual(got, { music: 1, tracker: 1, note: true, saved: true, again: 0 });
	} finally { await tearDown(o); }
});

test('music: the tabs\' highlight glides to the tab picked, and keeps the picked tab\'s look', async (o) => {
	await setUp(o);
	try {
		await o.eval(async (_app, plugin) => { await plugin.openMusic(); });
		const bar = o.page.locator('.ev-mu-view .ev-mu-tabs');
		const at = () => bar.evaluate((el) => {
			const g = el.querySelector(':scope > .ev-glide'), b = el.querySelector(':scope > .is-on');
			if (!g || !b) return null;
			const gr = g.getBoundingClientRect(), br = b.getBoundingClientRect();
			return { text: b.textContent, dx: Math.round(gr.left - br.left), dw: Math.round(gr.width - br.width), clear: getComputedStyle(b).backgroundColor, fill: getComputedStyle(g).backgroundColor };
		});
		await o.waitFor(async () => (await at())?.text === 'Music', { what: 'the highlight under Music' });
		await bar.locator('.ev-mu-tab', { hasText: 'Effects' }).click();
		// Mid-glide it isn't under Effects yet; then it is, as wide as the tab.
		const mid = await at();
		assert.equal(mid.text, 'Effects');
		assert.ok(mid.dx < -2, `the highlight starts where it was (${mid.dx}px)`);
		await o.waitFor(async () => { const a = await at(); return a.dx === 0 && a.dw === 0; }, { what: 'the highlight under Effects' });
		const end = await at();
		assert.equal(end.clear, 'rgba(0, 0, 0, 0)', 'the picked tab goes clear over the highlight');
		assert.notEqual(end.fill, 'rgba(0, 0, 0, 0)', 'the highlight wears the picked tab\'s fill');
	} finally { await tearDown(o); }
});

test('music: the mini player has a line for each channel going, each pauses or stops there, and Stop all sound stops the lot', async (o) => {
	await setUp(o);
	try {
		await o.eval(async (app, plugin) => {
			const p = plugin.music, lib = p.library();
			await plugin.openCampaignView();
			await p.playOn('music', lib.tracks.find(t => t.name === 'Lute'));
			p.playAmbience(lib.ambience.find(t => t.name === 'Rain'), { toggle: false });
			p.fire(lib.effects.find(t => t.name === 'Bell'), { loop: true });
		});
		const mini = o.page.locator('.ev-campaign-view .ev-mu-mini');
		await o.waitFor(async () => (await mini.locator('.ev-mu-mini-line').count()) === 3, { what: 'three lines: music, ambience, the loop' });
		assert.deepEqual(await mini.locator('.ev-mu-mini-line .ev-mu-name').allTextContents(), ['Lute', 'Rain', 'Bell']);
		// The ambience pauses from here.
		await mini.locator('[aria-label="Pause the ambience"]').click();
		await o.waitFor(() => o.eval((_a, plugin) => !plugin.music.ambiencePlaying()), { what: 'the ambience paused' });
		assert.equal(await o.eval((_a, plugin) => plugin.music.isPlaying()), true, 'the music plays on');
		// Stop all sound: nothing left, and the mini player goes.
		await mini.locator('.ev-mu-mini-head .ev-mu-mini-stop').click();
		await o.waitFor(() => o.eval((_a, plugin) => !plugin.music.isPlaying() && !plugin.music.ambienceTrack() && !plugin.music.effects().length), { what: 'everything stopped' });
	} finally { await tearDown(o); }
});

test('music: inline sounds in a read-aloud and a callout play on a tap, show what plays, follow a renamed file, and draw in Live Preview', async (o) => {
	await setUp(o);
	try {
		await o.eval(async (app, _p, C) => {
			await app.vault.create(`${C}/Scene.md`, [
				'# Scene', '',
				'```box read-aloud', 'The door swings open `sound:Door` and rain drums on the roof `ambience:The rain (Rain.wav)`.', '```', '',
				'> [!note] At the bar', '> Strike up `music:Tavern night`. `effect:Nothing like it`', '',
			].join('\n'));
		}, C);
		await o.openFile(`${C}/Scene.md`, 'preview');
		const view = o.page.locator('.workspace-leaf.mod-active .markdown-reading-view');
		const pill = (text) => view.locator('.ev-sound-ref', { hasText: text });
		await o.waitFor(async () => (await view.locator('.ev-sound-ref').count()) === 4, { what: 'four sound pills' });
		assert.equal(await view.locator('.ev-sound-ref.ev-inline-unresolved').count(), 1, 'one names nothing');
		assert.ok(await pill('Door').evaluate(el => el.classList.contains('ch-effects')), 'Door is an effect');
		// A tap fires the effect, plays the ambience (the pill shows it), and starts the playlist.
		await pill('Door').locator('.ev-inline-name').click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.effects().some(f => f.path.endsWith('Door.wav'))), { what: 'Door fired' });
		await pill('The rain').locator('.ev-inline-name').click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.ambienceTrack()?.name === 'Rain' && plugin.music.ambiencePlaying()), { what: 'the rain playing' });
		await o.waitFor(async () => (await view.locator('.ev-sound-ref.is-on', { hasText: 'The rain' }).count()) === 1, { what: 'the rain pill on' });
		await pill('Tavern night').locator('.ev-inline-name').click();
		await o.waitFor(() => o.eval((_a, plugin) => plugin.music.nowPlaying()?.playlist?.name === 'Tavern night'), { what: 'the playlist playing' });
		// Renaming Door.wav takes the ref in the read-aloud with it.
		await o.eval(async (app, _p, M) => { await app.fileManager.renameFile(app.vault.getAbstractFileByPath(`${M}/Effects/Door.wav`), `${M}/Effects/Door creak.wav`); }, M);
		await o.waitFor(() => o.eval(async (app, _p, C) => (await app.vault.read(app.vault.getAbstractFileByPath(`${C}/Scene.md`))).includes('`sound:Door creak`'), C), { what: 'the ref renamed' });
		// Live Preview draws the same pills.
		await o.openFile(`${C}/Scene.md`, 'source');
		await o.waitFor(async () => (await o.page.locator('.workspace-leaf.mod-active .cm-content .ev-sound-ref').count()) >= 1, { what: 'pills in Live Preview' });
	} finally { await tearDown(o); }
});

test('music: the panel\'s header has Stop all while anything plays, and it stops every channel', async (o) => {
	await setUp(o);
	try {
		await o.eval(async (_a, plugin) => {
			await plugin.openMusic();
			const lib = plugin.music.library();
			plugin.music.playAmbience(lib.ambience.find(t => t.name === 'Rain'), { toggle: false });
			plugin.music.fire(lib.effects.find(t => t.name === 'Bell'), { loop: true });
		});
		const stop = o.page.locator('.ev-mu-view .ev-mu-head .ev-mu-stop-all');
		await o.waitFor(async () => (await stop.count()) === 1, { what: 'Stop all in the header' });
		await stop.click();
		await o.waitFor(() => o.eval((_a, plugin) => !plugin.music.ambienceTrack() && !plugin.music.effects().length && !plugin.music.isPlaying()), { what: 'everything stopped' });
		await o.waitFor(async () => (await stop.count()) === 0, { what: 'Stop all gone with nothing to stop' });
	} finally { await tearDown(o); }
});

test('music: a tap on a playing effect stops it, and the next starts it from the beginning; with the setting off a tap restarts it', async (o) => {
	await setUp(o);
	try {
		const got = await o.eval(async (_a, plugin) => {
			const p = plugin.music, door = p.library().effects.find(t => t.name === 'Door'), bell = p.library().effects.find(t => t.name === 'Bell');
			const doors = () => p.effects().filter(f => f.path === door.path);
			p.fire(door); p.fire(bell);
			const both = p.effects().length;
			p.fire(door); // stops the door; the bell plays on
			const stopped = doors().length, bellOn = p.effects().some(f => f.path === bell.path);
			p.fire(door); // from the beginning again
			const again = doors().length;
			plugin.settings.music.effectTapStops = false;
			const first = doors()[0].started;
			await new Promise(r => setTimeout(r, 30));
			p.fire(door); // restarts: still one door, started anew
			const restarted = { count: doors().length, later: doors()[0].started > first };
			plugin.settings.music.effectTapStops = true;
			p.stopEffects();
			return { both, stopped, bellOn, again, restarted };
		});
		assert.deepEqual(got, { both: 2, stopped: 0, bellOn: true, again: 1, restarted: { count: 1, later: true } });
	} finally { await tearDown(o); }
});
