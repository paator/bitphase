import { Pattern as OpllPattern, Note } from '../../models/song';
import type { PatternConverter } from '../base/adapter';
import type { Pattern } from '../../models/song';
import type { GenericPattern, GenericRow, GenericPatternRow } from '../../models/song/generic';
import { formatNoteFromEnum, parseNoteFromString } from '../../utils/note-utils';
import { isString, toNumber } from '../../utils/type-guards';
import {
	assignEffectsToGenericRow,
	readEffectsFromGenericRow,
	resolveChannelEffectColumnCount
} from '../base/channel-effect-columns';
import { OPLL_CHIP_SCHEMA } from './schema';

export class OPLLConverter implements PatternConverter {
	toGeneric(chipPattern: Pattern): GenericPattern {
		const opllPattern = chipPattern as OpllPattern;
		const generic: GenericPattern = {
			id: opllPattern.id,
			length: opllPattern.length,
			channels: [],
			patternRows: []
		};

		for (let i = 0; i < opllPattern.channels.length; i++) {
			const channel = opllPattern.channels[i];
			generic.channels.push({
				rows: [],
				label: channel.label,
				effectColumnCount: resolveChannelEffectColumnCount(channel)
			});
		}

		for (let rowIndex = 0; rowIndex < opllPattern.length; rowIndex++) {
			generic.patternRows.push({});

			for (let channelIndex = 0; channelIndex < opllPattern.channels.length; channelIndex++) {
				const channel = opllPattern.channels[channelIndex];
				const opllRow = channel.rows[rowIndex];
				const effectCount = resolveChannelEffectColumnCount(channel);
				const genericRow: GenericRow = {
					note: formatNoteFromEnum(opllRow.note.name, opllRow.note.octave),
					instrument: toNumber(opllRow.instrument),
					volume: toNumber(opllRow.volume),
					table: toNumber(opllRow.table)
				};
				assignEffectsToGenericRow(genericRow, opllRow.effects, effectCount);
				generic.channels[channelIndex].rows.push(genericRow);
			}
		}

		return generic;
	}

	fromGeneric(generic: GenericPattern): Pattern {
		const defaultLabels = OPLL_CHIP_SCHEMA.channelLabels;
		const channelLabels = generic.channels.map(
			(channel, index) => channel.label ?? defaultLabels[index] ?? `Ch${index + 1}`
		);
		const opllPattern = new OpllPattern(
			generic.id,
			generic.length,
			OPLL_CHIP_SCHEMA,
			channelLabels
		);

		for (let rowIndex = 0; rowIndex < generic.length; rowIndex++) {
			const genericPatternRow = generic.patternRows[rowIndex] as GenericPatternRow;

			for (let channelIndex = 0; channelIndex < generic.channels.length; channelIndex++) {
				const genericChannel = generic.channels[channelIndex];
				const genericRow = genericChannel.rows[rowIndex];
				const opllRow = opllPattern.channels[channelIndex]?.rows[rowIndex];
				if (!genericRow || !opllRow) continue;

				if (genericRow.note && isString(genericRow.note)) {
					const { noteName, octave } = parseNoteFromString(genericRow.note);
					opllRow.note = new Note(noteName, octave);
				}

				opllRow.instrument = toNumber(genericRow.instrument);
				opllRow.volume = toNumber(genericRow.volume);
				opllRow.table = toNumber(genericRow.table);

				const effectCount = resolveChannelEffectColumnCount({
					effectColumnCount: genericChannel.effectColumnCount,
					rows: genericChannel.rows
				});
				opllPattern.channels[channelIndex].effectColumnCount = effectCount;
				opllRow.effects = readEffectsFromGenericRow(genericRow, effectCount);
			}

			if (genericPatternRow) {
				Object.assign(opllPattern.patternRows[rowIndex], genericPatternRow);
			}
		}

		return opllPattern;
	}
}
