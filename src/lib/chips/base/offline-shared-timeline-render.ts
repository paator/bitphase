import type { SharedTimelineExportLaneHandle } from './renderer';
import {
	leaderPatternLengthFromSlots,
	runSharedTimelineQuantum,
	sortPlaySlotsForQuantum
} from '../../../../public/tracker/shared-playback-orchestrator.js';
import { describeWavRender, renderSampleLimit, type WavRenderRowSpan } from './render-sample-limit';

export type OfflineSharedTimeline = {
	intFrequency: number;
	tickAccumulator: number;
	tickStep: number;
	currentTick: number;
	currentSpeed: number;
	currentRow: number;
	currentPatternOrderIndex: number;
	patternOrder: number[];
	advancePosition: (leaderPatternLength: number) => boolean;
	isLastFrameOfRow: () => boolean;
	isSongEndFrame: () => boolean;
	songEnded: boolean;
};

export type OfflineIndependentTimelines = {
	timelines: OfflineSharedTimeline[];
	totalTicks: number;
};

export type OfflineSharedTimelineRenderOptions = {
	lanes: SharedTimelineExportLaneHandle[];
	timeline: OfflineSharedTimeline;
	sampleRate: number;
	loopCount: number;
	totalRows: number;
	rowSpan?: WavRenderRowSpan;
	onProgress?: (progress: number, message: string) => void;
	calculateCurrentRow?: () => number;
	independent?: OfflineIndependentTimelines;
};

export async function renderOfflineSharedTimeline({
	lanes,
	timeline,
	sampleRate,
	loopCount,
	onProgress,
	calculateCurrentRow,
	totalRows,
	rowSpan,
	independent
}: OfflineSharedTimelineRenderOptions): Promise<Float32Array[][]> {
	const leftByLane = lanes.map(() => [] as number[]);
	const rightByLane = lanes.map(() => [] as number[]);
	const channelByLane = lanes.some((lane) => lane.separateChannels)
		? lanes.map((lane) => (lane.separateChannels ? lane.createChannelBuffers!() : null))
		: null;

	let totalSamples = 0;
	const maxSamples = renderSampleLimit(sampleRate, totalRows, loopCount, timeline.intFrequency);
	let completedLoops = 0;
	let elapsedTicks = 0;
	let lastProgressUpdate = 0;
	const progressUpdateInterval = sampleRate * 0.1;
	let lastProgressTime = Date.now();
	const minProgressUpdateMs = 100;

	while (totalSamples < maxSamples) {
		const now = Date.now();
		if (
			onProgress &&
			(totalSamples - lastProgressUpdate >= progressUpdateInterval ||
				now - lastProgressTime >= minProgressUpdateMs) &&
			totalSamples > 0
		) {
			const position = independent
				? elapsedTicks
				: calculateCurrentRow
					? calculateCurrentRow()
					: 0;
			const described = describeWavRender(
				position,
				completedLoops,
				totalRows,
				rowSpan ?? { firstPassRows: totalRows, loopSegmentRows: 0 }
			);
			onProgress(described.value, described.message);
			lastProgressUpdate = totalSamples;
			lastProgressTime = now;
			await new Promise((resolve) => setTimeout(resolve, 0));
		}

		timeline.tickAccumulator += timeline.tickStep;

		if (independent && timeline.tickAccumulator >= 1.0) {
			if (elapsedTicks >= independent.totalTicks) break;
			lanes.forEach((lane, index) =>
				runSharedTimelineQuantum(
					[lane],
					[lane],
					independent.timelines[index]!,
					leaderPatternLengthFromSlots([lane])
				)
			);
			elapsedTicks++;
			timeline.tickAccumulator -= 1.0;
		} else if (timeline.tickAccumulator >= 1.0) {
			if (timeline.songEnded) break;
			const finishingSong = timeline.isSongEndFrame();
			const isLastPattern =
				timeline.currentPatternOrderIndex >= timeline.patternOrder.length - 1;
			const leaderLen = leaderPatternLengthFromSlots(lanes);
			const isLastRow = timeline.currentRow >= leaderLen - 1;
			const isLastTick = timeline.isLastFrameOfRow();
			const playSlots = sortPlaySlotsForQuantum(lanes);
			runSharedTimelineQuantum(playSlots, lanes, timeline, leaderLen);

			if (!finishingSong && !timeline.songEnded && isLastPattern && isLastRow && isLastTick) {
				completedLoops++;
				if (completedLoops >= loopCount) {
					break;
				}
			}

			timeline.tickAccumulator -= 1.0;
		}

		for (let laneIndex = 0; laneIndex < lanes.length; laneIndex++) {
			const lane = lanes[laneIndex]!;
			const captured = lane.captureSample(totalSamples);
			if (lane.separateChannels && channelByLane?.[laneIndex]) {
				for (let ch = 0; ch < captured.channels!.length; ch++) {
					channelByLane[laneIndex]![ch]!.push(captured.channels![ch]!);
				}
			} else {
				leftByLane[laneIndex]!.push(captured.left);
				rightByLane[laneIndex]!.push(captured.right);
			}
		}

		totalSamples++;
	}

	return lanes.map((lane, laneIndex) => {
		if (lane.separateChannels && channelByLane?.[laneIndex]) {
			return channelByLane[laneIndex]!.map((samples) => new Float32Array(samples));
		}
		return [
			new Float32Array(leftByLane[laneIndex]!),
			new Float32Array(rightByLane[laneIndex]!)
		];
	});
}
