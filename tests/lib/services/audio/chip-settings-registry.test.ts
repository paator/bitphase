import { describe, expect, it } from 'vitest';
import { ChipSettingsRegistry } from '../../../../src/lib/services/audio/chip-settings';

describe('ChipSettingsRegistry', () => {
	it('shares one store across every processor of a settings scope', () => {
		const registry = new ChipSettingsRegistry();
		registry.forScope('ay').set('chipFrequency', 1_773_400);
		expect(registry.forScope('ay').get('chipFrequency')).toBe(1_773_400);
		registry.forScope('nes').set('chipFrequency', 1_789_773);
		expect(registry.forScope('ay').get('chipFrequency')).toBe(1_773_400);
		expect(registry.forScope('nes').get('chipFrequency')).toBe(1_789_773);
	});
});
