import { describe, expect, it } from 'vitest';
import { scopeKey } from '../src/core/index-watch';

describe('what an index lookup sees', () => {
	it('changes with the active campaign and each campaign\'s folder, side, game and edition, and nothing else', () => {
		const a = scopeKey('C/A', [{ folder: 'C/A', role: 'gm', system: '5e', edition: '2024' }]);
		expect(scopeKey('C/A', [{ folder: 'C/A', role: 'gm', system: '5e', edition: '2024' }])).toBe(a);
		expect(scopeKey('C/B', [{ folder: 'C/A', role: 'gm', system: '5e', edition: '2024' }])).not.toBe(a);
		expect(scopeKey('C/A', [{ folder: 'C/A', role: 'player', system: '5e', edition: '2024' }])).not.toBe(a);
		expect(scopeKey('C/A', [{ folder: 'C/A', role: 'gm', system: '5e', edition: '2014' }])).not.toBe(a);
	});
});
