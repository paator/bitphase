import { describe, expect, it } from 'vitest';
import * as appLevels from '@/lib/chips/saa/levels';
import * as workletLevels from '../../../../public/saa/saa-levels.js';

describe('SAA level tables', () => {
	it('matches the audio-thread module', () => {
		expect(appLevels.combineSaaLevel).toBe(workletLevels.combineSaaLevel);
		expect(appLevels.saaPeriodFromCode).toBe(workletLevels.saaPeriodFromCode);
		expect(appLevels.saaMigrateLegacyEnvelope).toBe(workletLevels.saaMigrateLegacyEnvelope);
		expect(appLevels.SAA_TONE_CODE_MAX).toBe(workletLevels.SAA_TONE_CODE_MAX);
		expect(appLevels.SAA_LEGACY_ENVELOPE_BYTES).toEqual(
			workletLevels.SAA_LEGACY_ENVELOPE_BYTES
		);
		expect(appLevels.SAA_ENVELOPE_SHAPE_VALUES).toEqual(
			workletLevels.SAA_ENVELOPE_SHAPE_VALUES
		);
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
		expect(appLevels.saaScopeSample).toBe(workletLevels.saaScopeSample);
		expect(appLevels.saaChannelMeterLevel).toBe(workletLevels.saaChannelMeterLevel);
	});

	it('keeps a mirrored envelope visible on one side', () => {
		const mirrored = [0, 0.25, 0.5, 0.75, 1].map((left) =>
			appLevels.saaScopeSample(left, 1 - left)
		);
		expect(new Set(mirrored).size).toBeGreaterThan(1);
		expect(appLevels.saaScopeSample(0.4, 0.4)).toBe(0.4);
	});

	it('meters an envelope voice with tone disabled', () => {
		const voice = { tone: false, noise: false, left: 15, right: 0 };
		const mirrored = appLevels.saaEnvelopeByteFromCode(0x71) ?? 0;
		const plain = appLevels.saaEnvelopeByteFromCode(0x72) ?? 0;
		expect(mirrored & 0x80).not.toBe(0);
		expect(plain & 0x80).not.toBe(0);
		expect(appLevels.saaChannelMeterLevel(voice, 2, mirrored, 0)).toBe(1);
		expect(appLevels.saaChannelMeterLevel(voice, 5, 0, plain)).toBe(1);
		expect(appLevels.saaChannelMeterLevel(voice, 2, 0, mirrored)).toBe(0);
		expect(appLevels.saaChannelMeterLevel(voice, 0, mirrored, mirrored)).toBe(0);
		expect(appLevels.saaChannelMeterLevel({ ...voice, tone: true }, 0, 0, 0)).toBe(1);
	});
});
