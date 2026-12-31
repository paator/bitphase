import TrackerState from '../tracker/tracker-state.js';
import {
	buildInstrumentIdToIndex,
	initChipChannelArrays,
	resetChipChannelArrays,
	resizeChipChannelArrays
} from '../tracker/tracker-chip-state.js';
import { OPLL_FM_CHANNEL_COUNT, OPLL_LOWEST_OCTAVE, OPLL_NTSC_CLOCK } from './opll-constants.js';
import { OPLL_EFFECT_ARRAY_SPECS } from './opll-effects.js';
import { opllTuningLimits } from './opll-pitch.js';

const OPLL_CHANNEL_ARRAY_SPECS = [
	['channelInstruments', -1],
	['instrumentPositions', 0],
	['channelMacroReleased', false],
	['channelMacroReleaseTick', -1],
	['channelAmplitudeSliding', 0],
	['channelToneAccumulator', 0],
	['channelMuted', false],
	['channelSoundEnabled', false],
	['channelKeyOn', false],
	...OPLL_EFFECT_ARRAY_SPECS
];

class OpllState extends TrackerState {
	/** @type {boolean[]} */
	channelMuted = [];

	constructor(sharedTimeline = null, channelCount = OPLL_FM_CHANNEL_COUNT) {
		super(channelCount, sharedTimeline);
		this.wasmModule = null;
		this.lowestOctave = OPLL_LOWEST_OCTAVE;
		this.setClockRate(OPLL_NTSC_CLOCK);
		this.instruments = [];
		this.instrumentIdToIndex = new Map();
		initChipChannelArrays(this, channelCount, OPLL_CHANNEL_ARRAY_SPECS);
	}

	setClockRate(clockRate) {
		if (!(clockRate > 0)) return;
		this.clockRate = clockRate;
		this.tuningLimits = opllTuningLimits(clockRate);
	}

	setInstruments(instruments) {
		this.instruments = instruments;
		this.instrumentIdToIndex = buildInstrumentIdToIndex(instruments);
	}

	resizeChannels(newCount) {
		super.resizeChannels(newCount);
		resizeChipChannelArrays(this, newCount, OPLL_CHANNEL_ARRAY_SPECS);
	}

	reset(opts = {}) {
		super.reset(opts);
		resetChipChannelArrays(this, OPLL_CHANNEL_ARRAY_SPECS);
	}
}

export default OpllState;
