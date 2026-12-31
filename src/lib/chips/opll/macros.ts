import type { InstrumentMacroField, InstrumentMacroValueTooltip } from '../base/instrument-macros';
import { OPLL_ROM_PATCHES } from './patch';
import type { OpllOperatorName } from './voice-edit';
import { opllMultiplierLabel } from './voice-shape';

function patchTooltip(value: boolean | number | string): InstrumentMacroValueTooltip {
	const name = OPLL_ROM_PATCHES[Number(value) - 1]?.name;
	return name
		? { heading: name, detail: `Built-in patch ${value}` }
		: { heading: 'Instrument', detail: "The instrument's own patch" };
}

const FOLLOW_INSTRUMENT = -1;

function overrideTooltip(name: string, format: (value: number) => string) {
	return (value: boolean | number | string): InstrumentMacroValueTooltip =>
		value === FOLLOW_INSTRUMENT
			? { heading: 'Instrument', detail: `The instrument's own ${name}` }
			: { heading: format(Number(value)), detail: `Sets the ${name}` };
}

const OPLL_AMPLITUDE_SLIDE_OFF = 0;
const OPLL_AMPLITUDE_SLIDE_UP = 1;
const OPLL_AMPLITUDE_SLIDE_DOWN = -1;

const OPLL_GENERAL_MACRO_FIELDS: InstrumentMacroField[] = [
	{
		id: 'volume',
		label: 'Volume',
		title: 'Volume in steps of 3 dB, on top of the volume column',
		kind: 'integer',
		accent: 'volume',
		group: 'Volume',
		shareSequence: true,
		min: 0,
		max: 15,
		defaultValue: 15
	},
	{
		id: 'amplitudeSlide',
		label: 'Amplitude slide',
		title: 'Amplitude slide: up, down, or off. Each step moves the volume by 3 dB.',
		kind: 'enum',
		accent: 'volume',
		group: 'Volume',
		shareSequence: true,
		min: OPLL_AMPLITUDE_SLIDE_DOWN,
		max: OPLL_AMPLITUDE_SLIDE_UP,
		defaultValue: OPLL_AMPLITUDE_SLIDE_OFF,
		enumValues: [
			{ value: OPLL_AMPLITUDE_SLIDE_OFF, label: '', icon: 'close' },
			{ value: OPLL_AMPLITUDE_SLIDE_UP, label: '↑', icon: 'up' },
			{ value: OPLL_AMPLITUDE_SLIDE_DOWN, label: '↓', icon: 'down' }
		]
	},
	{
		id: 'toneAdd',
		label: 'Offset',
		title: 'Tone offset, 16 to a semitone. Positive values lower the pitch.',
		kind: 'integer',
		accent: 'tone',
		group: 'Tone parameters',
		shareSequence: true,
		min: -2048,
		max: 2047,
		defaultValue: 0
	},
	{
		id: 'toneAccumulation',
		label: 'Accumulation',
		title: 'Add this step to the running tone offset.',
		kind: 'boolean',
		accent: 'tone',
		group: 'Tone parameters',
		shareSequence: true,
		defaultValue: false
	},
	{
		id: 'patch',
		label: 'Patch',
		title: "Built-in patch 1-15. 0 plays the instrument's own patch.",
		kind: 'integer',
		accent: 'envelope',
		group: 'Patch',
		min: 0,
		max: 15,
		valueTooltip: patchTooltip,
		defaultValue: 0
	},
	{
		id: 'sustain',
		label: 'Long release',
		title: 'Lets the note ring for over a second after key off. Works with every patch.',
		kind: 'boolean',
		accent: 'envelope',
		group: 'Patch',
		defaultValue: false
	},
	{
		id: 'retrigger',
		label: 'Retrigger',
		title: 'Start the note again when this step is played',
		kind: 'boolean',
		accent: 'envelope',
		group: 'Envelope retrigger',
		shareSequence: true,
		defaultValue: false
	}
];

type OperatorLabel = 'Modulator' | 'Carrier';

const KEY_SCALE_LABELS = ['0 dB', '1.5 dB', '3 dB', '6 dB'];
const SWITCH_ON = 1;
const SWITCH_OFF = 0;

function operatorMacroFields(name: OpllOperatorName, label: OperatorLabel): InstrumentMacroField[] {
	const title = (text: string) =>
		`${text} -1 keeps the instrument's own. Built-in patches ignore it.`;
	const envelope = (id: string, field: string, text: string): InstrumentMacroField => ({
		id: `${name}${id}`,
		label: field,
		title: title(text),
		kind: 'integer',
		accent: 'envelope',
		group: `${label} envelope`,
		shareSequence: true,
		isCompact: true,
		emptyValue: FOLLOW_INSTRUMENT,
		min: FOLLOW_INSTRUMENT,
		max: 15,
		valueTooltip: overrideTooltip(`${name} ${field.toLowerCase()}`, String),
		defaultValue: FOLLOW_INSTRUMENT
	});
	const toggle = (id: string, field: string, text: string): InstrumentMacroField => ({
		id: `${name}${id}`,
		label: field,
		title: `${text} – keeps the instrument's own. Built-in patches ignore it.`,
		kind: 'enum',
		accent: 'effect',
		group: `${label} switches`,
		shareSequence: true,
		min: FOLLOW_INSTRUMENT,
		max: SWITCH_ON,
		enumValues: [
			{ value: FOLLOW_INSTRUMENT, label: '–' },
			{ value: SWITCH_ON, label: 'On' },
			{ value: SWITCH_OFF, label: 'Off' }
		],
		valueTooltip: overrideTooltip(`${name} ${field.toLowerCase()}`, (value) =>
			value === SWITCH_ON ? 'On' : 'Off'
		),
		defaultValue: FOLLOW_INSTRUMENT
	});
	return [
		envelope('Attack', 'Attack', 'Attack rate. 15 is the fastest and 0 never sounds.'),
		envelope('Decay', 'Decay', 'Decay rate. 15 is the fastest and 0 stays at the peak.'),
		envelope(
			'Sustain',
			'Sustain',
			'Sustain level. 0 is the loudest and each step is 3 dB quieter.'
		),
		envelope('Release', 'Release', 'Release rate. 15 is the fastest.'),
		{
			id: `${name}Multiplier`,
			label: 'Multi',
			title: title(`Pitch of the ${name} as a multiple of the note.`),
			kind: 'integer',
			accent: 'tone',
			group: `${label} tone`,
			shareSequence: true,
			isCompact: true,
			emptyValue: FOLLOW_INSTRUMENT,
			min: FOLLOW_INSTRUMENT,
			max: 15,
			valueTooltip: overrideTooltip(`${name} multiplier`, opllMultiplierLabel),
			defaultValue: FOLLOW_INSTRUMENT
		},
		{
			id: `${name}KeyScale`,
			label: 'Scale',
			title: title('Makes higher notes quieter, 0-3.'),
			kind: 'integer',
			accent: 'tone',
			group: `${label} tone`,
			shareSequence: true,
			isCompact: true,
			emptyValue: FOLLOW_INSTRUMENT,
			min: FOLLOW_INSTRUMENT,
			max: 3,
			valueTooltip: overrideTooltip(
				`${name} scale per octave`,
				(value) => KEY_SCALE_LABELS[value]!
			),
			defaultValue: FOLLOW_INSTRUMENT
		},
		toggle('HalfSine', 'Half sine', 'Half sine wave.'),
		toggle('Tremolo', 'Tremolo', 'Volume wobble at 3.7 Hz.'),
		toggle('Vibrato', 'Vibrato', 'Pitch wobble at 6.4 Hz.'),
		toggle('Hold', 'Hold', 'Stay at the sustain level until key off.'),
		toggle('KeyRate', 'Key rate', 'Higher notes run through the envelope faster.')
	];
}

const MODULATOR_LEVEL_MACRO_FIELDS: InstrumentMacroField[] = [
	{
		id: 'brightness',
		label: 'Brightness',
		title: 'Raises or lowers the modulator level of the custom patch. Built-in patches ignore it.',
		kind: 'integer',
		accent: 'envelope',
		group: 'Modulator level',
		min: -63,
		max: 63,
		defaultValue: 0
	},
	{
		id: 'feedback',
		label: 'Feedback',
		title: "Feedback of the custom patch, 0-7. -1 keeps the instrument's own. Built-in patches ignore it.",
		kind: 'integer',
		accent: 'envelope',
		group: 'Modulator level',
		min: FOLLOW_INSTRUMENT,
		emptyValue: FOLLOW_INSTRUMENT,
		max: 7,
		valueTooltip: overrideTooltip('feedback', String),
		defaultValue: FOLLOW_INSTRUMENT
	}
];

export const OPLL_MACRO_TABS = {
	general: OPLL_GENERAL_MACRO_FIELDS,
	modulator: [...MODULATOR_LEVEL_MACRO_FIELDS, ...operatorMacroFields('modulator', 'Modulator')],
	carrier: operatorMacroFields('carrier', 'Carrier')
};

export const OPLL_MACRO_FIELDS: InstrumentMacroField[] = Object.values(OPLL_MACRO_TABS).flat();
