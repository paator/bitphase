export const OPN_FM_CHANNEL_COUNT = 3;
export const OPN_OPERATOR_COUNT = 4;

export const OPN_DEFAULT_CLOCK = 3_500_000;
export const OPN_CLOCK_DIVIDER = 72;

export const OPN_LEVEL_MAX = 127;
export const OPN_ALL_OPERATORS = 15;

export const OPN_EXTENDED_CHANNEL = 2;
export const OPN_OPERATOR_ROLES = ['operator1', 'operator2', 'operator3', 'operator4'];
export const OPN_CSM_ROLE = 'csm';

export const OPN_REGISTER_COUNT = 0xb4;
export const OPN_REG_TIMER_A_HIGH = 0x24;
export const OPN_REG_TIMER_A_LOW = 0x25;
export const OPN_REG_MODE = 0x27;
export const OPN_MODE_EXTENDED = 0x40;
export const OPN_MODE_CSM = 0x81;
export const OPN_TIMER_A_STEPS = 1024;
export const OPN_REG_KEY = 0x28;
export const OPN_REG_OPERATOR = 0x30;
export const OPN_REG_FNUM = 0xa0;
export const OPN_REG_BLOCK = 0xa4;
export const OPN_REG_ALGORITHM = 0xb0;
export const OPN_OPERATOR_OFFSETS = [0, 8, 4, 12];
export const OPN_EXTENDED_FNUM_REGISTERS = [0xa9, 0xaa, 0xa8, 0xa2];

export const OPN_OPERATOR_BYTES = 7;
export const OPN_LEVEL_BYTE = 1;
export const OPN_ALGORITHM_BYTE = OPN_OPERATOR_COUNT * OPN_OPERATOR_BYTES;
export const OPN_VOICE_BYTES = OPN_ALGORITHM_BYTE + 1;

export const YMFM_TYPE_YM2203_VOICES = 21;

export const OPN_FM_PEAK = 16384;
export const OPN_OUTPUT_GAIN = 1 / 24576;
