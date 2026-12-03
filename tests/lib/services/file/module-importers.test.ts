import { describe, expect, it } from 'vitest';
import { CHIP_TYPES } from '../../../../src/lib/chips/chip-registration';
import { getCoreChipByType } from '../../../../src/lib/chips/core-chips';
import { getInstrumentSpec } from '../../../../src/lib/chips/instrument-registry';
import {
	MODULE_IMPORTERS,
	findModuleImporter,
	moduleImportAccept
} from '../../../../src/lib/services/file/module-importers';

describe('module importers', () => {
	it('sniffs PT3 before VT2 and exposes every extension', () => {
		const header = 'ProTracker 3.7 compilation of';
		const importer = findModuleImporter(new ArrayBuffer(0), header);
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
});

describe('instrument specs', () => {
	it('reads each chip instrument spec from the core chip', () => {
		for (const type of CHIP_TYPES) {
			expect(getInstrumentSpec(type)).toBe(getCoreChipByType(type)!.instrument);
		}
		expect(getInstrumentSpec('missing').constructor.name).toBe('ChipInstrumentSpec');
	});
});
