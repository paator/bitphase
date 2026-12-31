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
