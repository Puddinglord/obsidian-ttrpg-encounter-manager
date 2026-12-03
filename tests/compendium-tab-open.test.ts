import { describe, expect, it, vi } from 'vitest';
import { CompendiumTabView, openCompendiumTab } from '../src/core/compendium/view';

/** A game's tab, as far as opening it goes. */
class Tab extends CompendiumTabView<never, 'all' | 'spells'> {
	protected readonly look = 'nimble';
	protected readonly defaultSegment = 'all' as const;
	searched: [string | undefined, string | undefined][] = [];
	getViewType(): string { return 'test-compendium'; }
	getDisplayText(): string { return 'Compendium'; }
	protected createBrowser(): never { throw new Error('not drawn here'); }
	protected watch(): void { /* nothing */ }
	protected invalidate(): void { /* nothing */ }
	search(segment?: 'all' | 'spells', query?: string): void { this.searched.push([segment, query]); }
}

function workspace(open: boolean) {
	const view = new Tab({} as never, {} as never);
	const existing = { view, setViewState: vi.fn() };
	const fresh = { view, setViewState: vi.fn(async () => undefined) };
	const ws = {
		getLeavesOfType: vi.fn(() => (open ? [existing] : [])),
		getLeaf: vi.fn(() => fresh),
		revealLeaf: vi.fn(async () => undefined),
	};
	return { plugin: { app: { workspace: ws } } as never, ws, view, existing, fresh };
}

describe('opening a Compendium tab, in every game', () => {
	it('shows the open tab where it was: no new state, no search', async () => {
		const { plugin, ws, view, existing } = workspace(true);
		const leaf = await openCompendiumTab(plugin, 'test-compendium');
		expect(leaf).toBe(existing);
		expect(existing.setViewState).not.toHaveBeenCalled();
		expect(ws.getLeaf).not.toHaveBeenCalled();
		expect(ws.revealLeaf).toHaveBeenCalledWith(existing);
		expect(view.searched).toEqual([]);
	});

	it('opens a new tab when there is none', async () => {
		const { plugin, ws, fresh } = workspace(false);
		await openCompendiumTab(plugin, 'test-compendium');
		expect(ws.getLeaf).toHaveBeenCalledWith('tab');
		expect(fresh.setViewState).toHaveBeenCalledWith({ type: 'test-compendium', active: true });
	});

	it('goes to a tab and a search only when asked', async () => {
		const { plugin, view } = workspace(true);
		await openCompendiumTab(plugin, 'test-compendium', { segment: 'spells', query: 'fire' });
		await openCompendiumTab(plugin, 'test-compendium', { query: '' });
		expect(view.searched).toEqual([['spells', 'fire'], [undefined, '']]);
	});
});
