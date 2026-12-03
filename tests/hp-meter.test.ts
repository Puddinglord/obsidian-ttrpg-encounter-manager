import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHpMeter, HpMeterOptions } from '../src/core/vitals/hp-meter';
import { VitalsMemory } from '../src/core/vitals/meter';

function draw(o: Partial<HpMeterOptions> & Pick<HpMeterOptions, 'hp' | 'max'>) {
	const parent = document.body.createDiv();
	const change = vi.fn();
	const redraw = vi.fn();
	const meter = renderHpMeter(parent, { bar: 'x-hp', onCalc: () => undefined, change, redraw, ...o }, new VitalsMemory());
	const [minus, plus] = [...meter.querySelectorAll<HTMLButtonElement>('.ns-meter-step')];
	return { meter, minus, plus, change, redraw, bar: meter.querySelector<HTMLElement>('.ns-meter-bar')! };
}

describe('renderHpMeter', () => {
	afterEach(() => { document.body.empty(); });

	it('draws a hero\'s hit points with their temp HP, and says what the keypad does', () => {
		const m = draw({ hp: 12, max: 20, temp: 3 });
		expect(m.meter.classList.contains('is-hp')).toBe(true);
		expect(m.meter.querySelector('.ns-meter-extra')?.textContent).toBe('3 temp');
		expect(m.bar.classList.contains('x-hp')).toBe(true);
		expect(m.bar.getAttribute('aria-label')).toBe('Hit points 12 of 20, 3 temp. Damage, heal or temp HP');
		expect(m.minus.getAttribute('aria-label')).toBe('Take 1 damage');
		expect(m.plus.getAttribute('aria-label')).toBe('Heal 1');
	});

	it('draws a creature without temp HP as damage, heal or set', () => {
		const m = draw({ hp: 7, max: 7 });
		expect(m.meter.querySelector('.ns-meter-extra')).toBeNull();
		expect(m.bar.getAttribute('aria-label')).toBe('Hit points 7 of 7. Damage, heal or set');
		expect(m.plus.disabled).toBe(true);
	});

	it('turns − off at 0 HP with nothing to soak, unless the game says otherwise', () => {
		expect(draw({ hp: 0, max: 10, temp: 0 }).minus.disabled).toBe(true);
		expect(draw({ hp: 0, max: 10, temp: 4 }).minus.disabled).toBe(false);
		// Nimble: − at 0 HP is a Wound.
		expect(draw({ hp: 0, max: 10, temp: 0, minusOff: false }).minus.disabled).toBe(false);
	});

	it('shows the state at 0', () => {
		expect(draw({ hp: 0, max: 10, state: 'Dying' }).meter.querySelector('.ns-meter-state')?.textContent).toBe('Dying');
	});
});
