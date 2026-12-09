/* ---------- Boot: this study's pages (the design study's boot is left out of the build) ---------- */
let MU_GAME = localStorage.getItem('mu-game') || 'nimble';
function muShow(id) {
	if (!MU_PAGES.find(p => p[0] === id)) id = MU_PAGES[0][0];
	for (const s of document.querySelectorAll('section.page')) s.classList.toggle('on', s.id === 'p-' + id);
	for (const b of document.querySelectorAll('#tabs button')) {
		const on = b.dataset.p === id;
		b.setAttribute('aria-selected', String(on));
		if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' });
	}
	window.scrollTo(0, 0);
}
function muBuild() {
	const main = document.getElementById('main');
	main.textContent = '';
	MU.reset();
	for (const [id, , make] of MU_PAGES) {
		let p;
		try { p = make(MU_GAME); } catch (e) { console.error(id, e); p = h('section.page', h('pre', String(e.stack))); }
		p.id = 'p-' + id; p.classList.add('page');
		main.append(p);
	}
	muShow(location.hash.slice(1));
}
{
	const tabs = document.getElementById('tabs');
	for (const [id, label] of MU_PAGES) tabs.append(h('button', { 'data-p': id, onclick: () => { location.hash = id; } }, label));
	window.addEventListener('hashchange', () => muShow(location.hash.slice(1)));
	const seg = (sel, key, apply) => {
		for (const b of document.querySelectorAll(sel + ' button')) {
			b.setAttribute('aria-pressed', String(b.dataset[key] === apply.current()));
			b.addEventListener('click', () => {
				apply.set(b.dataset[key]);
				for (const x of document.querySelectorAll(sel + ' button')) x.setAttribute('aria-pressed', String(x === b));
				const y = window.scrollY; muBuild(); window.scrollTo(0, y);
			});
		}
	};
	const savedTheme = localStorage.getItem('mu-theme');
	if (savedTheme) document.documentElement.dataset.theme = savedTheme;
	seg('#theme', 't', { current: () => document.documentElement.dataset.theme, set: (t) => { document.documentElement.dataset.theme = t; localStorage.setItem('mu-theme', t); document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#141414' : '#f5f5f4'; } });
	seg('#game', 'g', { current: () => MU_GAME, set: (g) => { MU_GAME = g; localStorage.setItem('mu-game', g); } });
	document.getElementById('zoom-x').addEventListener('click', muZoomClose);
	muBuild();
}
