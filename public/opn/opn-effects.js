import {
	targetCommand,
	voiceTarget,
	voiceValueCommand,
	YmfmEffects
} from '../ymfm/ymfm-effects.js';
import { OPN_LEVEL_MAX, OPN_OPERATOR_COUNT } from './opn-constants.js';
import { OPN_VOICE_FIELDS, opnOperatorFieldId, opnOperatorFieldMax } from './opn-voice-fields.js';

const RATE_BITS = 5;

/**
 * @param {string} field
 * @param {number} [valueBits]
 */
function operatorCommand(field, valueBits) {
	const max = opnOperatorFieldMax(field);
	const ids = Array.from({ length: OPN_OPERATOR_COUNT }, (_, operator) =>
		opnOperatorFieldId(operator, field)
	);
	const all = voiceTarget(ids, max);
	const single = ids.map((id) => voiceTarget([id], max));
	return targetCommand(`operator${field}`, { ...[all, ...single] }, all, valueBits);
}

/** @param {number} operator */
const levelCommand = (operator) =>
	voiceValueCommand(opnOperatorFieldId(operator, 'Level'), OPN_LEVEL_MAX);

export const OPN_EFFECTS = new YmfmEffects(
	{
		1: voiceValueCommand('algorithm', 7),
		2: voiceValueCommand('feedback', 7),
		3: levelCommand(0),
		4: levelCommand(1),
		5: levelCommand(2),
		6: levelCommand(3),
		7: operatorCommand('Multiplier'),
		8: operatorCommand('Detune'),
		9: operatorCommand('Attack', RATE_BITS),
		10: operatorCommand('Decay', RATE_BITS),
		11: operatorCommand('SustainRate', RATE_BITS),
		12: operatorCommand('Sustain'),
		13: operatorCommand('Release'),
		14: operatorCommand('KeyScale'),
		15: operatorCommand('SsgEg')
	},
	OPN_VOICE_FIELDS
);
