// Bitphase's C API to ymfm

#include "ymfm_opll_voices.h"
#include "ymfm_opn_voices.h"
#include "ymfm_opl.h"
#include "ymfm_opm.h"
#include "ymfm_opn.h"

enum ymfm_chip_type {
	// ymfm_opl.h
	YM3526,
	Y8950,
	YM3812,
	YMF262,
	YMF289B,
	YMF278B,
	YM2413,
	YM2423,
	YMF281,
	DS1001,

	// ymfm_opm.h
	YM2151,
	YM2164,

	// ymfm_opn.h
	YM2203,
	YM2608,
	YMF288,
	YM2610,
	YM2610B,
	YM2612,
	YM3438,
	YMF276,

	YM2413_VOICES,
	YM2203_VOICES,

	YMFM_CHIP_TYPE_MAX
};

// dummy ssg engine, we have Ayumi for this :)
// (or should we just integrate Ayumi here)
namespace ymfm {
	ssg_engine::ssg_engine(ymfm_interface &intf) : m_intf(intf) {}
	void ssg_engine::reset() {}
	void ssg_engine::save_restore(ymfm_saved_state &state) {}
	void ssg_engine::clock() {}
	void ssg_engine::output(ymfm_output<3> &output) { output.clear(); }
	uint8_t ssg_engine::read(uint32_t regnum) { return 0; }
    void ssg_engine::write(uint32_t regnum, uint8_t data) {}
}

class ymfm_chip_base {
public:
	ymfm_chip_base(ymfm_chip_type type) : _type(type) {}
	virtual uint32_t num_outputs() const = 0;
	virtual uint32_t sample_rate(uint32_t clock_rate) const = 0;
	virtual void set_external_memory(uint8_t *memory, uint32_t memory_size) = 0;
	virtual void write(uint32_t addr, uint8_t data) = 0;
	virtual uint8_t read(uint32_t addr) = 0;
	virtual void generate(int32_t *output, uint32_t num_samples) = 0;
	virtual void reset() = 0;

	ymfm_chip_type _type;
};

template<typename ChipType>
class ymfm_chip : public ymfm_chip_base, public ymfm::ymfm_interface {
public:
	ymfm_chip(ymfm_chip_type _type) :
		ymfm_chip_base(_type),
		_chip(*this),
		_memory(nullptr),
		_memory_size(0),
		_timers{0, 0},
		_busy_timer(0)
	{
		_chip.reset();
	}

	uint32_t num_outputs() const override {
		return _chip.OUTPUTS;
	}

	uint32_t sample_rate(uint32_t clock_rate) const override {
		return _chip.sample_rate(clock_rate);
	}

	void set_external_memory(uint8_t *memory, uint32_t memory_size) override {
		_memory = memory;
		_memory_size = memory_size;
	}

	void write(uint32_t addr, uint8_t data) override {
		_chip.write(addr, data);
	}

	uint8_t read(uint32_t addr) override {
		return _chip.read(addr);
	}

	void reset() override {
		_chip.reset();
		_timers[0] = _timers[1] = 0;
		_busy_timer = 0;
	}

	void generate(int32_t *output, uint32_t num_samples) override {
		uint32_t sample_clocks = UINT32_MAX / _chip.sample_rate(UINT32_MAX);
		typename ChipType::output_data chip_out;
		for (unsigned i = 0; i < num_samples; i++) {
			for (unsigned j = 0; j < 2; j++) {
				if (_timers[j] > 0) {
					_timers[j] -= sample_clocks;
					if (_timers[j] <= 0) m_engine->engine_timer_expired(j);
				}
			}
			_chip.generate(&chip_out);
			for (unsigned j = 0; j < _chip.OUTPUTS; j++) {
				*output++ = chip_out.data[j];
			}
		}
		if (_busy_timer > num_samples * sample_clocks) _busy_timer -= num_samples * sample_clocks;
		else _busy_timer = 0;
	}

	void ymfm_set_timer(uint32_t tnum, int32_t duration_in_clocks) override {
		if (tnum < 2) _timers[tnum] = duration_in_clocks;
	}

	void ymfm_set_busy_end(uint32_t clocks) override {
		_busy_timer = clocks;
	}

	bool ymfm_is_busy() override {
		return _busy_timer != 0;
	}

    uint8_t ymfm_external_read(ymfm::access_class access, uint32_t addr) override {
		if (access == ymfm::ACCESS_IO || addr >= _memory_size) return 0;
        return _memory[addr];
    }

    void ymfm_external_write(ymfm::access_class access, uint32_t addr, uint8_t data) override {
		if (access == ymfm::ACCESS_IO || addr >= _memory_size) return;
        _memory[addr] = data;
    }

private:
	ChipType _chip;
	uint8_t *_memory;
	uint32_t _memory_size;
	int32_t _timers[2];
	uint32_t _busy_timer;
};

#define FIDELITY_SPEC(ChipType) \
template<> \
ymfm_chip<ChipType>::ymfm_chip(ymfm_chip_type _type) : \
	ymfm_chip_base(_type), \
	_chip(*this), \
	_memory(nullptr), \
	_memory_size(0), \
	_timers{0, 0}, \
	_busy_timer(0) \
{ \
	_chip.reset(); \
	_chip.set_fidelity(ymfm::OPN_FIDELITY_MED); \
}

FIDELITY_SPEC(ymfm::ym2203)
FIDELITY_SPEC(ymfm::ym2608)
FIDELITY_SPEC(ymfm::ymf288)
FIDELITY_SPEC(ymfm::ym2610)
FIDELITY_SPEC(ymfm::ym2610b)

extern "C" {

typedef void *ymfm_ptr;

ymfm_ptr ymfm_create(ymfm_chip_type type) {
	switch (type) {
		case(YM3526): return (ymfm_ptr)(new ymfm_chip<ymfm::ym3526>(type));
		case(Y8950): return (ymfm_ptr)(new ymfm_chip<ymfm::y8950>(type));
		case(YM3812): return (ymfm_ptr)(new ymfm_chip<ymfm::ym3812>(type));
		case(YMF262): return (ymfm_ptr)(new ymfm_chip<ymfm::ymf262>(type));
		case(YMF289B): return (ymfm_ptr)(new ymfm_chip<ymfm::ymf289b>(type));
		case(YMF278B): return (ymfm_ptr)(new ymfm_chip<ymfm::ymf278b>(type));
		case(YM2413): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2413>(type));
		case(YM2423): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2423>(type));
		case(YMF281): return (ymfm_ptr)(new ymfm_chip<ymfm::ymf281>(type));
		case(DS1001): return (ymfm_ptr)(new ymfm_chip<ymfm::ds1001>(type));
		case(YM2151): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2151>(type));
		case(YM2164): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2164>(type));
		case(YM2203): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2203>(type));
		case(YM2608): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2608>(type));
		case(YMF288): return (ymfm_ptr)(new ymfm_chip<ymfm::ymf288>(type));
		case(YM2610): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2610>(type));
		case(YM2610B): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2610b>(type));
		case(YM2612): return (ymfm_ptr)(new ymfm_chip<ymfm::ym2612>(type));
		case(YM3438): return (ymfm_ptr)(new ymfm_chip<ymfm::ym3438>(type));
		case(YMF276): return (ymfm_ptr)(new ymfm_chip<ymfm::ymf276>(type));
		case(YM2413_VOICES): return (ymfm_ptr)(new ymfm_chip<ym2413_voices>(type));
		case(YM2203_VOICES): return (ymfm_ptr)(new ymfm_chip<ym2203_voices>(type));
		default: return nullptr;
	}
}

void ymfm_delete(ymfm_ptr obj) {
	if (obj == nullptr) return;
	switch (((ymfm_chip_base*)obj)->_type) {
		case(YM3526): delete (ymfm_chip<ymfm::ym3526>*)obj; break;
		case(Y8950): delete (ymfm_chip<ymfm::y8950>*)obj; break;
		case(YM3812): delete (ymfm_chip<ymfm::ym3812>*)obj; break;
		case(YMF262): delete (ymfm_chip<ymfm::ymf262>*)obj; break;
		case(YMF289B): delete (ymfm_chip<ymfm::ymf289b>*)obj; break;
		case(YMF278B): delete (ymfm_chip<ymfm::ymf278b>*)obj; break;
		case(YM2413): delete (ymfm_chip<ymfm::ym2413>*)obj; break;
		case(YM2423): delete (ymfm_chip<ymfm::ym2423>*)obj; break;
		case(YMF281): delete (ymfm_chip<ymfm::ymf281>*)obj; break;
		case(DS1001): delete (ymfm_chip<ymfm::ds1001>*)obj; break;
		case(YM2151): delete (ymfm_chip<ymfm::ym2151>*)obj; break;
		case(YM2164): delete (ymfm_chip<ymfm::ym2164>*)obj; break;
		case(YM2203): delete (ymfm_chip<ymfm::ym2203>*)obj; break;
		case(YM2608): delete (ymfm_chip<ymfm::ym2608>*)obj; break;
		case(YMF288): delete (ymfm_chip<ymfm::ymf288>*)obj; break;
		case(YM2610): delete (ymfm_chip<ymfm::ym2610>*)obj; break;
		case(YM2610B): delete (ymfm_chip<ymfm::ym2610b>*)obj; break;
		case(YM2612): delete (ymfm_chip<ymfm::ym2612>*)obj; break;
		case(YM3438): delete (ymfm_chip<ymfm::ym3438>*)obj; break;
		case(YMF276): delete (ymfm_chip<ymfm::ymf276>*)obj; break;
		case(YM2413_VOICES): delete (ymfm_chip<ym2413_voices>*)obj; break;
		case(YM2203_VOICES): delete (ymfm_chip<ym2203_voices>*)obj; break;
		default: break;
	}
}

uint32_t ymfm_get_num_outputs(ymfm_ptr obj) {
	return ((ymfm_chip_base*)obj)->num_outputs();
}

uint32_t ymfm_get_sample_rate(ymfm_ptr obj, uint32_t clock_rate) {
	return ((ymfm_chip_base*)obj)->sample_rate(clock_rate);
}

void ymfm_set_external_memory(ymfm_ptr obj, uint8_t *memory, uint32_t memory_size) {
	((ymfm_chip_base*)obj)->set_external_memory(memory, memory_size);
}

void ymfm_write(ymfm_ptr obj, uint32_t addr, uint8_t data) {
	((ymfm_chip_base*)obj)->write(addr, data);
}

uint8_t ymfm_read(ymfm_ptr obj, uint32_t addr) {
	return ((ymfm_chip_base*)obj)->read(addr);
}

void ymfm_generate(ymfm_ptr obj, int32_t *output, uint32_t num_samples) {
	((ymfm_chip_base*)obj)->generate(output, num_samples);
}

void ymfm_reset(ymfm_ptr obj) {
	((ymfm_chip_base*)obj)->reset();
}

} // extern "C"
