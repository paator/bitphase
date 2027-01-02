import type { InstrumentMacroField, InstrumentMacroValueTooltip } from '../base/instrument-macros';

export const FOLLOW_INSTRUMENT = -1;

export function overrideTooltip(name: string, format: (value: number) => string) {
	return (value: boolean | number | string): InstrumentMacroValueTooltip =>
		value === FOLLOW_INSTRUMENT
			? { heading: 'Instrument', detail: `The instrument's own ${name}` }
			: { heading: format(Number(value)), detail: `Sets the ${name}` };
}

const AMPLITUDE_SLIDE_OFF = 0;
const AMPLITUDE_SLIDE_UP = 1;
const AMPLITUDE_SLIDE_DOWN = -1;

export function volumeMacroFields(volumeMax: number, stepDb: number): InstrumentMacroField[] {
	return [
		{
			id: 'volume',
			label: 'Volume',
			title: `Volume in steps of ${stepDb} dB, on top of the volume column`,
			kind: 'integer',
			accent: 'volume',
			group: 'Volume',
			shareSequence: true,
			min: 0,
			max: volumeMax,
			defaultValue: volumeMax
		},
		{
			id: 'amplitudeSlide',
			label: 'Amplitude slide',
			title: `Amplitude slide: up, down, or off. Each step moves the volume by ${stepDb} dB.`,
			kind: 'enum',
			accent: 'volume',
			group: 'Volume',
			shareSequence: true,
			min: AMPLITUDE_SLIDE_DOWN,
			max: AMPLITUDE_SLIDE_UP,
			defaultValue: AMPLITUDE_SLIDE_OFF,
			enumValues: [
				{ value: AMPLITUDE_SLIDE_OFF, label: '', icon: 'close' },
				{ value: AMPLITUDE_SLIDE_UP, label: '↑', icon: 'up' },
				{ value: AMPLITUDE_SLIDE_DOWN, label: '↓', icon: 'down' }
			]
		}
	];
}

export const TONE_MACRO_FIELDS: InstrumentMacroField[] = [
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
	}
];

export const RETRIGGER_MACRO_FIELD: InstrumentMacroField = {
	id: 'retrigger',
	label: 'Retrigger',
	title: 'Start the note again when this step is played',
	kind: 'boolean',
	accent: 'envelope',
	group: 'Envelope retrigger',
	shareSequence: true,
	defaultValue: false
};

type VoiceOverride = Pick<
	InstrumentMacroField,
	'id' | 'label' | 'title' | 'accent' | 'group' | 'max'
>;

export function voiceOverrideField(
	field: VoiceOverride,
	name: string,
	format: (value: number) => string = String
): InstrumentMacroField {
	return {
		...field,
		kind: 'integer',
		shareSequence: true,
		isCompact: true,
		emptyValue: FOLLOW_INSTRUMENT,
		min: FOLLOW_INSTRUMENT,
		valueTooltip: overrideTooltip(name, format),
		defaultValue: FOLLOW_INSTRUMENT
	};
}
