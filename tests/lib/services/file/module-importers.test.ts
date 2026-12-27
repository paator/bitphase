import { describe, expect, it } from 'vitest';
import { CHIP_TYPES } from '../../../../src/lib/chips/chip-registration';
import { getCoreChipByType } from '../../../../src/lib/chips/core-chips';
import { getInstrumentSpec } from '../../../../src/lib/chips/instrument-registry';
import {
	MODULE_IMPORTERS,
	findModuleImporter,
	moduleImportAccept,
	unknownModuleMessage
} from '../../../../src/lib/services/file/module-importers';

const bytes = (text: string) => new TextEncoder().encode(text).slice().buffer;

describe('module importers', () => {
	it('sniffs PT3 before VT2 and exposes every extension', () => {
		const header = 'ProTracker 3.7 compilation of';
		const importer = findModuleImporter(bytes(header), header);
		expect(importer?.id).toBe('pt3');
		expect(moduleImportAccept()).toContain('.pt3');
		expect(moduleImportAccept()).toContain('.ftm');
		expect(MODULE_IMPORTERS.map((entry) => entry.id)).toEqual([
			'etracker',
			'ftm',
			'taym',
			'psg',
			'pt3',
			'vt2'
		]);
	});

	it.each([
		{ content: '', text: '“song.pt3” is empty' },
		{ content: 'PK\x03\x04', text: 'is a ZIP archive' },
		{ content: '<!DOCTYPE html>', text: 'is a web page' },
		{ content: 'ab\x01cd', text: 'starts with “ab.cd”' }
	])('says that the file $text', ({ content, text }) => {
		expect(findModuleImporter(bytes(content), content)).toBeNull();
		expect(unknownModuleMessage('song.pt3', bytes(content))).toContain(text);
	});
});

describe('instrument specs', () => {
	it('reads each chip instrument spec from the core chip', () => {
		for (const type of CHIP_TYPES) {
			expect(getInstrumentSpec(type)).toBe(getCoreChipByType(type)!.instrument);
		}
		expect(getInstrumentSpec('missing').constructor.name).toBe('ChipInstrumentSpec');
	});
});
