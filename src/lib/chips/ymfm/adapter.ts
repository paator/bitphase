import { Note, Pattern } from '../../models/song';
import type { PatternConverter } from '../base/adapter';
import type { GenericPattern, GenericRow, GenericPatternRow } from '../../models/song/generic';
import { formatNoteFromEnum, parseNoteFromString } from '../../utils/note-utils';
import { isString, toNumber } from '../../utils/type-guards';
import {
	assignEffectsToGenericRow,
	readEffectsFromGenericRow,
	resolveChannelEffectColumnCount
} from '../base/channel-effect-columns';
import type { ChipSchema } from '../base/schema';

export class YmfmConverter implements PatternConverter {
	constructor(private readonly schema: ChipSchema) {}

	toGeneric(pattern: Pattern): GenericPattern {
		const generic: GenericPattern = {
			id: pattern.id,
			length: pattern.length,
			channels: [],
			patternRows: []
		};

		for (let i = 0; i < pattern.channels.length; i++) {
			const channel = pattern.channels[i];
			generic.channels.push({
				rows: [],
				label: channel.label,
				effectColumnCount: resolveChannelEffectColumnCount(channel)
			});
		}

		for (let rowIndex = 0; rowIndex < pattern.length; rowIndex++) {
			generic.patternRows.push({});

			for (let channelIndex = 0; channelIndex < pattern.channels.length; channelIndex++) {
				const channel = pattern.channels[channelIndex];
				const row = channel.rows[rowIndex];
				const effectCount = resolveChannelEffectColumnCount(channel);
				const genericRow: GenericRow = {
					note: formatNoteFromEnum(row.note.name, row.note.octave),
					instrument: toNumber(row.instrument),
					volume: toNumber(row.volume),
					table: toNumber(row.table)
				};
				assignEffectsToGenericRow(genericRow, row.effects, effectCount);
				generic.channels[channelIndex].rows.push(genericRow);
			}
		}

		return generic;
	}

	fromGeneric(generic: GenericPattern): Pattern {
		const defaultLabels = this.schema.channelLabels;
		const channelLabels = generic.channels.map(
			(channel, index) => channel.label ?? defaultLabels[index] ?? `Ch${index + 1}`
		);
		const pattern = new Pattern(generic.id, generic.length, this.schema, channelLabels);

		for (let rowIndex = 0; rowIndex < generic.length; rowIndex++) {
			const genericPatternRow = generic.patternRows[rowIndex] as GenericPatternRow;

			for (let channelIndex = 0; channelIndex < generic.channels.length; channelIndex++) {
				const genericChannel = generic.channels[channelIndex];
				const genericRow = genericChannel.rows[rowIndex];
				const row = pattern.channels[channelIndex]?.rows[rowIndex];
				if (!genericRow || !row) continue;

				if (genericRow.note && isString(genericRow.note)) {
					const { noteName, octave } = parseNoteFromString(genericRow.note);
					row.note = new Note(noteName, octave);
				}

				row.instrument = toNumber(genericRow.instrument);
				row.volume = toNumber(genericRow.volume);
				row.table = toNumber(genericRow.table);

				const effectCount = resolveChannelEffectColumnCount({
					effectColumnCount: genericChannel.effectColumnCount,
					rows: genericChannel.rows
				});
				pattern.channels[channelIndex].effectColumnCount = effectCount;
				row.effects = readEffectsFromGenericRow(genericRow, effectCount);
			}

			if (genericPatternRow) {
				Object.assign(pattern.patternRows[rowIndex], genericPatternRow);
			}
		}

		return pattern;
	}
}
