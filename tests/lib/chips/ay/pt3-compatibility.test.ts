import { expect, it } from 'vitest';
import { AYConverter } from '@/lib/chips/ay/adapter';
import { AY_CHIP } from '@/lib/chips/ay/core';
import { AYFormatter } from '@/lib/chips/ay/formatter';
import { PatternEffectHandling } from '@/lib/services/pattern/editing/pattern-effect-handling';
import { AY_CHIP_SCHEMA, AY_PT3_PATTERN_SCHEMA } from '@/lib/chips/ay/schema';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { allowsEffectColumnChanges } from '@/lib/chips/base/channel-effect-columns';
import { applySchemaDefaults } from '@/lib/chips/base/schema';
import { patternEditingChip } from '@/lib/chips/ay/pt3-pattern-editing';
import { clampPt3Positions } from '@/lib/chips/ay/pt3-positions';
import { getPt3CompatibilityIssues } from '@/lib/chips/ay/pt3-compatibility';
import { Effect, EffectType, Instrument, Note, NoteName, Pattern, Song } from '@/lib/models/song';

it('offers PT3 compatibility mode with Off and On choices and defaults to Off', () => {
	const setting = AY_CHIP_SCHEMA.settings?.find(({ key }) => key === PT3_MODE_SETTING);
	expect(setting).toMatchObject({
		label: 'PT3 compatibility mode',
		options: [
			{ label: 'Off', value: false },
			{ label: 'On', value: true }
		]
	});
	const song = new Song(AY_CHIP_SCHEMA);
	applySchemaDefaults(song, AY_CHIP_SCHEMA);
	expect(song.getSetting(PT3_MODE_SETTING)).toBe(false);
});

it('blocks unsupported content even in patterns outside the order', () => {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	const unused = new Pattern(7, 1, AY_CHIP_SCHEMA);
	const row = unused.channels[0].rows[0];
	row.note = new Note(NoteName.C, 0);
	row.effects = [new Effect(EffectType.Vibrato)];
	song.patterns.push(unused);

	expect(
		getPt3CompatibilityIssues({
			songs: [song],
			patterns: [song.patterns],
			patternOrder: [0],
			instruments: [],
			tables: [],
			settings: {}
		})
	).toEqual([
		'Use notes in the range C-1 to B-8.',
		'Replace unsupported channel effects and effect table references.'
	]);
});

it.each([NoteName.Lowest, NoteName.Highest])('blocks note %i, which PT3 cannot hold', (name) => {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	song.patterns[0].channels[0].rows[0].note = new Note(name, 0);

	expect(
		getPt3CompatibilityIssues({
			songs: [song],
			patterns: [song.patterns],
			patternOrder: [0],
			instruments: [],
			tables: [],
			settings: {}
		})
	).toEqual(['Replace 0-0 and H-H notes with PT3-compatible notes.']);
});

it('hides the global effect column and reads channel slides as shared envelope effects', () => {
	expect(AY_PT3_PATTERN_SCHEMA.globalTemplate).toBe('{envelopeValue} {noiseValue}');
	expect(AY_PT3_PATTERN_SCHEMA.globalFields?.envelopeEffect).toBeUndefined();
	const converter = new AYConverter(true);
	const generic = converter.toGeneric(new Pattern(0, 1, AY_CHIP_SCHEMA));
	for (const [channel, command] of ['9305', 'A20F'].entries()) {
		generic.channels[channel].rows[0].effect =
			PatternEffectHandling.parseEffectFromString(command);
	}
	const pattern = converter.fromGeneric(generic);
	expect(pattern.channels[0].rows[0].effects[0]).toEqual(
		new Effect(EffectType.EnvelopeSlideUp, 3, 5)
	);
	expect(pattern.channels[1].rows[0].effects[0]).toEqual(
		new Effect(EffectType.EnvelopeSlideDown, 2, 15)
	);
	expect(
		AY_PT3_PATTERN_SCHEMA.readGlobalStickyRow?.(
			pattern.patternRows[0],
			pattern.channels.map((channel) => channel.rows[0])
		)
	).toMatchObject({ effect: { effect: EffectType.SlideDown, delay: 2, parameter: 15 } });
});

it('round-trips portamento and speed through their PT3 editor numbers', () => {
	const converter = new AYConverter(true);
	const pattern = new Pattern(0, 1, AY_CHIP_SCHEMA);
	pattern.channels[0].rows[0].effects = [new Effect(EffectType.Portamento, 2, 8)];
	pattern.channels[1].rows[0].effects = [new Effect(EffectType.Speed, 0, 6)];
	const generic = converter.toGeneric(pattern);
	expect(generic.channels[0].rows[0].effect).toMatchObject({ effect: 3, delay: 2, parameter: 8 });
	expect(generic.channels[1].rows[0].effect).toMatchObject({
		effect: 0xb,
		delay: 0,
		parameter: 6
	});
	expect(
		PatternEffectHandling.formatEffectAsString(
			PatternEffectHandling.parseEffectFromString('B.06')
		)
	).toBe('B.06');

	generic.channels[0].rows[0].effect = PatternEffectHandling.parseEffectFromString('340C');
	generic.channels[1].rows[0].effect = PatternEffectHandling.parseEffectFromString('B.07');
	const edited = converter.fromGeneric(generic);
	expect(edited.channels[0].rows[0].effects[0]).toEqual(new Effect(EffectType.Portamento, 4, 12));
	expect(edited.channels[1].rows[0].effects[0]).toEqual(new Effect(EffectType.Speed, 0, 7));
});

it('allows a stored envelope period on a row without an envelope shape', () => {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	const row = song.patterns[0].patternRows[0];
	row.envelopeValue = 0x1234;
	expect(
		getPt3CompatibilityIssues({
			songs: [song],
			patterns: [song.patterns],
			patternOrder: [0],
			instruments: [],
			tables: [],
			settings: {}
		})
	).toEqual([]);
	expect(AY_PT3_PATTERN_SCHEMA.readGlobalStickyRow?.(row, [{ envelopeShape: 0 }])).toMatchObject({
		closesEarlierGroups: false,
		skipFieldKeys: ['envelopeValue']
	});
});

it('displays and stores zero noise and envelope periods as blank cells in PT3 mode', () => {
	const converter = new AYConverter(true);
	const formatter = new AYFormatter();
	const pattern = new Pattern(0, 1, AY_CHIP_SCHEMA);
	pattern.patternRows[0].noiseValue = -1;
	pattern.patternRows[0].envelopeValue = -1;
	const generic = converter.toGeneric(pattern);
	const row = formatter.formatRow(
		generic.patternRows[0],
		generic.channels.map((channel) => channel.rows[0]),
		0,
		AY_PT3_PATTERN_SCHEMA
	);
	expect(row.split(/\s+/).slice(1, 3)).toEqual(['....', '..']);

	const typed = formatter.parseRow(
		row.replace(/^([^ ]+ +)\.\.\.\.( +)\.\./, (_match, start, gap) => `${start}0000${gap}00`),
		AY_PT3_PATTERN_SCHEMA
	);
	generic.patternRows[0] = typed.patternRow;
	expect(converter.fromGeneric(generic).patternRows[0]).toMatchObject({
		envelopeValue: 0,
		noiseValue: 0
	});
	expect(new AYConverter().toGeneric(pattern).patternRows[0]).toMatchObject({
		envelopeValue: -1,
		noiseValue: -1
	});
});

it.each([
	{ type: EffectType.SamplePosition, allowed: 0x3f },
	{ type: EffectType.OrnamentPosition, allowed: 0xfe }
])('limits position command $type to $allowed', ({ type, allowed }) => {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	const row = song.patterns[0]!.channels[0]!.rows[0]!;
	const issues = () =>
		getPt3CompatibilityIssues({
			songs: [song],
			patterns: [song.patterns],
			patternOrder: [0],
			instruments: [],
			tables: [],
			settings: {}
		});
	row.effects = [new Effect(type, 0, allowed)];
	expect(issues()).toEqual([]);
	row.effects = [new Effect(type, 0, allowed + 1)];
	expect(issues()).toEqual(['Use positions up to 3F with 4XY and up to FE with 5XY.']);
	clampPt3Positions(song.patterns);
	expect(row.effects[0]!.parameter).toBe(allowed);
});

it('limits instruments to 64 steps', () => {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	const issues = (steps: number) => {
		const instrument = new Instrument('01', '', 'ay');
		instrument.macros = { volume: { values: Array(steps).fill(15), loop: 0 } };
		return getPt3CompatibilityIssues({
			songs: [song],
			patterns: [song.patterns],
			patternOrder: [0],
			instruments: [instrument],
			tables: [],
			settings: {}
		});
	};
	expect(issues(64)).toEqual([]);
	expect(issues(65)).toEqual(['Use instruments with up to 64 steps and no release point.']);
});

it('does not offer effect column changes in PT3 mode', () => {
	expect(allowsEffectColumnChanges(AY_CHIP_SCHEMA)).toBe(true);
	expect(allowsEffectColumnChanges(AY_PT3_PATTERN_SCHEMA)).toBe(false);
});

it('describes columns and commands with their PT3 meaning', () => {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	expect(patternEditingChip(AY_CHIP, song).hints).toBe(AY_CHIP.hints);

	song.setSetting(PT3_MODE_SETTING, true);
	const { hints, schema } = patternEditingChip(AY_CHIP, song);
	const fields = [...Object.keys(schema.globalFields ?? {}), ...Object.keys(schema.fields)];
	expect(fields.filter((field) => !hints.patternColumnHelp?.(field))).toEqual([]);
	expect(hints.patternColumnHelp?.('noiseValue')).toContain('Empty (..) = 00');
	const speed = new Effect(EffectType.Speed, 0, 6);
	const portamento = new Effect(EffectType.Portamento, 3, 15);
	expect(hints.describeEffect?.(speed)).toBe('B.XY: Speed (XY: ticks)');
	expect(hints.describeEffect?.(portamento)).toBe('3XYZ: Portamento (X: step length; YZ: speed)');
});

it('starts mid-song without an envelope slide that a later channel cancels', () => {
	const slide = { effects: [new Effect(EffectType.EnvelopeSlideUp, 1, 4)] };
	const envelope = { envelopeShape: 10, effects: [null] };
	const read = (channels: Record<string, unknown>[]) =>
		AY_PT3_PATTERN_SCHEMA.readGlobalStickyRow!({ envelopeValue: 0x100 }, channels);
	expect(read([slide, envelope])).toMatchObject({ group: null, closesEarlierGroups: true });
	expect(read([envelope, slide])).toMatchObject({ group: 'envelope-slide' });
	expect(read([{ ...slide, ...{ envelopeShape: 10 } }])).toMatchObject({
		group: 'envelope-slide'
	});
});
