import type { InstrumentMacroField, InstrumentMacroValueTooltip } from '../base/instrument-macros';
import { OPLL_ROM_PATCHES } from './patch';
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

export const OPLL_MACRO_FIELDS: InstrumentMacroField[] = [
	{
		id: 'volume',
		label: 'Volume',
		title: 'Volume in steps of 3 dB, on top of the volume column',
		kind: 'integer',
		accent: 'volume',
		group: 'Volume',
		min: 0,
		max: 15,
		defaultValue: 15
	},
	{
		id: 'toneAdd',
		label: 'Offset',
		title: 'Tone offset, 16 to a semitone. Positive values lower the pitch.',
		kind: 'integer',
		accent: 'tone',
		group: 'Tone parameters',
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
		defaultValue: false
	},
	{
		id: 'patch',
		label: 'Patch',
		title: "Built-in patch 1-15. 0 plays the instrument's own patch.",
		kind: 'integer',
		accent: 'envelope',
		group: 'Voice',
		min: 0,
		max: 15,
		valueTooltip: patchTooltip,
		defaultValue: 0
	},
	{
		id: 'brightness',
		label: 'Brightness',
		title: 'Raises or lowers the modulator level of the custom patch. Built-in patches ignore it.',
		kind: 'integer',
		accent: 'envelope',
		group: 'Voice',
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
		group: 'Voice',
		min: FOLLOW_INSTRUMENT,
		max: 7,
		valueTooltip: overrideTooltip('feedback', String),
		defaultValue: FOLLOW_INSTRUMENT
	},
	{
		id: 'modulatorMultiplier',
		label: 'Modulator multi',
		title: "Modulator multiplier of the custom patch, 0-15. -1 keeps the instrument's own. Built-in patches ignore it.",
		kind: 'integer',
		accent: 'envelope',
		group: 'Voice',
		min: FOLLOW_INSTRUMENT,
		max: 15,
		valueTooltip: overrideTooltip('modulator multiplier', opllMultiplierLabel),
		defaultValue: FOLLOW_INSTRUMENT
	},
	{
		id: 'sustain',
		label: 'Long release',
		title: 'Lets the note ring for over a second after key off. Works with every patch.',
		kind: 'boolean',
		accent: 'envelope',
		group: 'Voice',
		defaultValue: false
	},
	{
		id: 'retrigger',
		label: 'Retrigger',
		title: 'Start the note again when this step is played',
		kind: 'boolean',
		accent: 'envelope',
		group: 'Voice retrigger',
		defaultValue: false
	}
];
