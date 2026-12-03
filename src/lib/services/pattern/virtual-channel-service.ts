import { schemaForChip } from '../../chips/chip-schemas';
import { Pattern, Channel, type Song } from '../../models/song';
import { PatternService } from './pattern-service';
import type { ChipSchema } from '../../chips/base/schema';
import {
	clampVirtualChannelCount,
	cloneVirtualChannelRoles,
	computeEffectiveChannelLabels,
	formatVirtualChannelLabel,
	MAX_VIRTUAL_CHANNELS_PER_HARDWARE_CHANNEL,
	shiftVirtualChannelRolesForRemoval,
	type VirtualChannelRoleMap
} from '../../models/virtual-channels';

export class VirtualChannelService {
	static addVirtualChannel(
		song: Song,
		hwChannelIndex: number,
		patterns: Pattern[]
	): {
		updatedMap: Record<number, number>;
		updatedPatterns: Pattern[];
		updatedRoles: VirtualChannelRoleMap;
	} | null {
		const schema = song.getSchema();
		const hwLabels = schema?.channelLabels ?? schemaForChip(song.chipType).channelLabels;
		const currentMap = { ...song.virtualChannelMap };
		const currentCount = clampVirtualChannelCount(currentMap[hwChannelIndex]);
		if (currentCount >= MAX_VIRTUAL_CHANNELS_PER_HARDWARE_CHANNEL) return null;
		currentMap[hwChannelIndex] = currentCount + 1;

		const insertIndex = this.getGroupEndIndex(hwChannelIndex, song.virtualChannelMap) + 1;

		const newLabel = formatVirtualChannelLabel(hwLabels[hwChannelIndex], currentCount + 1);

		const updatedPatterns = patterns.map((pattern) => {
			const newChannels = [...pattern.channels];
			const newChannel = new Channel(pattern.length, newLabel, schema?.fields);
			newChannels.splice(insertIndex, 0, newChannel);

			if (currentCount === 1 && newChannels[insertIndex - 1]) {
				newChannels[insertIndex - 1] = new Channel(
					pattern.length,
					formatVirtualChannelLabel(hwLabels[hwChannelIndex], 1),
					schema?.fields
				);
				this.copyChannelData(
					pattern.channels[insertIndex - 1],
					newChannels[insertIndex - 1]
				);
			}

			return this.rebuildPattern(
				pattern,
				newChannels,
				schema,
				newChannels.map((c) => c.label)
			);
		});

		return {
			updatedMap: currentMap,
			updatedPatterns,
			updatedRoles: cloneVirtualChannelRoles(song.virtualChannelRoles)
		};
	}

	static removeVirtualChannel(
		song: Song,
		hwChannelIndex: number,
		patterns: Pattern[],
		effectiveChannelIndex?: number
	): {
		updatedMap: Record<number, number>;
		updatedPatterns: Pattern[];
		updatedRoles: VirtualChannelRoleMap;
	} | null {
		const schema = song.getSchema();
		const hwLabels = schema?.channelLabels ?? schemaForChip(song.chipType).channelLabels;
		const currentMap = { ...song.virtualChannelMap };
		const currentCount = clampVirtualChannelCount(currentMap[hwChannelIndex]);

		if (currentCount <= 1) return null;

		currentMap[hwChannelIndex] = currentCount - 1;
		if (currentMap[hwChannelIndex] === 1) {
			delete currentMap[hwChannelIndex];
		}

		const groupStart = this.getGroupStartIndex(hwChannelIndex, song.virtualChannelMap);
		const groupEnd = this.getGroupEndIndex(hwChannelIndex, song.virtualChannelMap);
		const removeIndex =
			effectiveChannelIndex !== undefined &&
			effectiveChannelIndex >= groupStart &&
			effectiveChannelIndex <= groupEnd
				? effectiveChannelIndex
				: groupEnd;
		const updatedRoles = shiftVirtualChannelRolesForRemoval(
			song.virtualChannelRoles,
			hwChannelIndex,
			removeIndex - groupStart,
			currentCount - 1
		);

		const updatedPatterns = patterns.map((pattern) => {
			const newChannels = [...pattern.channels];
			newChannels.splice(removeIndex, 1);

			if (currentCount === 2) {
				const remainingIdx = this.getGroupStartIndex(hwChannelIndex, currentMap);
				if (newChannels[remainingIdx]) {
					const relabeled = new Channel(
						pattern.length,
						hwLabels[hwChannelIndex],
						schema?.fields
					);
					this.copyChannelData(newChannels[remainingIdx], relabeled);
					newChannels[remainingIdx] = relabeled;
				}
			}

			const effectiveLabels = computeEffectiveChannelLabels(hwLabels, currentMap);
			return this.rebuildPattern(pattern, newChannels, schema, effectiveLabels);
		});

		return { updatedMap: currentMap, updatedPatterns, updatedRoles };
	}

	private static rebuildPattern(
		pattern: Pattern,
		newChannels: Channel[],
		schema: ChipSchema | undefined,
		channelLabels: string[]
	): Pattern {
		const rebuilt = new Pattern(pattern.id, pattern.length, schema, channelLabels);
		for (let i = 0; i < newChannels.length; i++) {
			rebuilt.channels[i].rows = newChannels[i].rows;
			rebuilt.channels[i].effectColumnCount = newChannels[i].effectColumnCount ?? 1;
		}
		rebuilt.patternRows = pattern.patternRows;
		return rebuilt;
	}

	private static copyChannelData(source: Channel, target: Channel): void {
		PatternService.copyChannelContents(source, target);
	}

	private static getGroupStartIndex(
		hwChannelIndex: number,
		virtualChannelMap: Record<number, number>
	): number {
		let offset = 0;
		for (let i = 0; i < hwChannelIndex; i++) {
			offset += clampVirtualChannelCount(virtualChannelMap[i]);
		}
		return offset;
	}

	private static getGroupEndIndex(
		hwChannelIndex: number,
		virtualChannelMap: Record<number, number>
	): number {
		return (
			this.getGroupStartIndex(hwChannelIndex, virtualChannelMap) +
			clampVirtualChannelCount(virtualChannelMap[hwChannelIndex]) -
			1
		);
	}
}
