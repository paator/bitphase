import type { Pattern, Song } from '../../models/song';
import { joinPartPatterns, partLanes, partPattern } from '../../chips/composite/part-lanes';
import type { Chip } from '../../chips/types';
import type { ChipField, ChipSchema } from '../../chips/base/schema';
import type { PatternConverter } from '../../chips/base/adapter';
import type { GenericPattern } from '../../models/song/generic';
import { PatternValueUpdates } from '../pattern/editing/pattern-value-updates';
import { getChipByType } from '../../chips/registry';
import { DEFAULT_CHIP_TYPE } from '../../chips/chip-registration';
import { projectStore } from '../../stores/project.svelte';
import type { OctaveRange } from '../../utils/octave-range';
import { isString } from '../../utils/type-guards';

function fieldKeysOfType(
	fields: Record<string, ChipField> | undefined,
	type: ChipField['type']
): string[] {
	if (!fields) return [];
	return Object.keys(fields).filter((key) => fields[key].type === type);
}

function noteFieldKeys(schema: ChipSchema): { channel: string[]; global: string[] } {
	return {
		channel: fieldKeysOfType(schema.fields, 'note'),
		global: fieldKeysOfType(schema.globalFields, 'note')
	};
}

function transposeNoteFields(
	generic: GenericPattern,
	semitones: number,
	keys: { channel: string[]; global: string[] },
	range?: OctaveRange
): void {
	for (const patternRow of generic.patternRows) {
		for (const key of keys.global) {
			const current = patternRow[key];
			if (!isString(current)) continue;
			patternRow[key] = PatternValueUpdates.incrementNoteValue(current, semitones, range);
		}
	}

	for (const channel of generic.channels) {
		for (const row of channel.rows) {
			for (const key of keys.channel) {
				const current = row[key];
				if (!isString(current)) continue;
				row[key] = PatternValueUpdates.incrementNoteValue(current, semitones, range);
			}
		}
	}
}

export class SongTransposeService {
	static transposePattern(
		pattern: Pattern,
		semitones: number,
		chip: Chip,
		tuningTable: number[],
		converter?: PatternConverter,
		keys?: { channel: string[]; global: string[] }
	): Pattern {
		if (semitones === 0) return pattern;

		const patternConverter = converter ?? chip.createConverter();
		const noteKeys = keys ?? noteFieldKeys(chip.schema);
		const generic = patternConverter.toGeneric(pattern);
		transposeNoteFields(generic, semitones, noteKeys, chip.schema.octaveRange);
		chip.transposeAdditionalPitch?.(generic, semitones, tuningTable);
		return patternConverter.fromGeneric(generic);
	}

	static transposePatterns(
		patterns: Pattern[],
		semitones: number,
		chip: Chip,
		tuningTable: number[]
	): Pattern[] {
		if (semitones === 0) return patterns;

		const converter = chip.createConverter();
		const keys = noteFieldKeys(chip.schema);
		return patterns.map((pattern) =>
			SongTransposeService.transposePattern(
				pattern,
				semitones,
				chip,
				tuningTable,
				converter,
				keys
			)
		);
	}

	static transposeSong(
		song: Song,
		patterns: Pattern[],
		semitones: number,
		chip: Chip
	): Pattern[] {
		const { parts } = chip;
		if (!parts) return this.transposePatterns(patterns, semitones, chip, song.tuningTable);
		const byPart = partLanes(chip.schema, song.virtualChannelMap).map((lane, index) =>
			this.transposePatterns(
				patterns.map((pattern) => partPattern(pattern, lane)),
				semitones,
				parts[index]!.chip,
				song.setups[index]!.tuningTable
			)
		);
		return patterns.map((_, index) =>
			joinPartPatterns(
				byPart.map((partPatterns) => partPatterns[index]!),
				chip.schema
			)
		);
	}

	static applyToSong(songIndex: number, semitones: number): boolean {
		if (semitones === 0) return false;

		const song = projectStore.songs[songIndex];
		if (!song) return false;

		const chip = getChipByType(song.chipType || DEFAULT_CHIP_TYPE);
		if (!chip) return false;

		const originalPatterns = projectStore.patterns[songIndex] ?? [];
		if (originalPatterns.length === 0) return false;

		const transposed = SongTransposeService.transposeSong(
			song,
			originalPatterns,
			semitones,
			chip
		);
		const diffs = originalPatterns.map((before, patternIndex) =>
			projectStore.createSetDiff(
				['patterns', songIndex, patternIndex],
				before,
				transposed[patternIndex]
			)
		);

		const entry = projectStore.recordHistory(
			{
				type: 'song.transpose',
				label: `Transpose chip by ${semitones}`,
				affectedDomains: ['patterns']
			},
			diffs,
			'pending'
		);
		if (projectStore.pt3Mode && !entry) return false;
		projectStore.updatePatterns(songIndex, transposed);
		return true;
	}
}
