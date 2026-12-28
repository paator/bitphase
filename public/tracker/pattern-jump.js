const PATTERN_JUMP_EFFECT_TYPE = 'J'.charCodeAt(0);

/**
 * @param {any} pattern
 * @param {number} rowIndex
 * @returns {number | null}
 */
export function findPatternJumpRow(pattern, rowIndex) {
	const channelEffects = (pattern?.channels ?? []).flatMap(
		(/** @type {any} */ channel) => channel?.rows?.[rowIndex]?.effects ?? []
	);
	const envelopeEffect = pattern?.patternRows?.[rowIndex]?.envelopeEffect;
	const jump = [envelopeEffect, ...channelEffects].findLast(
		(effect) => effect?.effect === PATTERN_JUMP_EFFECT_TYPE
	);
	return jump ? (jump.parameter ?? 0) : null;
}
