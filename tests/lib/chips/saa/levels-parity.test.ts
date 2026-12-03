import { describe, expect, it } from 'vitest';
import * as appLevels from '@/lib/chips/saa/levels';
import * as workletLevels from '../../../../public/saa/saa-levels.js';

describe('SAA level tables', () => {
	it('matches the audio-thread module', () => {
		expect(appLevels.combineSaaLevel).toBe(workletLevels.combineSaaLevel);
		expect(appLevels.saaPeriodFromCode).toBe(workletLevels.saaPeriodFromCode);
		expect(appLevels.saaMigrateLegacyEnvelope).toBe(workletLevels.saaMigrateLegacyEnvelope);
		expect(appLevels.SAA_TONE_CODE_MAX).toBe(workletLevels.SAA_TONE_CODE_MAX);
		expect(appLevels.SAA_LEGACY_ENVELOPE_BYTES).toEqual(workletLevels.SAA_LEGACY_ENVELOPE_BYTES);
		expect(appLevels.SAA_ENVELOPE_SHAPE_VALUES).toEqual(workletLevels.SAA_ENVELOPE_SHAPE_VALUES);
		for (const code of [0, 1, 12, 13, 0x10, 0x13, 0x84, 0xff]) {
			expect(appLevels.saaMigrateLegacyEnvelope(code)).toBe(
				workletLevels.saaMigrateLegacyEnvelope(code)
			);
			expect(appLevels.saaEnvelopeByteFromCode(code)).toBe(
				workletLevels.saaEnvelopeByteFromCode(code)
			);
			expect(appLevels.saaPeriodFromCode(code)).toBe(workletLevels.saaPeriodFromCode(code));
		}
		expect(appLevels.combineSaaLevel(15, 10, 1)).toBe(workletLevels.combineSaaLevel(15, 10, 1));
		expect(appLevels.combineSaaLevel(0, 10, 1)).toBe(workletLevels.combineSaaLevel(0, 10, 1));
		expect(appLevels.saaPitchCode(100, -4)).toBe(workletLevels.saaPitchCode(100, -4));
		expect(appLevels.saaNoiseClockByte(1, 2)).toBe(workletLevels.saaNoiseClockByte(1, 2));
		expect(appLevels.saaToneFrequency(8_000_000, 4, 100)).toBe(
			workletLevels.saaToneFrequency(8_000_000, 4, 100)
		);
		expect(
			appLevels.saaEnvelopeControlByte({
				shape: 3,
				enabled: true,
				follow: false,
				coarse: true,
				mirror: true
			})
		).toBe(
			workletLevels.saaEnvelopeControlByte({
				shape: 3,
				enabled: true,
				follow: false,
				coarse: true,
				mirror: true
			})
		);
	});
});