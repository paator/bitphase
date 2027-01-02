/**
 * @param {unknown} value
 * @param {number} max
 * @param {number} fallback
 */
export function clampVoiceInteger(value, max, fallback) {
	const parsed = typeof value === 'number' ? Math.round(value) : NaN;
	return Number.isFinite(parsed) ? Math.max(0, Math.min(max, parsed)) : fallback;
}
