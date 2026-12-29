import type { CommandDelayStyle } from '../../models/command-delay-style';

export interface AyumiWasmExports {
	memory: WebAssembly.Memory;
	malloc(size: number): number;
	free(ptr: number): void;
	ayumi_struct_size?: () => number;
	ayumi_configure(
		ptr: number,
		isYm: number,
		chipFrequency: number,
		sampleRate: number,
		isSt: number
	): void;
	ayumi_set_pan(ptr: number, channel: number, pan: number, isEqp: number): void;
}

export type TimerEffectRegisterState = {
	enabled?: boolean;
	kind?: number;
	pwmMode?: number;
	period?: number;
	periodLow?: number;
	baseVolume?: number;
	baseTonePeriod?: number;
	fmOffsetMode?: 'semitone' | 'period' | number;
	waveform?: number[];
	waveformLoop?: number;
	resetPhase?: boolean;
};

export type HardwareSidState = {
	enabled: boolean;
	pwm: boolean;
	period: number;
	periodLow: number;
	baseVolume: number;
	waveform: number[];
	waveformLoop: number;
	resetPhase?: boolean;
};

export interface AyPlaybackTimeline {
	currentTick: number;
	currentRow: number;
	currentPatternOrderIndex: number;
	patternOrder: number[];
	intFrequency: number;
	songEnded: boolean;
	tickAccumulator: number;
	tickStep: number;
	advancePosition(leaderPatternLength: number): boolean;
}

export interface AyTrackerState {
	readonly timeline: AyPlaybackTimeline;
	currentPattern:
		| {
				id: number;
				length: number;
				channels?: Array<{
					rows?: Array<{
						note?: { name?: number };
						effects?: Array<{ effect?: number } | null>;
					}>;
				}>;
		  }
		| undefined;
	channelInstruments: number[];
	channelSoundEnabled: boolean[];
	channelMuted: boolean[];
	channelCurrentNotes: number[];
	currentTuningTable: number[];
	tuningLimitsOf: (channelIndex: number) => { lowest: number; highest: number };
	instruments: Array<{ sampleData?: number[] }>;
	channelPortamentoActive?: boolean[];
	channelSamplePositions?: number[];
	channelSamplePhase?: number[];
	aymFrequency: number;
	pt3Mode: boolean;
	envelopePitchDithering: boolean;
	advancePosition(leaderPatternLength?: number): boolean;
	setPattern(pattern: NonNullable<AyTrackerState['currentPattern']>): void;
	setPatternOrder(order: number[], loopPointId?: number): void;
	setSpeed(speed: number): void;
	setTempo(tempo: number): void;
	setTuningTable(table: number[]): void;
	setCommandDelayStyle(style: CommandDelayStyle): void;
	setInstruments(instruments: readonly unknown[]): void;
	setTables(tables: readonly unknown[]): void;
	setAymFrequency(frequency: number): void;
	setWasmModule(wasm: AyumiWasmExports, ayumiPtr: number, wasmBuffer: ArrayBuffer): void;
	setIntFrequency(frequency: number, sampleRate: number): void;
	updateSamplesPerTick(sampleRate: number): void;
	setChipVariant?(variant: string): void;
	setStMixing?(enabled: boolean): void;
}

export interface AyRegisterChannel {
	tone: number;
	volume: number;
	mixer: { tone: boolean; noise: boolean; envelope: boolean };
	sid?: HardwareSidState;
	timerEffects?: {
		sid?: TimerEffectRegisterState;
		syncbuzzer?: TimerEffectRegisterState;
		fm?: TimerEffectRegisterState;
		envFm?: TimerEffectRegisterState;
	};
}

export interface AyRegisterState {
	channels: AyRegisterChannel[];
	noise: number;
	envelopePeriod: number;
	envelopeShape: number;
	forceEnvelopeShapeWrite: boolean;
	reset(): void;
}

export interface AyVirtualMixer {
	configure(
		virtualChannelMap: Record<number, number>,
		hardwareChannelCount: number,
		roles: unknown
	): void;
	hasVirtualChannels(): boolean;
	merge(registerState: AyRegisterState, state: AyTrackerState): AyRegisterState;
	getHardwareChannelIndex(channelIndex: number): number;
}

export interface AyumiEngine {
	reset(): void;
	applyRegisterState(registerState: AyRegisterState): void;
	process(): void;
	removeDC(): void;
	applySampleSidVolume(channelIndex: number, volumeLevel: number): void;
	dispose?(): void;
}

export interface AyAudioDriver {
	resetChannelMixerState(): void;
	resizeChannels?(count: number): void;
	getEffectiveTone(state: AyTrackerState, channelIndex: number): number;
	updateSamplePlayback(
		state: AyTrackerState,
		registerState: AyRegisterState,
		engine: AyumiEngine,
		outputSampleRate: number,
		resolveChannelIndex?: (channelIndex: number) => number
	): void;
}

export interface AyPatternProcessor {
	parsePatternRow(
		pattern: {
			id: number;
			length: number;
			channels?: Array<{
				rows?: Array<{
					note?: { name?: number };
					effects?: Array<{ effect?: number } | null>;
				}>;
			}>;
		},
		rowIndex: number,
		registerState: AyRegisterState
	): void;
	processSpeedTable(): void;
	processTrackerTick(registerState: AyRegisterState): void;
}

export interface AySampleInstrument {
	sampleData?: number[];
}

export type AySamplePositionStep = { active: boolean; volume: number };

export interface AyTrackerModules {
	AyumiState: new (channelCount?: number, sharedTimeline?: unknown) => AyTrackerState;
	TrackerPatternProcessor: new (
		state: AyTrackerState,
		driver: AyAudioDriver,
		port: { postMessage?: (...args: unknown[]) => void }
	) => AyPatternProcessor;
	AYAudioDriver: new (channelCount?: number) => AyAudioDriver;
	AYChipRegisterState: new (channelCount?: number) => AyRegisterState;
	VirtualChannelMixer: new () => AyVirtualMixer;
	instrumentHasSample?: (instrument: AySampleInstrument | null | undefined) => boolean;
	advanceSamplePosition?: (
		state: AyTrackerState,
		channelIndex: number,
		instrument: AySampleInstrument | null | undefined,
		outputSampleRate: number,
		effectiveTone?: number
	) => AySamplePositionStep;
}
