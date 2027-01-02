import { Pattern, type Channel } from '../../models/song';
import {
	logicalColumnForHardwareChannel,
	type VirtualChannelRoleMap
} from '../../models/virtual-channels';
import type { ChipSchema } from '../base/schema';

export interface PartLane {
	schema: ChipSchema;
	start: number;
	end: number;
	virtualChannelMap: Record<number, number>;
}

function partEntries<T>(
	source: Readonly<Record<number, T>>,
	firstChannel: number,
	channelCount: number
): Record<number, T> {
	return Object.fromEntries(
		Object.entries(source)
			.map(([key, value]) => [Number(key) - firstChannel, value] as const)
			.filter(([channel]) => channel >= 0 && channel < channelCount)
	);
}

export function partLanes(
	whole: ChipSchema,
	virtualChannelMap: Record<number, number> = {}
): PartLane[] {
	const { channelLabels, parts = [{ schema: whole, firstChannel: 0 }] } = whole;
	return parts.map(({ schema, firstChannel }, index) => {
		const lastChannel = firstChannel + schema.channelLabels.length;
		const column = (channel: number) =>
			logicalColumnForHardwareChannel(channel, virtualChannelMap, channelLabels.length);
		return {
			schema,
			start: column(firstChannel),
			end: index === parts.length - 1 ? Infinity : column(lastChannel),
			virtualChannelMap: partEntries(
				virtualChannelMap,
				firstChannel,
				schema.channelLabels.length
			)
		};
	});
}

export function partRoles(
	{ parts = [] }: Pick<ChipSchema, 'parts'>,
	roles: VirtualChannelRoleMap
): VirtualChannelRoleMap[] {
	return parts.map(({ schema, firstChannel }) =>
		partEntries(roles, firstChannel, schema.channelLabels.length)
	);
}

export function joinPartEntries<T>(
	{ parts = [] }: Pick<ChipSchema, 'parts'>,
	entries: readonly Readonly<Record<number, T>>[]
): Record<number, T> {
	return Object.fromEntries(
		parts.flatMap(({ firstChannel }, index) =>
			Object.entries(entries[index] ?? {}).map(([key, value]) => [
				Number(key) + firstChannel,
				value
			])
		)
	);
}

export function laneIndexOf(lanes: readonly PartLane[], channelIndex: number): number {
	return Math.max(
		0,
		lanes.findIndex(({ end }) => channelIndex < end)
	);
}

export function partPattern(pattern: Pattern, { schema, start, end }: PartLane): Pattern {
	return {
		id: pattern.id,
		length: pattern.length,
		channels: pattern.channels.slice(start, end),
		patternRows: schema.globalFields ? pattern.patternRows : pattern.patternRows.map(() => ({}))
	};
}

export function joinPartPatterns(
	parts: readonly Pattern[],
	{ parts: schemaParts = [] }: Pick<ChipSchema, 'parts'>
): Pattern {
	const [{ id, length }] = parts as [Pattern];
	const channels: Channel[] = parts.flatMap((part) => part.channels);
	const globals = parts.filter((_, index) => schemaParts[index]?.schema.globalFields);
	const patternRows = Array.from({ length }, (_, row) =>
		Object.assign({}, ...globals.map((part) => part.patternRows[row]))
	);
	return Object.assign(Object.create(Pattern.prototype), { id, length, channels, patternRows });
}
