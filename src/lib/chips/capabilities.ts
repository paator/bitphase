import type { Chip } from './types';

export const CHIP_CAPABILITY_KEYS = [
	'headerRoutes',
	'autoEnvelope',
	'pianoEffectGesture',
	'transposeAdditionalPitch',
	'playbackDebug',
	'loadEffectReference',
	'loadInstrumentEditor',
	'loadPreviewRow'
] as const;

export type ChipCapabilityKey = (typeof CHIP_CAPABILITY_KEYS)[number];

export const CHIP_SCHEMA_CAPABILITY_KEYS = [
	'stickyChannelEffects',
	'globalStickyRows',
	'settingSideEffects',
	'patternColumnTooltip',
	'patternColumnHelp',
	'describePatternRowField'
] as const;

export type ChipSchemaCapabilityKey = (typeof CHIP_SCHEMA_CAPABILITY_KEYS)[number];

export function chipCapabilities(chip: Chip): Record<ChipCapabilityKey, boolean> {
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

export function chipSchemaCapabilities(chip: Chip): Record<ChipSchemaCapabilityKey, boolean> {
	return {
		stickyChannelEffects: chip.schema.stickyChannelEffectGroup != null,
		globalStickyRows: chip.schema.readGlobalStickyRow != null,
		settingSideEffects: chip.schema.applySettingSideEffects != null,
		patternColumnTooltip: chip.hints.patternColumnTooltip != null,
		patternColumnHelp: chip.hints.patternColumnHelp != null,
		describePatternRowField: chip.hints.describePatternRowField != null
	};
}
