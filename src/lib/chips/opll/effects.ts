import { YmfmEffectHints, ymfmEffectHint as command, type YmfmEffectHint } from '../ymfm/effects';

const DRUM_SWITCH_GROUP = 'opll-drum-switch';

function operatorCommand(
	subcommand: number,
	group: string,
	name: string,
	values: string
): YmfmEffectHint {
	const params = `X: 0 both, 1 modulator, 2 carrier, 3 instrument; Y: ${values}`;
	return command(subcommand, group, name, params, true);
}

export const OPLL_EFFECT_HINTS = new YmfmEffectHints(
	{
		1: command(1, 'opll-patch', 'Patch', 'XY: 01-0F built-in patch, 00 instrument'),
		2: command(2, 'opll-sustain', 'Sustain', 'XY: 00 off, 01 on, 02 instrument'),
		3: command(3, 'opll-level', 'Modulator Level', 'XY: 00 bright - 3F dull, 40 instrument'),
		4: command(4, DRUM_SWITCH_GROUP, 'Drum Mode', 'XY: 00 FM 7-9, 01 drums'),
		5: command(
			5,
			'opll-feedback-half-sine',
			'Feedback / Half Sine',
			'X: 0 feedback, half sine 1 modulator, 2 carrier, 3 instrument, 4 both; Y: 0-7 feedback, 0 off, 1 on',
			true
		),
		6: operatorCommand(6, 'opll-multiplier', 'Multiplier', '0-F'),
		7: operatorCommand(7, 'opll-attack', 'Attack', '0-F'),
		8: operatorCommand(8, 'opll-decay', 'Decay', '0-F'),
		9: operatorCommand(9, 'opll-sustain-level', 'Sustain Level', '0 loud - F quiet'),
		10: operatorCommand(10, 'opll-release', 'Release', '0-F'),
		11: operatorCommand(11, 'opll-hold', 'Hold', '0 off, 1 on'),
		12: operatorCommand(12, 'opll-key-rate', 'Key Rate', '0 off, 1 on'),
		13: operatorCommand(13, 'opll-key-scale', 'Key Scale', '0-3'),
		14: operatorCommand(14, 'opll-tremolo', 'Tremolo', '0 off, 1 on'),
		15: operatorCommand(15, 'opll-vibrato', 'Vibrato', '0 off, 1 on')
	},
	DRUM_SWITCH_GROUP
);
