import type { CommandDelayStyle } from '../../models/command-delay-style';
import type { Pattern } from '../../models/song';
import type { OfflineSharedTimeline } from '../base/offline-shared-timeline-render';

export type YmfmPlayerState = {
	currentPattern: Pattern | null;
	setPattern(pattern: Pattern): void;
	timeline: OfflineSharedTimeline;
	setClockRate(clockRate: number): void;
	setTuningTable(table: number[]): void;
	setCommandDelayStyle(style: CommandDelayStyle): void;
	setInstruments(instruments: unknown[]): void;
	setTables(tables: unknown[]): void;
	setIntFrequency(frequency: number, sampleRate: number): void;
	setPatternOrder(order: number[], loopPointId: number): void;
	setSpeed(speed: number): void;
	setTempo(tempo: number): void;
	updateSamplesPerTick(sampleRate: number): void;
	resizeChannels(count: number): void;
};

export type YmfmPatternProcessor<RegisterState> = {
	parsePatternRow(pattern: Pattern, row: number, registerState: RegisterState): void;
	processSpeedTable(): void;
	processTrackerTick(registerState: RegisterState): void;
};

export type YmfmPlayer<RegisterState> = {
	state: YmfmPlayerState;
	patternProcessor: YmfmPatternProcessor<RegisterState>;
	registerState: RegisterState;
	hardwareState(): RegisterState;
};
