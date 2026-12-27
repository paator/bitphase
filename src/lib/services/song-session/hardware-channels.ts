import type { ChipProcessor } from '../../chips/base/processor';
import { schemaForChip } from '../../chips/chip-schemas';
import { getVirtualIndicesForHardwareChannel } from '../../models/virtual-channels';
import { channelMuteStore } from '../../stores/channel-mute.svelte';
import { projectStore } from '../../stores/project.svelte';

export interface ChannelScopeGroup {
	title: string;
	channels: { label: string; title: string; muted: boolean }[];
}

export function hardwareChannelLabels(
	processors: readonly ChipProcessor[],
	songIndex: number
): string[] {
	const song = projectStore.songs[songIndex];
	return (
		song?.getSchema()?.channelLabels ??
		processors[songIndex]?.chip.schema.channelLabels ??
		schemaForChip(song?.chipType).channelLabels
	);
}

function virtualIndices(
	processors: readonly ChipProcessor[],
	songIndex: number,
	hardwareIndex: number
): number[] {
	return getVirtualIndicesForHardwareChannel(
		hardwareIndex,
		hardwareChannelLabels(processors, songIndex),
		projectStore.songs[songIndex]?.virtualChannelMap ?? {}
	);
}

function shortChannelLabel(label: string): string {
	const parts = label.split(' ');
	if (parts.length === 2 && /^\d+$/.test(parts[1] ?? '')) {
		return `${parts[0]?.[0] ?? ''}${parts[1]}`;
	}
	return label.length <= 4 ? label : label.slice(0, 3);
}

/** The number shown next to a chip that is used more than once in the project. */
function chipNumber(processors: readonly ChipProcessor[], songIndex: number): number | null {
	const type = processors[songIndex]?.chip.type;
	if (!type) return null;
	const count = processors.filter((processor) => processor.chip.type === type).length;
	return count < 2 ? null : songIndex + 1;
}

export function channelScopeGroups(processors: readonly ChipProcessor[]): ChannelScopeGroup[] {
	return projectStore.songs.map((_, songIndex) => {
		const number = chipNumber(processors, songIndex);
		const chipName = processors[songIndex]?.chip.name ?? '';
		return {
			title:
				projectStore.songs.length > 1 ? (number ? `${number} ${chipName}` : chipName) : '',
			channels: hardwareChannelLabels(processors, songIndex).map((label, hardwareIndex) => ({
				label: shortChannelLabel(label),
				title: number ? `${number} ${label}` : label,
				muted: channelMuteStore.areChannelsMuted(
					songIndex,
					virtualIndices(processors, songIndex, hardwareIndex)
				)
			}))
		};
	});
}

/** `flatIndex` counts the channels of all scope groups in order. */
export function toggleScopeChannelMute(
	processors: readonly ChipProcessor[],
	flatIndex: number
): void {
	let remaining = flatIndex;
	for (let songIndex = 0; songIndex < processors.length; songIndex++) {
		const channelCount = hardwareChannelLabels(processors, songIndex).length;
		if (remaining >= channelCount) {
			remaining -= channelCount;
			continue;
		}
		const indices = virtualIndices(processors, songIndex, remaining);
		const muted = !channelMuteStore.areChannelsMuted(songIndex, indices);
		channelMuteStore.setChannelsMuted(songIndex, indices, muted);
		for (const index of indices) processors[songIndex].setChannelMute(index, muted);
		return;
	}
}
