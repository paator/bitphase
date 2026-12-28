export const NES_CHANNEL_COUNT = 5;
export const NES_PULSE_TUNING_LIMITS = { lowest: 2048, highest: 9 };
export const NES_TRIANGLE_TUNING_LIMITS = { lowest: 2048, highest: 1 };

export const NES_APU_STRUCT_SIZE = 512;
export const NES_DMC_STRUCT_SIZE = 512;

export const NES_NTSC_CPU_FREQUENCY = 1_789_773;
export const NES_PAL_CPU_FREQUENCY = 1_662_607;
export const NES_RENDER_CLOCK_DIVIDER = 8;

export const NES_SQUARE_LENGTH_NIBBLE = 0xf;
export const NES_TRIANGLE_LINEAR_RELOAD = 0x7f;

export const NES_APU_STATUS_PULSE = 0x03;
export const NES_APU_STATUS_TRIANGLE_NOISE = 0x0c;
export const NES_APU_STATUS_DPCM = 0x10;

export const NES_APU_OUTPUT_GAIN = 2.0;
export const NES_APU_OUTPUT_SCALE = NES_APU_OUTPUT_GAIN / 8192;
