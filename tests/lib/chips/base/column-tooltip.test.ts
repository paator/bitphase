import { describe, expect, it } from 'vitest';
import { patternFieldName, patternFieldTooltip } from '@/lib/chips/base/column-tooltip';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { Table } from '@/lib/models/project';
import { Effect, EffectType, Note, NoteName, Song } from '@/lib/models/song';
import { AY_CHIP } from '@/lib/chips/ay/core';
import { patternEditingChip } from '@/lib/chips/ay/pt3-pattern-editing';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';

describe('pattern field tooltips', () => {
	it('names a field from its schema key', () => {
		expect(patternFieldName(AY_CHIP_SCHEMA, 'note')).toBe('Note');
		expect(patternFieldName(AY_CHIP_SCHEMA, 'envelopeShape')).toBe('Envelope Shape');
		expect(patternFieldName(AY_CHIP_SCHEMA, 'envelopeValue')).toBe('Envelope Value');
		expect(patternFieldName(AY_CHIP_SCHEMA, 'effect2')).toBe('Effect 3');
	});

	it('shows the cell value with the field name', () => {
		expect(patternFieldTooltip(AY_CHIP_SCHEMA, 'volume', 15)).toEqual({
			label: 'Volume',
			accentColor: 'var(--color-pattern-text)',
			value: 'F'
		});
		expect(patternFieldTooltip(AY_CHIP_SCHEMA, 'note', new Note(NoteName.C, 4)).value).toBe(
			'C-4'
		);
		expect(patternFieldTooltip(AY_CHIP_SCHEMA, 'note').value).toBe('---');
	});

	it('names an effect and shows the table it points at', () => {
		const tables = [new Table(0, [0, 3, 7], 2, 'Bass')];
		const inline = patternFieldTooltip(
			AY_CHIP_SCHEMA,
			'effect',
			new Effect('A'.charCodeAt(0), 1, 0x23)
		);
		expect(inline.value).toBe('A123');
		expect(inline.detail).toContain('Arpeggio');

		const fromTable = patternFieldTooltip(
			AY_CHIP_SCHEMA,
			'effect',
			new Effect('A'.charCodeAt(0), 1, 0, 0),
			{ tables }
		);
		expect(fromTable.value).toBe('A1T1');
		expect(fromTable.detail).toContain('Arpeggio');
		expect(fromTable.detail).toContain('Bass');
		expect(fromTable.detail).toContain('0 3 7');
		expect(fromTable.detail).toContain('loop 2');
	});

	it('uses PT3 command letters and names in PT3 mode', () => {
		const song = new Song(AY_CHIP_SCHEMA);
		song.chipType = 'ay';
		song.setSetting(PT3_MODE_SETTING, true);
		const { schema, hints } = patternEditingChip(AY_CHIP, song);
		const tooltip = (effect: Effect) => patternFieldTooltip(schema, 'effect', effect, hints);
		expect(tooltip(new Effect(EffectType.Speed, 0, 5))).toMatchObject({
			value: 'B.05',
			detail: 'B.XY: Speed (XY: ticks)'
		});
		expect(tooltip(new Effect(EffectType.Portamento, 1, 0x20)).value).toBe('3120');
		expect(tooltip(new Effect(EffectType.EnvelopeSlideUp, 1, 2)).value).toBe('9102');
		expect(tooltip(new Effect(EffectType.EnvelopeSlideDown, 1, 2)).value).toBe('A102');
		expect(patternFieldTooltip(schema, 'table', 1, hints)).toMatchObject({
			label: 'Ornament',
			value: '1'
		});
		expect(patternFieldTooltip(schema, 'effect', null, hints).value).toBe('....');
	});

	it('shows the instrument name', () => {
		const tip = patternFieldTooltip(AY_CHIP_SCHEMA, 'instrument', 3, {
			instruments: [{ id: '03', name: 'Lead' }]
		});
		expect(tip.value).toBe('03');
		expect(tip.detail).toBe('Lead');
		expect(patternFieldTooltip(AY_CHIP_SCHEMA, 'instrument', 0).detail).toBeUndefined();
	});

	it('shows the selected table contents', () => {
		const tip = patternFieldTooltip(AY_CHIP_SCHEMA, 'table', 1, {
			tables: [new Table(0, [1, -2, 4], 0, 'Lead')],
			asHex: true
		});
		expect(tip.value).toBe('1');
		expect(tip.detail).toBe('Lead\n1 -2 4');
	});
});
