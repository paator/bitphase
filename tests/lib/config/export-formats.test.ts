import { describe, expect, it } from 'vitest';
import { buildExportMenuItems, getExportFormat } from '../../../src/lib/config/export-formats';
import { buildChipConfiguration } from '../../../src/lib/services/file/chip-configuration';

describe('export formats', () => {
	it('shows PSG and SNDH for single AY', () => {
		const config = buildChipConfiguration(['ay']);
		const items = buildExportMenuItems(config);
		const labels = items.map((item) => item.label);

		expect(labels).toContain('WAV');
		expect(labels).toContain('PSG');
		expect(labels).toContain('TAYM');
		expect(labels).toContain('SNDH');
		expect(labels).toContain('TAP');
		expect(labels).toContain('VGM');
		expect(labels).not.toContain('PSG (ZIP)');
		expect(labels).not.toContain('TAYM (ZIP)');
	});

	it('shows PSG (ZIP) for multiple AY chips', () => {
		const config = buildChipConfiguration(['ay', 'ay']);
		const items = buildExportMenuItems(config);
		const labels = items.map((item) => item.label);

		expect(labels).toContain('WAV');
		expect(labels).toContain('PSG (ZIP)');
		expect(labels).toContain('VGM');
		expect(labels).toContain('TAYM (ZIP)');
		expect(labels).not.toContain('PSG');
		expect(labels).not.toContain('TAYM');
		expect(labels).not.toContain('SNDH');
	});

	it('says which formats leave out the FM of a YM2203', () => {
		const labels = (scopes: string[]) =>
			buildExportMenuItems(buildChipConfiguration(scopes)).map((item) => item.label);
		const ym2203 = ['ym2203/fm', 'ym2203/ssg'];
		expect(labels(ym2203)).toEqual([
			'WAV',
			'PSG (without FM)',
			'TAYM (without FM)',
			'SNDH (without FM)',
			'VGM',
			'TAP'
		]);
		expect(labels([...ym2203, ...ym2203, 'ay'])).toContain('VGM');
		expect(labels([...ym2203, ...ym2203, ...ym2203])).not.toContain('VGM');
	});

	it('shows NSF for one NES, one AY, or both', () => {
		const single = buildExportMenuItems(buildChipConfiguration(['nes']));
		expect(single.map((item) => item.label)).toContain('NSF');
		expect(single.map((item) => item.label)).not.toContain('TAP');
		expect(single.find((item) => item.label === 'NSF')?.action).toBe('export-nsf');
		expect(buildExportMenuItems(buildChipConfiguration(['ay'])).map((i) => i.label)).toContain(
			'NSF'
		);
		expect(
			buildExportMenuItems(buildChipConfiguration(['ay', 'nes'])).map((i) => i.label)
		).toContain('NSF');
		expect(
			buildExportMenuItems(buildChipConfiguration(['nes', 'nes'])).map((i) => i.label)
		).not.toContain('NSF');
		expect(
			buildExportMenuItems(buildChipConfiguration(['ay', 'ay'])).map((i) => i.label)
		).not.toContain('NSF');
	});

	it('shows VGM for NES and mixed chips within dual limits', () => {
		expect(buildExportMenuItems(buildChipConfiguration(['nes'])).map((i) => i.label)).toContain(
			'VGM'
		);
		expect(
			buildExportMenuItems(buildChipConfiguration(['ay', 'ay', 'nes'])).map((i) => i.label)
		).toContain('VGM');
	});

	it('hides VGM when more than two chips of the same type', () => {
		expect(
			buildExportMenuItems(buildChipConfiguration(['ay', 'ay', 'ay'])).map((i) => i.label)
		).not.toContain('VGM');
		expect(
			buildExportMenuItems(buildChipConfiguration(['nes', 'nes', 'nes'])).map((i) => i.label)
		).not.toContain('VGM');
		expect(
			buildExportMenuItems(buildChipConfiguration(['saa', 'saa', 'saa'])).map((i) => i.label)
		).not.toContain('VGM');
	});

	it('looks up zip exports by their own ids', () => {
		expect(getExportFormat('psg')?.label).toBe('PSG');
		expect(getExportFormat('psg-zip')?.label).toBe('PSG (ZIP)');
		expect(getExportFormat('taym')?.label).toBe('TAYM');
		expect(getExportFormat('taym-zip')?.label).toBe('TAYM (ZIP)');
	});

	it('hides VGM when a song uses a chip without a codec', () => {
		expect(
			buildExportMenuItems(buildChipConfiguration(['ay', 'sid'])).map((item) => item.label)
		).not.toContain('VGM');
	});

	it('shows VGM for any mix with at most two of each chip', () => {
		expect(buildExportMenuItems(buildChipConfiguration(['saa'])).map((i) => i.label)).toContain(
			'VGM'
		);
		expect(
			buildExportMenuItems(buildChipConfiguration(['saa', 'ay', 'ay'])).map((i) => i.label)
		).toContain('VGM');
		expect(
			buildExportMenuItems(buildChipConfiguration(['nes', 'nes', 'saa', 'saa', 'ay'])).map(
				(i) => i.label
			)
		).toContain('VGM');
		expect(
			buildExportMenuItems(
				buildChipConfiguration(['ay', 'ay', 'nes', 'nes', 'saa', 'saa'])
			).map((i) => i.label)
		).toContain('VGM');
	});
});
