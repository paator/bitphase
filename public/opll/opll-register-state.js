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
export function copyOpllChannel(source, target) {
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

const SILENT_CHANNEL = createOpllChannel();

class OpllRegisterState {
	constructor(channelCount = OPLL_FM_CHANNEL_COUNT) {
		this.channelCount = channelCount;
		this.drumsOff = false;
		this.channels = Array.from({ length: channelCount }, () => createOpllChannel());
	}

	reset() {
		this.drumsOff = false;
		for (const channel of this.channels) copyOpllChannel(SILENT_CHANNEL, channel);
	}

	/** @param {number} newChannelCount */
	resize(newChannelCount) {
		while (this.channels.length < newChannelCount) this.channels.push(createOpllChannel());
		this.channels.length = newChannelCount;
		this.channelCount = newChannelCount;
	}

	clone() {
		const copy = new OpllRegisterState(this.channelCount);
		copy.drumsOff = this.drumsOff;
		for (let i = 0; i < this.channelCount; i++) {
			copyOpllChannel(this.channels[i], copy.channels[i]);
		}
		return copy;
	}
}

export default OpllRegisterState;
