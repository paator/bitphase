#pragma once

#include "ymfm_opn.h"

class ym2203_voices : public ymfm::ym2203 {
public:
	static constexpr uint32_t OUTPUTS = fm_engine::CHANNELS;
	using output_data = ymfm::ymfm_output<OUTPUTS>;
	using ymfm::ym2203::ym2203;

	uint32_t sample_rate(uint32_t input_clock) const { return m_fm.sample_rate(input_clock); }
	void generate(output_data *output);
};
