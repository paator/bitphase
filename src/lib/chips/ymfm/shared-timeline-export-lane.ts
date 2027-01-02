import type { Project } from '../../models/project';
import type { Pattern, Song } from '../../models/song';
import { filterInstrumentsForChip } from '../../services/instrument/instrument-filter';
import type {
	SharedTimelineExportBuildSession,
	SharedTimelineExportLaneHandle
} from '../base/renderer';
import type { ResourceLoader } from '../base/resource-loader';
import { appendStemSample, stemBufferCount } from '../base/stem-samples';
import type { YmfmPlayer, YmfmPlayerState } from './player';
import type { YmfmPlayerSource } from './runtime';

export const YMFM_EXPORT_SAMPLE_RATE = 44100;
const DEFAULT_SPEED = 3;
const DEFAULT_INTERRUPT_FREQUENCY = 50;

export type YmfmExportEngine<RegisterState> = {
	exportVoices: ArrayLike<number>;
	apply(registerState: RegisterState): void;
	generate(): number;
	dispose(): void;
};

export type YmfmExportEngineOptions = { sampleRate: number; separateVoices: boolean };

export type YmfmExportChip<RegisterState> = {
	createPlayer(source: YmfmPlayerSource): YmfmPlayer<RegisterState>;
	createEngine(
		wasm: WebAssembly.Exports,
		song: Song,
		options: YmfmExportEngineOptions
	): YmfmExportEngine<RegisterState>;
};

export type YmfmExportLaneDefinition<RegisterState> = {
	chipType: string;
	chipName: string;
	audioSlotKind: string;
	channelCount(song: Song): number;
	loadChip(loader: ResourceLoader): Promise<YmfmExportChip<RegisterState>>;
};

export type YmfmExportLaneFactory = (
	loader: ResourceLoader,
	project: Project,
	songIndex: number,
	session: SharedTimelineExportBuildSession,
	onProgress?: (progress: number, message: string) => void
) => Promise<SharedTimelineExportLaneHandle>;

type YmfmExportResources<RegisterState> = {
	wasm: WebAssembly.Exports;
	chip: YmfmExportChip<RegisterState>;
};

async function loadExportResources<RegisterState>(
	{ chipName, audioSlotKind, loadChip }: YmfmExportLaneDefinition<RegisterState>,
	loader: ResourceLoader,
	session: SharedTimelineExportBuildSession,
	onProgress?: (progress: number, message: string) => void
): Promise<YmfmExportResources<RegisterState>> {
	const cached = session.resourceCache?.get(audioSlotKind) as
		| YmfmExportResources<RegisterState>
		| undefined;
	if (cached) return cached;
	onProgress?.(0, `Loading ${chipName} emulator...`);
	const [chip, { ymfmWasmImports }, wasmBuffer] = await Promise.all([
		loadChip(loader),
		loader.loadModule<{ ymfmWasmImports: () => WebAssembly.Imports }>(
			'ymfm/ymfm-wasm-imports.js'
		),
		loader.loadWasm('ymfm/ymfm.wasm')
	]);
	const { instance } = await WebAssembly.instantiate(wasmBuffer, ymfmWasmImports());
	const resources = { wasm: instance.exports, chip };
	session.resourceCache?.set(audioSlotKind, resources);
	return resources;
}

function startTimeline(state: YmfmPlayerState, project: Project, songIndex: number): void {
	const interruptFrequency = project.songs[songIndex]!.interruptFrequency;
	state.setIntFrequency(
		interruptFrequency || DEFAULT_INTERRUPT_FREQUENCY,
		YMFM_EXPORT_SAMPLE_RATE
	);
	state.setPatternOrder(
		project.patternOrder?.length ? project.patternOrder : [0],
		project.loopPointId || 0
	);
	state.setSpeed(project.initialSpeed > 0 ? project.initialSpeed : DEFAULT_SPEED);
	state.setTempo(project.tempo ?? 0);
	state.updateSamplesPerTick(YMFM_EXPORT_SAMPLE_RATE);
	state.timeline.tickAccumulator = 1;
}

export function createYmfmExportLaneFactory<RegisterState>(
	definition: YmfmExportLaneDefinition<RegisterState>
): YmfmExportLaneFactory {
	return (...lane) => createExportLane(definition, ...lane);
}

async function createExportLane<RegisterState>(
	definition: YmfmExportLaneDefinition<RegisterState>,
	loader: ResourceLoader,
	project: Project,
	songIndex: number,
	session: SharedTimelineExportBuildSession,
	onProgress?: (progress: number, message: string) => void
): Promise<SharedTimelineExportLaneHandle> {
	const song = project.songs[songIndex];
	if (!song?.patterns?.length) throw new Error('Song is empty');
	const patterns = session.patternOrder.flatMap(
		(id): Pattern | Pattern[] => song.patterns.find((pattern) => pattern.id === id) ?? []
	);
	const firstPattern = patterns[session.startOrderIndex];
	if (!firstPattern) throw new Error('No patterns found');

	const { wasm, chip } = await loadExportResources(definition, loader, session, onProgress);
	const player = chip.createPlayer({
		song,
		instruments: filterInstrumentsForChip(
			project.instruments,
			song.chipType ?? definition.chipType
		),
		tables: project.tables,
		sharedTimeline: session.sharedTimeline
	});
	const { state, patternProcessor, registerState } = player;
	if (session.sharedTimeline == null) {
		session.sharedTimeline = state.timeline;
		startTimeline(state, project, songIndex);
	}
	state.currentPattern = firstPattern;
	state.timeline.currentPatternOrderIndex = session.startOrderIndex;

	const { separateChannels } = session;
	const stereo = separateChannels && session.stereo === true;
	const channelCount = definition.channelCount(song);
	const engine = chip.createEngine(wasm, song, {
		sampleRate: YMFM_EXPORT_SAMPLE_RATE,
		separateVoices: separateChannels
	});

	return {
		songIndex,
		audioSlotKind: definition.audioSlotKind,
		separateChannels,
		getLeaderPatternRowCount: () => state.currentPattern?.length ?? 0,
		runSharedPlaybackQuantum() {
			if (!state.currentPattern?.length) return;
			const { currentTick, currentRow } = state.timeline;
			if (currentTick === 0) {
				patternProcessor.parsePatternRow(state.currentPattern, currentRow, registerState);
				patternProcessor.processSpeedTable();
			}
			patternProcessor.processTrackerTick(registerState);
			engine.apply(player.hardwareState());
		},
		onPatternOrderAdvanced(needsChange) {
			const pattern = patterns[state.timeline.currentPatternOrderIndex];
			if (needsChange && pattern) state.setPattern(pattern);
		},
		createChannelBuffers: () =>
			Array.from({ length: stemBufferCount(channelCount, stereo) }, (): number[] => []),
		captureSample() {
			const mix = engine.generate();
			if (!separateChannels) return { left: mix, right: mix };
			const channels: number[] = [];
			for (let channel = 0; channel < channelCount; channel++) {
				const sample = engine.exportVoices[channel] ?? 0;
				appendStemSample(channels, stereo, sample, sample, sample);
			}
			return { left: mix, right: mix, channels };
		},
		release: () => engine.dispose()
	};
}
