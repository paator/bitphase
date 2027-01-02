import {
	OPN_CLOCK_DIVIDER,
	OPN_DEFAULT_CLOCK,
	OPN_FM_CHANNEL_COUNT,
	OPN_FM_PEAK,
	OPN_OUTPUT_GAIN,
	YMFM_TYPE_YM2203_VOICES
} from './opn-constants.js';
import { OpnRegisterWriter } from './opn-register-writer.js';
import { YmfmSoundEngine } from '../ymfm/ymfm-sound-engine.js';

const OPN_YMFM_CHIP = {
	name: 'YM2203',
	ymfmType: YMFM_TYPE_YM2203_VOICES,
	voiceCount: OPN_FM_CHANNEL_COUNT,
	clockDivider: OPN_CLOCK_DIVIDER,
	voicePeak: OPN_FM_PEAK,
	outputGain: OPN_OUTPUT_GAIN
};

/** @extends {YmfmSoundEngine<import('./opn-register-state.js').default, OpnRegisterWriter>} */
export class OpnSoundEngine extends YmfmSoundEngine {
	/**
	 * @param {any} wasmModule
	 * @param {{ clockRate?: number, sampleRate: number, separateVoices?: boolean, outputLevel?: number }} options
	 */
	constructor(wasmModule, { clockRate = OPN_DEFAULT_CLOCK, ...options }) {
		super(wasmModule, OPN_YMFM_CHIP, (write) => new OpnRegisterWriter(write), {
			clockRate,
			...options
		});
	}
}

export default OpnSoundEngine;
