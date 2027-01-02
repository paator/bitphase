import type { Instrument, Pattern } from '../../models/song';
import type { Table } from '../../models/project';
import type { PlaybackCarryState } from '../../services/audio/play-from-position';
import type { ChipProcessor, ProcessorSlot } from '../base/processor';
import { partSettingsScope } from '../base/schema';
import type { Chip } from '../types';
import { laneIndexOf, partLanes, partPattern, partRoles, type PartLane } from './part-lanes';

export class CompositeChipProcessor implements ChipProcessor {
	readonly slots: readonly ProcessorSlot[];
	private lanes: readonly PartLane[];

	constructor(readonly chip: Chip) {
		this.lanes = partLanes(chip.schema);
		this.slots = chip.parts!.flatMap(({ role, chip: part }) =>
			part.processorMap(part).slots.map(({ processor }) => ({
				processor,
				settingsScope: partSettingsScope(chip.type, role)
			}))
		);
	}

	play(initialSpeed?: number): void {
		this.forEachPart((part) => part.play(initialSpeed));
	}

	playFromRow(
		row: number,
		patternOrderIndex?: number,
		speed?: number | null,
		carry?: PlaybackCarryState | null,
		loopTicks?: number
	): void {
		this.forEachPart((part, index) =>
			part.playFromRow(row, patternOrderIndex, speed, carry?.parts?.[index], loopTicks)
		);
	}

	stop(): void {
		this.forEachPart((part) => part.stop());
	}

	updateOrder(order: number[], loopPointId: number, independent?: boolean): void {
		this.forEachPart((part) => part.updateOrder(order, loopPointId, independent));
	}

	sendInitPattern(pattern: Pattern, patternOrderIndex: number): void {
		this.forEachPart((part, index) =>
			part.sendInitPattern(partPattern(pattern, this.lanes[index]!), patternOrderIndex)
		);
	}

	sendRequestedPattern(pattern: Pattern, patternOrderIndex: number): void {
		this.forEachPart((part, index) =>
			part.sendRequestedPattern(partPattern(pattern, this.lanes[index]!), patternOrderIndex)
		);
	}

	changePatternDuringPlayback(
		row: number,
		patternOrderIndex: number,
		pattern?: Pattern,
		speed?: number | null
	): void {
		this.forEachPart((part, index) =>
			part.changePatternDuringPlayback(
				row,
				patternOrderIndex,
				pattern && partPattern(pattern, this.lanes[index]!),
				speed
			)
		);
	}

	sendInitTables(tables: Table[]): void {
		this.forEachPart((part) => part.sendInitTables(tables));
	}

	sendInitSpeed(speed: number): void {
		this.forEachPart((part) => part.sendInitSpeed(speed));
	}

	updateParameter(parameter: string, value: unknown): void {
		this.forEachPart((part) => part.updateParameter(parameter, value));
	}

	setCallbacks(
		onPositionUpdate: (currentRow: number, currentPatternOrderIndex?: number) => void,
		onPatternRequest: (patternOrderIndex: number) => void
	): void {
		this.forEachPart((part, index) =>
			part.setCallbacks(index === 0 ? onPositionUpdate : () => {}, onPatternRequest)
		);
	}

	isAudioNodeAvailable(): boolean {
		return this.slots.every(({ processor }) => processor.isAudioNodeAvailable());
	}

	setChannelMute(channelIndex: number, muted: boolean): void {
		this.withChannel(channelIndex, (part, channel) => part.setChannelMute(channel, muted));
	}

	sendVirtualChannelConfig(
		virtualChannelMap: Record<number, number>,
		_hwChannelCount: number,
		virtualChannelRoles: Record<number, Record<number, string>> = {}
	): void {
		const { schema } = this.chip;
		this.lanes = partLanes(schema, virtualChannelMap);
		const roles = partRoles(schema, virtualChannelRoles);
		this.forEachPart((part, index) => {
			const lane = this.lanes[index]!;
			part.sendVirtualChannelConfig(
				lane.virtualChannelMap,
				lane.schema.channelLabels.length,
				roles[index]
			);
		});
	}

	playPreviewRow(
		pattern: Pattern,
		rowIndex: number,
		instrument?: Instrument,
		channelIndex?: number
	): void {
		const preview = (part: ChipProcessor, lane: PartLane, channel?: number) =>
			part.playPreviewRow(partPattern(pattern, lane), rowIndex, instrument, channel);
		if (channelIndex === undefined || channelIndex < 0) {
			this.forEachPart((part, index) => preview(part, this.lanes[index]!, channelIndex));
			return;
		}
		this.withChannel(channelIndex, (part, channel, lane) => preview(part, lane, channel));
	}

	stopPreviewNote(channel?: number): void {
		this.withPreviewChannel(channel, (part, local) => part.stopPreviewNote(local));
	}

	releasePreviewNote(channel?: number): void {
		this.withPreviewChannel(channel, (part, local) => part.releasePreviewNote(local));
	}

	private withPreviewChannel(
		channel: number | undefined,
		action: (part: ChipProcessor, channel?: number) => void
	): void {
		if (channel === undefined || channel < 0) {
			this.forEachPart((part) => action(part, channel));
			return;
		}
		this.withChannel(channel, action);
	}

	private withChannel(
		channelIndex: number,
		action: (part: ChipProcessor, channel: number, lane: PartLane) => void
	): void {
		const index = laneIndexOf(this.lanes, channelIndex);
		const lane = this.lanes[index]!;
		action(this.slots[index]!.processor, channelIndex - lane.start, lane);
	}

	private forEachPart(action: (part: ChipProcessor, index: number) => void): void {
		this.slots.forEach(({ processor }, index) => action(processor, index));
	}
}
