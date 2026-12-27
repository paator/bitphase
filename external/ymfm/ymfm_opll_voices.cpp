#include "ymfm_opll_voices.h"
#include "ymfm_fm.ipp"

// same output shift and DAC range as opll_base::generate
static constexpr uint32_t RSHIFT = 5;
static constexpr int32_t CLIP_MAX = 256;

static uint32_t bit(uint32_t value, uint32_t index) { return (value >> index) & 1; }

void ym2413_voices::generate(output_data *output) {
	m_fm.clock(fm_engine::ALL_CHANNELS);
	output->clear();
	bool rhythm = m_fm.regs().rhythm_enable();
	uint32_t fm_channels = rhythm ? 7 : 9;
	for (uint32_t ch = 0; ch < fm_channels; ch++) {
		fm_engine::output_data pair;
		m_fm.output(pair.clear(), RSHIFT, CLIP_MAX, 1 << ch);
		output->data[ch] = pair.data[0] + pair.data[1];
	}
	if (rhythm) generate_rhythm(output);
}

// ymfm only offers snare+hi-hat and tom+cymbal as sums, so this repeats the
// phase selection of fm_engine_base::output and output_rhythm_ch7/ch8 for each
// of the four, with the same operator numbers so that the sums stay identical
void ym2413_voices::generate_rhythm(output_data *output) {
	auto const &hihat = *m_fm.debug_operator(14);
	auto const &snare = *m_fm.debug_operator(15);
	auto const &tom = *m_fm.debug_operator(16);
	auto const &cymbal = *m_fm.debug_operator(17);
	uint32_t am = m_fm.regs().lfo_am_offset(0);
	uint32_t noise = bit(m_fm.regs().noise_state(), 0);
	uint32_t op13 = m_fm.debug_operator(13)->phase();
	uint32_t op17 = cymbal.phase();
	uint32_t select = (bit(op13, 2) ^ bit(op13, 7)) | bit(op13, 3) | (bit(op17, 5) ^ bit(op17, 3));

	auto drum = [am](auto const &op, uint32_t phase) {
		return (op.compute_volume(phase, am) >> RSHIFT) * 2;
	};
	output->data[7] = drum(snare, (0x100 << bit(hihat.phase(), 8)) ^ (noise << 8));
	output->data[8] = drum(tom, tom.phase());
	output->data[9] = drum(cymbal, 0x100 | (select << 9));
	output->data[10] = drum(hihat, (select << 9) | (0xd0 >> (2 * (noise ^ select))));
}
