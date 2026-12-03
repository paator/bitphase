import { describe, expect, it } from 'vitest';
import { ChipSettingsRegistry } from '../../../../src/lib/services/audio/chip-settings';

describe('ChipSettingsRegistry', () => {
	it('shares one store across every processor of a chip type', () => {
		const registry = new ChipSettingsRegistry();
		registry.forChip('ay').set('chipFrequency', 1_773_400);
		expect(registry.forChip('ay').get('chipFrequency')).toBe(1_773_400);
		registry.forChip('nes').set('chipFrequency', 1_789_773);
		expect(registry.forChip('ay').get('chipFrequency')).toBe(1_773_400);
		expect(registry.forChip('nes').get('chipFrequency')).toBe(1_789_773);
	});
});
