import { YmfmRegisterState } from '../ymfm/ymfm-register-state.js';
import {
	OPN_ALL_OPERATORS,
	OPN_FM_CHANNEL_COUNT,
	OPN_LEVEL_MAX,
	OPN_OPERATOR_COUNT,
	OPN_VOICE_BYTES
} from './opn-constants.js';

/**
 * @typedef {{
 *   key: boolean,
 *   keyId: number,
 *   fnum: number,
 *   block: number,
 *   timerPitch: { fnum: number, block: number },
 *   attenuation: number,
 *   operators: number,
 *   voice: number[],
 *   operatorSources: (OpnChannelState | null)[],
 *   csmSource: OpnChannelState | null
 * }} OpnChannelState
 */

/** @returns {OpnChannelState} */
export function createOpnChannel() {
	return {
		key: false,
		keyId: 0,
		fnum: 0,
		block: 0,
		timerPitch: { fnum: 0, block: 0 },
		attenuation: OPN_LEVEL_MAX,
		operators: OPN_ALL_OPERATORS,
		voice: new Array(OPN_VOICE_BYTES).fill(0),
		operatorSources: new Array(OPN_OPERATOR_COUNT).fill(null),
		csmSource: null
	};
}

/**
 * @param {OpnChannelState} source
 * @param {OpnChannelState} target
 */
function copyOpnChannel(source, target) {
	target.key = source.key;
	target.keyId = source.keyId;
	target.fnum = source.fnum;
	target.block = source.block;
	Object.assign(target.timerPitch, source.timerPitch);
	target.attenuation = source.attenuation;
	target.operators = source.operators;
	for (let i = 0; i < target.voice.length; i++) target.voice[i] = source.voice[i];
	for (let operator = 0; operator < OPN_OPERATOR_COUNT; operator++) {
		target.operatorSources[operator] = cloneOpnSource(source.operatorSources[operator]);
	}
	target.csmSource = cloneOpnSource(source.csmSource);
}

/**
 * @param {OpnChannelState | null} source
 * @returns {OpnChannelState | null}
 */
function cloneOpnSource(source) {
	if (!source) return null;
	const clone = createOpnChannel();
	copyOpnChannel(source, clone);
	return clone;
}

/** @extends {YmfmRegisterState<OpnChannelState>} */
class OpnRegisterState extends YmfmRegisterState {
	constructor(channelCount = OPN_FM_CHANNEL_COUNT) {
		super({ create: createOpnChannel, copy: copyOpnChannel }, channelCount);
	}

	clone() {
		const copy = new OpnRegisterState(this.channelCount);
		this.copyChannelsTo(copy);
		return copy;
	}
}

export default OpnRegisterState;
