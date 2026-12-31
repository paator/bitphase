import {
	OPLL_CUSTOM_PATCH,
	OPLL_DRUMS_PATCH,
	OPLL_ROM_PATCHES,
	opllBytesFromVoice,
	opllRomVoice,
	type OpllInstrument,
	type OpllOperator,
	type OpllVoice
} from './patch';

export type OpllOperatorName = 'modulator' | 'carrier';

export function shownOpllVoice(instrument: OpllInstrument): OpllVoice {
	return instrument.patch === OPLL_CUSTOM_PATCH || instrument.patch === OPLL_DRUMS_PATCH
		? instrument.voice
		: opllRomVoice(instrument.patch);
}

function isRomVoice(voice: OpllVoice): boolean {
	const bytes = opllBytesFromVoice(voice).join();
	return OPLL_ROM_PATCHES.some((patch) => patch.bytes.join() === bytes);
}

export function selectOpllPatch(instrument: OpllInstrument, patch: number): OpllInstrument {
	if (patch !== OPLL_CUSTOM_PATCH || !isRomVoice(instrument.voice)) {
		return { ...instrument, patch };
	}
	return { ...instrument, patch, voice: shownOpllVoice(instrument) };
}

export function editOpllVoice(
	instrument: OpllInstrument,
	change: Partial<Pick<OpllVoice, 'feedback' | 'level'>>
): OpllInstrument {
	return {
		...instrument,
		patch: OPLL_CUSTOM_PATCH,
		voice: { ...shownOpllVoice(instrument), ...change }
	};
}

export function editOpllOperator(
	instrument: OpllInstrument,
	name: OpllOperatorName,
	change: Partial<OpllOperator>
): OpllInstrument {
	const voice = shownOpllVoice(instrument);
	return {
		...instrument,
		patch: OPLL_CUSTOM_PATCH,
		voice: { ...voice, [name]: { ...voice[name], ...change } }
	};
}
