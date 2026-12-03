import { describe, expect, it } from 'vitest';
import { Instrument } from '@/lib/models/song';
import { cloneInstrument, isInstrumentUsed } from '@/lib/services/instrument/instrument-copy';

describe('cloneInstrument', () => {
	it('takes the new identity and keeps the chip', () => {
		const source = Object.assign(new Instrument('01', 'Kick', 'nes'), { color: '#112233' });
		const copy = cloneInstrument(source, { id: '05', name: 'Kick (Copy)' });

		expect(copy.id).toBe('05');
		expect(copy.name).toBe('Kick (Copy)');
		expect(copy.chipType).toBe('nes');
		expect(copy.color).toBe('#112233');
	});
});

describe('isInstrumentUsed', () => {
	it('reports an empty instrument as unused', () => {
		expect(isInstrumentUsed(new Instrument('01', '', 'saa'))).toBe(false);
	});

	it('counts AY samples, NES DPCM and macro steps as use', () => {
		const sample = Object.assign(new Instrument('01', '', 'ay'), { sampleData: [1] });
		const dpcm = Object.assign(new Instrument('02', '', 'nes'), {
			dpcmSamples: [{ name: 's', data: [1] }]
		});
		const macros = Object.assign(new Instrument('03', '', 'saa'), {
			macros: { left: { values: [1], loop: 0 } }
		});

		expect(isInstrumentUsed(sample)).toBe(true);
		expect(isInstrumentUsed(dpcm)).toBe(true);
		expect(isInstrumentUsed(macros)).toBe(true);
	});

	it('ignores payload fields that belong to another chip', () => {
		const foreign = Object.assign(new Instrument('01', '', 'saa'), { sampleData: [1] });

		expect(isInstrumentUsed(foreign)).toBe(false);
	});
});
