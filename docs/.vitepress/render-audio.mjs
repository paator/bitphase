// Run with Node after pnpm build:wasm. The docs ship the WAVs so readers need no emulator.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { AYUMI_STRUCT_LEFT_OFFSET } from '../../public/ay/ayumi-constants.js';
import AYAudioDriver from '../../public/ay/ay-audio-driver.js';
import AyumiState from '../../public/ay/ayumi-state.js';
import OpnSoundEngine from '../../public/opn/opn-engine.js';
import OpnRegisterState from '../../public/opn/opn-register-state.js';
import { normalizeOpnInstrument, opnBytesFromInstrument } from '../../public/opn/opn-patch.js';
import { OPN_PITCH } from '../../public/opn/opn-pitch.js';
import { OPN_DEFAULT_CLOCK } from '../../public/opn/opn-constants.js';

const sampleRate = 32000;
const output = new URL('../public/audio/', import.meta.url);
mkdirSync(output, { recursive: true });

async function load(path) {
	const bytes = readFileSync(new URL('../../public/' + path, import.meta.url));
	const { instance } = await WebAssembly.instantiate(bytes, {
		env: { emscripten_notify_memory_growth() {} }
	});
	instance.exports._initialize();
	return instance.exports;
}

function render(name, next, { level = 10000, attack = 0.005, release = 0.02 } = {}) {
	const samples = Float32Array.from({ length: sampleRate * 1.5 }, (_, i) => next(i));
	const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
	if (!Number.isFinite(peak) || !peak) throw new Error('Invalid audio for ' + name);
	// Mono PCM, 16 bits. Match peaks and taper the edges to avoid clicks.
	const wav = Buffer.alloc(44 + samples.length * 2);
	wav.write('RIFF');
	wav.writeUInt32LE(wav.length - 8, 4);
	wav.write('WAVEfmt ', 8);
	wav.writeUInt32LE(16, 16);
	wav.writeUInt16LE(1, 20);
	wav.writeUInt16LE(1, 22);
	wav.writeUInt32LE(sampleRate, 24);
	wav.writeUInt32LE(sampleRate * 2, 28);
	wav.writeUInt16LE(2, 32);
	wav.writeUInt16LE(16, 34);
	wav.write('data', 36);
	wav.writeUInt32LE(wav.length - 44, 40);
	samples.forEach((value, i) => {
		const fade = Math.min(
			1,
			i / (sampleRate * attack),
			(samples.length - 1 - i) / (sampleRate * release)
		);
		wav.writeInt16LE(Math.round((level * fade * value) / peak), 44 + i * 2);
	});
	writeFileSync(new URL(name + '.wav', output), wav);
}

const ay = await load('ay/ayumi.wasm');
for (const [name, hz, enabled] of [
	['rounded', 50, false],
	['50', 50, true],
	['200', 200, true]
]) {
	const ptr = ay.malloc(ay.ayumi_struct_size());
	ay.ayumi_configure(ptr, 0, 1_000_000, sampleRate, 0);
	ay.ayumi_set_pan(ptr, 0, 0.5, 0);
	ay.ayumi_set_mixer(ptr, 0, 1, 1, 1);
	// Shape E rises and falls instead of jumping to full volume on each cycle.
	ay.ayumi_set_envelope_shape(ptr, 0xe);
	const left = new Float64Array(ay.memory.buffer, ptr + AYUMI_STRUCT_LEFT_OFFSET, 1);
	const driver = new AYAudioDriver();
	const state = new AyumiState();
	state.envelopeBaseValue = 10.25;
	state.envelopePitchDithering = enabled;
	const registers = { envelopePeriod: 0, forceEnvelopeShapeWrite: false };
	render(
		'ay-' + name,
		(i) => {
			if (i % (sampleRate / hz) === 0) {
				driver.updateEnvelopeWithSlide(state, registers);
				ay.ayumi_set_envelope(ptr, registers.envelopePeriod);
			}
			ay.ayumi_process(ptr);
			ay.ayumi_remove_dc(ptr);
			return left[0];
		},
		{ level: 3000, attack: 0.1, release: 0.24 }
	);
	ay.free(ptr);
}

const ymfm = await load('ymfm/ymfm.wasm');
for (let algorithm = 0; algorithm < 8; algorithm++) {
	const engine = new OpnSoundEngine(ymfm, { sampleRate });
	const state = new OpnRegisterState();
	const channel = state.channels[0];
	channel.voice = opnBytesFromInstrument(normalizeOpnInstrument({ algorithm }));
	channel.key = true;
	channel.keyId = 1;
	channel.attenuation = 0;
	OPN_PITCH.write(220, OPN_DEFAULT_CLOCK, channel);
	engine.apply(state);
	render('fm-' + algorithm, () => engine.generate());
	engine.dispose();
}
