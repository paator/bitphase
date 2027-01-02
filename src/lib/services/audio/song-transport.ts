import type { ChipSchema } from '../../chips/base/schema';
import { partLanes, partPattern } from '../../chips/composite/part-lanes';
import type { Pattern } from '../../models/song';
import type { Table } from '../../models/project';
import { getHardwareChannelIndex } from '../../models/virtual-channels';
import { PatternPass } from '../playback/pattern-pass';
import type { PlayFromRowOptions } from './audio-service';
import { collectPlaybackCarry, type PlaybackCarryState } from './play-from-position';
import { findLastSpeedCommand } from './playback-speed';

export interface PlaybackFollow {
	armAt(orderIndex: number, row: number): void;
	discardPending(): void;
	cancelSeek(): void;
	clearGate(): void;
}

export interface SongTransportTarget {
	audioReady: boolean;
	hasPattern: boolean;
	playing: boolean;
	orderIndex: number;
	row: number;
	stop(): void;
	playFromRow(
		row: number,
		orderIndex: number,
		getSpeed: ((chipIndex: number) => number | null) | undefined,
		options: PlayFromRowOptions
	): void;
	initPlayback(): void;
	initPlayPattern(): void;
	getSpeedForChip?: (chipIndex: number) => number | null;
	getSpeedForPlayPattern?: (chipIndex: number) => number | null;
	fallbackSpeed: (chipIndex: number) => number | null;
	buildCarry(orderIndex: number, startRow: number): PlayFromRowOptions;
	follow: PlaybackFollow;
	playPatternBacktrackOrderIndex(): number;
	markPlaying(): void;
}

const AUDIO_UNAVAILABLE = 'Audio processor not available or not initialized';
const NO_PATTERN = 'No pattern selected';

export function transportPlayFromPosition(
	target: SongTransportTarget,
	orderIndex: number,
	row: number
): boolean {
	target.follow.armAt(orderIndex, row);
	if (target.playing) target.stop();
	return transportPlayFromCursor(target);
}

export function transportPlayFromCursor(target: SongTransportTarget): boolean {
	if (!target.audioReady) {
		console.warn(AUDIO_UNAVAILABLE);
		return false;
	}

	try {
		if (!target.hasPattern) {
			console.warn(NO_PATTERN);
			return false;
		}

		target.initPlayback();
		target.follow.discardPending();
		target.markPlaying();
		target.playFromRow(
			target.row,
			target.orderIndex,
			target.getSpeedForChip,
			target.buildCarry(target.orderIndex, target.row)
		);
		return true;
	} catch (error) {
		console.error('Error during playback from cursor:', error);
		target.stop();
		return false;
	}
}

export function transportPlayPattern(target: SongTransportTarget): boolean {
	if (!target.audioReady) {
		console.warn(AUDIO_UNAVAILABLE);
		return false;
	}

	try {
		if (!target.hasPattern) {
			console.warn(NO_PATTERN);
			return false;
		}

		target.initPlayPattern();
		target.follow.discardPending();
		target.follow.clearGate();
		const orderIndex = target.playPatternBacktrackOrderIndex();
		target.markPlaying();
		target.playFromRow(
			0,
			0,
			target.getSpeedForPlayPattern ?? target.getSpeedForChip,
			target.buildCarry(orderIndex, 0)
		);
		return true;
	} catch (error) {
		console.error('Error during play pattern:', error);
		target.stop();
		return false;
	}
}

export function transportTogglePlayback(target: SongTransportTarget): boolean {
	if (!target.audioReady) {
		console.warn(AUDIO_UNAVAILABLE);
		return false;
	}

	try {
		if (target.playing) return false;
		if (!target.hasPattern) {
			console.warn(NO_PATTERN);
			return false;
		}

		target.initPlayback();
		target.follow.discardPending();
		target.markPlaying();
		target.playFromRow(
			0,
			target.orderIndex,
			target.getSpeedForChip ?? target.fallbackSpeed,
			target.buildCarry(target.orderIndex, 0)
		);
		return true;
	} catch (error) {
		console.error('Error during playback toggle:', error);
		target.stop();
		return false;
	}
}

export function transportPause(target: SongTransportTarget): void {
	target.follow.cancelSeek();
	target.stop();
	target.follow.clearGate();
}

export type CarryChip = {
	schema?: ChipSchema;
	virtualChannelMap: Record<number, number>;
	patternById: (patternId: number) => Pattern | undefined;
};

function mergeSpeedCarry(
	carry: PlaybackCarryState | null,
	patternsBySong: Pattern[][],
	patternOrder: number[],
	tables: Table[],
	orderIndex: number,
	startRow: number,
	chipIndex: number
): PlaybackCarryState | null {
	const speedState = findLastSpeedCommand(
		patternsBySong,
		patternOrder,
		orderIndex,
		startRow - 1,
		tables
	);
	if (!speedState) return carry;
	const next: PlaybackCarryState = carry ? { ...carry } : {};
	if (speedState.speed !== undefined) next.speed = speedState.speed;
	if (chipIndex === speedState.ownerChipIndex) {
		next.speedTable = speedState.speedTable;
		next.speedTablePosition = speedState.speedTablePosition;
	} else {
		delete next.speedTable;
		delete next.speedTablePosition;
	}
	return next;
}

function carryForChip(
	chip: CarryChip | undefined,
	patternsBySong: Pattern[][],
	patternOrder: number[],
	tables: Table[],
	orderIndex: number,
	startRow: number,
	chipIndex: number
): PlaybackCarryState | null {
	if (!chip?.schema) {
		return mergeSpeedCarry(
			null,
			patternsBySong,
			patternOrder,
			tables,
			orderIndex,
			startRow,
			chipIndex
		);
	}
	const schema = chip.schema;
	if (schema.parts) {
		const lanes = partLanes(schema, chip.virtualChannelMap);
		const songPatterns = patternsBySong[chipIndex] ?? [];
		const patternsByPart = patternsBySong.toSpliced(
			chipIndex,
			1,
			...lanes.map((lane) => songPatterns.map((pattern) => partPattern(pattern, lane)))
		);
		return {
			parts: lanes.map((lane, index) =>
				carryForChip(
					{
						schema: lane.schema,
						virtualChannelMap: lane.virtualChannelMap,
						patternById: (id) => {
							const pattern = chip.patternById(id);
							return pattern && partPattern(pattern, lane);
						}
					},
					patternsByPart,
					patternOrder,
					tables,
					orderIndex,
					startRow,
					chipIndex + index
				)
			)
		};
	}
	return mergeSpeedCarry(
		collectPlaybackCarry(
			patternOrder,
			(id) => chip.patternById(id),
			orderIndex,
			startRow,
			schema,
			tables,
			(logicalIndex) =>
				getHardwareChannelIndex(logicalIndex, schema.channelLabels, chip.virtualChannelMap),
			PatternPass.allBefore(orderIndex, patternOrder, patternsBySong)
		),
		patternsBySong,
		patternOrder,
		tables,
		orderIndex,
		startRow,
		chipIndex
	);
}

export function buildSongCarryOptions(input: {
	chips: CarryChip[];
	patternsBySong: Pattern[][];
	patternOrder: number[];
	tables: Table[];
	orderIndex: number;
	startRow: number;
	focusChipIndex: number;
}): PlayFromRowOptions {
	const { chips, patternsBySong, patternOrder, tables, orderIndex, startRow, focusChipIndex } =
		input;
	if (chips.length > 1) {
		return {
			getCarryForChip: (chipIndex: number) =>
				carryForChip(
					chips[chipIndex],
					patternsBySong,
					patternOrder,
					tables,
					orderIndex,
					startRow,
					chipIndex
				)
		};
	}
	return {
		carry: carryForChip(
			chips[0],
			patternsBySong,
			patternOrder,
			tables,
			orderIndex,
			startRow,
			focusChipIndex
		)
	};
}
