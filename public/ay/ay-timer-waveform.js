export const DEFAULT_AY_TIMER_WAVEFORM = [15, 0];
export const DEFAULT_AY_FM_WAVEFORM = [0, 7];
export const AY_FM_OFFSET_SEMITONE = 0;
export const AY_FM_OFFSET_PERIOD = 1;

/**
 * @param {number} loop
 * @param {number} length
 */
function clampWaveformLoop(loop, length) {
	if (length <= 0) return 0;
	return Math.max(0, Math.min(loop | 0, length - 1));
}

/**
 * @param {string} encoded
 * @param {readonly number[]} [fallback]
 * @returns {{ steps: number[], loop: number }}
 */
export function decodeTimerWaveformPayload(encoded, fallback = DEFAULT_AY_TIMER_WAVEFORM) {
	const base = /** @type {number[]} */ ([...fallback]);
	if (!encoded) return { steps: base, loop: 0 };
	try {
		const parsed = JSON.parse(encoded);
		if (Array.isArray(parsed) && parsed.length > 0) {
			return { steps: /** @type {number[]} */ (parsed), loop: 0 };
		}
		if (
			parsed &&
			typeof parsed === 'object' &&
			Array.isArray(parsed.steps) &&
			parsed.steps.length > 0
		) {
			return {
				steps: /** @type {number[]} */ (parsed.steps),
				loop: clampWaveformLoop(Number(parsed.loop ?? 0), parsed.steps.length)
			};
		}
	} catch {
		return { steps: [...base], loop: 0 };
	}
	return { steps: base, loop: 0 };
}

/**
 * @param {readonly number[]} steps
 * @param {number} [loop]
 */
export function encodeTimerWaveform(steps, loop = 0) {
	const values = steps.length > 0 ? steps : DEFAULT_AY_TIMER_WAVEFORM;
	const clampedLoop = clampWaveformLoop(loop, values.length);
	if (clampedLoop === 0) return JSON.stringify(values);
	return JSON.stringify({ steps: values, loop: clampedLoop });
}

/**
 * @param {string} encoded
 */
export function decodeTimerWaveform(encoded) {
	return decodeTimerWaveformPayload(encoded).steps;
}
