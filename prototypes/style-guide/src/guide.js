
/* ============================================================================
   The style guide's page. The words are GUIDE (content.mjs); the pictures are
   the design study's and music study's own parts, so they change with them.
   ========================================================================== */
const SG_REPO = 'https://github.com/Puddinglord/obsidian-ttrpg-encounter-manager/blob/main/';
const SG_GAMES = [['nimble', 'Nimble'], ['5e', '5e']];

/** Text with `code` marked up; everything else stays text. */
function sgText(text) { return String(text).split(/`([^`]+)`/).map((t, i) => i % 2 ? h('code', t) : t); }
const sgList = (items) => h('ul', items.map((t) => h('li', sgText(t))));
const sgFile = (path, what) => h('li', h('a', { href: SG_REPO + path }, path), what ? h('span', sgText(what)) : null);

/** A drawing made for `w` pixels, scaled down to its column when that's narrower. */
function sgFit(el, w) { return h('div.sg-fit', { 'data-w': String(w) }, h('div', { style: { width: w + 'px' } }, el)); }
function sgRefit() {
	for (const f of document.querySelectorAll('.sg-fit[data-w]')) f.firstChild.style.zoom = String(Math.min(1, f.clientWidth / Number(f.dataset.w)));
}
const sgPaper = (g, w, ...kids) => sgFit(h('div.sg-paper.g-' + g, kids), w);
const sgShot = (src, alt) => h('div.sg-fit', h('img', { src, alt }));
const sgShots = (def, kind) => def.shots.find((s) => s.device === kind);

/* ---------- The surfaces: what each game draws ---------- */
const DRAW_SURFACE = {
	encounter: (g) => {
		const r = (g === '5e' ? G5 : GN).flow('mid');
		return sgFit(frame({ game: g, children: r.children, foot: r.foot, overlay: r.overlay, height: 900 }), 360);
	},
	inline: (g) => h('div.sg-stack',
		g === '5e' ? sgShot('design-study/shots/5e-refs.png', 'References in a 5e note') : sgShot('design-study/shots/nimble-refs.png', 'References in a Nimble note'),
		sgFit(sgShots(DEFS[g].npc, 'pair').items[0].el(), 620)),
	statblock: (g) => sgFit(sgShots(DEFS[g].block, 'pair').items[0].el(), g === '5e' ? 560 : 540),
	sheet: (g) => window.innerWidth <= 620
		? sgFit(g === '5e' ? notePhone({ game: g, title: 'Ilse Vane', content: G5S.sheet() }) : notePhone({ game: g, title: 'Brakka', content: GNS.sheet(BRAKKA, 'full', { phone: true }) }), 390)
		: sgFit(g === '5e' ? noteIpad({ game: g, title: 'Ilse Vane', content: G5S.sheet() }) : noteIpad({ game: g, title: 'Brakka', content: GNS.sheet(BRAKKA) }), 820),
	campaign: (g) => {
		const quest = sgShots(DEFS[g].campaign, 'camp-laptop');
		return h('div.sg-stack', sgPaper(g, 560, quest.render()[0]), sgPaper(g, 560, sgShots(DEFS[g].campaign, 'note-portrait').render()[0]));
	},
	compendium: (g) => g === '5e' ? sgShot('design-study/shots/5e-compendium-spells.png', 'The 5e compendium on a spell') : sgShot('design-study/shots/nimble-compendium-spells.png', 'The Nimble compendium on a spell'),
	builders: (g) => g === '5e' ? sgShot('design-study/shots/5e-builder-monster.png', 'Building a 5e monster') : sgShot('design-study/shots/nimble-builder-monster.png', 'Building a Nimble monster'),
	music: (g) => h('div.sg-stack',
		sgPaper(g, 400, muPanel(g, { st: muBase(), tab: 'music' })),
		sgPaper(g, 400, muCard(g, { title: 'The Gilded Goose', lists: ['tavern'], amb: ['hearth'], fx: ['door'], st: muBase() }))),
};

/* ---------- The rules: the right way, then the wrong one ---------- */
const sgPips = (on) => pips({ max: 6, on });
const sgCard = (g) => h('div.g-' + g, { style: { background: 'var(--g-surface)', color: 'var(--g-text)', borderRadius: 'var(--g-r-lg)', padding: '10px 14px' } },
	h('div', { style: { font: g === '5e' ? '600 19px/24px var(--g-font-display)' : 'italic 900 19px/24px var(--g-font-name)', fontVariant: g === '5e' ? 'small-caps' : 'normal', color: 'var(--g-accent-text)' } }, 'The missing assayer'),
	h('small', { style: { color: 'var(--g-text-2)', font: '500 13px/18px var(--g-font-ui)' } }, 'Active · 1 of 3 done'));
const sgHpTiles = () => h('div.sg-tiles', SG_STATS.map(([k, v]) => h('div.sg-tile', h('small', k), h('b', v))));
const SG_STATS = [['Armor', '15'], ['Speed', '6'], ['Initiative', '+2']];
const sgFar = (rows) => h('div.sg-far', rows.map(([k, v]) => h('div', h('span', k), h('b', v))));
const sgSkills = () => sgFar([['Acrobatics', '+2'], ['Arcana', '+10'], ['Athletics', '−1'], ['Insight', '+4'], ['Perception', '+4'], ['Stealth', '+2']]);
const sgTwo = (cols, a, b, primary) => h('div.sg-btns', { style: { gridTemplateColumns: cols } }, h('span', a), h('span' + (primary ? '.primary' : ''), b));
const sgBars = (rows) => h('div.sg-rows', rows.map(([k, c, w]) => h('div', h('small', k), h('div.sg-bar', h('i', { style: { width: w + '%', background: c } })))));
const DRAW_RULE = {
	anatomy: [() => h('div.sg-rows', sgCard('nimble'), sgCard('5e')), () => h('div.sg-rows', sgCard('nimble'), h('div.sg-row', { style: { justifyContent: 'center', flexDirection: 'column', gap: '2px', borderRadius: '24px' } }, h('small', '33%'), h('span', { style: { fontWeight: 700 } }, 'QUEST: The missing assayer')))],
	centre: [() => h('span.sg-pill.sg-c', icon('tag-bold', 16), h('span', 'Prone')), () => h('span.sg-pill.high.sg-c', icon('tag-bold', 16), h('span', 'Prone'))],
	values: [sgHpTiles, () => sgFar(SG_STATS)],
	rows: [() => h('div.sg-col.sg-c', sgSkills()), () => sgFit(h('div.sg-col.is-page', sgSkills()), 640)],
	stripes: [() => h('div.sg-rows', h('div.sg-row.tint', h('b', 'Brakka'), '21'), h('div.sg-row', h('b', 'Orren'), '18')), () => h('div.sg-rows', h('div.sg-row.stripe', h('b', 'Brakka'), '21'), h('div.sg-row', h('b', 'Orren'), '18'))],
	pairs: [() => sgTwo('1fr 1fr', 'Damage', 'Heal'), () => sgTwo('1fr 72px', 'Damage', 'Heal')],
	primary: [() => sgTwo('1fr 2fr', 'Cancel', 'Apply 12', true), () => sgTwo('1fr 2fr', 'Cancel', 'Apply 12')],
	pips: [() => h('div.sg-pips', sgPips(3), h('span', '→'), sgPips(4)), () => h('div.sg-pips', sgPips(3), h('span', '→'), sgPips(6))],
	words: [() => h('div.sg-help.sg-c', h('b', 'Mana'), ' 9 / 12'), () => h('div.sg-help.sg-c', h('b', 'Mana'), ' 9 / 12', h('small', 'This is your mana. Your maximum mana is INT × 3 + level. Spend mana to cast spells.'))],
	tags: [() => h('div.sg-tiles', h('span.sg-tag.dark', 'Legendary'), h('span.sg-tag.dark', 'Homebrew')), () => h('div.sg-tiles', h('span.sg-tag.pale', 'Legendary'), h('span.sg-tag.pale', 'Homebrew'))],
	colour: [() => sgBars([['HP', 'var(--g-hp)', 70], ['Mana', 'var(--g-mana)', 45], ['Fury', 'var(--g-ochre)', 60]]), () => sgBars([['HP', '#2E9E6B', 70], ['Mana', '#D9468F', 45], ['Fury', '#E8A21C', 60], ['Speed', '#1FA3B5', 50], ['Armor', '#7A4FD6', 30]])],
	table: [() => h('div.sg-rows', h('div.sg-row.tint', h('b', 'Orren'), 'Acting'), h('div.sg-row', h('b', 'Brakka'), 'To act')), () => h('div.sg-dialog', h('b', 'It isn’t Orren’s turn'), h('small', 'Brakka acts next. End Brakka’s turn first.'), btn({ text: 'OK' }))],
};

/* ---------- The page ---------- */
function sgSection(id, title, lede, ...kids) {
	return h('section.sg-sec', { id }, h('h2', title), lede ? h('p.lede', sgText(lede)) : null, kids);
}
function sgTry(kind, draw, text) {
	return h('div.sg-try.' + kind, h('div.in.g-nimble', draw()), h('p', h('b', kind === 'do' ? 'Do' : 'Don’t'), text));
}
function sgRules() {
	return sgSection('rules', 'Rules', 'These hold in every game and on every screen.',
		h('div.sg-rules', GUIDE.RULES.map((r) => h('div.sg-rule', h('h3', r.title), h('p', sgText(r.text)),
			h('div.sg-pair', sgTry('do', DRAW_RULE[r.id][0], r.good), sgTry('dont', DRAW_RULE[r.id][1], r.bad))))),
		h('p.sg-more', 'The full list is in the ', h('a', { href: SG_REPO + 'prototypes/design-study/README.md#the-rules' }, 'design study’s README'), '.'));
}
function sgSurface(s) {
	return sgSection(s.id, s.title, s.lede,
		h('div.sg-pair', SG_GAMES.map(([g, name]) => h('figure.sg-stage', h('figcaption', name), DRAW_SURFACE[s.id](g)))),
		h('div.sg-lists',
			h('div', h('h3', 'The same in every game'), sgList(s.same)),
			h('div', h('h3', 'Up to the game'), sgList(s.differs)),
			h('div', h('h3', 'Build it with'), h('ul.sg-code', s.reuse.map(([p, what]) => sgFile(p, what)))),
			h('div', h('h3', 'Check'), sgList(s.checks)),
			h('div', h('h3', 'Styles'), h('ul.sg-code', s.look.map((p) => sgFile(p))))));
}
function sgTheming(t) {
	const quest = (g) => sgPaper(g, 420, CQ.quest({ ...SG_QUEST }));
	return sgSection(t.id, t.title, t.lede,
		h('div.sg-three', [...SG_GAMES, ['starfall', 'Starfall']].map(([g, name]) => h('figure.sg-stage', h('figcaption', name), quest(g)))),
		h('div.sg-choose', h('h3', 'What you choose'), t.choose.map(([k, text, how]) => h('div', h('b', k), h('p', sgText(text)), h('small', sgText(how))))),
		h('div.sg-lists',
			h('div', h('h3', 'What you leave alone'), sgList(t.never)),
			h('div', h('h3', 'Before you open the PR'), sgList(t.checklist)),
			h('div', h('h3', 'Where it goes'), h('ol.sg-code', t.steps.map(([p, text]) => sgFile(p, text))))));
}
const SG_QUEST = {
	title: 'The missing assayer', kicker: 'Quest · Part 2', status: 'active', statusText: 'Active', giver: 'Captain Krenn', where: 'The Lower Gate', reward: '60 gp',
	objectives: [['Get past the gate', true], ['Find Assayer Dunn', false], ['Bring back her ledger', false]], secret: 'Dunn isn’t missing. She’s hiding.',
};

function sgBuild() {
	const main = document.getElementById('main');
	main.textContent = '';
	add(main, [h('p.lede', { style: { marginBottom: '48px' } }, GUIDE.INTRO), sgRules(), GUIDE.SURFACES.map(sgSurface), sgTheming(GUIDE.THEMING)]);
	sgRefit();
}
const SG_NAV = [['rules', 'Rules'], ...GUIDE.SURFACES.map((s) => [s.id, s.title]), [GUIDE.THEMING.id, GUIDE.THEMING.title]];
function sgMark() {
	let on = SG_NAV[0][0];
	for (const [id] of SG_NAV) if (document.getElementById(id).getBoundingClientRect().top < 160) on = id;
	for (const a of document.querySelectorAll('#nav a')) {
		const was = a.getAttribute('aria-current') === 'true', now = a.dataset.id === on;
		a.setAttribute('aria-current', String(now));
		// Along the top on a phone: keep the current one in sight (without moving the page).
		if (now && !was) { const nav = a.parentElement; nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2; }
	}
}
{
	add(document.getElementById('nav'), SG_NAV.map(([id, label]) => h('a', { href: '#' + id, 'data-id': id }, label)));
	for (const b of document.querySelectorAll('#theme button')) b.addEventListener('click', () => {
		document.documentElement.dataset.theme = b.dataset.t;
		for (const x of document.querySelectorAll('#theme button')) x.setAttribute('aria-pressed', String(x === b));
	});
	sgBuild();
	const go = () => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); };
	go();
	// Pictures and fonts change the heights above the section a link points at.
	window.addEventListener('load', () => { go(); sgMark(); });
	window.addEventListener('scroll', sgMark, { passive: true });
	let wide = window.innerWidth > 620;
	window.addEventListener('resize', () => { const now = window.innerWidth > 620; if (now !== wide) { wide = now; sgBuild(); } else sgRefit(); });
	sgMark();
}
