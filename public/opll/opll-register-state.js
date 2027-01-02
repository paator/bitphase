import { YmfmRegisterState } from '../ymfm/ymfm-register-state.js';
import { OPLL_FM_CHANNEL_COUNT, OPLL_LEVEL_MAX } from './opll-constants.js';

/**
 * @typedef {{
 *   key: boolean,
 *   keyId: number,
 *   fnum: number,
 *   block: number,
 *   attenuation: number,
 *   patch: number,
 *   sustain: boolean,
 *   drum: number,
 *   voice: number[]
 * }} OpllChannelState
 */

/** @returns {OpllChannelState} */
export function createOpllChannel() {
	return {
		key: false,
		keyId: 0,
		fnum: 0,
		block: 0,
		attenuation: OPLL_LEVEL_MAX,
		patch: 1,
		sustain: false,
		drum: -1,
		voice: [0, 0, 0, 0, 0, 0, 0, 0]
	};
}

/**
 * @param {OpllChannelState} source
 * @param {OpllChannelState} target
 */
function copyOpllChannel(source, target) {
	target.key = source.key;
	target.keyId = source.keyId;
	target.fnum = source.fnum;
	target.block = source.block;
	target.attenuation = source.attenuation;
	target.patch = source.patch;
	target.sustain = source.sustain;
	target.drum = source.drum;
	for (let i = 0; i < target.voice.length; i++) target.voice[i] = source.voice[i];
}

/** @extends {YmfmRegisterState<OpllChannelState>} */
class OpllRegisterState extends YmfmRegisterState {
	constructor(channelCount = OPLL_FM_CHANNEL_COUNT) {
		super({ create: createOpllChannel, copy: copyOpllChannel }, channelCount);
		this.drumsOff = false;
	}

	reset() {
		super.reset();
		this.drumsOff = false;
	}

	clone() {
		const copy = new OpllRegisterState(this.channelCount);
		copy.drumsOff = this.drumsOff;
		this.copyChannelsTo(copy);
		return copy;
	}
}

export default OpllRegisterState;
