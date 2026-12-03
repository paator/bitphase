export const CHIP_TYPES = ['ay', 'nes', 'saa'] as const;
export type ChipType = (typeof CHIP_TYPES)[number];

export const DEFAULT_CHIP_TYPE: ChipType = CHIP_TYPES[0];

export const LEGACY_CHIP_TYPE: ChipType = 'ay';

export const LEGACY_CHANNEL_LABELS: readonly string[] = ['A', 'B', 'C'];
