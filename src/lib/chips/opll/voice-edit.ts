import {
	OPLL_CUSTOM_PATCH,
	OPLL_ROM_PATCHES,
	opllBytesFromVoice,
	opllRomVoice,
	type OpllInstrument,
	type OpllOperator,
	type OpllVoice
} from './patch';

export type OpllOperatorName = 'modulator' | 'carrier';

/** The voice that the instrument plays: its own, or that of a built-in patch */
export function shownOpllVoice(instrument: OpllInstrument): OpllVoice {
	return instrument.patch === OPLL_CUSTOM_PATCH
		? instrument.voice
		: opllRomVoice(instrument.patch);
}

function isRomVoice(voice: OpllVoice): boolean {
	const bytes = opllBytesFromVoice(voice).join();
	return OPLL_ROM_PATCHES.some((patch) => patch.bytes.join() === bytes);
}

/** Custom brings back an edited voice, or starts from the patch that was selected */
export function selectOpllPatch(instrument: OpllInstrument, patch: number): OpllInstrument {
	if (patch !== OPLL_CUSTOM_PATCH || !isRomVoice(instrument.voice)) {
		return { ...instrument, patch };
	}
	return { ...instrument, patch, voice: shownOpllVoice(instrument) };
}

/** Built-in patches are read-only on the chip, so an edit turns the shown one into a custom voice */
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
