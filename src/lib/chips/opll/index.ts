import { OPLL_CHIP as OPLL_CHIP_CORE } from './core';

export const OPLL_CHIP = {
	...OPLL_CHIP_CORE,
	loadInstrumentEditor: () => import('./OPLLInstrumentEditor.svelte'),
	loadPreviewRow: () => import('../base/VolumePreviewRow.svelte'),
	loadEffectReference: () => import('./OPLLEffectReference.svelte')
} as const;

export { OPLLProcessor } from './processor';
export { OPLLConverter } from './adapter';
export { OPLLFormatter } from './formatter';
export { OPLLChipRenderer } from './renderer';
export { OPLL_CHIP_SCHEMA } from './schema';
