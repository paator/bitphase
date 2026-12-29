import { describe, expect, it } from 'vitest';
import AYAudioDriver from '../../public/ay/ay-audio-driver.js';
import AyumiState from '../../public/ay/ayumi-state.js';
import { noteToEnvelopePeriod, envelopePeriodToNote } from '@/lib/utils/envelope-note-conversion';
import { AyAutoEnvelope } from '@/lib/chips/ay/auto-envelope';

describe('AY envelope pitch dithering', () => {
	const driver = new AYAudioDriver();
	function ticks(state: AyumiState, length: number) {
		const registers = { envelopePeriod: 0, forceEnvelopeShapeWrite: false };
		return Array.from({ length }, () => {
			driver.updateEnvelopeWithSlide(state, registers);
			expect(registers.forceEnvelopeShapeWrite).toBe(false);
			return registers.envelopePeriod;
		});
	}

	it('preserves note precision for nearby pitches and editor auto-envelope', () => {
		const table = [167, 164, 161];
		expect(noteToEnvelopePeriod(1, table)).toBe(10);
		expect(noteToEnvelopePeriod(1, table, true)).toBe(10.25);
		expect(envelopePeriodToNote(10.25, table)).toBe(1);
		expect(
			new AyAutoEnvelope().calculateEnvelopeValue(
				1,
				8,
				table,
				{ numerator: 1, denominator: 1 },
				true
			)
		).toBe(10.25);
	});

	it('keeps fractional errors independent across chips and clears them on reset', () => {
		const a = new AyumiState();
		const b = new AyumiState();
		for (const state of [a, b]) {
			state.envelopePitchDithering = true;
			state.envelopeBaseValue = 10.25;
		}
		expect(ticks(a, 3)).toEqual([10, 10, 10]);
		expect(ticks(b, 4)).toEqual([10, 10, 10, 11]);
		a.envelopeSlideCurrent = 2;
		expect(ticks(a, 1)).toEqual([13]);
		ticks(b, 3);
		b.reset();
		b.envelopeBaseValue = 10.25;
		expect(ticks(b, 4)).toEqual([10, 10, 10, 11]);
	});

	it('uses nearest integer when off and preserves exact register writes', () => {
		const state = new AyumiState();
		state.envelopeBaseValue = 5.75;
		expect(ticks(state, 4)).toEqual([6, 6, 6, 6]);
		state.envelopePitchDithering = true;
		expect(ticks(state, 4)).toEqual([5, 6, 6, 6]);
		state.envelopeBaseValue = 65535;
		state.envelopeAddValue = 2;
		expect(ticks(state, 2)).toEqual([1, 1]);
	});

	it('keeps the unrounded live EA ratio until the register write', () => {
		const state = new AyumiState();
		state.setTuningTable([164]);
		state.channelBaseNotes[0] = 0;
		state.channelEnvelopeEnabled[0] = true;
		state.channelSoundEnabled[0] = true;
		state.autoEnvelopeNumerator = state.autoEnvelopeDenominator = 1;
		state.autoEnvelopeActive = true;
		state.envelopePitchDithering = true;
		driver.processAutoEnvelope(state, { envelopeShape: 8 });
		expect(ticks(state, 4)).toEqual([10, 10, 10, 11]);
	});
});
