import { OPN_CHIP as OPN_CHIP_CORE } from './core';

export const OPN_CHIP = {
	...OPN_CHIP_CORE,
	loadInstrumentEditor: () => import('./OPNInstrumentEditor.svelte'),
	loadPreviewRow: () => import('../base/VolumePreviewRow.svelte'),
	loadEffectReference: () => import('./OPNEffectReference.svelte')
} as const;

export { OPNProcessor } from './processor';
export { OPNConverter } from './adapter';
export { OPNFormatter } from './formatter';
export { OPNChipRenderer } from './renderer';
export { OPN_CHIP_SCHEMA } from './schema';
