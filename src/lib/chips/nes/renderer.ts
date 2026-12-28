import type { CommandDelayStyle } from '../../models/command-delay-style';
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
import { createNesSharedTimelineExportLane } from './shared-timeline-export-lane';
import { NES_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { exportRowTotal } from '../base/render-sample-limit';
import {
	renderOfflineSharedTimeline,
	type OfflineSharedTimeline
} from '../base/offline-shared-timeline-render';
import type { ResourceLoader } from '../base/resource-loader';
import { BrowserResourceLoader } from '../base/resource-loader';
import { filterInstrumentsForChip } from '../../services/instrument/instrument-filter';
import { NES_NTSC_CPU_FREQUENCY } from './schema';

const SAMPLE_RATE = 44100;
const DEFAULT_SPEED = 6;
const DEFAULT_INTERRUPT_FREQUENCY = 50;

export type NesSlotLane = {
	songIndex: number;
	song: {
		patterns: Pattern[];
		chipType?: string;
		chipVariant?: string;
		chipFrequency?: number;
		interruptFrequency?: number;
		tuningTable: number[];
		commandDelayStyle: CommandDelayStyle;
	};
	state: {
		currentPattern: Pattern | null;
		timeline: {
			intFrequency: number;
			tickAccumulator: number;
			tickStep: number;
			currentTick: number;
			currentSpeed: number;
			currentRow: number;
			currentPatternOrderIndex: number;
			patternOrder: number[];
			loopPointId: number;
			songEnded: boolean;
		};
		advancePosition: (leaderPatternLength?: number) => boolean;
		setPattern: (pattern: Pattern) => void;
	};
	patternProcessor: {
		parsePatternRow: (pattern: Pattern, rowIndex: number, registerState: unknown) => void;
		processSpeedTable: () => void;
		processTrackerTick: (registerState: unknown) => void;
	};
	audioDriver: {
		processInstruments: (state: unknown, registerState: unknown) => void;
		advancePulseWidthTable: (state: unknown) => void;
		advanceSweepTable: (state: unknown) => void;
		advanceDeltaCounterTable: (state: unknown) => void;
		syncSweepTableRegisterState: (state: unknown, registerState: unknown) => void;
	};
	apuEngine: {
		applyRegisterState: (registerState: unknown) => void;
		process: (sampleRate: number) => { left: number; right: number };
		getExportChannelSamples: () => number[];
		setCpuFrequency: (frequency: number) => void;
		setChipVariant: (variant: string) => void;
		dispose: () => void;
	};
	registerState: unknown;
	patterns: Pattern[];
	apuPtr: number;
	dmcPtr: number;
};

export class NESChipRenderer implements ChipRenderer {
	loader: ResourceLoader;
	private readonly binding: ChipRendererBinding;

	constructor(loader?: ResourceLoader, binding?: ChipRendererBinding) {
		this.loader = loader ?? new BrowserResourceLoader();
		this.binding = binding ?? {
			chipType: 'nes',
			audioSlotKind: NES_AUDIO_SLOT_KIND
		};
	}

	async loadWasmModule(
		onProgress?: (progress: number, message: string) => void
	): Promise<{ wasm: Record<string, unknown>; wasmBuffer: ArrayBuffer }> {
		onProgress?.(0, 'Loading WASM module...');
		const wasmBuffer = await this.loader.loadWasm('nes/nes_apu.wasm');
		onProgress?.(10, 'Instantiating WASM...');
		const result = await WebAssembly.instantiate(wasmBuffer, {
			env: { emscripten_notify_memory_growth: () => {} }
		});
		return { wasm: result.instance.exports as Record<string, unknown>, wasmBuffer };
	}

	async loadProcessorModules(
		onProgress?: (progress: number, message: string) => void
	): Promise<{
		NesState: new (sharedTimeline?: unknown) => NesSlotLane['state'];
		TrackerPatternProcessor: new (
			state: unknown,
			driver: unknown,
			port: { postMessage?: (...args: unknown[]) => void }
		) => NesSlotLane['patternProcessor'];
		NesAudioDriver: new () => NesSlotLane['audioDriver'];
		createNesApuEngine: (wasm: Record<string, unknown>) => {
			engine: NesSlotLane['apuEngine'];
			apuPtr: number;
			dmcPtr: number;
		};
		NesChipRegisterState: new (channelCount?: number) => unknown;
	}> {
		onProgress?.(20, 'Loading processor modules...');
		const { default: NesState } = await this.loader.loadModule<{
			default: new (...args: unknown[]) => unknown;
		}>('nes/nes-state.js');
		onProgress?.(30, 'Loading pattern processor...');
		const { default: TrackerPatternProcessor } = await this.loader.loadModule<{
			default: new (...args: unknown[]) => unknown;
		}>('tracker/tracker-pattern-processor.js');
		onProgress?.(40, 'Loading audio driver...');
		const { default: NesAudioDriver } = await this.loader.loadModule<{
			default: new () => unknown;
		}>('nes/nes-audio-driver.js');
		const { createNesApuEngine } = await this.loader.loadModule<{
			createNesApuEngine: (wasm: Record<string, unknown>) => {
				engine: NesSlotLane['apuEngine'];
				apuPtr: number;
				dmcPtr: number;
			};
		}>('nes/nes-apu-engine.js');
		const { default: NesChipRegisterState } = await this.loader.loadModule<{
			default: new (channelCount?: number) => unknown;
		}>('nes/nes-chip-register-state.js');

		return {
			NesState: NesState as new (sharedTimeline?: unknown) => NesSlotLane['state'],
			TrackerPatternProcessor: TrackerPatternProcessor as new (
				state: unknown,
				driver: unknown,
				port: { postMessage?: (...args: unknown[]) => void }
			) => NesSlotLane['patternProcessor'],
			NesAudioDriver: NesAudioDriver as new () => NesSlotLane['audioDriver'],
			createNesApuEngine,
			NesChipRegisterState
		};
	}

	setupExportState(
		state: NesSlotLane['state'],
		song: NesSlotLane['song'],
		project: Project,
		wasm: Record<string, unknown>,
		apuPtr: number,
		dmcPtr: number,
		wasmBuffer: ArrayBuffer,
		ownsSharedPlaybackTimeline: boolean
	): void {
		const configured = state as NesSlotLane['state'] & {
			setWasmModule: (
				wasm: unknown,
				apuPtr: number,
				dmcPtr: number,
				wasmBuffer: ArrayBuffer
			) => void;
			setCpuFrequency: (frequency: number) => void;
			setChipVariant: (variant: string) => void;
			setTuningTable: (table: number[]) => void;
			setCommandDelayStyle: (style: CommandDelayStyle) => void;
			setInstruments: (instruments: unknown[]) => void;
			setTables: (tables: unknown[]) => void;
			setIntFrequency: (frequency: number, sampleRate: number) => void;
			setPatternOrder: (order: number[], loopPointId: number) => void;
			setSpeed: (speed: number) => void;
			setTempo: (tempo: number) => void;
			updateSamplesPerTick: (sampleRate: number) => void;
		};
		configured.setWasmModule(wasm, apuPtr, dmcPtr, wasmBuffer);
		configured.setCpuFrequency(song.chipFrequency ?? NES_NTSC_CPU_FREQUENCY);
		configured.setChipVariant(song.chipVariant ?? 'NTSC');
		configured.setTuningTable(song.tuningTable);
		configured.setCommandDelayStyle(song.commandDelayStyle);
		configured.setInstruments(filterInstrumentsForChip(project.instruments, song.chipType ?? 'nes'));
		configured.setTables(project.tables);
		if (ownsSharedPlaybackTimeline) {
			configured.setIntFrequency(
				song.interruptFrequency ?? DEFAULT_INTERRUPT_FREQUENCY,
				SAMPLE_RATE
			);
			configured.setPatternOrder(project.patternOrder || [0], project.loopPointId || 0);
			configured.setSpeed(project.initialSpeed || DEFAULT_SPEED);
			configured.setTempo(project.tempo ?? 0);
			configured.updateSamplesPerTick(SAMPLE_RATE);
		}
	}

	getPatterns(song: NesSlotLane['song'], patternOrder: number[]): Pattern[] {
		const patterns: Pattern[] = [];
		for (const patternId of patternOrder) {
			const pattern = song.patterns.find((p) => p.id === patternId);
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

	freeWasmPointers(wasm: Record<string, unknown>, apuPtr: number, dmcPtr: number): void {
		const free = wasm.free as ((ptr: number) => void) | undefined;
		if (!free) return;
		try {
			free(apuPtr);
			free(dmcPtr);
		} catch {
			/* ignore */
		}
	}

	createSharedTimelineExportLane(
		project: Project,
		songIndex: number,
		session: SharedTimelineExportBuildSession,
		onProgress?: (progress: number, message: string) => void
	): Promise<SharedTimelineExportLaneHandle> {
		return createNesSharedTimelineExportLane(this, project, songIndex, session, onProgress);
	}

	async renderSharedTimelineSlots(
		project: Project,
		slots: readonly SharedTimelineExportSlot[],
		onProgress?: (progress: number, message: string) => void,
		options?: RenderOptions
	): Promise<SharedTimelineExportResult[]> {
		assertSharedTimelineSlotsForChip(slots, this.binding);
		const loopCount = Math.max(1, options?.loopCount ?? 1);
		const session = this.buildSession(project, options?.separateChannels ?? false, options);
		const lanes: SharedTimelineExportLaneHandle[] = [];
		try {
			for (const slot of slots) {
				lanes.push(
					await createNesSharedTimelineExportLane(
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

	async render(
		project: Project,
		songIndex: number,
		onProgress?: (progress: number, message: string) => void,
		options?: RenderOptions
	): Promise<Float32Array[]> {
		const song = project.songs[songIndex];
		if (!song?.patterns?.length) throw new Error('Song is empty');
		const loopCount = Math.max(1, options?.loopCount ?? 1);
		const session = this.buildSession(project, options?.separateChannels ?? false, options);
		const lane = await createNesSharedTimelineExportLane(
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
