import { describe, expect, it } from 'vitest';
import { readOpllInstrument } from '@/lib/chips/opll/instrument-spec';
import {
	OPLL_DRUMS_PATCH,
	OPLL_ROM_PATCHES,
	normalizeOpllInstrument,
	opllBytesFromVoice,
	opllRomVoice,
	opllVoiceFromBytes
} from '@/lib/chips/opll/patch';
import { opllReleaseTailMs } from '@/lib/chips/opll/release-tail';
import {
	editOpllOperator,
	editOpllVoice,
	selectOpllPatch,
	shownOpllVoice
} from '@/lib/chips/opll/voice-edit';
import { OPLL_RATE_MAX, opllWaveform } from '@/lib/chips/opll/voice-shape';
import { envelopeShape, rateFromSpan, sustainFromY } from '@/lib/chips/ymfm/envelope-shape';
import { cloneInstrument } from '@/lib/services/instrument/instrument-copy';
import { Instrument } from '@/lib/models/song';

const PIANO = 3;
const ORGAN = 8;
const FEEDBACK_BYTE = 3;
const UNUSED_FEEDBACK_BIT = 0x20;

describe('OPLL voices', () => {
	it('survives the trip through the chip registers', () => {
		for (const { bytes } of OPLL_ROM_PATCHES) {
			const expected = bytes.map((byte, index) =>
				index === FEEDBACK_BYTE ? byte & ~UNUSED_FEEDBACK_BIT : byte
			);
			expect(opllBytesFromVoice(opllVoiceFromBytes(bytes))).toEqual(expected);
		}
	});

	it('repairs stored data and falls back to the piano', () => {
		expect(normalizeOpllInstrument(undefined).patch).toBe(PIANO);
		const repaired = normalizeOpllInstrument({
			patch: 0,
			voice: { feedback: 99, carrier: { ar: -4, am: 'yes' } }
		});
		expect(repaired.voice.feedback).toBe(7);
		expect(repaired.voice.carrier.ar).toBe(0);
		expect(repaired.voice.carrier.am).toBe(false);
	});

	it('keeps the custom voice of an instrument that plays drums', () => {
		const custom = editOpllVoice(normalizeOpllInstrument({ patch: ORGAN }), { feedback: 3 });
		const drums = normalizeOpllInstrument(selectOpllPatch(custom, OPLL_DRUMS_PATCH));
		expect(drums.patch).toBe(OPLL_DRUMS_PATCH);
		expect(selectOpllPatch(drums, 0)).toEqual(custom);
		const instrument = Object.assign(new Instrument('01', 'Drums', 'opll'), { opll: drums });
		expect(opllReleaseTailMs(instrument)).toBeGreaterThan(0);
	});

	it('turns a built-in patch into a custom voice on the first edit', () => {
		const organ = normalizeOpllInstrument({ patch: ORGAN });
		const edited = editOpllOperator(organ, 'carrier', { rr: 2 });
		expect(edited.patch).toBe(0);
		expect(edited.voice).toEqual({
			...opllRomVoice(ORGAN),
			carrier: { ...opllRomVoice(ORGAN).carrier, rr: 2 }
		});
	});

	it('keeps an edited voice while built-in patches are tried out', () => {
		const custom = editOpllVoice(normalizeOpllInstrument({ patch: ORGAN }), { feedback: 3 });
		const browsing = selectOpllPatch(custom, PIANO);
		expect(shownOpllVoice(browsing)).toEqual(opllRomVoice(PIANO));
		expect(selectOpllPatch(browsing, 0)).toEqual(custom);
	});

	it('starts Custom from the selected patch when nothing was edited', () => {
		const organ = selectOpllPatch(normalizeOpllInstrument({ patch: PIANO }), ORGAN);
		expect(selectOpllPatch(organ, 0).voice).toEqual(opllRomVoice(ORGAN));
	});

	it('copies the voice with the instrument', () => {
		const source = Object.assign(new Instrument('01', 'Lead', 'opll'), {
			opll: normalizeOpllInstrument({ patch: 0, sustain: true })
		});
		const copy = cloneInstrument(source);
		expect(readOpllInstrument(copy)).toEqual(source.opll);
		expect((copy as typeof source).opll).not.toBe(source.opll);
	});

	it('lets a preview ring for longer with a slower release', () => {
		const tail = (opll: object, macros = {}) =>
			opllReleaseTailMs(Object.assign(new Instrument('01', '', 'opll'), { opll, macros }));
		const organ = normalizeOpllInstrument({ patch: ORGAN });
		const slow = editOpllOperator(organ, 'carrier', { rr: 5, sustained: true });
		expect(tail(slow)).toBeGreaterThan(tail(organ));
		expect(tail({ ...organ, sustain: true })).toBeGreaterThan(tail(organ));
		const macros = { sustain: { values: [false, true], loop: 0 } };
		expect(tail(organ, macros)).toBeGreaterThan(tail(organ));
	});
});

describe('OPLL voice graphs', () => {
	it('reads back the values that an envelope was drawn from', () => {
		for (let value = 0; value <= 15; value++) {
			const operator = { ar: value, dr: value, sl: value, rr: value };
			const { attack, decay, keyOff, release } = envelopeShape(
				operator,
				OPLL_RATE_MAX,
				null,
				220,
				64
			);
			expect(rateFromSpan(attack.x, 15, 220)).toBe(value);
			expect(rateFromSpan(decay.x - attack.x, 15, 220)).toBe(value);
			expect(rateFromSpan(release.x - keyOff.x, 15, 220)).toBe(value);
			expect(sustainFromY(decay.y, 64)).toBe(value);
			expect(release.x).toBeLessThanOrEqual(220);
		}
	});

	it('stays at the top when a decay of 0 never reaches the sustain level', () => {
		const shapeOf = (dr: number, sl: number) =>
			envelopeShape({ ar: 15, dr, sl, rr: 15 }, OPLL_RATE_MAX, 0.5, 220, 64);
		const held = shapeOf(0, 15);
		expect(held.decay.y).toBe(0);
		expect(held.keyOff.y).toBe(0);
		expect(shapeOf(1, 15).decay.y).toBe(64);
		expect(shapeOf(0, 0).keyOff.y).toBeGreaterThan(0);
	});

	it('draws nearly a sine when the modulator is at its weakest', () => {
		const voice = opllRomVoice(ORGAN);
		const wave = opllWaveform(
			{
				...voice,
				level: 63,
				feedback: 0,
				carrier: { ...voice.carrier, mult: 1, halfSine: false }
			},
			400
		);
		wave.forEach((value, index) =>
			expect(Math.abs(value - Math.sin((index / 400) * 4 * Math.PI))).toBeLessThan(0.12)
		);
	});
});
