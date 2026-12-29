import {
	planIndependentPlayback,
	projectForSong,
	type IndependentPlaybackPlan
} from '../../services/playback/project-sequences';
import type { Project } from '../../models/project';
import type { Pattern, Song } from '../../models/song';
import type {
	AyAudioDriver,
	AyPatternProcessor,
	AyRegisterState,
	AyTrackerState,
	AyumiEngine,
	AyumiWasmExports,
	AyVirtualMixer
} from './tracker-runtime';
import { PT3_MODE_SETTING, ayStereoSettings } from './song-settings';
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
import { createAySharedTimelineExportLane } from './shared-timeline-export-lane';
import { AYUMI_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { exportRowTotal } from '../base/render-sample-limit';
import {
	renderOfflineSharedTimeline,
	type OfflineSharedTimeline
} from '../base/offline-shared-timeline-render';
import type { ResourceLoader } from '../base/resource-loader';
import { BrowserResourceLoader } from '../base/resource-loader';
import { filterInstrumentsForChip } from '../../services/instrument/instrument-filter';
import { itemsForSong } from '../../utils/song-bank';
import { AYUMI_STRUCT_SIZE, DEFAULT_AYM_FREQUENCY } from './ayumi-constants';

const SAMPLE_RATE = 44100;
const DEFAULT_SPEED = 6;
const TONE_CHANNELS = 3;

type PanSetting = { channel: number; pan: number; isEqp: number };
type GetPanSettingsForLayout = (layout: string) => PanSetting[];

export class AYChipRenderer implements ChipRenderer {
	loader: ResourceLoader;
	private readonly binding: ChipRendererBinding;

	constructor(loader?: ResourceLoader, binding?: ChipRendererBinding) {
		this.loader = loader ?? new BrowserResourceLoader();
		this.binding = binding ?? {
			chipType: 'ay',
			audioSlotKind: AYUMI_AUDIO_SLOT_KIND
		};
	}

	async loadWasmModule(
		onProgress?: (progress: number, message: string) => void
	): Promise<{ wasm: AyumiWasmExports; wasmBuffer: ArrayBuffer }> {
		onProgress?.(0, 'Loading WASM module...');
		const wasmBuffer = await this.loader.loadWasm('ay/ayumi.wasm');

		onProgress?.(10, 'Instantiating WASM...');
		const result = await WebAssembly.instantiate(wasmBuffer, {
			env: { emscripten_notify_memory_growth: () => {} }
		});

		return { wasm: result.instance.exports as unknown as AyumiWasmExports, wasmBuffer };
	}

	initializeAyumi(
		wasm: AyumiWasmExports,
		song: Song,
		getPanSettingsForLayout: GetPanSettingsForLayout
	): number {
		const chipFrequency = song.chipFrequency || DEFAULT_AYM_FREQUENCY;
		const structSize =
			typeof wasm.ayumi_struct_size === 'function'
				? wasm.ayumi_struct_size()
				: AYUMI_STRUCT_SIZE;
		const ayumiPtr = wasm.malloc(structSize);
		if (!ayumiPtr) {
			throw new Error('Failed to allocate Ayumi structure');
		}

		const { stMixing, stereoLayout: songStereoLayout } = ayStereoSettings(song);
		const isYM = song.chipType === 'ay' && (song.chipVariant === 'YM' || stMixing) ? 1 : 0;
		const isST = song.chipType === 'ay' && stMixing ? 1 : 0;
		wasm.ayumi_configure(ayumiPtr, isYM, chipFrequency, SAMPLE_RATE, isST);

		const stereoLayout = stMixing ? 'mono' : songStereoLayout;
		const panSettings = getPanSettingsForLayout(stereoLayout);
		panSettings.forEach(({ channel, pan, isEqp }) => {
			wasm.ayumi_set_pan(ayumiPtr, channel, pan, isEqp);
		});

		return ayumiPtr;
	}

	async loadProcessorModules(
		onProgress?: (progress: number, message: string) => void
	): Promise<{
		AyumiState: new (channelCount?: number, sharedTimeline?: unknown) => AyTrackerState;
		TrackerPatternProcessor: new (
			state: AyTrackerState,
			driver: AyAudioDriver,
			port: { postMessage?: (...args: unknown[]) => void }
		) => AyPatternProcessor;
		AYAudioDriver: new (channelCount?: number) => AyAudioDriver;
		AyumiEngine: new (wasm: AyumiWasmExports, ayumiPtr: number) => AyumiEngine;
		AYChipRegisterState: new (channelCount?: number) => AyRegisterState;
		VirtualChannelMixer: new () => AyVirtualMixer;
	}> {
		onProgress?.(20, 'Loading processor modules...');
		const { default: AyumiState } = await this.loader.loadModule<{
			default: new (channelCount?: number, sharedTimeline?: unknown) => AyTrackerState;
		}>('ay/ayumi-state.js');
		onProgress?.(30, 'Loading pattern processor...');
		const { default: TrackerPatternProcessor } = await this.loader.loadModule<{
			default: new (
				state: AyTrackerState,
				driver: AyAudioDriver,
				port: { postMessage?: (...args: unknown[]) => void }
			) => AyPatternProcessor;
		}>('tracker/tracker-pattern-processor.js');
		onProgress?.(40, 'Loading audio driver...');
		const { default: AYAudioDriver } = await this.loader.loadModule<{
			default: new (channelCount?: number) => AyAudioDriver;
		}>('ay/ay-audio-driver.js');
		const { default: AyumiEngine } = await this.loader.loadModule<{
			default: new (wasm: AyumiWasmExports, ayumiPtr: number) => AyumiEngine;
		}>('ay/ayumi-engine.js');
		const { default: AYChipRegisterState } = await this.loader.loadModule<{
			default: new (channelCount?: number) => AyRegisterState;
		}>('ay/ay-chip-register-state.js');
		const { default: VirtualChannelMixer } = await this.loader.loadModule<{
			default: new () => AyVirtualMixer;
		}>('ay/virtual-channel-mixer.js');

		return {
			AyumiState,
			TrackerPatternProcessor,
			AYAudioDriver,
			AyumiEngine,
			AYChipRegisterState,
			VirtualChannelMixer
		};
	}

	syncExportEngineRegisterState(
		audioDriver: AyAudioDriver,
		ayumiEngine: AyumiEngine,
		registerState: AyRegisterState,
		mixer: AyVirtualMixer,
		state: AyTrackerState
	): void {
		audioDriver.resetChannelMixerState();
		registerState.reset();
		ayumiEngine.reset();
		if (mixer.hasVirtualChannels()) {
			ayumiEngine.applyRegisterState(mixer.merge(registerState, state));
		} else {
			ayumiEngine.applyRegisterState(registerState);
		}
	}

	resolveSampleAyumiChannel(
		mixer: {
			hasVirtualChannels?: () => boolean;
			getHardwareChannelIndex?: (i: number) => number;
		},
		channelIndex: number
	): number {
		if (mixer?.hasVirtualChannels?.()) {
			return mixer.getHardwareChannelIndex?.(channelIndex) ?? channelIndex;
		}
		return channelIndex;
	}

	applyAyExportLaneSetup(
		state: AyTrackerState,
		song: Song,
		project: Project,
		wasm: AyumiWasmExports,
		ayumiPtr: number,
		wasmBuffer: ArrayBuffer,
		ownsSharedPlaybackTimeline: boolean
	): void {
		const chipFrequency = song.chipFrequency || DEFAULT_AYM_FREQUENCY;
		const interruptFrequency = song.interruptFrequency || 50;
		state.setWasmModule(wasm, ayumiPtr, wasmBuffer);
		state.setAymFrequency(chipFrequency);
		state.envelopePitchDithering = song.getSetting('envelopePitchDithering') === true;
		state.pt3Mode = song.getSetting(PT3_MODE_SETTING) === true;
		state.setTuningTable(song.tuningTable);
		state.setCommandDelayStyle(song.commandDelayStyle);
		const songIndex = project.songs.indexOf(song);
		state.setInstruments(
			filterInstrumentsForChip(project.instruments, song.chipType ?? 'ay', songIndex)
		);
		state.setTables(itemsForSong(project.tables, songIndex));
		if (ownsSharedPlaybackTimeline) {
			state.setIntFrequency(interruptFrequency, SAMPLE_RATE);
			state.setPatternOrder(project.patternOrder || [0], project.loopPointId || 0);
			state.setSpeed(project.initialSpeed || DEFAULT_SPEED);
			state.setTempo(project.tempo ?? 0);
			state.updateSamplesPerTick(SAMPLE_RATE);
		}
	}

	getPatterns(song: Song, patternOrder: number[]): Pattern[] {
		const patterns: Pattern[] = [];
		for (const patternId of patternOrder) {
			const pattern = song.patterns.find((p: Pattern) => p.id === patternId);
			if (pattern) {
				patterns.push(pattern);
			}
		}
		return patterns;
	}

	private countRows(song: Song, patternOrder: number[]): number {
		let totalRows = 0;
		for (const patternId of patternOrder) {
			const pattern = song.patterns.find((entry) => entry.id === patternId);
			if (pattern) totalRows += pattern.length;
		}
		return totalRows;
	}

	private currentRow(timeline: OfflineSharedTimeline, song: Song): number {
		let currentRow = 0;
		for (let i = 0; i < timeline.currentPatternOrderIndex; i++) {
			const patternId = timeline.patternOrder[i];
			const pattern = song.patterns.find((entry) => entry.id === patternId);
			if (pattern) currentRow += pattern.length;
		}
		currentRow += timeline.currentRow;
		return currentRow;
	}

	private buildSession(
		project: Project,
		separateChannels: boolean,
		options?: RenderOptions
	): SharedTimelineExportBuildSession {
		const patternOrder = project.patternOrder?.length ? project.patternOrder : [0];
		const requestedStart = options?.startPatternOrderIndex ?? 0;
		const startOrderIndex =
			requestedStart >= 0 && requestedStart < patternOrder.length ? requestedStart : 0;
		return {
			patternOrder,
			startOrderIndex,
			sharedTimeline: null,
			separateChannels,
			stereo: options?.stereo === true,
			disableDcFilter: options?.disableDcFilter ?? false,
			resourceCache: new Map()
		};
	}

	private async renderSession(
		project: Project,
		lanes: SharedTimelineExportLaneHandle[],
		session: SharedTimelineExportBuildSession,
		leaderSong: Song,
		loopCount: number,
		onProgress?: (progress: number, message: string) => void
	): Promise<Float32Array[][]> {
		const timeline = session.sharedTimeline as OfflineSharedTimeline | null;
		if (!timeline) throw new Error('Shared timeline was not initialized');
		onProgress?.(50, 'Initializing renderer...');
		const firstPassRows = this.countRows(leaderSong, session.patternOrder);
		const validLoopPointId =
			project.loopPointId >= 0 && project.loopPointId < session.patternOrder.length
				? project.loopPointId
				: 0;
		const loopSegmentRows = this.countRows(leaderSong, session.patternOrder.slice(validLoopPointId));
		const buffers = await renderOfflineSharedTimeline({
			lanes,
			timeline,
			sampleRate: SAMPLE_RATE,
			loopCount,
			totalRows: exportRowTotal(firstPassRows, loopSegmentRows, loopCount),
			rowSpan: { firstPassRows, loopSegmentRows },
			onProgress,
			calculateCurrentRow: () => this.currentRow(timeline, leaderSong)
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
		return createAySharedTimelineExportLane(this, project, songIndex, session, onProgress);
	}

	async renderSharedTimelineSlots(
		project: Project,
		slots: readonly SharedTimelineExportSlot[],
		onProgress?: (progress: number, message: string) => void,
		options?: RenderOptions
	): Promise<SharedTimelineExportResult[]> {
		assertSharedTimelineSlotsForChip(slots, this.binding);
		const loopCount = Math.max(1, options?.loopCount ?? 1);
		const plan = planIndependentPlayback(
			project,
			slots.map((slot) => slot.songIndex)
		);
		if (plan) {
			return this.renderIndependentSlots(project, slots, plan, loopCount, onProgress, options);
		}
		const session = this.buildSession(project, options?.separateChannels ?? false, options);
		const lanes: SharedTimelineExportLaneHandle[] = [];
		try {
			for (const slot of slots) {
				lanes.push(
					await createAySharedTimelineExportLane(
						this,
						project,
						slot.songIndex,
						session,
						onProgress
					)
				);
			}
			const leaderSong = project.songs[slots[0]!.songIndex];
			if (!leaderSong) throw new Error('Song is empty');
			const buffers = await this.renderSession(
				project,
				lanes,
				session,
				leaderSong,
				loopCount,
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

	private async renderIndependentSlots(
		project: Project,
		slots: readonly SharedTimelineExportSlot[],
		plan: IndependentPlaybackPlan,
		loopCount: number,
		onProgress?: (progress: number, message: string) => void,
		options?: RenderOptions
	): Promise<SharedTimelineExportResult[]> {
		const lanes: SharedTimelineExportLaneHandle[] = [];
		const timelines: OfflineSharedTimeline[] = [];
		const resourceCache = new Map<string, unknown>();
		try {
			for (const { songIndex } of slots) {
				const songProject = projectForSong(project, songIndex);
				const session = {
					...this.buildSession(songProject, options?.separateChannels ?? false, {
						...options,
						startPatternOrderIndex: undefined
					}),
					resourceCache
				};
				lanes.push(
					await createAySharedTimelineExportLane(
						this,
						songProject,
						songIndex,
						session,
						onProgress
					)
				);
				timelines.push(session.sharedTimeline as OfflineSharedTimeline);
			}
			const totalTicks = plan.firstPassTicks + (loopCount - 1) * plan.loopTicks;
			const buffers = await renderOfflineSharedTimeline({
				lanes,
				timeline: timelines[0]!,
				independent: { timelines, totalTicks },
				sampleRate: SAMPLE_RATE,
				loopCount: 1,
				totalRows: totalTicks,
				onProgress
			});
			onProgress?.(100, 'Rendering complete');
			return lanes.map((lane, index) => ({
				songIndex: lane.songIndex,
				channels: buffers[index]!
			}));
		} finally {
			for (const lane of lanes) lane.release();
		}
	}

	async render(
		sourceProject: Project,
		songIndex: number,
		onProgress?: (progress: number, message: string) => void,
		options?: RenderOptions
	): Promise<Float32Array[]> {
		const project = projectForSong(sourceProject, songIndex);
		const song = project.songs[songIndex];
		if (!song?.patterns?.length) throw new Error('Song is empty');
		const loopCount = Math.max(1, options?.loopCount ?? 1);
		const session = this.buildSession(project, options?.separateChannels ?? false, options);
		const lane = await createAySharedTimelineExportLane(
			this,
			project,
			songIndex,
			session,
			onProgress
		);
		try {
			const buffers = await this.renderSession(project, [lane], session, song, loopCount, onProgress);
			return buffers[0]!;
		} finally {
			lane.release();
		}
	}
}
