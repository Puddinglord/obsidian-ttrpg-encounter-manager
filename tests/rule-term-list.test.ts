import { describe, expect, it } from 'vitest';
import { termList } from '../src/core/rule-terms';
import { nimbleRuleTerms } from '../src/systems/nimble/rule-terms';
import { NIMBLE_CONDITIONS } from '../src/systems/nimble/types';
import { ruleTerms5e } from '../src/systems/dnd5e/rule-terms';

describe('termList: both games gather their rules words the same way', () => {
	it('keeps the first term of a name, any case, in the order added', () => {
		const { add, list } = termList();
		add({ id: 'condition:prone', name: 'Prone', tag: 'Condition', text: 'On the ground.' });
		add({ id: 'rule:prone', name: 'prone', tag: 'Rule', text: 'Another page.' });
		add({ id: 'rule:cover', name: 'Cover', tag: 'Rule', text: 'Behind something.' });
		expect(list.map(t => t.id)).toEqual(['condition:prone', 'rule:cover']);
	});

	it('neither game lists a name twice', () => {
		const nimble = nimbleRuleTerms(undefined, NIMBLE_CONDITIONS);
		for (const list of [nimble, ruleTerms5e('2024'), ruleTerms5e('2014')]) {
			const names = list.map(t => t.name.toLowerCase());
			expect(new Set(names).size).toBe(names.length);
			expect(list.length).toBeGreaterThan(0);
		}
	});
});
