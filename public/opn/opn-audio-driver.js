import { YmfmAudioDriver, ymfmAttenuation } from '../ymfm/ymfm-audio-driver.js';
import { applyYmfmVoiceMacros } from '../ymfm/ymfm-voice-fields.js';
import { isOpnCarrier } from './opn-algorithms.js';
import {
	OPN_ALGORITHM_BYTE,
	OPN_LEVEL_BYTE,
	OPN_LEVEL_MAX,
	OPN_OPERATOR_BYTES,
	OPN_OPERATOR_COUNT
} from './opn-constants.js';
import { OPN_EFFECTS } from './opn-effects.js';
import {
	normalizeOpnInstrument,
	opnBytesFromInstrument,
	opnEnabledOperators
} from './opn-patch.js';
import { OPN_PITCH } from './opn-pitch.js';
import { OPN_VOICE_FIELDS } from './opn-voice-fields.js';
import { OPN_MACROS } from './opn-worklet-macros.js';

const ALGORITHM_MASK = 7;

/** @typedef {{ bytes: number[], operators: number, block: number | null }} OpnSettings */

/**
 * @param {{ opn?: unknown }} instrument
 * @returns {OpnSettings}
 */
function readSettings(instrument) {
	const normalized = normalizeOpnInstrument(instrument.opn);
	return {
		bytes: opnBytesFromInstrument(normalized),
		operators: opnEnabledOperators(normalized),
		block: normalized.block
	};
}

/**
 * @param {number[]} voice
 * @param {number} brightness
 */
function brightenModulators(voice, brightness) {
	const algorithm = voice[OPN_ALGORITHM_BYTE] & ALGORITHM_MASK;
	for (let operator = 0; operator < OPN_OPERATOR_COUNT; operator++) {
		if (isOpnCarrier(algorithm, operator)) continue;
		const byte = operator * OPN_OPERATOR_BYTES + OPN_LEVEL_BYTE;
		voice[byte] = Math.max(0, Math.min(OPN_LEVEL_MAX, voice[byte] - brightness));
	}
}

/** @extends {YmfmAudioDriver<OpnSettings>} */
class OpnAudioDriver extends YmfmAudioDriver {
	constructor() {
		super({
			levelMax: OPN_LEVEL_MAX,
			pitch: OPN_PITCH,
			macros: OPN_MACROS,
			effects: OPN_EFFECTS,
			readSettings
		});
		/** @type {number[]} */
		this.instrumentLevels = [];
	}

	_writeLevels(state, channelIndex, channel, settings, row) {
		super._writeLevels(state, channelIndex, channel, settings, row);
		this.instrumentLevels[channelIndex] = this._instrumentLevel(state, channelIndex, row);
	}

	_writeReleasedLevel(state, channelIndex, channel) {
		channel.attenuation = ymfmAttenuation(
			state.channelPatternVolumes[channelIndex],
			this.instrumentLevels[channelIndex] ?? 0,
			OPN_LEVEL_MAX
		);
	}

	_lockedBlock({ block }) {
		return block;
	}

	_writeTunedPitch(state, channelIndex, channel, offset, lockedBlock) {
		super._writeTunedPitch(state, channelIndex, channel, offset, lockedBlock);
		super._writeTunedPitch(state, channelIndex, channel.timerPitch, offset);
	}

	_writeVoice(state, channelIndex, channel, { bytes, operators }, row) {
		const { voice } = channel;
		for (let index = 0; index < bytes.length; index++) voice[index] = bytes[index];
		applyYmfmVoiceMacros(voice, OPN_VOICE_FIELDS, row);
		OPN_EFFECTS.applyVoice(state, channelIndex, voice);
		brightenModulators(voice, row.brightness);
		channel.operators = operators;
	}
}

export default OpnAudioDriver;
