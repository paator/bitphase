import { describe, expect, it } from 'vitest';
import { describeSaaPatternRowField } from '@/lib/chips/saa/pattern-row-hints';
import { describeSaaEnvelope } from '@/lib/chips/saa/envelope';
import { describeSaaNoise } from '@/lib/chips/saa/noise';
import { SAA_CHIP } from '@/lib/chips/saa/core';
import { AY_CHIP } from '@/lib/chips/ay/core';

describe('describeSaaPatternRowField', () => {
	it('describes envelope and noise pattern row fields', () => {
		expect(describeSaaPatternRowField('env1', 0x80)).toBe(describeSaaEnvelope(0x80));
		expect(describeSaaPatternRowField('noise0', 2)).toBe(describeSaaNoise(2, 'A'));
		expect(describeSaaPatternRowField('noise1', 2)).toBe(describeSaaNoise(2, 'D'));
		expect(describeSaaPatternRowField('env0', undefined)).toBe('blank, keeps current');
	});

	it('leaves other fields to the generic status hints', () => {
		expect(describeSaaPatternRowField('envelopeValue', 4)).toBeNull();
	});

	it('is only provided by chips with these fields', () => {
		expect(SAA_CHIP.hints.describePatternRowField).toBe(describeSaaPatternRowField);
		expect(AY_CHIP.hints.describePatternRowField?.('env1', 0x80)).toBeNull();
		expect(SAA_CHIP.headerRoutes).toBeDefined();
		expect(AY_CHIP.headerRoutes).toBeUndefined();
	});
});
