import type { Chip } from '../types';
import type { Pattern, Instrument } from '../../models/song';
import type { Table } from '../../models/project';
import { COMMAND_DELAY_STYLE_SETTING } from '../../models/command-delay-style';
import type { ProcessorSlot, SlotProcessor } from './processor';
import type { ChipPlaybackDebugState, ChipPlaybackDebugUpdate } from './playback-debug';
import type { ChipSettings } from '../../services/audio/chip-settings';
import type { PlaybackCarryState } from '../../services/audio/play-from-position';
import {
	MixerWorkletBridge,
	type MixerChipCommand,
	type WorkletInstrumentPayload
} from '../../services/audio/mixer-worklet-bridge';

export type ParameterHandler = (value: unknown) => void;

export type WorkletMacro = {
	values: (boolean | number | string)[];
	loop: number;
	release?: number;
};

export function copyMacroForWorklet(macro: WorkletMacro): WorkletMacro {
	return {
		values: [...macro.values],
		loop: macro.loop,
		...(typeof macro.release === 'number' && macro.release >= 0
			? { release: macro.release }
			: {})
	};
}

export function copyMacrosForWorklet(
	macros: Record<string, WorkletMacro> | undefined
): Record<string, WorkletMacro> | undefined {
	return macros
		? Object.fromEntries(
				Object.entries(macros).map(([id, macro]) => [id, copyMacroForWorklet(macro)])
			)
		: undefined;
}

export function onNumber(handler: (value: number) => void): ParameterHandler {
	return (value) => {
		if (typeof value === 'number') handler(value);
	};
}

export function onString(handler: (value: string) => void): ParameterHandler {
	return (value) => {
		if (typeof value === 'string') handler(value);
	};
}

export function onBoolean(handler: (value: boolean) => void): ParameterHandler {
	return (value) => {
		if (typeof value === 'boolean') handler(value);
	};
}

export abstract class MixerWorkletChipProcessor<TChipCommand extends MixerChipCommand = never>
	implements SlotProcessor
{
	readonly chip: Chip;
	readonly slots: readonly ProcessorSlot[];
	protected readonly bridge: MixerWorkletBridge<TChipCommand>;
	private settingsUnsubscribers: (() => void)[] = [];
	private handlers: Readonly<Record<string, ParameterHandler>> | null = null;

	constructor(chip: Chip) {
		this.chip = chip;
		this.slots = [{ processor: this, settingsScope: chip.type }];
		this.bridge = new MixerWorkletBridge<TChipCommand>(chip);
	}

	protected abstract parameterHandlers(): Readonly<Record<string, ParameterHandler>>;

	protected abstract sanitizeInstrument(instrument: Instrument): WorkletInstrumentPayload;

	private get parameterHandlerMap(): Readonly<Record<string, ParameterHandler>> {
		this.handlers ??= this.parameterHandlers();
		return this.handlers;
	}

	bindChipIndex(index: number): void {
		this.bridge.bindChipIndex(index);
	}

	subscribeToSettings(chipSettings: ChipSettings): void {
		const handlers: Record<string, ParameterHandler> = {
			...this.parameterHandlerMap,
			[COMMAND_DELAY_STYLE_SETTING]: onString((value) =>
				this.sendUpdateCommandDelayStyle(value)
			),
			tuningTable: (value) => {
				if (Array.isArray(value) && value.length > 0) {
					this.sendInitTuningTable(value as number[]);
				}
			}
		};
		for (const [key, handler] of Object.entries(handlers)) {
			this.settingsUnsubscribers.push(chipSettings.subscribe(key, handler));
		}
	}

	unsubscribeFromSettings(): void {
		for (const unsubscribe of this.settingsUnsubscribers) {
			unsubscribe();
		}
		this.settingsUnsubscribers = [];
	}

	initialize(wasmBuffer: ArrayBuffer, audioNode: AudioWorkletNode): void {
		if (!wasmBuffer || wasmBuffer.byteLength === 0) {
			throw new Error('WASM buffer not available or empty');
		}
		this.bridge.attachNode(audioNode);
		this.bridge.postInitCommand({ type: 'init', wasmBuffer });
		this.bridge.flushCommandQueue();
	}

	acceptWorkletPayload(data: unknown): void {
		this.bridge.acceptWorkletPayload(data);
	}

	setCallbacks(
		onPositionUpdate: (currentRow: number, currentPatternOrderIndex?: number) => void,
		onPatternRequest: (patternOrderIndex: number) => void
	): void {
		this.bridge.setCallbacks(onPositionUpdate, onPatternRequest);
	}

	setWaveformCallback(callback: (channels: Float32Array[]) => void): void {
		this.bridge.setWaveformCallback(callback);
	}

	setChannelLevelsCallback(callback: (levels: number[]) => void): void {
		this.bridge.setChannelLevelsCallback(callback);
	}

	setChannelDebugCallback(callback: (state: ChipPlaybackDebugState) => void): void {
		this.bridge.setChannelDebugCallback(callback);
	}

	setChannelDebugUpdateCallback(callback: (update: ChipPlaybackDebugUpdate) => void): void {
		this.bridge.setChannelDebugUpdateCallback(callback);
	}

	play(initialSpeed?: number): void {
		this.bridge.sendCommand({ type: 'play', initialSpeed });
	}

	playFromRow(
		row: number,
		patternOrderIndex?: number,
		speed?: number | null,
		carry?: PlaybackCarryState | null,
		loopTicks?: number
	): void {
		this.bridge.sendCommand({
			type: 'play_from_row',
			row,
			patternOrderIndex,
			speed,
			carry,
			loopTicks
		});
	}

	stop(): void {
		this.bridge.sendCommand({ type: 'stop' });
	}

	updateOrder(order: number[], loopPointId: number, independent?: boolean): void {
		this.bridge.sendCommand({
			type: 'update_order',
			order: Array.from(order),
			loopPointId,
			independent
		});
	}

	sendInitPattern(pattern: Pattern, patternOrderIndex: number): void {
		this.bridge.sendCommand({ type: 'init_pattern', pattern, patternOrderIndex });
	}

	sendInitTuningTable(tuningTable: number[]): void {
		this.bridge.sendCommand({ type: 'init_tuning_table', tuningTable });
	}

	sendInitSpeed(speed: number): void {
		this.bridge.sendCommand({ type: 'init_speed', speed });
	}

	sendInitTables(tables: Table[]): void {
		const sanitized: Table[] = tables.map((table) => ({
			id: table.id,
			rows: Array.from(table.rows),
			loop: table.loop,
			name: table.name,
			additive: table.additive
		}));
		this.bridge.sendCommand({ type: 'init_tables', tables: sanitized });
	}

	sendInitInstruments(instruments: Instrument[]): void {
		this.bridge.sendCommand({
			type: 'init_instruments',
			instruments: instruments.map((instrument) => this.sanitizeInstrument(instrument))
		});
	}

	sendRequestedPattern(pattern: Pattern, patternOrderIndex: number): void {
		this.bridge.sendCommand({ type: 'set_pattern_data', pattern, patternOrderIndex });
	}

	changePatternDuringPlayback(
		row: number,
		patternOrderIndex: number,
		pattern?: Pattern,
		speed?: number | null
	): void {
		this.bridge.sendCommand({
			type: 'change_pattern_during_playback',
			row,
			patternOrderIndex,
			pattern,
			speed
		});
	}

	playPreviewRow(
		pattern: Pattern,
		rowIndex: number,
		instrument?: Instrument,
		channelIndex?: number
	): void {
		this.bridge.sendCommand({
			type: 'preview_row',
			pattern,
			rowIndex,
			instrument: instrument ? this.sanitizeInstrument(instrument) : undefined,
			channelIndex
		});
	}

	stopPreviewNote(channel?: number): void {
		this.bridge.sendCommand({ type: 'stop_preview', channel });
	}

	releasePreviewNote(channel?: number): void {
		this.bridge.sendCommand({ type: 'release_preview', channel });
	}

	sendVirtualChannelConfig(
		virtualChannelMap: Record<number, number>,
		hwChannelCount: number,
		virtualChannelRoles?: Record<number, Record<number, string>>
	): void {
		this.bridge.sendCommand({
			type: 'set_virtual_channel_config',
			virtualChannelMap,
			hwChannelCount,
			virtualChannelRoles: virtualChannelRoles ?? {}
		});
	}

	sendUpdateIntFrequency(intFrequency: number): void {
		this.bridge.sendCommand({ type: 'update_int_frequency', intFrequency });
	}

	sendUpdateTempo(tempo: number): void {
		this.bridge.sendCommand({ type: 'update_tempo', tempo });
	}

	sendUpdateCommandDelayStyle(commandDelayStyle: string): void {
		this.bridge.sendCommand({ type: 'update_command_delay_style', commandDelayStyle });
	}

	updateParameter(parameter: string, value: unknown): void {
		this.parameterHandlerMap[parameter]?.(value);
	}

	setChannelMute(channelIndex: number, muted: boolean): void {
		this.bridge.sendCommand({ type: 'set_channel_mute', channelIndex, muted });
	}

	isAudioNodeAvailable(): boolean {
		return this.bridge.isAudioNodeAvailable();
	}
}
