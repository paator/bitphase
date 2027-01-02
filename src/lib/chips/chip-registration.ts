export const CHIP_TYPES = ['ay', 'nes', 'saa', 'opll', 'opn', 'ym2203'] as const;
export type ChipType = (typeof CHIP_TYPES)[number];

export const DEFAULT_CHIP_TYPE: ChipType = CHIP_TYPES[0];
