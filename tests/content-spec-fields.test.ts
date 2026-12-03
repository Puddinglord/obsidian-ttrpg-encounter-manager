import { describe, expect, it } from 'vitest';
import { intField, namedFields, textField } from '../src/core/content/spec';
import { KINDS_NIMBLE } from '../src/systems/nimble/content';
import { KINDS_5E } from '../src/systems/dnd5e/content';

describe('content spec fields, shared by both games', () => {
	it('text, whole numbers and a name first', () => {
		expect(textField('Said.', true)).toEqual({ type: 'string', required: true, description: 'Said.' });
		expect(intField({ min: 1 })).toEqual({ type: 'number', integer: true, min: 1 });
		expect(Object.keys(namedFields({ level: intField() }))).toEqual(['name', 'level']);
	});
	it('every kind of both games starts with the required name; 5e adds its import fields after it', () => {
		for (const k of [...KINDS_NIMBLE, ...KINDS_5E]) {
			expect(Object.keys(k.fields)[0], k.kind).toBe('name');
			expect(k.fields.name, k.kind).toEqual(textField('The name, as references use it.', true));
		}
		const imported = KINDS_5E.filter(k => k.fields.imported);
		expect(imported.length).toBeGreaterThan(0);
		for (const k of imported) expect(Object.keys(k.fields).slice(0, 3), k.kind).toEqual(['name', 'imported', 'ddbId']);
	});
});
