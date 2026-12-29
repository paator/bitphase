import { describe, expect, it } from 'vitest';
import {
	ayEnvelopeColumnTooltip,
	ayEnvelopeMacroTooltip,
	ayEnvelopeSyncbuzzerTooltip,
	ayPatternColumnTooltip
} from '@/lib/chips/ay/envelope';

const DECAY = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
const ATTACK = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

describe('AY envelope tooltips', () => {
	it('draws one-shot shapes into silence and repeating shapes twice', () => {
		const decay = ayEnvelopeMacroTooltip(1);
		const repeating = ayEnvelopeMacroTooltip(8);
		const heldHigh = ayEnvelopeMacroTooltip(0xb);
		const triangle = ayEnvelopeMacroTooltip(0xa);
		const follow = ayEnvelopeMacroTooltip(0);
		expect(decay.detail).toBe('Decay once');
		expect(decay.series?.[0]?.levels.slice(0, 16)).toEqual(DECAY);
		expect(decay.series?.[0]?.levels.slice(16).every((level) => level === 0)).toBe(true);
		expect(ayEnvelopeMacroTooltip(3).detail).toBe('Decay once');
		expect(ayEnvelopeMacroTooltip(4).series?.[0]?.levels.slice(0, 16)).toEqual(ATTACK);
		expect(repeating.detail).toBe('Decay, repeating');
		expect(repeating.series?.[0]?.levels).toEqual([...DECAY, ...DECAY]);
		expect(heldHigh.detail).toBe('Decay, hold high');
		expect(heldHigh.series?.[0]?.levels.slice(16).every((level) => level === 15)).toBe(true);
		expect(triangle.detail).toBe('Fall then rise, repeating');
		expect(triangle.series?.[0]?.levels.slice(0, 16)).toEqual(DECAY);
		expect(triangle.series?.[0]?.levels.slice(16, 32)).toEqual(ATTACK);
		expect(ayEnvelopeMacroTooltip(0xe).detail).toBe('Rise then fall, repeating');
		expect(ayEnvelopeMacroTooltip(0xc).detail).toBe('Attack, repeating');
		expect(ayEnvelopeMacroTooltip(0xd).detail).toBe('Attack, hold high');
		expect(ayEnvelopeMacroTooltip(9).detail).toBe('Decay, hold');
		expect(follow.detail).toBe('Follows the shape column');
		expect(follow.heading).toBe('0');
		expect(follow.series).toBeUndefined();
		expect(follow.legend?.some((item) => item.active)).toBe(false);
		expect(ayEnvelopeMacroTooltip(15).detail).toBe('Off');
		expect(ayEnvelopeMacroTooltip(15).heading).toBe('F');
		expect(ayEnvelopeMacroTooltip(15).series).toBeUndefined();
		expect(decay.legend).toHaveLength(16);
		expect(decay.legend?.find((item) => item.active)?.label).toBe('1');
		expect(ayEnvelopeColumnTooltip(0).detail).toBe('Keeps the current shape');
		expect(ayEnvelopeColumnTooltip(0).heading).toBe('.');
		expect(ayEnvelopeColumnTooltip(12).detail).toBe(ayEnvelopeMacroTooltip(12).detail);
		expect(ayEnvelopeColumnTooltip(15).detail).toBe('Off');
	});

	it('describes a syncbuzzer step as mixer shape, then the pattern digit', () => {
		const blank = ayEnvelopeSyncbuzzerTooltip(0);
		expect(blank.heading).toBe('0');
		expect(blank.detail).toBe('Uses the mixer shape, then the pattern digit');
		expect(blank.series).toBeUndefined();
		expect(ayEnvelopeSyncbuzzerTooltip(8).detail).toBe(ayEnvelopeMacroTooltip(8).detail);
		expect(ayEnvelopeSyncbuzzerTooltip(15).detail).toBe('Off');
	});

	it('labels the pattern column with the shape', () => {
		const tip = ayPatternColumnTooltip('envelopeShape', 12);
		expect(tip?.label).toBe('Envelope · C');
		expect(tip?.rich.detail).toBe('Attack, repeating');
		expect(ayPatternColumnTooltip('volume', 12)).toBeNull();
	});
});

describe('AY fractional envelope readout', () => {
	it('explains the register mix and the undithered value', () => {
		const tip = ayPatternColumnTooltip('envelopeValue', 10.25, { getSetting: () => true });
		expect(tip?.detail).toBe('Period 10.25 · 10 for 75% of ticks · 11 for 25%');
		expect(ayPatternColumnTooltip('envelopeValue', 10.25)?.detail).toContain('Rounded to 10');
		expect(ayPatternColumnTooltip('envelopeValue', 10)).toBeNull();
	});
});
