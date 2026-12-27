// YM2413 with one output per voice instead of the melody/rhythm pair, for
// per-channel oscilloscopes and stems.
//
// Outputs 0-8 are the FM channels. In rhythm mode outputs 6-10 are bass drum,
// snare drum, tom, cymbal and hi-hat instead.

#pragma once

#include "ymfm_opl.h"

class ym2413_voices : public ymfm::ym2413 {
public:
	static constexpr uint32_t OUTPUTS = 11;
	using output_data = ymfm::ymfm_output<OUTPUTS>;
	using ymfm::ym2413::ym2413;

	void generate(output_data *output);

private:
	void generate_rhythm(output_data *output);
};
