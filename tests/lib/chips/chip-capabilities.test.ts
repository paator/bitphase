import { describe, expect, it } from 'vitest';
import type { Chip } from '../../../src/lib/chips/types';
import { CHIP_TYPES } from '../../../src/lib/chips/chip-registration';
import { getAllChips } from '../../../src/lib/chips/registry';

type ChipCapabilityKey =
	| 'headerRoutes'
	| 'autoEnvelope'
	| 'pianoEffectGesture'
	| 'transposeAdditionalPitch'
	| 'playbackDebug'
	| 'loadEffectReference'
	| 'loadInstrumentEditor'
	| 'loadPreviewRow';

type ChipSchemaCapabilityKey =
	| 'stickyChannelEffects'
	| 'globalStickyRows'
	| 'settingSideEffects'
	| 'patternColumnTooltip'
	| 'patternColumnHelp'
	| 'describePatternRowField';

function chipCapabilities(chip: Chip): Record<ChipCapabilityKey, boolean> {
	return {
		headerRoutes: chip.headerRoutes != null,
		autoEnvelope: chip.autoEnvelope != null,
		pianoEffectGesture: chip.pianoEffectGesture != null,
		transposeAdditionalPitch: chip.transposeAdditionalPitch != null,
		playbackDebug: chip.playbackDebug != null,
		loadEffectReference: chip.loadEffectReference != null,
		loadInstrumentEditor: chip.loadInstrumentEditor != null,
		loadPreviewRow: chip.loadPreviewRow != null
	};
}

function chipSchemaCapabilities(chip: Chip): Record<ChipSchemaCapabilityKey, boolean> {
	return {
		stickyChannelEffects: chip.schema.stickyChannelEffectGroup != null,
		globalStickyRows: chip.schema.readGlobalStickyRow != null,
		settingSideEffects: chip.schema.applySettingSideEffects != null,
		patternColumnTooltip: chip.hints.patternColumnTooltip != null,
		patternColumnHelp: chip.hints.patternColumnHelp != null,
		describePatternRowField: chip.hints.describePatternRowField != null
	};
}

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
			describePatternRowField: true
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
	opll: {
		capabilities: {
			headerRoutes: false,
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
			patternColumnTooltip: false,
			patternColumnHelp: true,
			describePatternRowField: false
		}
	},
	opn: {
		capabilities: {
			headerRoutes: false,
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
	},
	ym2203: {
		capabilities: {
			headerRoutes: false,
			autoEnvelope: false,
			pianoEffectGesture: false,
			transposeAdditionalPitch: false,
			playbackDebug: false,
			loadEffectReference: false,
			loadInstrumentEditor: false,
			loadPreviewRow: false
		},
		schema: {
			stickyChannelEffects: false,
			globalStickyRows: false,
			settingSideEffects: false,
			patternColumnTooltip: false,
			patternColumnHelp: false,
			describePatternRowField: false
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
