export const SAA_TONE_CODE_MAX: number;
export const SAA_LEGACY_ENVELOPE_BYTES: readonly number[];
export const SAA_ENVELOPE_SHAPE_VALUES: readonly number[];

export function combineSaaLevel(
	patternLevel: number,
	instrumentLevel: number,
	slide: number
): number;

export function saaPeriodFromCode(code: number): number;

export function saaPitchCode(period: number, offset: number): number;

export function saaNoiseClockByte(noise0: number, noise1: number): number;

export function saaEnvelopeControlByte(options: {
	shape: number;
	enabled: boolean;
	follow: boolean;
	coarse: boolean;
	mirror: boolean;
}): number;

export function saaEnvelopeByteFromCode(code: number): number | null;

export function saaMigrateLegacyEnvelope(value: number): number;

export function saaToneFrequency(clockHz: number, octave: number, freqByte: number): number;
