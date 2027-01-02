import SongTimeline from './song-timeline.js';
import {
	createChannelEffectTableSlots,
	resetChannelEffectTableSlots,
	resizeChannelEffectTableSlots
} from './tracker-effect-tables.js';

const BITPHASE_DELAY_STYLE = 'bitphase';
const DEFAULT_VOLUME_MAX = 15;

/** @type {Array<[string, number | boolean]>} */
const COMMON_CHANNEL_ARRAY_SPECS = [
	['channelTables', -1],
	['tablePositions', 0],
	['tableCounters', 0],
	['tableAccumulators', 0],
	['channelBaseNotes', 0],
	['channelCurrentNotes', 0],
	['channelToneSliding', 0],
	['channelVibratoSliding', 0],
	['channelSlideStep', 0],
	['channelSlideDelay', 0],
	['channelSlideCount', 0],
	['channelSlideColumn', -1],
	['channelPreviousNotes', -1],
	['channelHasPlayedNote', false],
	['channelPortamentoTarget', -1],
	['channelPortamentoDelta', 0],
	['channelPortamentoActive', false],
	['channelPortamentoDelay', 0],
	['channelPortamentoCount', 0],
	['channelOnDuration', 0],
	['channelOffDuration', 0],
	['channelOnOffCounter', 0],
	['channelOnOffColumn', -1],
	['channelArpeggioSemitone1', 0],
	['channelArpeggioSemitone2', 0],
	['channelArpeggioDelay', 0],
	['channelArpeggioCounter', 0],
	['channelArpeggioPosition', 0],
	['channelVibratoType', 0],
	['channelVibratoSpeed', 0],
	['channelVibratoDepth', 0],
	['channelVibratoDelay', 0],
	['channelVibratoCounter', 0],
	['channelVibratoPosition', 0],
	['channelDetune', 0],
	['channelVolumeSlide', 0],
	['channelVolumeSlideDelay', 0],
	['channelVolumeSlideCounter', 0],
	['channelNoteDelayArmed', false],
	['channelNoteDelayCounter', 0]
];

class TrackerState {
	constructor(channelCount = 3, sharedTimeline = null, volumeMax = DEFAULT_VOLUME_MAX) {
		this.currentPattern = null;
		this.currentTuningTable = [];
		this.tuningLimits = { lowest: 0, highest: 0 };
		this.lowestOctave = 1;
		this.timeline = sharedTimeline ?? new SongTimeline();
		this.repeatsZeroDelaySlides = false;
		this.volumeMax = volumeMax;
		/** @type {Array<[string, number | boolean]>} */
		this.channelArraySpecs = [
			['channelPatternVolumes', volumeMax],
			...COMMON_CHANNEL_ARRAY_SPECS
		];

		for (const [name, defaultVal] of this.channelArraySpecs) {
			/** @type {Record<string, any>} */ (this)[name] = Array(channelCount).fill(defaultVal);
		}

		this.channelEffectTableSlots = createChannelEffectTableSlots(channelCount);

		this.tables = [];
		this.tablesById = {};

		this.speedTable = -1;
		this.speedTablePosition = 0;
	}

	resizeChannels(newCount) {
		for (const [name, defaultVal] of this.channelArraySpecs) {
			const arr = /** @type {any[]} */ (/** @type {Record<string, any>} */ (this)[name]);
			while (arr.length < newCount) arr.push(defaultVal);
			if (arr.length > newCount) arr.length = newCount;
		}
		resizeChannelEffectTableSlots(this.channelEffectTableSlots, newCount);
	}

	reset(opts = {}) {
		const resetTimeline = opts.resetTimeline !== false;
		if (resetTimeline) {
			this.timeline.reset();
		}

		for (const [name, defaultVal] of this.channelArraySpecs) {
			/** @type {any[]} */ (/** @type {Record<string, any>} */ (this)[name]).fill(defaultVal);
		}

		resetChannelEffectTableSlots(this.channelEffectTableSlots);

		this.speedTable = -1;
		this.speedTablePosition = 0;
	}

	tuningLimitsOf(_channelIndex) {
		return this.tuningLimits;
	}

	setTuningTable(table) {
		this.currentTuningTable = table;
	}

	setCommandDelayStyle(style) {
		this.repeatsZeroDelaySlides = style === BITPHASE_DELAY_STYLE;
	}

	resolveSlideDelay(delay) {
		return this.repeatsZeroDelaySlides ? delay || 1 : delay;
	}

	updateSamplesPerTick(sampleRate) {
		this.timeline.updateSamplesPerTick(sampleRate);
	}

	setPattern(pattern, orderIndex) {
		this.currentPattern = pattern;
		if (orderIndex !== undefined) {
			this.timeline.currentPatternOrderIndex = orderIndex;
		}
		if (this.currentPattern && this.timeline.currentRow >= this.currentPattern.length) {
			this.timeline.currentRow = Math.max(0, this.currentPattern.length - 1);
		}
	}

	setSpeed(speed) {
		this.timeline.setSpeed(speed);
	}

	setTempo(tempo) {
		this.timeline.setTempo(tempo);
	}

	publishPlaybackSpeed(speed) {
		this.timeline.publishPlaybackSpeed(speed);
	}

	setPatternOrder(order, loopPointId = this.timeline.loopPointId) {
		this.timeline.setPatternOrder(order, loopPointId);
	}

	setLoopPointId(loopPointId) {
		this.timeline.setLoopPointId(loopPointId);
	}

	getLoopPointIndex() {
		return this.timeline.getLoopPointIndex();
	}

	getNextPatternOrderIndex(currentPatternOrderIndex = this.timeline.currentPatternOrderIndex) {
		return this.timeline.getNextPatternOrderIndex(currentPatternOrderIndex);
	}

	setTables(tables) {
		this.tables = tables;
		this.tablesById = {};
		if (tables) {
			for (let i = 0; i < tables.length; i++) {
				const t = tables[i];
				if (t && t.id !== undefined) {
					this.tablesById[t.id] = t;
				}
			}
		}
	}

	getTable(id) {
		return this.tablesById?.[id];
	}

	setIntFrequency(frequency, sampleRate) {
		this.timeline.setIntFrequency(frequency, sampleRate);
	}

	advancePosition(leaderPatternLength) {
		const len =
			leaderPatternLength !== undefined && leaderPatternLength > 0
				? leaderPatternLength
				: this.currentPattern != null && this.currentPattern.length > 0
					? this.currentPattern.length
					: 1;
		return this.timeline.advancePosition(len);
	}
}

export default TrackerState;
