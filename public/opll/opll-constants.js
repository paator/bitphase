export const OPLL_FM_CHANNEL_COUNT = 9;
/** In drum mode channels 7-9 give way to bass drum, snare, tom, cymbal and hi-hat */
export const OPLL_DRUM_MODE_FM_CHANNEL_COUNT = 6;
export const OPLL_DRUM_MODE_CHANNEL_COUNT = 11;
export const OPLL_VOICE_COUNT = 11;

export const OPLL_NTSC_CLOCK = 3_579_545;
export const OPLL_CLOCK_DIVIDER = 72;

export const OPLL_LEVEL_MAX = 15;
export const OPLL_MODULATOR_LEVEL_MAX = 63;

/** Tuning values work like periods: this many steps to a semitone, larger is lower */
export const OPLL_STEPS_PER_SEMITONE = 16;
/** The tuning table starts at C of this octave, which is 0.5 Hz */
export const OPLL_LOWEST_OCTAVE = -5;
/** Tuning value of 440 Hz */
export const OPLL_TUNING_A440 = 1056;

export const OPLL_REGISTER_COUNT = 0x39;
export const OPLL_REG_RHYTHM = 0x0e;
export const OPLL_REG_FNUM = 0x10;
export const OPLL_REG_BLOCK = 0x20;
export const OPLL_REG_PATCH = 0x30;
export const OPLL_RHYTHM_ENABLE = 0x20;

/** ymfm_chip_type in external/ymfm/ymfm_bitphase.cpp */
export const YMFM_TYPE_YM2413_VOICES = 20;

/** Peak of one FM voice and of one drum in ymfm's per-voice output */
export const OPLL_FM_PEAK = 256;
export const OPLL_DRUM_PEAK = 512;
export const OPLL_OUTPUT_GAIN = 1 / 768;
