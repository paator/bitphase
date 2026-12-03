import { SAA_CHIP as SAA_CHIP_CORE } from './core';

export const SAA_CHIP = {
	...SAA_CHIP_CORE,
	loadInstrumentEditor: () => import('./SAAInstrumentEditor.svelte'),
	loadPreviewRow: () => import('./SAAPreviewRow.svelte'),
	loadEffectReference: () => import('./SAAEffectReference.svelte')
} as const;

export { SAAProcessor } from './processor';
export { SAAConverter } from './adapter';
export { SAAFormatter } from './formatter';
export { SAAChipRenderer } from './renderer';
export { SAA_CHIP_SCHEMA } from './schema';
