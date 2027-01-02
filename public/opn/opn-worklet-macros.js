import { YmfmMacroSampler } from '../ymfm/ymfm-macro-sampler.js';
import { ymfmVoiceMacroFields } from '../ymfm/ymfm-voice-fields.js';
import { OPN_LEVEL_MAX } from './opn-constants.js';
import { OPN_VOICE_FIELDS } from './opn-voice-fields.js';

/** @type {import('../tracker/tracker-instrument-macros.js').WorkletMacroField[]} */
export const OPN_MACRO_FIELDS = [
	{ id: 'volume', kind: 'integer', min: 0, max: OPN_LEVEL_MAX, defaultValue: OPN_LEVEL_MAX },
	{ id: 'amplitudeSlide', kind: 'enum', min: -1, max: 1, defaultValue: 0 },
	{ id: 'toneAdd', kind: 'integer', min: -2048, max: 2047, defaultValue: 0 },
	{ id: 'toneAccumulation', kind: 'boolean', defaultValue: false },
	{
		id: 'brightness',
		kind: 'integer',
		min: -OPN_LEVEL_MAX,
		max: OPN_LEVEL_MAX,
		defaultValue: 0
	},
	{ id: 'retrigger', kind: 'boolean', defaultValue: false },
	...ymfmVoiceMacroFields(OPN_VOICE_FIELDS)
];

export const OPN_MACROS = new YmfmMacroSampler(OPN_MACRO_FIELDS);
