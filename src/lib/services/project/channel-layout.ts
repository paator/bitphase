import { resolveSchemaForSettings, type ChipSchema } from '../../chips/base/schema';
import { Channel, NoteName, Pattern, type Row, type Song } from '../../models/song';
import {
	computeEffectiveChannelLabels,
	getVirtualChannelGroups,
	type VirtualChannelRoleMap
} from '../../models/virtual-channels';

export type ChannelLayoutChange = {
	/** Labels of the hardware channels that go away */
	removedLabels: string[];
	losesContent: boolean;
	patterns: Pattern[];
	virtualChannelMap: Record<number, number>;
	virtualChannelRoles: VirtualChannelRoleMap;
};

export function settingChangesChannels(
	schema: ChipSchema,
	song: Song,
	key: string,
	value: unknown
): boolean {
	const current = song.getSchema() ?? schema;
	const next = resolveSchemaForSettings(schema, { ...song.settingValues(), [key]: value });
	return next.channelLabels !== current.channelLabels;
}

/** Empty fields hold 0, and a typed zero is stored as -1 */
function rowHasContent(row: Row, valueKeys: readonly string[]): boolean {
	return (
		row.note.name !== NoteName.None ||
		row.effects.some(Boolean) ||
		valueKeys.some((key) => Boolean(row[key]))
	);
}

function channelHasContent(channel: Channel | undefined, schema: ChipSchema): boolean {
	const valueKeys = Object.keys(schema.fields).filter(
		(key) => key !== 'note' && key !== 'effect'
	);
	return channel?.rows.some((row) => rowHasContent(row, valueKeys)) ?? false;
}

/**
 * Works out what a song looks like with other hardware channels. Channels that both layouts have
 * keep their rows and virtual channels, and new ones start empty.
 */
export function planChannelLayoutChange(
	song: Song,
	patterns: readonly Pattern[],
	schema: ChipSchema,
	key: string,
	value: unknown
): ChannelLayoutChange {
	const current = song.getSchema() ?? schema;
	const next = resolveSchemaForSettings(schema, { ...song.settingValues(), [key]: value });
	const groups = getVirtualChannelGroups(current.channelLabels, song.virtualChannelMap);
	const removed = groups.filter((group) => !next.channelLabels.includes(group.hardwareLabel));

	const virtualChannelMap: Record<number, number> = {};
	const virtualChannelRoles: VirtualChannelRoleMap = {};
	const sources: number[] = [];
	next.channelLabels.forEach((label, hardware) => {
		const group = groups.find((candidate) => candidate.hardwareLabel === label);
		if (!group) {
			sources.push(-1);
			return;
		}
		sources.push(...group.virtualChannelIndices);
		const count = group.virtualChannelIndices.length;
		if (count > 1) virtualChannelMap[hardware] = count;
		const roles = song.virtualChannelRoles[group.hardwareChannelIndex];
		if (roles) virtualChannelRoles[hardware] = { ...roles };
	});

	const labels = computeEffectiveChannelLabels(next.channelLabels, virtualChannelMap);
	return {
		removedLabels: removed.map((group) => group.hardwareLabel),
		losesContent: patterns.some((pattern) =>
			removed.some((group) =>
				group.virtualChannelIndices.some((index) =>
					channelHasContent(pattern.channels[index], current)
				)
			)
		),
		patterns: patterns.map((pattern) => {
			const changed = new Pattern(pattern.id, pattern.length, next, labels);
			changed.patternRows = pattern.patternRows;
			changed.channels.forEach((channel, index) => {
				const source = pattern.channels[sources[index]!];
				if (!source) return;
				channel.rows = source.rows;
				channel.effectColumnCount = source.effectColumnCount;
			});
			return changed;
		}),
		virtualChannelMap,
		virtualChannelRoles
	};
}
