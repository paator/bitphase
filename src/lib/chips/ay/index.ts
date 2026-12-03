import { AY_CHIP as AY_CHIP_CORE } from './core';

export const AY_CHIP = {
	...AY_CHIP_CORE,
	loadInstrumentEditor: () => import('./AYInstrumentEditor.svelte'),
	loadPreviewRow: () => import('./AYPreviewRow.svelte'),
	loadEffectReference: () => import('./AYEffectReference.svelte')
} as const;

export { AYProcessor } from './processor';
export { AYConverter } from './adapter';
export { AYFormatter } from './formatter';
export { AYChipRenderer } from './renderer';
