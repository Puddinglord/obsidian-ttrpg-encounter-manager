import { describe, expect, it } from 'vitest';
import { priceGp } from '../src/core/price';
import { priceGp as nimblePrice } from '../src/systems/nimble/compendium-entries';
import { priceGp as dnd5ePrice } from '../src/systems/dnd5e/compendium-entries';
import NIMBLE from '../src/systems/nimble/data/compendium.json';
import SRD2014 from '../src/systems/dnd5e/data/compendium-2014.json';
import SRD2024 from '../src/systems/dnd5e/data/compendium-2024.json';

describe('item prices, read the same in every game', () => {
	it.each([
		['12 gp', 12], ['5 sp', 0.5], ['50 cp', 0.5], ['2 ep', 1], ['1 pp', 10], ['1,500 gp', 1500], ['1.5 GP', 1.5],
		['Varies (50 gp)', 50], ['about 12 gp each', 12], ['5–50 gp', 5], ['25,000+ gp', 25000], ['10-20 sp', 1],
		['12', 12], [' 1,000 ', 1000], [7, 7],
		['', undefined], [undefined, undefined], ['priceless', undefined], ['Pack of 10', undefined], ['x2 arrows', undefined],
	] as const)('%s', (cost, gp) => {
		const got = priceGp(cost);
		if (gp === undefined) expect(got).toBeUndefined();
		else expect(got).toBeCloseTo(gp);
	});

	it('both games use it', () => {
		expect(nimblePrice).toBe(priceGp);
		expect(dnd5ePrice).toBe(priceGp);
	});

	it('every price the books ship reads as one', () => {
		const costs: string[] = [];
		const walk = (data: Record<string, unknown>) => {
			for (const list of Object.values(data)) if (Array.isArray(list)) for (const e of list as { cost?: unknown }[]) if (e && typeof e.cost === 'string') costs.push(e.cost);
		};
		for (const d of [NIMBLE, SRD2014, SRD2024]) walk(d as Record<string, unknown>);
		expect(costs.length).toBeGreaterThan(50);
		for (const c of costs) expect(priceGp(c), c).toBeGreaterThanOrEqual(0);
	});
});
