import { EffectType, NoteName, type Instrument, type Pattern, type Song } from '../../models/song';
import type { ChipSetup } from '../../models/chip-setup';
import { hasSongBanks, type SongBankItem } from '../../utils/song-bank';
import { hasVirtualChannels } from '../../models/virtual-channels';
import { instrumentIdToNumber } from '../../utils/instrument-id';
import type { Table } from '../../models/project';
import { AY_INSTRUMENT_SPEC } from './instrument-spec';
import { normalizePt3CommandNumber } from './pt3-effect-commands';
import { exceedsPt3Position } from './pt3-positions';
import { PT3_MODE_SETTING } from './song-settings';
import type { StickyEffectCommand } from '../base/schema';

const PT3_CHANNEL_EFFECTS = new Set([
	EffectType.SlideUp,
	EffectType.SlideDown,
	EffectType.EnvelopeSlideUp,
	EffectType.EnvelopeSlideDown,
	EffectType.Portamento,
	EffectType.SamplePosition,
	EffectType.OrnamentPosition,
	EffectType.OnOff,
	EffectType.Speed
]);

export const MAX_PT3_SONGS = 3;
export const MAX_PT3_PATTERNS = 85;
export const PT3_BANK_ISSUE = 'Use at most 31 instruments and 15 ornaments per AY.';
export const MAX_PT3_TUNING_TABLE = 4;
export const MAX_PT3_INSTRUMENT_STEPS = 64;
export const PT3_ENVELOPE_OFFSET = { min: -16, max: 15 };

function largestBank(items: readonly SongBankItem[]): number {
	const sizes = new Map<number | undefined, number>();
	for (const { songIndex } of items) sizes.set(songIndex, (sizes.get(songIndex) ?? 0) + 1);
	return Math.max(0, ...sizes.values());
}

export function isPt3Song(song: ChipSetup | undefined): boolean {
	return song?.chipType === 'ay' && song.getSetting(PT3_MODE_SETTING) === true;
}

export function getPt3CompatibilityIssues({
	songs,
	patterns,
	patternOrder,
	instruments,
	tables,
	settings
}: {
	songs: readonly Song[];
	patterns: readonly (readonly Pattern[])[];
	patternOrder: readonly number[];
	instruments: readonly Instrument[];
	tables: readonly Table[];
	settings: Readonly<Record<string, unknown>>;
}): string[] {
	const issues = new Set<string>();
	if (
		songs.length < 1 ||
		songs.length > MAX_PT3_SONGS ||
		songs.some(({ settingsScope }) => settingsScope !== 'ay')
	) {
		return ['Use one AY chip for PT3 or two or three AY chips for TurboSound.'];
	}
	const turboSound = songs.length > 1 && !hasSongBanks(instruments);

	if (Number(settings.tempo ?? 0) > 0) issues.add('Use tracker speed instead of BPM tempo.');
	const names = [
		settings.title,
		settings.author,
		...songs.slice(1).flatMap(({ title, author }) => [title, author])
	];
	if (names.some((name) => String(name ?? '').length > 32)) {
		issues.add('Limit the title and author to 32 characters each.');
	}
	for (const [index, song] of songs.entries()) {
		const songPatterns = patterns[index] ?? [];
		const order = song.sequence?.patternOrder ?? patternOrder;
		const orderedPatterns = new Set(order);
		if (order.length > 255) issues.add('Use at most 255 order positions per AY chip.');
		const usedInstruments = new Set<number>();
		const usedOrnaments = new Set<number>();
		if (hasVirtualChannels(song.virtualChannelMap)) issues.add('Remove AY virtual channels.');
		if (song.getSetting('stMixing') === true) issues.add('Turn off ST mixing.');
		if (Number(song.tuningTableIndex ?? 2) > MAX_PT3_TUNING_TABLE)
			issues.add('Choose a built-in PT3 tuning table.');
		if (songPatterns.length > MAX_PT3_PATTERNS)
			issues.add(`Use at most ${MAX_PT3_PATTERNS} patterns per AY chip.`);
		const patternIds = new Set(songPatterns.map((pattern) => pattern.id));
		if ([...orderedPatterns].some((id) => !patternIds.has(id))) {
			issues.add('Give every order position an existing pattern.');
		}

		for (const pattern of songPatterns) {
			if (pattern.channels.length !== 3) issues.add('Use exactly three AY channels.');
			for (const row of pattern.patternRows) {
				const effect = row.envelopeEffect as StickyEffectCommand | undefined;
				if (
					effect &&
					((effect.effect !== EffectType.SlideUp &&
						effect.effect !== EffectType.SlideDown) ||
						(effect.tableIndex ?? -1) >= 0)
				) {
					issues.add('Use PT3 envelope slides in the envelope effect column.');
				}
				if (Number(row.noiseValue) > 31) issues.add('Keep noise periods within 0–31.');
			}
			for (const channel of pattern.channels) {
				for (const row of channel.rows) {
					const sample = Number(row.instrument ?? 0);
					const ornament = Number(row.table ?? 0);
					if (turboSound && orderedPatterns.has(pattern.id)) {
						if (sample > 0) usedInstruments.add(sample);
						if (ornament > 0) usedOrnaments.add(ornament);
					} else if (!turboSound) {
						if (sample > 31) issues.add('Use instrument slots 1–V.');
						if (ornament > 15) issues.add('Use ornament slots 1–F.');
					}
					const { name, octave } = row.note;
					if (name >= NoteName.C && name <= NoteName.B && (octave < 1 || octave > 8)) {
						issues.add('Use notes in the range C-1 to B-8.');
					}
					if (name === NoteName.Release)
						issues.add('Replace release notes with PT3-compatible notes.');
					if (name === NoteName.Lowest || name === NoteName.Highest)
						issues.add('Replace 0-0 and H-H notes with PT3-compatible notes.');
					if (row.volume === -1) issues.add('Replace explicit zero channel volumes.');
					if (
						row.effects.some((slot) => {
							const effect = normalizePt3CommandNumber(slot);
							return (
								effect &&
								(!PT3_CHANNEL_EFFECTS.has(effect.effect) ||
									(effect.tableIndex ?? -1) >= 0 ||
									(effect.effect === EffectType.Speed && effect.parameter === 0))
							);
						})
					) {
						issues.add(
							'Replace unsupported channel effects and effect table references.'
						);
					}
					if (row.effects.some(exceedsPt3Position)) {
						issues.add('Use positions up to 3F with 4XY and up to FE with 5XY.');
					}
				}
			}
		}
		if (usedInstruments.size > 31)
			issues.add('Use at most 31 instruments on each TurboSound chip.');
		if (usedOrnaments.size > 15)
			issues.add('Use at most 15 ornaments on each TurboSound chip.');
	}

	if (!turboSound && largestBank(instruments) > 31)
		issues.add('Use at most 31 instruments per AY.');
	if (!turboSound && largestBank(tables) > 15)
		issues.add('Use at most 15 nonzero ornaments per AY.');
	for (const table of tables) {
		if (!turboSound && (table.id < 0 || table.id >= 15)) issues.add('Use ornament slots 1–F.');
		if (
			table.additive ||
			table.rows.length > 255 ||
			table.rows.some((row) => row < -128 || row > 127)
		) {
			issues.add('Use non-additive ornaments with up to 255 signed 8-bit steps.');
		}
	}
	for (const instrument of instruments) {
		if (instrument.chipType !== 'ay') continue;
		const slot = instrumentIdToNumber(instrument.id);
		if (slot < 1 || (!turboSound && slot > 31)) issues.add('Use instrument slots 1–V.');
		if (
			instrument.macros?.retriggerEnvelope?.values.some(Boolean) ||
			instrument.macros?.envelopeShape?.values.some(Boolean)
		) {
			issues.add(
				'Set envelope shapes in the pattern and remove instrument envelope retriggers.'
			);
		}
		if (AY_INSTRUMENT_SPEC.hasPayload(instrument)) {
			issues.add('Replace instruments that use PCM samples or timer macros.');
		}
		const macros = Object.values(instrument.macros ?? {});
		if (
			macros.some(
				(macro) =>
					macro.values.length > MAX_PT3_INSTRUMENT_STEPS || (macro.release ?? -1) >= 0
			)
		) {
			issues.add('Use instruments with up to 64 steps and no release point.');
		}
		if (
			macros.some(
				(macro) =>
					macro.values.length !== macros[0].values.length || macro.loop !== macros[0].loop
			)
		) {
			issues.add('Use one sequence length and loop point per instrument.');
		}
		if (
			instrument.macros?.envelopeAdd?.values.some(
				(value) =>
					Number(value) < PT3_ENVELOPE_OFFSET.min ||
					Number(value) > PT3_ENVELOPE_OFFSET.max
			)
		) {
			issues.add('Keep instrument envelope offsets within −16 to 15.');
		}
	}
	return [...issues];
}
