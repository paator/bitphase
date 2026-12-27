import { NES_CHIP as NES_CHIP_CORE } from './core';

export const NES_CHIP = {
	...NES_CHIP_CORE,
	loadInstrumentEditor: () => import('./NESInstrumentEditor.svelte'),
	loadPreviewRow: () => import('../base/VolumePreviewRow.svelte'),
	loadEffectReference: () => import('./NESEffectReference.svelte')
} as const;

export { NESProcessor } from './processor';
export { NESConverter } from './adapter';
export { NESFormatter } from './formatter';
export { NESChipRenderer } from './renderer';
export { NES_CHIP_SCHEMA } from './schema';
