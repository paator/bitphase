import type { ChipSetup } from '../../models/chip-setup';
import { withPartChips } from '../composite/chip';
import type { Chip } from '../types';
import { describeGeneralEffect } from '../base/effect-status';
import { generalPianoEffectGesture } from '../base/piano-effect-gesture';
import {
	firstEnvelopeSlideChannel,
	fromPt3EditorEffect,
	isEnvelopeSlide,
	pt3EffectStatusHint,
	toPt3EditorEffect
} from './pt3-effect-commands';
import { resolveSchemaForSettings } from '../base/schema';
import { PERIOD_WIDTH } from './envelope-fixed-point';
import { AYConverter } from './adapter';
import { pt3PatternColumnHelp } from './column-help';
import { AY_PT3_PATTERN_SCHEMA } from './schema';
import { isPt3Song } from './pt3-compatibility';
import { Effect, EffectType, type Pattern, type Song } from '../../models/song';
import { isEffectLike } from '../../utils/type-guards';
import {
	MAX_CHANNEL_EFFECT_COLUMNS,
	syncSharedEffectColumnLayout
} from '../base/channel-effect-columns';

export function patternEditingChip(chip: Chip, song: Song | undefined): Chip {
	const { parts } = song ?? {};
	return chip.parts && parts
		? withPartChips(
				chip,
				chip.parts.map((part, index) => editingChipForSetup(part.chip, parts[index]))
			)
		: editingChipForSetup(chip, song);
}

function editingChipForSetup(chip: Chip, song: ChipSetup | undefined): Chip {
	const editor = baseEditingChip(chip, song);
	if (chip.type !== 'ay' || isPt3Song(song) || song?.getSetting('envelopePitchDithering') !== true) {
		return editor;
	}
	const fields = editor.schema.globalFields!;
	return {
		...editor,
		schema: {
			...editor.schema,
			globalFields: {
				...fields,
				envelopeValue: { ...fields.envelopeValue, length: PERIOD_WIDTH, fractionalHex: true }
			}
		},
		hints: {
			...editor.hints,
			patternColumnHelp: (key) => key === 'envelopeValue'
				? 'Envelope period · Last hex digit adds 0–15 sixteenths (000A.4 = 10.25).'
				: editor.hints.patternColumnHelp?.(key) ?? null
		}
	};
}

function baseEditingChip(chip: Chip, song: ChipSetup | undefined): Chip {
	if (!song) return chip;
	if (chip.type !== 'ay' || !isPt3Song(song)) {
		const schema = resolveSchemaForSettings(chip.schema, song.settingValues());
		return schema === chip.schema ? chip : { ...chip, schema };
	}
	return {
		...chip,
		schema: AY_PT3_PATTERN_SCHEMA,
		createConverter: () => new AYConverter(true),
		hints: {
			...chip.hints,
			patternColumnHelp: pt3PatternColumnHelp,
			displayEffect: (value) =>
				isEffectLike(value) ? toPt3EditorEffect(value as Effect) : value,
			describeEffect: (effect) =>
				chip.hints.describeEffect?.(effect) ??
				describeGeneralEffect(
					{ ...effect, parameter: effect.parameter ?? 0 },
					pt3EffectStatusHint
				)
		},
		pianoEffectGesture: (effect) => {
			const playbackEffect = fromPt3EditorEffect(effect) ?? effect;
			return (
				chip.pianoEffectGesture?.(playbackEffect) ??
				generalPianoEffectGesture(playbackEffect)
			);
		}
	};
}

export function movePt3EnvelopeSlides(patterns: Pattern[]): void {
	let changed = false;
	for (const pattern of patterns) {
		for (const [index, global] of pattern.patternRows.entries()) {
			const effect = global.envelopeEffect;
			if (
				!isEffectLike(effect) ||
				(effect.effect !== EffectType.SlideUp && effect.effect !== EffectType.SlideDown) ||
				(effect.tableIndex ?? -1) >= 0
			)
				continue;

			const channels = pattern.channels.slice(
				firstEnvelopeSlideChannel(pattern.channels.map(({ rows }) => rows[index]))
			);
			const channel =
				channels.find((item) => item.rows[index]?.effects.some((slot) => !slot)) ??
				channels.findLast(
					(item) =>
						(item.rows[index]?.effects.length ?? MAX_CHANNEL_EFFECT_COLUMNS) <
						MAX_CHANNEL_EFFECT_COLUMNS
				);
			const row = channel?.rows[index];
			if (!channel || !row) continue;
			const slide = new Effect(
				effect.effect === EffectType.SlideUp
					? EffectType.EnvelopeSlideUp
					: EffectType.EnvelopeSlideDown,
				effect.delay,
				effect.parameter
			);
			const slot = row.effects.findIndex((item) => !item);
			if (slot < 0) row.effects.push(slide);
			else row.effects[slot] = slide;
			channel.effectColumnCount = Math.max(channel.effectColumnCount, row.effects.length);
			global.envelopeEffect = null;
			changed = true;
		}
	}
	if (changed) syncSharedEffectColumnLayout(patterns);
}

function isSharedCommand({ effect }: Effect): boolean {
	return isEnvelopeSlide(effect) || effect === EffectType.Speed;
}

function singleEffectCells(
	cells: readonly Effect[][],
	firstSlideChannel: number
): (Effect | null)[] | null {
	if (cells.every((effects) => effects.length <= 1)) {
		return cells.map(([effect]) => effect ?? null);
	}
	const own = cells.map((effects) => effects.filter((effect) => !isSharedCommand(effect)));
	if (own.some((effects) => effects.length > 1)) return null;

	const entries = cells.flatMap((effects, channel) =>
		effects.map((effect) => ({ effect, channel }))
	);
	const speed = entries.findLast(({ effect }) => effect.effect === EffectType.Speed);
	const slide = entries.findLast(({ effect }) => isEnvelopeSlide(effect.effect));
	const place = (commands: readonly (typeof speed)[]): (Effect | null)[] | null => {
		const result: (Effect | null)[] = own.map(([effect]) => effect ?? null);
		for (const command of commands) {
			if (!command) continue;
			const target = result[command.channel]
				? result.indexOf(null, command === slide ? firstSlideChannel : 0)
				: command.channel;
			if (target < 0) return null;
			result[target] = command.effect;
		}
		return result;
	};
	return place([speed, slide]) ?? place([slide, speed]);
}

export function fitSingleEffectColumn(patterns: Pattern[]): Pattern | null {
	let blocked: Pattern | null = null;
	for (const pattern of patterns) {
		for (let index = 0; index < pattern.length; index++) {
			const rows = pattern.channels.map((channel) => channel.rows[index]);
			const cells = rows.map((row) => row.effects.filter((effect) => effect !== null));
			const fitted = singleEffectCells(cells, firstEnvelopeSlideChannel(rows));
			if (!fitted) blocked ??= pattern;
			rows.forEach((row, channel) => {
				const effects = fitted ? [fitted[channel]] : cells[channel];
				row.effects = effects.length > 0 ? effects : [null];
			});
		}
		for (const channel of pattern.channels) {
			channel.effectColumnCount = Math.max(
				1,
				...channel.rows.map((row) => row.effects.length)
			);
		}
	}
	syncSharedEffectColumnLayout(patterns);
	return blocked;
}
