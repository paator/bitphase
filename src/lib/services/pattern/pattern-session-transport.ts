import type { ChipSchema } from '../../chips/base/schema';
import type { Pattern } from '../../models/song';
import type { Table } from '../../models/project';
import {
	buildSongCarryOptions,
	type PlaybackFollow,
	type SongTransportTarget
} from '../audio/song-transport';
import type { PlayFromRowOptions } from '../audio/audio-service';

export interface PatternSessionCarryInput {
	singleChip: boolean;
	songIndex: number;
	patternsBySong: Pattern[][];
	patternOrder: number[];
	tables: Table[];
	orderIndex: number;
	startRow: number;
	focusSchema: ChipSchema;
	focusVirtualChannelMap: Record<number, number>;
	focusPatternById: (patternId: number) => Pattern | undefined;
	chips: Array<{
		schema: ChipSchema;
		virtualChannelMap: Record<number, number>;
		patternById: (patternId: number) => Pattern | undefined;
	}>;
}

export function buildPatternSessionCarry(input: PatternSessionCarryInput): PlayFromRowOptions {
	return buildSongCarryOptions({
		patternsBySong: input.patternsBySong,
		patternOrder: input.patternOrder,
		tables: input.tables,
		orderIndex: input.orderIndex,
		startRow: input.startRow,
		focusChipIndex: input.songIndex,
		chips: input.singleChip
			? [
					{
						schema: input.focusSchema,
						virtualChannelMap: input.focusVirtualChannelMap,
						patternById: input.focusPatternById
					}
				]
			: input.chips
	});
}

export interface PatternSessionTransportHost {
	audioReady(): boolean;
	hasPattern(): boolean;
	playing(): boolean;
	orderIndex(): number;
	row(): number;
	stop(): void;
	playFromRow: SongTransportTarget['playFromRow'];
	initPlayback(): void;
	initPlayPattern(): void;
	getSpeedForChip?: SongTransportTarget['getSpeedForChip'];
	getSpeedForPlayPattern?: SongTransportTarget['getSpeedForPlayPattern'];
	fallbackSpeed(): number | null;
	buildCarry(orderIndex: number, startRow: number): PlayFromRowOptions;
	follow: PlaybackFollow;
	playPatternBacktrackOrderIndex(): number;
}

export function createPatternSessionTransport(
	host: PatternSessionTransportHost
): SongTransportTarget {
	return {
		get audioReady() {
			return host.audioReady();
		},
		get hasPattern() {
			return host.hasPattern();
		},
		get playing() {
			return host.playing();
		},
		get orderIndex() {
			return host.orderIndex();
		},
		get row() {
			return host.row();
		},
		stop: () => host.stop(),
		playFromRow: (row, order, getSpeed, options) =>
			host.playFromRow(row, order, getSpeed, options),
		initPlayback: () => host.initPlayback(),
		initPlayPattern: () => host.initPlayPattern(),
		getSpeedForChip: host.getSpeedForChip,
		getSpeedForPlayPattern: host.getSpeedForPlayPattern,
		fallbackSpeed: () => host.fallbackSpeed(),
		buildCarry: (orderIndex, startRow) => host.buildCarry(orderIndex, startRow),
		follow: host.follow,
		playPatternBacktrackOrderIndex: () => host.playPatternBacktrackOrderIndex(),
		markPlaying: () => {}
	};
}
