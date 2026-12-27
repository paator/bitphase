import type { Project } from '../../models/project';
import type { Pattern, Song } from '../../models/song';
import {
	assertSharedTimelineSlotsForChip,
	type ChipRenderer,
	type ChipRendererBinding,
	type RenderOptions,
	type SharedTimelineExportBuildSession,
	type SharedTimelineExportLaneHandle,
	type SharedTimelineExportResult,
	type SharedTimelineExportSlot
} from '../base/renderer';
import type { ResourceLoader } from '../base/resource-loader';
import { BrowserResourceLoader } from '../base/resource-loader';
import {
	renderOfflineSharedTimeline,
	type OfflineSharedTimeline
} from '../base/offline-shared-timeline-render';
import { exportRowTotal } from '../base/render-sample-limit';
import { OPLL_AUDIO_SLOT_KIND } from './audio-slot-kind';
import {
	createOpllSharedTimelineExportLane,
	OPLL_EXPORT_SAMPLE_RATE
} from './shared-timeline-export-lane';

function patternOrderOf(project: Project): number[] {
	return project.patternOrder?.length ? project.patternOrder : [0];
}

function patternRows(patterns: readonly Pattern[], order: readonly number[]): number {
	return order.reduce(
		(total, id) => total + (patterns.find((pattern) => pattern.id === id)?.length ?? 0),
		0
	);
}

export class OPLLChipRenderer implements ChipRenderer {
	private readonly loader: ResourceLoader;
	private readonly binding: ChipRendererBinding;

	constructor(loader?: ResourceLoader, binding?: ChipRendererBinding) {
		this.loader = loader ?? new BrowserResourceLoader();
		this.binding = binding ?? { chipType: 'opll', audioSlotKind: OPLL_AUDIO_SLOT_KIND };
	}

	private createSession(
		project: Project,
		options?: RenderOptions
	): SharedTimelineExportBuildSession {
		const patternOrder = patternOrderOf(project);
		const start = options?.startPatternOrderIndex ?? 0;
		return {
			patternOrder,
			startOrderIndex: start >= 0 && start < patternOrder.length ? start : 0,
			sharedTimeline: null,
			separateChannels: options?.separateChannels ?? false,
			stereo: options?.stereo === true,
			resourceCache: new Map()
		};
	}

	private async renderLanes(
		project: Project,
		lanes: SharedTimelineExportLaneHandle[],
		session: SharedTimelineExportBuildSession,
		leader: Song,
		loopCount: number,
		onProgress?: (progress: number, message: string) => void
	): Promise<Float32Array[][]> {
		const timeline = session.sharedTimeline as OfflineSharedTimeline;
		const { patternOrder } = session;
		const loopPoint =
			project.loopPointId >= 0 && project.loopPointId < patternOrder.length
				? project.loopPointId
				: 0;
		const firstPassRows = patternRows(leader.patterns, patternOrder);
		const loopSegmentRows = patternRows(leader.patterns, patternOrder.slice(loopPoint));
		const buffers = await renderOfflineSharedTimeline({
			lanes,
			timeline,
			sampleRate: OPLL_EXPORT_SAMPLE_RATE,
			loopCount,
			totalRows: exportRowTotal(firstPassRows, loopSegmentRows, loopCount),
			rowSpan: { firstPassRows, loopSegmentRows },
			onProgress,
			calculateCurrentRow: () =>
				patternRows(
					leader.patterns,
					timeline.patternOrder.slice(0, timeline.currentPatternOrderIndex)
				) + timeline.currentRow
		});
		onProgress?.(100, 'Rendering complete');
		return buffers;
	}

	createSharedTimelineExportLane(
		project: Project,
		songIndex: number,
		session: SharedTimelineExportBuildSession,
		onProgress?: (progress: number, message: string) => void
	): Promise<SharedTimelineExportLaneHandle> {
		return createOpllSharedTimelineExportLane(
			this.loader,
			project,
			songIndex,
			session,
			onProgress
		);
	}

	async renderSharedTimelineSlots(
		project: Project,
		slots: readonly SharedTimelineExportSlot[],
		onProgress?: (progress: number, message: string) => void,
		options?: RenderOptions
	): Promise<SharedTimelineExportResult[]> {
		assertSharedTimelineSlotsForChip(slots, this.binding);
		const songIndices = slots.map((slot) => slot.songIndex);
		return this.renderSongs(project, songIndices, onProgress, options);
	}

	private async renderSongs(
		project: Project,
		songIndices: readonly number[],
		onProgress?: (progress: number, message: string) => void,
		options?: RenderOptions
	): Promise<SharedTimelineExportResult[]> {
		const session = this.createSession(project, options);
		const lanes: SharedTimelineExportLaneHandle[] = [];
		try {
			for (const songIndex of songIndices) {
				lanes.push(
					await this.createSharedTimelineExportLane(
						project,
						songIndex,
						session,
						onProgress
					)
				);
			}
			const buffers = await this.renderLanes(
				project,
				lanes,
				session,
				project.songs[songIndices[0]!]!,
				Math.max(1, options?.loopCount ?? 1),
				onProgress
			);
			return lanes.map((lane, index) => ({
				songIndex: lane.songIndex,
				channels: buffers[index]!
			}));
		} finally {
			for (const lane of lanes) lane.release();
		}
	}

	async render(
		project: Project,
		songIndex: number,
		onProgress?: (progress: number, message: string) => void,
		options?: RenderOptions
	): Promise<Float32Array[]> {
		const [result] = await this.renderSongs(project, [songIndex], onProgress, options);
		return result!.channels;
	}
}
