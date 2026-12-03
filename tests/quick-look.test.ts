import { describe, expect, it } from 'vitest';
import { notePageText, noteSubtitle, quickLookHead } from '../src/core/note-quick-look';

const app = (fm: Record<string, unknown> = {}) => ({
	vault: { getFileByPath: () => null },
	metadataCache: { getFileCache: () => ({ frontmatter: fm }) },
}) as never;

describe('a quick look on a note', () => {
	it('shows the page without its properties', () => {
		expect(notePageText('---\nrole: Innkeeper\n---\n# Mara\n\nRuns the inn.\n')).toBe('# Mara\n\nRuns the inn.');
		expect(notePageText('No properties here.')).toBe('No properties here.');
	});

	it('says so when the page is empty', () => {
		expect(notePageText('---\nrole: x\n---\n')).toBe('*This page is empty.*');
		expect(notePageText('')).toBe('*This page is empty.*');
	});

	it("the line under the name is the caller's, else the note's role", () => {
		const file = { path: 'Mara.md', basename: 'Mara' } as never;
		expect(noteSubtitle(app({ role: 'Innkeeper' }), file)).toBe('Innkeeper');
		expect(noteSubtitle(app({ role: 'Innkeeper' }), file, 'Ally')).toBe('Ally');
		expect(noteSubtitle(app({ role: 3 }), file)).toBe('');
	});
});

describe('the header', () => {
	it('draws the name, the line about it and the buttons, as every game does', () => {
		const el = document.body.createDiv();
		const clicked: string[] = [];
		quickLookHead(app(), el, {
			title: 'Goblin', sub: 'CR 1/4',
			actions: [
				{ label: 'Add to fight', icon: 'ev-swords', cls: 'mod-cta', onClick: () => clicked.push('add') },
				{ label: 'Open note', onClick: () => clicked.push('open') },
			],
		});
		expect(el.querySelector('.record-head .record-titles .record-title')?.textContent).toBe('Goblin');
		expect(el.querySelector('.record-sub')?.textContent).toBe('CR 1/4');
		const buttons = [...el.querySelectorAll<HTMLButtonElement>('.record-actions button.record-btn.ev-pill')];
		expect(buttons.map(b => b.textContent)).toEqual(['Add to fight', 'Open note']);
		expect(buttons[0].classList.contains('mod-cta')).toBe(true);
		buttons.forEach(b => b.click());
		expect(clicked).toEqual(['add', 'open']);
	});

	it('leaves out an empty line and keeps the button row for the layout', () => {
		const el = document.body.createDiv();
		quickLookHead(app(), el, { title: 'Bandit' });
		expect(el.querySelector('.record-sub')).toBeNull();
		expect(el.querySelector('.record-actions')).not.toBeNull();
		expect(el.querySelector('.record-avatar')).toBeNull();
	});
});
