import SongTimeline from '../tracker/song-timeline.js';
import { createAudioSlot } from './audio-slot-registry.js';
import {
	isWaitingForSlots,
	leaderPatternLengthFromSlots,
	runSharedTimelineQuantum,
	synchronizeIndependentTimelines,
	sortPlaySlotsForQuantum
} from '../tracker/shared-playback-orchestrator.js';
import './builtin-audio-slots.js';

class BitphaseAudioProcessor extends AudioWorkletProcessor {
	constructor() {
		super();
		this.slots = [];
		this.sharedTimeline = null;
		this._songEndAnnounced = false;
		this.startedSlots = new Set();
		this.port.onmessage = (event) => this.onPortMessage(event);
	}

	announceSongEnd(slots) {
		if (this._songEndAnnounced) return;
		this._songEndAnnounced = true;
		this.port.postMessage({ type: 'song_end', chipIndex: 0 });
		for (const slot of slots) {
			if (slot && typeof slot.handleMessage === 'function') {
				void slot.handleMessage({ type: 'stop' });
			}
		}
	}

	onPortMessage(event) {
		const data = event.data ?? {};
		if (data.type === 'dispose_mixer') {
			this.slots = [];
			this.startedSlots.clear();
			this.sharedTimeline = null;
			return;
		}
		const chipIndex = data.chipIndex;
		if (chipIndex === undefined) return;

		if (data.type === 'init') {
			const kind = data.slotKind;
			if (!kind || typeof kind !== 'string') {
				console.error('bitphase init missing slotKind');
				this.port.postMessage({ type: 'slot_init_failed', chipIndex });
				return;
			}
			if (!this.sharedTimeline) {
				this.sharedTimeline = new SongTimeline();
			}
			while (this.slots.length <= chipIndex) {
				this.slots.push(undefined);
			}
			const slot = createAudioSlot(kind, this.port, chipIndex, this.sharedTimeline, data);
			if (!slot) {
				this.port.postMessage({ type: 'slot_init_failed', chipIndex });
				return;
			}
			this.slots[chipIndex] = slot;
			// A chip added during playback stays silent until the next start
			if (this.startedSlots.size > 0) this.startedSlots.add(slot);
			return;
		}

		const slot = this.slots[chipIndex];
		if (!slot) return;
		if (data.type === 'update_order' && data.independent !== undefined) {
			this.setIndependentTimeline(slot, data.independent);
		}
		if (data.type === 'stop') this.startedSlots.delete(slot);
		else if (typeof data.type === 'string' && data.type.startsWith('play')) {
			this.startedSlots.add(slot);
		}
		const { chipIndex: _ci, slotKind: _sk, ...payload } = data;
		slot.handleMessage(payload);
	}

	setIndependentTimeline(slot, independent) {
		const state = slot.state;
		if (!state || state.timeline.independent === independent) return;
		if (independent) {
			state.timeline = Object.assign(new SongTimeline(), state.timeline, {
				independent: true
			});
			return;
		}
		if (!this.sharedTimeline) return;
		Object.assign(this.sharedTimeline, state.timeline, {
			independent: false,
			loopRegion: null
		});
		state.timeline = this.sharedTimeline;
	}

	process(_inputs, outputs, _parameters) {
		const output = outputs[0];
		if (!output || output.length < 2) {
			return true;
		}
		const leftChannel = output[0];
		const rightChannel = output[1];
		const numSamples = leftChannel.length;
		const tl = this.sharedTimeline;
		const slots = this.slots;

		if (!tl) {
			for (let i = 0; i < numSamples; i++) {
				leftChannel[i] = 0;
				rightChannel[i] = 0;
			}
			return true;
		}

		const active = slots.filter((s) => s && s.canRender());
		const anyPreview = active.some((s) => s.isPreviewActive());
		const playSlots = anyPreview ? [] : active.filter((s) => s.shouldRunPlaybackAccumulation());
		const outputSlots = anyPreview
			? []
			: active.filter((s) => s.shouldAccumulateStereoOutput());
		const independentSlots = slots.filter((s) => s?.state?.timeline?.independent);
		const lanesHeld = synchronizeIndependentTimelines(independentSlots, this.startedSlots);
		const groups = new Map();
		for (const slot of slots.filter(Boolean)) {
			const timeline = slot.state?.timeline ?? tl;
			const group = groups.get(timeline) ?? { timeline, slots: [], playing: [] };
			group.slots.push(slot);
			if (playSlots.includes(slot) && !(timeline.independent && lanesHeld)) {
				group.playing.push(slot);
			}
			groups.set(timeline, group);
		}
		const timelines = [...groups.values()].map(({ timeline, slots, playing }) => ({
			timeline,
			slots,
			playing: sortPlaySlotsForQuantum(playing),
			leaderLength: leaderPatternLengthFromSlots(slots)
		}));
		let playbackHalted = false;

		for (let i = 0; i < numSamples; i++) {
			for (const { timeline, playing } of timelines) {
				if (timeline.independent && lanesHeld) continue;
				if (playing.length > 0 || (!anyPreview && timeline.songEnded)) {
					timeline.tickAccumulator += timeline.tickStep;
				} else if (!anyPreview && timeline.tickAccumulator > 1) {
					timeline.tickAccumulator = 1;
				}
			}
			const mix = { l: 0, r: 0 };

			if (anyPreview) {
				for (const s of active) {
					if (s.isPreviewActive()) {
						s.runPreviewStep();
						s.accumulateStereoOutput(i, mix);
					}
				}
			} else if (
				!playbackHalted &&
				timelines.length > 0 &&
				timelines.every(
					({ timeline }) => timeline.songEnded && timeline.tickAccumulator >= 1.0
				)
			) {
				playbackHalted = true;
				this.announceSongEnd(slots);
			} else if (!playbackHalted) {
				for (const { timeline, slots: laneSlots, playing, leaderLength } of timelines) {
					if (
						timeline.songEnded ||
						playing.length === 0 ||
						timeline.tickAccumulator < 1.0
					)
						continue;
					if (isWaitingForSlots(laneSlots, this.startedSlots)) {
						timeline.tickAccumulator = 1.0;
						continue;
					}
					this._songEndAnnounced = false;
					runSharedTimelineQuantum(playing, laneSlots, timeline, leaderLength);
					timeline.tickAccumulator -= 1.0;
				}
			}

			if (!anyPreview && !playbackHalted) {
				for (const s of outputSlots) {
					const timeline = s.state?.timeline;
					if (timeline?.independent && timeline.songEnded) continue;
					s.accumulateStereoOutput(i, mix);
				}
			}

			leftChannel[i] = mix.l;
			rightChannel[i] = mix.r;
		}

		for (let j = 0; j < slots.length; j++) {
			const s = slots[j];
			if (s) s.finishAudioBlock(numSamples);
		}
		return true;
	}
}

registerProcessor('bitphase-audio-processor', BitphaseAudioProcessor);
