import type { Project } from '../../models/project';
import type { Pattern } from '../../models/song';
import { filterInstrumentsForChip } from '../../services/instrument/instrument-filter';
import type {
	SharedTimelineExportBuildSession,
	SharedTimelineExportLaneHandle
} from '../base/renderer';
import type { ResourceLoader } from '../base/resource-loader';
import { appendStemSample, stemBufferCount } from '../base/stem-samples';
import { OPLL_AUDIO_SLOT_KIND } from './audio-slot-kind';
import {
	createOpllPlayer,
	loadOpllRuntimeModules,
	opllClockRate,
	type OpllPlayer,
	type OpllRegisterState,
	type OpllRuntimeModules
} from './runtime';
import { isOpllDrumMode, opllHardwareChannelCount } from './schema';

export const OPLL_EXPORT_SAMPLE_RATE = 44100;
const DEFAULT_SPEED = 3;
const DEFAULT_INTERRUPT_FREQUENCY = 50;

type OpllExportEngine = {
	exportVoices: ArrayLike<number>;
	setDrumMode(enabled: boolean): void;
	apply(registerState: OpllRegisterState): void;
	generate(): number;
	dispose(): void;
};

type OpllExportResources = {
	wasm: WebAssembly.Exports;
	modules: OpllRuntimeModules;
	OpllSoundEngine: new (
		wasm: WebAssembly.Exports,
		options: { clockRate: number; sampleRate: number; separateVoices: boolean }
	) => OpllExportEngine;
};

async function loadExportResources(
	loader: ResourceLoader,
	session: SharedTimelineExportBuildSession,
	onProgress?: (progress: number, message: string) => void
): Promise<OpllExportResources> {
	const cached = session.resourceCache?.get(OPLL_AUDIO_SLOT_KIND) as
		| OpllExportResources
		| undefined;
	if (cached) return cached;
	onProgress?.(0, 'Loading YM2413 (MSX-MUSIC/FM-PAC, WIP) emulator...');
	const [modules, { OpllSoundEngine }, { opllWasmImports }, wasmBuffer] = await Promise.all([
		loadOpllRuntimeModules((path) => loader.loadModule(path)),
		loader.loadModule<Pick<OpllExportResources, 'OpllSoundEngine'>>('opll/opll-engine.js'),
		loader.loadModule<{ opllWasmImports: () => WebAssembly.Imports }>(
			'opll/opll-wasm-imports.js'
		),
		loader.loadWasm('ymfm/ymfm.wasm')
	]);
	const { instance } = await WebAssembly.instantiate(wasmBuffer, opllWasmImports());
	const resources = { wasm: instance.exports, modules, OpllSoundEngine };
	session.resourceCache?.set(OPLL_AUDIO_SLOT_KIND, resources);
	return resources;
}

function startTimeline(player: OpllPlayer, project: Project, songIndex: number): void {
	const { state } = player;
	const interruptFrequency = project.songs[songIndex]!.interruptFrequency;
	state.setIntFrequency(
		interruptFrequency || DEFAULT_INTERRUPT_FREQUENCY,
		OPLL_EXPORT_SAMPLE_RATE
	);
	state.setPatternOrder(
		project.patternOrder?.length ? project.patternOrder : [0],
		project.loopPointId || 0
	);
	state.setSpeed(project.initialSpeed > 0 ? project.initialSpeed : DEFAULT_SPEED);
	state.setTempo(project.tempo ?? 0);
	state.updateSamplesPerTick(OPLL_EXPORT_SAMPLE_RATE);
	state.timeline.tickAccumulator = 1;
}

export async function createOpllSharedTimelineExportLane(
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

	const { wasm, modules, OpllSoundEngine } = await loadExportResources(
		loader,
		session,
		onProgress
	);
	const player = createOpllPlayer(
		modules,
		song,
		filterInstrumentsForChip(project.instruments, song.chipType ?? 'opll'),
		project.tables,
		session.sharedTimeline
	);
	const { state, patternProcessor, registerState } = player;
	if (session.sharedTimeline == null) {
		session.sharedTimeline = state.timeline;
		startTimeline(player, project, songIndex);
	}
	state.currentPattern = firstPattern;
	state.timeline.currentPatternOrderIndex = session.startOrderIndex;

	const { separateChannels } = session;
	const stereo = separateChannels && session.stereo === true;
	const channelCount = opllHardwareChannelCount(song);
	const engine = new OpllSoundEngine(wasm, {
		clockRate: opllClockRate(song),
		sampleRate: OPLL_EXPORT_SAMPLE_RATE,
		separateVoices: separateChannels
	});
	engine.setDrumMode(isOpllDrumMode(song));

	return {
		songIndex,
		audioSlotKind: OPLL_AUDIO_SLOT_KIND,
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
			if (needsChange && pattern) state.currentPattern = pattern;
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
