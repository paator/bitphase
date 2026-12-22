import { Pattern as AYPattern, Note, Effect } from '../../models/song';
import type { PatternConverter } from '../base/adapter';
import type { Pattern } from '../../models/song';
import type { GenericPattern, GenericRow, GenericPatternRow } from '../../models/song/generic';
import { formatNoteFromEnum, parseNoteFromString } from '../../utils/note-utils';
import { isEffectLike, isString, toNumber } from '../../utils/type-guards';
import {
	fromPt3EditorEffect,
	normalizePt3CommandNumber,
	restoreAyEnvelopeSlides,
	toPt3EditorEffect
} from './pt3-effect-commands';
import { PatternEffectHandling } from '../../services/pattern/editing/pattern-effect-handling';
import {
	assignEffectsToGenericRow,
	readEffectsFromGenericRow,
	resolveChannelEffectColumnCount
} from '../base/channel-effect-columns';

export class AYConverter implements PatternConverter {
	constructor(private readonly pt3Mode = false) {}

	toGeneric(chipPattern: Pattern): GenericPattern {
		const ayPattern = chipPattern as AYPattern;
		const generic: GenericPattern = {
			id: ayPattern.id,
			length: ayPattern.length,
			channels: [],
			patternRows: []
		};

		for (let i = 0; i < ayPattern.channels.length; i++) {
			const channel = ayPattern.channels[i];
			generic.channels.push({
				rows: [],
				label: channel.label,
				effectColumnCount: resolveChannelEffectColumnCount(channel)
			});
		}

		for (let rowIndex = 0; rowIndex < ayPattern.length; rowIndex++) {
			const ayPatternRow = ayPattern.patternRows[rowIndex];
			const envelopeEffectValue = ayPatternRow.envelopeEffect;
			const envelopeEffect = isEffectLike(envelopeEffectValue) ? envelopeEffectValue : null;
			const envelopeEffectForGeneric =
				envelopeEffect && !PatternEffectHandling.isEmptyEffect(envelopeEffect)
					? ({
							effect: envelopeEffect.effect,
							delay: envelopeEffect.delay,
							parameter: envelopeEffect.parameter,
							tableIndex: envelopeEffect.tableIndex
						} as Record<string, unknown>)
					: null;
			const genericPatternRow: GenericPatternRow = {
				envelopeValue: this.periodValue(ayPatternRow.envelopeValue),
				noiseValue: this.periodValue(ayPatternRow.noiseValue),
				envelopeEffect: envelopeEffectForGeneric
			};
			generic.patternRows.push(genericPatternRow);

			for (let channelIndex = 0; channelIndex < ayPattern.channels.length; channelIndex++) {
				const channel = ayPattern.channels[channelIndex];
				const ayRow = channel.rows[rowIndex];
				const effectCount = resolveChannelEffectColumnCount(channel);
				const genericRow: GenericRow = {
					note: formatNoteFromEnum(ayRow.note.name, ayRow.note.octave),
					instrument: toNumber(ayRow.instrument),
					volume: toNumber(ayRow.volume),
					table: toNumber(ayRow.table),
					envelopeShape: toNumber(ayRow.envelopeShape)
				};
				assignEffectsToGenericRow(
					genericRow,
					this.pt3Mode ? ayRow.effects.map(toPt3EditorEffect) : ayRow.effects,
					effectCount
				);
				generic.channels[channelIndex].rows.push(genericRow);
			}
		}

		return generic;
	}

	fromGeneric(generic: GenericPattern): Pattern {
		const channelLabels = generic.channels.map(
			(channel, i) => channel.label ?? String.fromCharCode(65 + Math.min(i, 25))
		);
		const ayPattern = new AYPattern(generic.id, generic.length, undefined, channelLabels);

		for (let rowIndex = 0; rowIndex < generic.length; rowIndex++) {
			const genericPatternRow = generic.patternRows[rowIndex];
			const ayPatternRow = ayPattern.patternRows[rowIndex];

			ayPatternRow.envelopeValue = this.periodValue(genericPatternRow.envelopeValue);
			ayPatternRow.noiseValue = this.periodValue(genericPatternRow.noiseValue);
			if (
				genericPatternRow.envelopeEffect &&
				isEffectLike(genericPatternRow.envelopeEffect) &&
				!PatternEffectHandling.isEmptyEffect(genericPatternRow.envelopeEffect)
			) {
				ayPatternRow.envelopeEffect = new Effect(
					genericPatternRow.envelopeEffect.effect,
					genericPatternRow.envelopeEffect.delay,
					genericPatternRow.envelopeEffect.parameter,
					genericPatternRow.envelopeEffect.tableIndex
				);
			} else {
				ayPatternRow.envelopeEffect = null;
			}

			for (let channelIndex = 0; channelIndex < generic.channels.length; channelIndex++) {
				const genericChannel = generic.channels[channelIndex];
				const genericRow = genericChannel.rows[rowIndex];
				const ayRow = ayPattern.channels[channelIndex].rows[rowIndex];

				if (genericRow.note && isString(genericRow.note)) {
					const { noteName, octave } = parseNoteFromString(genericRow.note);
					ayRow.note = new Note(noteName, octave);
				}

				ayRow.instrument = toNumber(genericRow.instrument);
				ayRow.volume = toNumber(genericRow.volume);
				ayRow.table = toNumber(genericRow.table);
				ayRow.envelopeShape = toNumber(genericRow.envelopeShape);

				const effectCount = resolveChannelEffectColumnCount({
					effectColumnCount: genericChannel.effectColumnCount,
					rows: genericChannel.rows
				});
				ayPattern.channels[channelIndex].effectColumnCount = effectCount;
				ayRow.effects = readEffectsFromGenericRow(genericRow, effectCount).map(
					this.pt3Mode ? fromPt3EditorEffect : normalizePt3CommandNumber
				);
			}
		}

		if (!this.pt3Mode) restoreAyEnvelopeSlides(ayPattern);
		return ayPattern;
	}

	private periodValue(value: unknown): number {
		const period = toNumber(value);
		return this.pt3Mode && period === -1 ? 0 : period;
	}
}
