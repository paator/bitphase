import { describe, expect, it } from 'vitest';
import { OPLL_MACRO_FIELDS as WORKLET_FIELDS } from '../../../../public/opll/opll-worklet-macros.js';
import { resolveInstrumentMacros } from '@/lib/chips/base/instrument-macros';
import { OPLL_MACRO_FIELDS } from '@/lib/chips/opll/macros';
import { normalizeOpllInstrument } from '@/lib/chips/opll/patch';
import { opllReleaseTailMs } from '@/lib/chips/opll/release-tail';
import { Instrument } from '@/lib/models/song';

describe('OPLL macros', () => {
	it('has the same fields in the editor and in playback', () => {
		const range = (fields: readonly { id: string; min?: number; max?: number }[]) =>
			Object.fromEntries(fields.map(({ id, min, max }) => [id, [min, max]]));
		const defaults = (fields: readonly { id: string; defaultValue: unknown }[]) =>
			Object.fromEntries(fields.map(({ id, defaultValue }) => [id, defaultValue]));
		expect(range(OPLL_MACRO_FIELDS)).toEqual(range(WORKLET_FIELDS));
		expect(defaults(OPLL_MACRO_FIELDS)).toEqual(defaults(WORKLET_FIELDS));
	});

	it('keeps the macros of older instruments as they were', () => {
		const macros = {
			brightness: { values: [1, 2], loop: 1 },
			feedback: { values: [3, 4, 5, 6], loop: 2, release: 3 },
			modulatorMultiplier: { values: [4, -1, 15], loop: 1, release: 2 },
			sustain: { values: [true], loop: 0 }
		};
		const resolved = resolveInstrumentMacros({ macros }, OPLL_MACRO_FIELDS);
		expect(resolved).toMatchObject(macros);
		expect(resolved.modulatorKeyScale!.values).toEqual([-1, -1, -1]);
	});

	it('rings as long as the slowest release of the carrier', () => {
		const opll = normalizeOpllInstrument({ patch: 0, voice: { carrier: { rr: 9 } } });
		const tail = (macros?: Instrument['macros']) =>
			opllReleaseTailMs(Object.assign(new Instrument('01', '', 'opll'), { opll, macros }));
		const hold = { carrierHold: { values: [1], loop: 0 } };
		const slow = { carrierRelease: { values: [-1, 5], loop: 0 } };
		expect(tail({ ...hold, ...slow })).toBe(1240);
		expect(tail(hold)).toBeLessThan(tail());
		expect(tail(slow)).toBe(tail());
	});
});
