import SongTimeline from '../tracker/song-timeline.js';
import { createAudioSlot } from './audio-slot-registry.js';
import {
	leaderPatternLengthFromSlots,
	runSharedTimelineQuantum,
	sortPlaySlotsForQuantum
} from '../tracker/shared-playback-orchestrator.js';
import './builtin-audio-slots.js';

class BitphaseAudioProcessor extends AudioWorkletProcessor {
	constructor() {
		super();
		this.slots = [];
		this.sharedTimeline = null;
		this._songEndAnnounced = false;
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
			return;
		}

		const slot = this.slots[chipIndex];
		if (!slot) return;
		const { chipIndex: _ci, slotKind: _sk, ...payload } = data;
		slot.handleMessage(payload);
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
		const quantumSlots = sortPlaySlotsForQuantum(playSlots);
		const leaderLen = leaderPatternLengthFromSlots(slots.filter(Boolean));
		let playbackHalted = false;

		const timelineActive = !anyPreview && playSlots.length > 0;
		for (let i = 0; i < numSamples; i++) {
			if (timelineActive || (!anyPreview && tl.songEnded)) {
				tl.tickAccumulator += tl.tickStep;
			} else if (!anyPreview && tl.tickAccumulator > 1) {
				tl.tickAccumulator = 1;
			}
			const mix = { l: 0, r: 0 };

			if (anyPreview) {
				for (const s of active) {
					if (s.isPreviewActive()) {
						s.runPreviewStep();
						s.accumulateStereoOutput(i, mix);
					}
				}
			} else if (!playbackHalted && tl.songEnded && tl.tickAccumulator >= 1.0) {
				playbackHalted = true;
				this.announceSongEnd(slots);
			} else if (!playbackHalted && playSlots.length > 0 && tl.tickAccumulator >= 1.0) {
				this._songEndAnnounced = false;
				runSharedTimelineQuantum(quantumSlots, slots.filter(Boolean), tl, leaderLen);
				tl.tickAccumulator -= 1.0;
			}

			if (!anyPreview && !playbackHalted) {
				for (const s of outputSlots) {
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
