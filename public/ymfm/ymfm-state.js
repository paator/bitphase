import TrackerState from '../tracker/tracker-state.js';
import {
	buildInstrumentIdToIndex,
	initChipChannelArrays,
	resetChipChannelArrays,
	resizeChipChannelArrays
} from '../tracker/tracker-chip-state.js';
import { FM_LOWEST_OCTAVE } from './fm-pitch.js';

/** @type {Array<[string, number | boolean]>} */
const YMFM_CHANNEL_ARRAY_SPECS = [
	['channelInstruments', -1],
	['instrumentPositions', 0],
	['channelMacroReleased', false],
	['channelMacroReleaseTick', -1],
	['channelAmplitudeSliding', 0],
	['channelToneAccumulator', 0],
	['channelMuted', false],
	['channelSoundEnabled', false],
	['channelKeyOn', false]
];

/**
 * @typedef {{
 *   pitch: import('./fm-pitch.js').FmPitch,
 *   clockRate: number,
 *   effects: import('./ymfm-effects.js').YmfmEffects,
 *   volumeMax?: number
 * }} YmfmStateChip
 */

export class YmfmState extends TrackerState {
	/** @type {boolean[]} */
	channelMuted = [];

	/**
	 * @param {YmfmStateChip} chip
	 * @param {number} channelCount
	 * @param {any} [sharedTimeline]
	 */
	constructor({ pitch, clockRate, effects, volumeMax }, channelCount, sharedTimeline = null) {
		super(channelCount, sharedTimeline, volumeMax);
		this.pitch = pitch;
		this.wasmModule = null;
		this.lowestOctave = FM_LOWEST_OCTAVE;
		this.setClockRate(clockRate);
		this.instruments = [];
		this.instrumentIdToIndex = new Map();
		this.chipArraySpecs = [...YMFM_CHANNEL_ARRAY_SPECS, ...effects.channelArraySpecs];
		initChipChannelArrays(this, channelCount, this.chipArraySpecs);
	}

	setClockRate(clockRate) {
		if (!(clockRate > 0)) return;
		this.clockRate = clockRate;
		this.tuningLimits = this.pitch.tuningLimits(clockRate);
	}

	setInstruments(instruments) {
		this.instruments = instruments;
		this.instrumentIdToIndex = buildInstrumentIdToIndex(instruments);
	}

	resizeChannels(newCount) {
		super.resizeChannels(newCount);
		resizeChipChannelArrays(this, newCount, this.chipArraySpecs);
	}

	reset(opts = {}) {
		super.reset(opts);
		resetChipChannelArrays(this, this.chipArraySpecs);
	}
}
