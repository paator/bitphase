import { YmfmMacroSampler } from '../ymfm/ymfm-macro-sampler.js';
import { ymfmVoiceMacroFields } from '../ymfm/ymfm-voice-fields.js';
import { OPLL_VOICE_FIELDS } from './opll-voice-fields.js';

/** @type {import('../tracker/tracker-instrument-macros.js').WorkletMacroField[]} */
export const OPLL_MACRO_FIELDS = [
	{ id: 'volume', kind: 'integer', min: 0, max: 15, defaultValue: 15 },
	{ id: 'amplitudeSlide', kind: 'enum', min: -1, max: 1, defaultValue: 0 },
	{ id: 'toneAdd', kind: 'integer', min: -2048, max: 2047, defaultValue: 0 },
	{ id: 'toneAccumulation', kind: 'boolean', defaultValue: false },
	{ id: 'patch', kind: 'integer', min: 0, max: 15, defaultValue: 0 },
	{ id: 'brightness', kind: 'integer', min: -63, max: 63, defaultValue: 0 },
	{ id: 'sustain', kind: 'boolean', defaultValue: false },
	{ id: 'retrigger', kind: 'boolean', defaultValue: false },
	...ymfmVoiceMacroFields(OPLL_VOICE_FIELDS)
];

export const OPLL_MACROS = new YmfmMacroSampler(OPLL_MACRO_FIELDS);
