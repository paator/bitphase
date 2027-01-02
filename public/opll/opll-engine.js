import {
	OPLL_CLOCK_DIVIDER,
	OPLL_DRUM_MODE_FM_CHANNEL_COUNT,
	OPLL_DRUM_PEAK,
	OPLL_FM_PEAK,
	OPLL_NTSC_CLOCK,
	OPLL_OUTPUT_GAIN,
	OPLL_VOICE_COUNT,
	YMFM_TYPE_YM2413_VOICES
} from './opll-constants.js';
import { OpllRegisterWriter } from './opll-register-writer.js';
import { YmfmSoundEngine } from '../ymfm/ymfm-sound-engine.js';

const OPLL_YMFM_CHIP = {
	name: 'YM2413',
	ymfmType: YMFM_TYPE_YM2413_VOICES,
	voiceCount: OPLL_VOICE_COUNT,
	clockDivider: OPLL_CLOCK_DIVIDER,
	voicePeak: OPLL_FM_PEAK,
	outputGain: OPLL_OUTPUT_GAIN
};

/** @extends {YmfmSoundEngine<import('./opll-register-state.js').default, OpllRegisterWriter>} */
export class OpllSoundEngine extends YmfmSoundEngine {
	/**
	 * @param {any} wasmModule
	 * @param {{ clockRate?: number, sampleRate: number, separateVoices?: boolean }} options
	 */
	constructor(wasmModule, { clockRate = OPLL_NTSC_CLOCK, ...options }) {
		super(wasmModule, OPLL_YMFM_CHIP, (write) => new OpllRegisterWriter(write), {
			clockRate,
			...options
		});
	}

	/** @param {boolean} enabled */
	setDrumMode(enabled) {
		if (this.writer.drumMode === enabled) return;
		this.writer.setDrumMode(enabled);
		this.reset();
	}

	/** @param {number} voice */
	_voicePeak(voice) {
		const isDrum = this.writer.playsDrums && voice >= OPLL_DRUM_MODE_FM_CHANNEL_COUNT;
		return isDrum ? OPLL_DRUM_PEAK : super._voicePeak(voice);
	}

	/** @param {Float32Array} voices */
	_assignVoicesToChannels(voices) {
		this.writer.assignDrumVoices(voices);
	}
}

export default OpllSoundEngine;
