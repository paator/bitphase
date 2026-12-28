import type { Pattern } from '../../models/song';
import type { Table } from '../../models/project';
import type { Chip } from '../../chips/types';
import type {
	ChipPlaybackDebugState,
	ChipPlaybackDebugUpdate
} from '../../chips/base/playback-debug';
import type { PlaybackCarryState } from './play-from-position';

export type WorkletInstrumentPayload = {
	id: string;
	chipType: string;
	name: string;
};

export type MixerWorkletIncomingMessage =
	| {
			type: 'position_update';
			chipIndex?: number;
			currentRow: number;
			currentPatternOrderIndex?: number;
	  }
	| {
			type: 'request_pattern';
			chipIndex?: number;
			patternOrderIndex: number;
	  }
	| {
			type: 'channel_waveform';
			chipIndex?: number;
			channels: Float32Array[];
	  }
	| {
			type: 'channel_levels';
			chipIndex?: number;
			levels: number[];
	  }
	| ({ type: 'channel_debug'; chipIndex?: number } & ChipPlaybackDebugUpdate)
	| ({ type: 'channel_debug_update'; chipIndex?: number } & ChipPlaybackDebugUpdate);

const INCOMING_MESSAGE_TYPES: ReadonlySet<string> = new Set<MixerWorkletIncomingMessage['type']>([
	'position_update',
	'request_pattern',
	'channel_waveform',
	'channel_levels',
	'channel_debug',
	'channel_debug_update'
]);

export type MixerChipCommand = { readonly type: string };

type MixerInitCommand = { type: 'init'; wasmBuffer: ArrayBuffer };

export type MixerSlotCommand =
	| { type: 'play'; initialSpeed?: number }
	| {
			type: 'play_from_row';
			row: number;
			patternOrderIndex?: number;
			speed?: number | null;
			carry?: PlaybackCarryState | null;
			loopTicks?: number;
	  }
	| { type: 'stop' }
	| { type: 'update_order'; order: number[]; loopPointId: number; independent?: boolean }
	| { type: 'init_pattern'; pattern: Pattern; patternOrderIndex: number }
	| { type: 'init_tuning_table'; tuningTable: number[] }
	| { type: 'init_speed'; speed: number }
	| { type: 'set_pattern_data'; pattern: Pattern; patternOrderIndex: number }
	| { type: 'init_tables'; tables: Table[] }
	| { type: 'init_instruments'; instruments: WorkletInstrumentPayload[] }
	| { type: 'update_int_frequency'; intFrequency: number }
	| { type: 'update_tempo'; tempo: number }
	| { type: 'update_command_delay_style'; commandDelayStyle: string }
	| { type: 'set_channel_mute'; channelIndex: number; muted: boolean }
	| {
			type: 'change_pattern_during_playback';
			row: number;
			patternOrderIndex?: number;
			pattern?: Pattern;
			speed?: number | null;
	  }
	| {
			type: 'preview_row';
			pattern: Pattern;
			rowIndex: number;
			instrument?: WorkletInstrumentPayload;
			channelIndex?: number;
	  }
	| { type: 'stop_preview'; channel?: number }
	| { type: 'release_preview'; channel?: number }
	| {
			type: 'set_virtual_channel_config';
			virtualChannelMap: Record<number, number>;
			hwChannelCount: number;
			virtualChannelRoles?: Record<number, Record<number, string>>;
	  };

export class MixerWorkletBridge<TChipCommand extends MixerChipCommand = never> {
	audioNode: AudioWorkletNode | null = null;
	private _chipIndex = 0;
	private onPositionUpdate?: (currentRow: number, currentPatternOrderIndex?: number) => void;
	private onPatternRequest?: (patternOrderIndex: number) => void;
	private waveformCallback?: (channels: Float32Array[]) => void;
	private channelLevelsCallback?: (levels: number[]) => void;
	private channelDebugCallback?: (state: ChipPlaybackDebugState) => void;
	private channelDebugUpdateCallback?: (update: ChipPlaybackDebugUpdate) => void;
	private readonly commandQueue: (MixerSlotCommand | TChipCommand)[] = [];

	constructor(private readonly slotKindSource: Pick<Chip, 'audioSlotKind'>) {}

	bindChipIndex(index: number): void {
		this._chipIndex = index;
	}

	setCallbacks(
		onPositionUpdate: (currentRow: number, currentPatternOrderIndex?: number) => void,
		onPatternRequest: (patternOrderIndex: number) => void
	): void {
		this.onPositionUpdate = onPositionUpdate;
		this.onPatternRequest = onPatternRequest;
	}

	setWaveformCallback(callback: (channels: Float32Array[]) => void): void {
		this.waveformCallback = callback;
	}

	setChannelLevelsCallback(callback: (levels: number[]) => void): void {
		this.channelLevelsCallback = callback;
	}

	setChannelDebugCallback(callback: (state: ChipPlaybackDebugState) => void): void {
		this.channelDebugCallback = callback;
	}

	setChannelDebugUpdateCallback(callback: (update: ChipPlaybackDebugUpdate) => void): void {
		this.channelDebugUpdateCallback = callback;
	}

	acceptWorkletPayload(data: unknown): void {
		if (typeof data !== 'object' || data === null || !('type' in data)) {
			return;
		}
		const msgType = (data as { type: unknown }).type;
		if (typeof msgType !== 'string' || !INCOMING_MESSAGE_TYPES.has(msgType)) {
			return;
		}
		const message = data as MixerWorkletIncomingMessage;
		switch (message.type) {
			case 'position_update':
				this.onPositionUpdate?.(message.currentRow, message.currentPatternOrderIndex);
				break;
			case 'request_pattern':
				this.onPatternRequest?.(message.patternOrderIndex);
				break;
			case 'channel_waveform':
				this.waveformCallback?.(message.channels);
				break;
			case 'channel_levels':
				this.channelLevelsCallback?.(message.levels);
				break;
			case 'channel_debug':
				this.channelDebugCallback?.({
					series: message.series ?? {},
					channelInstrumentIndex: message.channelInstrumentIndex ?? [],
					registers: message.registers ?? []
				});
				break;
			case 'channel_debug_update':
				this.channelDebugUpdateCallback?.(debugUpdateFrom(message));
				break;
		}
	}

	wrapOutgoing(command: MixerSlotCommand | TChipCommand): unknown {
		const serial = JSON.parse(JSON.stringify(command)) as Record<string, unknown>;
		return { chipIndex: this._chipIndex, ...serial };
	}

	sendCommand(command: MixerSlotCommand | TChipCommand): void {
		if (!this.audioNode) {
			this.commandQueue.push(command);
			return;
		}
		this.audioNode.port.postMessage(this.wrapOutgoing(command));
	}

	attachNode(audioNode: AudioWorkletNode): void {
		this.audioNode = audioNode;
	}

	postInitCommand(init: MixerInitCommand): void {
		if (!this.audioNode) {
			return;
		}
		this.audioNode.port.postMessage({
			chipIndex: this._chipIndex,
			slotKind: this.slotKindSource.audioSlotKind,
			type: init.type,
			wasmBuffer: init.wasmBuffer
		});
	}

	flushCommandQueue(): void {
		if (!this.audioNode) {
			return;
		}
		while (this.commandQueue.length > 0) {
			const queued = this.commandQueue.shift();
			if (queued) {
				this.audioNode.port.postMessage(this.wrapOutgoing(queued));
			}
		}
	}

	isAudioNodeAvailable(): boolean {
		return this.audioNode !== null;
	}
}

function debugUpdateFrom(update: ChipPlaybackDebugUpdate): ChipPlaybackDebugUpdate {
	return {
		...(update.series ? { series: update.series } : {}),
		...(update.channelInstrumentIndex
			? { channelInstrumentIndex: update.channelInstrumentIndex }
			: {}),
		...(update.registers ? { registers: update.registers } : {})
	};
}
