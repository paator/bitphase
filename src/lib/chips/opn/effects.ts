import { YmfmEffectHints, ymfmEffectHint as command, type YmfmEffectHint } from '../ymfm/effects';

const RATE_SHIFT = 5;

function operatorCommand(
	subcommand: number,
	group: string,
	name: string,
	values: string
): YmfmEffectHint {
	const params = `X: 0 all, 1-4 operator, 5 instrument; Y: ${values}`;
	return command(subcommand, group, name, params, true);
}

function rateCommand(subcommand: number, group: string, name: string): YmfmEffectHint {
	const params = 'XY: rate 00-1F for all, +20 to +80 for operator 1-4, A0 instrument';
	return command(subcommand, group, name, params, true, RATE_SHIFT);
}

function levelCommand(subcommand: number, operator: number): YmfmEffectHint {
	const params = 'XY: 00 loud - 7F silent, 80 instrument';
	return command(subcommand, `opn-level-${operator}`, `Operator ${operator} Level`, params);
}

export const OPN_EFFECT_HINTS = new YmfmEffectHints({
	1: command(1, 'opn-algorithm', 'Algorithm', 'XY: 00-07, 08 instrument'),
	2: command(2, 'opn-feedback', 'Feedback', 'XY: 00-07, 08 instrument'),
	3: levelCommand(3, 1),
	4: levelCommand(4, 2),
	5: levelCommand(5, 3),
	6: levelCommand(6, 4),
	7: operatorCommand(7, 'opn-multiplier', 'Multiplier', '0-F'),
	8: operatorCommand(8, 'opn-detune', 'Operator Detune', '0-6, 3 none'),
	9: rateCommand(9, 'opn-attack', 'Attack'),
	10: rateCommand(10, 'opn-decay', 'Decay'),
	11: rateCommand(11, 'opn-sustain-rate', 'Sustain Rate'),
	12: operatorCommand(12, 'opn-sustain-level', 'Sustain Level', '0 loud - F quiet'),
	13: operatorCommand(13, 'opn-release', 'Release', '0-F'),
	14: operatorCommand(14, 'opn-key-scale', 'Key Scale', '0-3'),
	15: operatorCommand(15, 'opn-ssg-eg', 'SSG-EG', '0 off, 1-8 shape')
});
