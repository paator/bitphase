import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CHIP_TYPES } from '../../../src/lib/chips/chip-registration';
import { getCoreChipByType } from '../../../src/lib/chips/core-chips';

describe('audio slot registration', () => {
	it('registers a worklet slot for every chip audioSlotKind', () => {
		const source = readFileSync(
			join(dirname(fileURLToPath(import.meta.url)), '../../../public/audio/builtin-audio-slots.js'),
			'utf8'
		);
		for (const type of CHIP_TYPES) {
			const chip = getCoreChipByType(type);
			expect(chip).not.toBeNull();
			expect(source).toContain(`registerAudioSlotKind('${chip!.audioSlotKind}'`);
		}
	});
});
