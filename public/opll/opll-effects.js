import { targetCommand, valueCommand, voiceTarget, YmfmEffects } from '../ymfm/ymfm-effects.js';
import { OPLL_VOICE_FIELDS } from './opll-voice-fields.js';

/**
 * @param {string} name
 * @param {number} max
 */
function operatorTargets(name, max) {
	const ids = [`modulator${name}`, `carrier${name}`];
	const [modulator, carrier] = ids.map((id) => voiceTarget([id], max));
	return { modulator, carrier, both: voiceTarget(ids, max) };
}

/**
 * @param {string} name
 * @param {number} max
 */
function operatorCommand(name, max) {
	const { modulator, carrier, both } = operatorTargets(name, max);
	return targetCommand(`operator${name}`, { 0: both, 1: modulator, 2: carrier }, both);
}

function feedbackAndHalfSineCommand() {
	const feedback = voiceTarget(['feedback'], 7);
	const { modulator, carrier, both } = operatorTargets('HalfSine', 1);
	const targets = { 0: feedback, 1: modulator, 2: carrier, 4: both };
	return targetCommand('feedbackAndHalfSine', targets, both);
}

/** @type {Record<number, import('../ymfm/ymfm-effects.js').YmfmEffectCommand>} */
const COMMANDS = {
	1: valueCommand('channelPatch', 'channelPatchOverride', 1, 15),
	2: valueCommand('channelSustain', 'channelSustainOverride', 0, 1),
	3: valueCommand('channelLevel', 'channelLevelOverride', 0, 63),
	4: { ...valueCommand('drumSwitch', 'drumSwitch', 0, 1), isShared: true },
	5: feedbackAndHalfSineCommand(),
	6: operatorCommand('Multiplier', 15),
	7: operatorCommand('Attack', 15),
	8: operatorCommand('Decay', 15),
	9: operatorCommand('Sustain', 15),
	10: operatorCommand('Release', 15),
	11: operatorCommand('Hold', 1),
	12: operatorCommand('KeyRate', 1),
	13: operatorCommand('KeyScale', 3),
	14: operatorCommand('Tremolo', 1),
	15: operatorCommand('Vibrato', 1)
};

export const OPLL_EFFECTS = new YmfmEffects(COMMANDS, OPLL_VOICE_FIELDS);

export function opllDrumsSwitchedOff(state) {
	return state.drumSwitch[0] === 0;
}
