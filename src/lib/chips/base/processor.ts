import type { Chip } from '../types';
import type { Pattern, Instrument } from '../../models/song';
import type { Table } from '../../models/project';
import type { ChipSettings } from '../../services/audio/chip-settings';
import type { PlaybackCarryState } from '../../services/audio/play-from-position';
import type { ChipPlaybackDebugState, ChipPlaybackDebugUpdate } from './playback-debug';

export interface SettingsSubscriber {
	subscribeToSettings(chipSettings: ChipSettings): void;
	unsubscribeFromSettings(): void;
}

export interface TuningTableSupport {
	sendInitTuningTable(tuningTable: number[]): void;
}

export interface InstrumentSupport {
	sendInitInstruments(instruments: Instrument[]): void;
}

export interface PreviewNoteSupport {
	playPreviewRow(
		pattern: Pattern,
		rowIndex: number,
		instrument?: Instrument,
		channelIndex?: number
	): void;
	stopPreviewNote(channel?: number): void;
	releasePreviewNote(channel?: number): void;
}

export interface VirtualChannelSupport {
	sendVirtualChannelConfig(
		virtualChannelMap: Record<number, number>,
		hwChannelCount: number,
		virtualChannelRoles?: Record<number, Record<number, string>>
	): void;
}

export interface PlaybackMonitorSupport {
	setWaveformCallback(callback: (channels: Float32Array[]) => void): void;
	setChannelLevelsCallback(callback: (levels: number[]) => void): void;
	setChannelDebugCallback(callback: (state: ChipPlaybackDebugState) => void): void;
	setChannelDebugUpdateCallback(callback: (update: ChipPlaybackDebugUpdate) => void): void;
}

export interface ChipProcessor extends PreviewNoteSupport, VirtualChannelSupport {
	readonly chip: Chip;
	readonly slots: readonly ProcessorSlot[];
	play(initialSpeed?: number): void;
	playFromRow(
		row: number,
		patternOrderIndex?: number,
		speed?: number | null,
		carry?: PlaybackCarryState | null,
		loopTicks?: number
	): void;
	stop(): void;
	updateOrder(order: number[], loopPointId: number, independent?: boolean): void;
	sendInitPattern(pattern: Pattern, patternOrderIndex: number): void;
	sendRequestedPattern(pattern: Pattern, patternOrderIndex: number): void;
	sendInitTables(tables: Table[]): void;
	setCallbacks(
		onPositionUpdate: (currentRow: number, currentPatternOrderIndex?: number) => void,
		onPatternRequest: (patternOrderIndex: number) => void
	): void;
	isAudioNodeAvailable(): boolean;
	sendInitSpeed(speed: number): void;
	updateParameter(parameter: string, value: unknown): void;
	setChannelMute(channelIndex: number, muted: boolean): void;
	changePatternDuringPlayback(
		row: number,
		patternOrderIndex: number,
		pattern?: Pattern,
		speed?: number | null
	): void;
}

export interface SlotProcessor
	extends ChipProcessor,
		TuningTableSupport,
		InstrumentSupport,
		SettingsSubscriber,
		PlaybackMonitorSupport {
	bindChipIndex(index: number): void;
	acceptWorkletPayload(data: unknown): void;
	initialize(wasmBuffer: ArrayBuffer, audioNode: AudioWorkletNode): void;
}

export interface ProcessorSlot {
	processor: SlotProcessor;
	settingsScope: string;
}
