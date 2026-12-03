import { describe, expect, it } from 'vitest';
import {
	chipCapabilities,
	chipSchemaCapabilities,
	type ChipCapabilityKey,
	type ChipSchemaCapabilityKey
} from '../../../src/lib/chips/capabilities';
import { CHIP_TYPES } from '../../../src/lib/chips/chip-registration';
import { getAllChips } from '../../../src/lib/chips/registry';

const EXPECTED: Record<
	(typeof CHIP_TYPES)[number],
	{
		capabilities: Record<ChipCapabilityKey, boolean>;
		schema: Record<ChipSchemaCapabilityKey, boolean>;
	}
> = {
	ay: {
		capabilities: {
			headerRoutes: false,
			autoEnvelope: true,
			pianoEffectGesture: false,
			transposeAdditionalPitch: true,
			playbackDebug: true,
			loadEffectReference: true,
			loadInstrumentEditor: true,
			loadPreviewRow: true
		},
		schema: {
			stickyChannelEffects: true,
			globalStickyRows: true,
			settingSideEffects: true,
			patternColumnTooltip: true,
			patternColumnHelp: true,
			describePatternRowField: false
		}
	},
	nes: {
		capabilities: {
			headerRoutes: false,
			autoEnvelope: false,
			pianoEffectGesture: true,
			transposeAdditionalPitch: false,
			playbackDebug: true,
			loadEffectReference: true,
			loadInstrumentEditor: true,
			loadPreviewRow: true
		},
		schema: {
			stickyChannelEffects: true,
			globalStickyRows: false,
			settingSideEffects: true,
			patternColumnTooltip: false,
			patternColumnHelp: true,
			describePatternRowField: false
		}
	},
	saa: {
		capabilities: {
			headerRoutes: true,
			autoEnvelope: false,
			pianoEffectGesture: false,
			transposeAdditionalPitch: false,
			playbackDebug: true,
			loadEffectReference: true,
			loadInstrumentEditor: true,
			loadPreviewRow: true
		},
		schema: {
			stickyChannelEffects: true,
			globalStickyRows: false,
			settingSideEffects: false,
			patternColumnTooltip: true,
			patternColumnHelp: true,
			describePatternRowField: true
		}
	}
};

describe('chip capabilities', () => {
	it('names every shipped chip', () => {
		expect(Object.keys(EXPECTED).sort()).toEqual([...CHIP_TYPES].sort());
	});

	it('matches the chip objects', () => {
		for (const chip of getAllChips()) {
			const type = chip.type as (typeof CHIP_TYPES)[number];
			expect(chipCapabilities(chip), type).toEqual(EXPECTED[type].capabilities);
			expect(chipSchemaCapabilities(chip), type).toEqual(EXPECTED[type].schema);
		}
	});
});
