import type { InstrumentMacroField } from '../base/instrument-macros';
import {
	RETRIGGER_MACRO_FIELD,
	TONE_MACRO_FIELDS,
	voiceOverrideField,
	volumeMacroFields
} from '../ymfm/macro-fields';
import { OPN_LEVEL_MAX, OPN_OPERATOR_COUNT, OPN_SSG_EG_MODE_COUNT } from './patch';
import {
	OPN_DETUNE_OVERRIDE_MAX,
	OPN_LEVEL_STEP_DB,
	opnDetuneLabel,
	opnLevelLabel,
	opnMultiplierLabel,
	opnSsgEgLabel
} from './voice-labels';

const KEEP = "-1 keeps the instrument's own.";

const OPN_GENERAL_MACRO_FIELDS: InstrumentMacroField[] = [
	...volumeMacroFields(OPN_LEVEL_MAX, OPN_LEVEL_STEP_DB),
	...TONE_MACRO_FIELDS,
	{
		id: 'brightness',
		label: 'Brightness',
		title: 'Raises or lowers the level of every modulator.',
		kind: 'integer',
		accent: 'envelope',
		group: 'Voice',
		min: -OPN_LEVEL_MAX,
		max: OPN_LEVEL_MAX,
		defaultValue: 0
	},
	voiceOverrideField(
		{
			id: 'algorithm',
			label: 'Algorithm',
			title: `How the operators are connected, 0-7. ${KEEP}`,
			accent: 'envelope',
			group: 'Voice',
			max: 7
		},
		'algorithm'
	),
	voiceOverrideField(
		{
			id: 'feedback',
			label: 'Feedback',
			title: `Feedback of operator 1, 0-7. ${KEEP}`,
			accent: 'envelope',
			group: 'Voice',
			max: 7
		},
		'feedback'
	),
	RETRIGGER_MACRO_FIELD
];

type OperatorMacro = {
	id: string;
	label: string;
	title: string;
	max: number;
	format?: (value: number) => string;
};

const ENVELOPE_MACROS: OperatorMacro[] = [
	{ id: 'Attack', label: 'Attack', title: 'Attack rate. 31 is the fastest.', max: 31 },
	{ id: 'Decay', label: 'Decay', title: 'Decay rate. 31 is the fastest.', max: 31 },
	{
		id: 'Sustain',
		label: 'Sustain',
		title: 'Sustain level. 0 is the loudest and each step is 3 dB quieter.',
		max: 15
	},
	{
		id: 'SustainRate',
		label: 'Decay 2',
		title: 'Second decay rate, how fast the held note fades after the first. 0 holds it.',
		max: 31
	},
	{ id: 'Release', label: 'Release', title: 'Release rate. 15 is the fastest.', max: 15 },
	{
		id: 'SsgEg',
		label: 'SSG-EG',
		title: 'Looped envelope shape, 1-8. 0 turns it off.',
		max: OPN_SSG_EG_MODE_COUNT,
		format: opnSsgEgLabel
	}
];

const TONE_MACROS: OperatorMacro[] = [
	{
		id: 'Level',
		label: 'Level',
		title: `Level in steps of ${OPN_LEVEL_STEP_DB} dB. 0 is the loudest.`,
		max: OPN_LEVEL_MAX,
		format: opnLevelLabel
	},
	{
		id: 'Multiplier',
		label: 'Multi',
		title: 'Pitch of the operator as a multiple of the note.',
		max: 15,
		format: opnMultiplierLabel
	},
	{
		id: 'Detune',
		label: 'Detune',
		title: 'Small detune of the operator, 0-6. 3 is in tune.',
		max: OPN_DETUNE_OVERRIDE_MAX,
		format: opnDetuneLabel
	},
	{
		id: 'KeyScale',
		label: 'Key rate',
		title: 'Higher notes run through the envelope faster, 0-3.',
		max: 3
	}
];

function operatorMacroFields(number: number): InstrumentMacroField[] {
	const fields = (
		macros: OperatorMacro[],
		group: string,
		accent: InstrumentMacroField['accent']
	) =>
		macros.map(({ id, label, title, max, format }) =>
			voiceOverrideField(
				{
					id: `operator${number}${id}`,
					label,
					title: `${title} ${KEEP}`,
					accent,
					group: `Operator ${number} ${group}`,
					max
				},
				`operator ${number} ${label.toLowerCase()}`,
				format
			)
		);
	return [
		...fields(TONE_MACROS, 'tone', 'tone'),
		...fields(ENVELOPE_MACROS, 'envelope', 'envelope')
	];
}

export const OPN_MACRO_TABS: { id: string; label: string; fields: InstrumentMacroField[] }[] = [
	{ id: 'general', label: 'General', fields: OPN_GENERAL_MACRO_FIELDS },
	...Array.from({ length: OPN_OPERATOR_COUNT }, (_, index) => ({
		id: `operator${index + 1}`,
		label: `Operator ${index + 1}`,
		fields: operatorMacroFields(index + 1)
	}))
];

export const OPN_MACRO_FIELDS = OPN_MACRO_TABS.flatMap(({ fields }) => fields);
