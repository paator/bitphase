import { describe, expect, it } from 'vitest';
import { OPN_MACRO_FIELDS as WORKLET_FIELDS } from '../../../../public/opn/opn-worklet-macros.js';
import { OPN_ALGORITHMS, OPN_ALGORITHM_NUMBERS, opnCarriers } from '@/lib/chips/opn/algorithm';
import { OPNConverter } from '@/lib/chips/opn/adapter';
import { OPN_EFFECT_HINTS } from '@/lib/chips/opn/effects';
import { OPN_INSTRUMENT_SPEC, readOpnInstrument } from '@/lib/chips/opn/instrument-spec';
import { OPN_MACRO_FIELDS } from '@/lib/chips/opn/macros';
import { normalizeOpnInstrument } from '@/lib/chips/opn/patch';
import { opnBlockOptions } from '@/lib/chips/opn/pitch-block';
import { opnReleaseTailMs } from '@/lib/chips/opn/release-tail';
import { OPN_CHIP_SCHEMA } from '@/lib/chips/opn/schema';
import { editOpnOperator } from '@/lib/chips/opn/voice-edit';
import { OPN_RATE_MAX, opnWaveform } from '@/lib/chips/opn/voice-shape';
import { envelopeShape, rateFromSpan } from '@/lib/chips/ymfm/envelope-shape';
import { cloneInstrument } from '@/lib/services/instrument/instrument-copy';
import { Pattern } from '@/lib/models/song';
import { makeOpnInstrument } from '../../../helpers/opn-project';

const CHIP_EFFECT = 'E'.charCodeAt(0);

describe('OPN voices', () => {
	it('repairs stored data', () => {
		const repaired = normalizeOpnInstrument({
			algorithm: 12,
			operators: [{ detune: -9, level: 200, enabled: 'no', ssgEg: 9 }]
		});
		expect(repaired.algorithm).toBe(7);
		expect(repaired.operators).toHaveLength(4);
		expect(repaired.operators[0]).toMatchObject({
			detune: -3,
			level: 127,
			enabled: true,
			ssgEg: 8
		});
	});

	it('leaves the block automatic unless an instrument locks it', () => {
		expect(normalizeOpnInstrument({}).block).toBeNull();
		expect(normalizeOpnInstrument({ block: 0 }).block).toBe(0);
		expect(normalizeOpnInstrument({ block: 12 }).block).toBe(7);
	});

	it('names the highest note of each block', () => {
		const labels = opnBlockOptions({ chipFrequency: 3_500_000 }).map(({ label }) => label);
		expect(labels).toHaveLength(9);
		expect(labels[1]).toBe('0, notes up to F#1');
		expect(labels[5]).toBe('4, notes up to F#5');
	});

	it('copies the voice with the instrument', () => {
		const source = makeOpnInstrument({ algorithm: 5 });
		const copy = cloneInstrument(source);
		expect(readOpnInstrument(copy)).toEqual(readOpnInstrument(source));
		const edited = editOpnOperator(readOpnInstrument(copy), 2, { level: 99 });
		const written = OPN_INSTRUMENT_SPEC.write(copy, edited);
		expect(readOpnInstrument(written).operators[2]!.level).toBe(99);
		expect(readOpnInstrument(source).operators[2]!.level).not.toBe(99);
	});

	it('ends every connection of an algorithm at a carrier', () => {
		for (const algorithm of OPN_ALGORITHM_NUMBERS) {
			const modulators = new Set(
				OPN_ALGORITHMS[algorithm]!.connections.map(([from]) => from)
			);
			const ends = [0, 1, 2, 3].filter((operator) => !modulators.has(operator));
			expect(opnCarriers(algorithm)).toEqual(ends);
		}
	});

	it('draws a sine when only one plain carrier plays', () => {
		const voice = normalizeOpnInstrument({ algorithm: 7, feedback: 0 });
		const operators = voice.operators.map((operator, index) => ({
			...operator,
			enabled: index === 3,
			mult: 1,
			level: 0,
			sl: 0
		}));
		opnWaveform({ ...voice, operators }, 400).forEach((value, index) =>
			expect(value).toBeCloseTo(Math.sin((index / 400) * 4 * Math.PI) / 4, 5)
		);
	});

	it('draws a carrier at full size even when its sustain level is silent', () => {
		const voice = normalizeOpnInstrument({ algorithm: 7, feedback: 0 });
		const drawnWith = (sl: number) =>
			opnWaveform(
				{
					...voice,
					operators: voice.operators.map((operator) => ({ ...operator, level: 0, sl }))
				},
				400
			);
		expect(drawnWith(15)).toEqual(drawnWith(0));
		expect(Math.max(...drawnWith(15))).toBeGreaterThan(0.5);
	});

	it('reads back five-bit rates from the envelope graph', () => {
		for (let rate = 0; rate <= 31; rate++) {
			const envelope = { ar: rate, dr: rate, sl: 0, rr: rate >> 1 };
			const { attack, decay } = envelopeShape(envelope, OPN_RATE_MAX, null, 220, 64);
			expect(rateFromSpan(attack.x, 31, 220)).toBe(rate);
			expect(rateFromSpan(decay.x - attack.x, 31, 220)).toBe(rate);
		}
	});

	it('rings as long as the slowest carrier that is on', () => {
		const tail = (releases: number[], macros = {}) =>
			opnReleaseTailMs(
				Object.assign(
					makeOpnInstrument({
						algorithm: 4,
						operators: normalizeOpnInstrument({
							operators: releases.map((rr) => ({ rr }))
						}).operators
					}),
					{ macros }
				)
			);
		expect(tail([1, 9, 1, 9])).toBe(175);
		expect(tail([1, 9, 1, 7])).toBe(700);
		expect(tail([1, 9, 1, 9], { operator4Release: { values: [-1, 7], loop: 0 } })).toBe(700);
	});
});

describe('OPN lane', () => {
	it('has the same macros in the editor and in playback', () => {
		const shape = (
			fields: readonly { id: string; min?: number; max?: number; defaultValue: unknown }[]
		) =>
			Object.fromEntries(
				fields.map(({ id, min, max, defaultValue }) => [id, [min, max, defaultValue]])
			);
		expect(shape(OPN_MACRO_FIELDS)).toEqual(shape(WORKLET_FIELDS));
	});

	it('keeps the two-digit volume through the pattern text', () => {
		const pattern = new Pattern(0, 1, OPN_CHIP_SCHEMA);
		pattern.channels[2]!.rows[0]!.volume = 0x7f;
		const converter = new OPNConverter();
		const copy = converter.fromGeneric(converter.toGeneric(pattern));
		expect(copy.channels[2]!.rows[0]!.volume).toBe(0x7f);
		expect(copy.channels).toHaveLength(3);
	});

	it('names its commands and keeps one of each operator', () => {
		const { describeEffect, listEffectStatusHints } = OPN_EFFECT_HINTS.editorHints;
		expect(describeEffect!({ effect: CHIP_EFFECT, delay: 3 })).toBe(
			'E3XY: Operator 1 Level (XY: 00 loud - 7F silent, 80 instrument)'
		);
		expect(listEffectStatusHints!()).toHaveLength(30);
		const { stickyChannelEffectGroup } = OPN_EFFECT_HINTS.stickyEffects;
		const group = (delay: number, parameter: number) =>
			stickyChannelEffectGroup!({ effect: CHIP_EFFECT, delay, parameter });
		expect(group(9, 0x21)).toBe(group(9, 0x3f));
		expect(group(9, 0x21)).not.toBe(group(9, 0x41));
		expect(group(7, 0x21)).not.toBe(group(7, 0x31));
	});
});
