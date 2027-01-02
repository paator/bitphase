#include "ymfm_opn_voices.h"

static constexpr uint32_t RSHIFT = 0;
static constexpr int32_t CLIP_MAX = 32767;

void ym2203_voices::generate(output_data *output) {
	m_fm.clock(fm_engine::ALL_CHANNELS);
	output->clear();
	for (uint32_t ch = 0; ch < OUTPUTS; ch++) {
		fm_engine::output_data voice;
		m_fm.output(voice.clear(), RSHIFT, CLIP_MAX, 1 << ch);
		output->data[ch] = voice.data[0];
	}
}
