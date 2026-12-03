import { describe, expect, it } from 'vitest';
import { copyChipSettings } from '@/lib/chips/base/chip-settings';
import { applySchemaDefaults, type ChipSchema, type ChipSetting } from '@/lib/chips/base/schema';
import { Song } from '@/lib/models/song';

const SETTINGS: ChipSetting[] = [
	{ key: 'stereoLayout', label: 'Stereo', type: 'select', defaultValue: 'ABC', group: 'chip' },
	{ key: 'chipVariant', label: 'Variant', type: 'select', defaultValue: 'AY', group: 'chip' }
];

const SCHEMA = {
	chipType: 'test',
	template: '',
	fields: {},
	channelLabels: ['A'],
	settings: SETTINGS,
	normalizeSettings: (record) =>
		record.stereoLayout === 'mono' ? { ...record, chipVariant: 'YM' } : record
} satisfies ChipSchema;

describe('copyChipSettings', () => {
	it('copies defined schema settings and skips missing ones', () => {
		const source = new Song();
		source.setSetting('stereoLayout', 'ACB');
		const target = new Song();
		target.chipVariant = 'YM';

		copyChipSettings(source, target, SETTINGS);

		expect(target.getSetting('stereoLayout')).toBe('ACB');
		expect(target.chipVariant).toBe('YM');
	});
});

describe('applySchemaDefaults', () => {
	it('fills only unset settings and then normalizes the result', () => {
		const song = new Song();
		song.setSetting('stereoLayout', 'mono');

		applySchemaDefaults(song, SCHEMA);

		expect(song.getSetting('stereoLayout')).toBe('mono');
		expect(song.chipVariant).toBe('YM');
	});
});
