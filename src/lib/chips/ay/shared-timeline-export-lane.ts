import type { Project } from '../../models/project';
import type { Pattern } from '../../models/song';
import type {
	AyAudioDriver,
	AyPatternProcessor,
	AyRegisterState,
	AyTrackerState,
	AyumiEngine,
	AyumiWasmExports,
	AyVirtualMixer
} from './tracker-runtime';
import type {
	SharedTimelineExportBuildSession,
	SharedTimelineExportLaneHandle
} from '../base/renderer';
import { AYUMI_AUDIO_SLOT_KIND } from './audio-slot-kind';
import { ayStereoSettings, type AyStereoSettings } from './song-settings';
import {
	AYUMI_STRUCT_CHANNEL_OUT_OFFSET,
	AYUMI_STRUCT_LEFT_OFFSET,
	AYUMI_STRUCT_RIGHT_OFFSET
} from './ayumi-constants';
import { getTotalVirtualChannelCount } from '../../models/virtual-channels';
import { appendStemSample, stemBufferCount } from '../base/stem-samples';
import type { AYChipRenderer } from './renderer';

const SAMPLE_RATE = 44100;
const TONE_CHANNELS = 3;

type AyExportLaneContext = {
	songIndex: number;
	state: AyTrackerState;
	patternProcessor: AyPatternProcessor;
	audioDriver: AyAudioDriver;
	ayumiEngine: AyumiEngine;
	registerState: AyRegisterState;
	mixer: AyVirtualMixer;
	ayumiPtr: number;
	patterns: Pattern[];
	wasm: AyumiWasmExports;
	separateChannels: boolean;
	panGains: { left: number; right: number }[] | null;
	disableDcFilter: boolean;
};

type AyWasmBundle = {
	wasm: AyumiWasmExports;
	wasmBuffer: ArrayBuffer;
	modules: Awaited<ReturnType<AYChipRenderer['loadProcessorModules']>>;
	getPanSettingsForLayout: (layout: string) => { channel: number; pan: number; isEqp: number }[];
	panGainsForSong: (settings: AyStereoSettings) => {
		left: number;
		right: number;
	}[];
};

async function loadAyWasmBundle(
	renderer: AYChipRenderer,
	session: SharedTimelineExportBuildSession,
	onProgress?: (progress: number, message: string) => void
): Promise<AyWasmBundle> {
	const cached = session.resourceCache?.get(AYUMI_AUDIO_SLOT_KIND) as AyWasmBundle | undefined;
	if (cached) return cached;

	const wasmBundle = await renderer.loadWasmModule(onProgress);
	const { getPanSettingsForLayout, panGainsForSong } = await renderer.loader.loadModule<{
		getPanSettingsForLayout: (layout: string) => { channel: number; pan: number; isEqp: number }[];
		panGainsForSong: (settings: { stMixing: boolean; stereoLayout: string }) => {
			left: number;
			right: number;
		}[];
	}>('ay/ayumi-constants.js');
	const modules = await renderer.loadProcessorModules(onProgress);
	const bundle: AyWasmBundle = {
		wasm: wasmBundle.wasm,
		wasmBuffer: wasmBundle.wasmBuffer,
		modules,
		getPanSettingsForLayout,
		panGainsForSong
	};
	session.resourceCache?.set(AYUMI_AUDIO_SLOT_KIND, bundle);
	return bundle;
}

function createAyLaneHandle(
	context: AyExportLaneContext,
	renderer: AYChipRenderer
): SharedTimelineExportLaneHandle {
	const {
		songIndex,
		state,
		patternProcessor,
		audioDriver,
		ayumiEngine,
		registerState,
		mixer,
		ayumiPtr,
		patterns,
		wasm,
		separateChannels,
		panGains,
		disableDcFilter
	} = context;
	const stereo = panGains != null;

	return {
		songIndex,
		audioSlotKind: AYUMI_AUDIO_SLOT_KIND,
		separateChannels,
		getLeaderPatternRowCount() {
			const length = state.currentPattern?.length ?? 0;
			return length > 0 ? length : 0;
		},
		runSharedPlaybackQuantum() {
			if (!state.currentPattern?.length) return;
			const tl = state.timeline;
			if (tl.currentTick === 0) {
				patternProcessor.parsePatternRow(
					state.currentPattern,
					tl.currentRow,
					registerState
				);
				patternProcessor.processSpeedTable();
			}
			patternProcessor.processTrackerTick(registerState);
			if (mixer.hasVirtualChannels()) {
				ayumiEngine.applyRegisterState(mixer.merge(registerState, state));
				registerState.forceEnvelopeShapeWrite = false;
			} else {
				ayumiEngine.applyRegisterState(registerState);
			}
		},
		onPatternOrderAdvanced(needsChange) {
			if (!needsChange) return;
			const index = state.timeline.currentPatternOrderIndex;
			if (index < patterns.length) {
				state.currentPattern = patterns[index]!;
			}
		},
		createChannelBuffers() {
			return Array.from(
				{ length: stemBufferCount(TONE_CHANNELS, stereo) },
				() => [] as number[]
			);
		},
		captureSample() {
			audioDriver.updateSamplePlayback(
				state,
				registerState,
				ayumiEngine,
				SAMPLE_RATE,
				(channelIndex: number) =>
					renderer.resolveSampleAyumiChannel(mixer, channelIndex)
			);
			ayumiEngine.process();
			if (!disableDcFilter) ayumiEngine.removeDC();

			const leftOffset = ayumiPtr + AYUMI_STRUCT_LEFT_OFFSET;
			const rightOffset = ayumiPtr + AYUMI_STRUCT_RIGHT_OFFSET;
			const left = new Float64Array(wasm.memory.buffer, leftOffset, 1)[0];
			const right = new Float64Array(wasm.memory.buffer, rightOffset, 1)[0];

			if (separateChannels) {
				const channels: number[] = [];
				for (let ch = 0; ch < TONE_CHANNELS; ch++) {
					const offset = ayumiPtr + AYUMI_STRUCT_CHANNEL_OUT_OFFSET + ch * 8;
					const value = new Float64Array(wasm.memory.buffer, offset, 1)[0];
					const gain = panGains?.[ch] ?? { left: 1, right: 1 };
					appendStemSample(
						channels,
						stereo,
						value,
						value * gain.left,
						value * gain.right
					);
				}
				return { left, right, channels };
			}

			return { left, right };
		},
		release() {
			wasm.free(ayumiPtr);
		}
	};
}

export async function createAySharedTimelineExportLane(
	renderer: AYChipRenderer,
	project: Project,
	songIndex: number,
	session: SharedTimelineExportBuildSession,
	onProgress?: (progress: number, message: string) => void
): Promise<SharedTimelineExportLaneHandle> {
	const song = project.songs[songIndex];
	if (!song?.patterns?.length) {
		throw new Error('Song is empty');
	}

	const { wasm, wasmBuffer, modules, getPanSettingsForLayout, panGainsForSong } =
		await loadAyWasmBundle(renderer, session, onProgress);
	const {
		AyumiState,
		TrackerPatternProcessor,
		AYAudioDriver,
		AyumiEngine,
		AYChipRegisterState,
		VirtualChannelMixer
	} = modules;

	const ayumiPtr = renderer.initializeAyumi(wasm, song, getPanSettingsForLayout);
	const virtualChannelMap: Record<number, number> = song.virtualChannelMap ?? {};
	const hasVirtual = Object.values(virtualChannelMap).some((count: number) => count > 1);
	const totalChannelCount = hasVirtual
		? getTotalVirtualChannelCount(TONE_CHANNELS, virtualChannelMap)
		: TONE_CHANNELS;

	const ownsTimeline = session.sharedTimeline == null;
	const state = ownsTimeline
		? new AyumiState(totalChannelCount)
		: new AyumiState(totalChannelCount, session.sharedTimeline);
	if (ownsTimeline) {
		session.sharedTimeline = state.timeline;
	}

	renderer.applyAyExportLaneSetup(
		state,
		song,
		project,
		wasm,
		ayumiPtr,
		wasmBuffer,
		ownsTimeline
	);

	const audioDriver = new AYAudioDriver(totalChannelCount);
	const ayumiEngine = new AyumiEngine(wasm, ayumiPtr);
	const registerState = new AYChipRegisterState(totalChannelCount);
	const mixer = new VirtualChannelMixer();
	if (hasVirtual) {
		mixer.configure(virtualChannelMap, TONE_CHANNELS, song.virtualChannelRoles ?? {});
	}
	const patternProcessor = new TrackerPatternProcessor(state, audioDriver, {
		postMessage: () => {}
	});

	renderer.syncExportEngineRegisterState(
		audioDriver,
		ayumiEngine,
		registerState,
		mixer,
		state
	);

	const patterns = renderer.getPatterns(song, session.patternOrder);
	if (patterns.length === 0) {
		wasm.free(ayumiPtr);
		throw new Error('No patterns found');
	}

	state.currentPattern = patterns[session.startOrderIndex]!;
	state.timeline.currentPatternOrderIndex = session.startOrderIndex;
	if (ownsTimeline) {
		state.timeline.tickAccumulator = 1.0;
	}

	return createAyLaneHandle(
		{
			songIndex,
			state,
			patternProcessor,
			audioDriver,
			ayumiEngine,
			registerState,
			mixer,
			ayumiPtr,
			patterns,
			wasm,
			separateChannels: session.separateChannels,
			disableDcFilter: session.disableDcFilter === true,
			panGains:
				session.separateChannels && session.stereo === true
					? panGainsForSong(ayStereoSettings(song))
					: null
		},
		renderer
	);
}
