import type { ChipSetup } from '../../models/chip-setup';
import type { PatternColumnTooltip } from '../base/column-tooltip';
import type {
	InstrumentMacroTooltipLegend,
	InstrumentMacroValueTooltip
} from '../base/instrument-macros';

const DECAY = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
const ATTACK = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
const SILENCE = Array<number>(16).fill(0);
const HOLD_HIGH = Array<number>(16).fill(15);

function once(head: readonly number[], tail: readonly number[]): number[] {
	return [...head, ...tail];
}

function loop(cycle: readonly number[]): number[] {
	return [...cycle, ...cycle];
}

const DECAY_ONCE = once(DECAY, SILENCE);
const ATTACK_ONCE = once(ATTACK, SILENCE);

const SHAPE_NAME = [
	'',
	'Decay once',
	'Decay once',
	'Decay once',
	'Attack once',
	'Attack once',
	'Attack once',
	'Attack once',
	'Decay, repeating',
	'Decay, hold',
	'Fall then rise, repeating',
	'Decay, hold high',
	'Attack, repeating',
	'Attack, hold high',
	'Rise then fall, repeating',
	'Off'
];

const SHAPE_LEVELS: Array<readonly number[] | null> = [
	null,
	DECAY_ONCE,
	DECAY_ONCE,
	DECAY_ONCE,
	ATTACK_ONCE,
	ATTACK_ONCE,
	ATTACK_ONCE,
	ATTACK_ONCE,
	loop(DECAY),
	DECAY_ONCE,
	loop([...DECAY, ...ATTACK]),
	once(DECAY, HOLD_HIGH),
	loop(ATTACK),
	once(ATTACK, HOLD_HIGH),
	loop([...ATTACK, ...DECAY]),
	null
];

const SHAPE_HINT = '1-3 decay once. 4-7 attack once. 8-E loop or hold. F turns the envelope off.';

function legend(active: number | null): InstrumentMacroTooltipLegend[] {
	const items: InstrumentMacroTooltipLegend[] = [];
	for (let shape = 0; shape < 16; shape++) {
		items.push({
			label: shape.toString(16).toUpperCase(),
			levels: SHAPE_LEVELS[shape] ?? SILENCE,
			active: shape === active
		});
	}
	return items;
}

function ayEnvelopeTooltip(
	value: number,
	blank: { heading: string; detail: string; hint: string }
): InstrumentMacroValueTooltip {
	const code = Number.isFinite(value) ? value | 0 : 0;
	const hint = `${SHAPE_HINT}\n${blank.hint}`;
	const items = legend(code >= 1 && code <= 15 ? code : null);
	if (code <= 0 || code > 15) {
		return {
			heading: blank.heading,
			detail: blank.detail,
			legend: items,
			hint
		};
	}
	if (code === 15) {
		return {
			heading: 'F',
			detail: 'Off',
			legend: items,
			hint
		};
	}
	const levels = SHAPE_LEVELS[code];
	return {
		heading: code.toString(16).toUpperCase(),
		detail: SHAPE_NAME[code] ?? '',
		series: levels ? [{ levels }] : undefined,
		legend: items,
		hint
	};
}

export function ayEnvelopeMacroTooltip(value: number): InstrumentMacroValueTooltip {
	return ayEnvelopeTooltip(value, {
		heading: '0',
		detail: 'Follows the shape column',
		hint: '0 follows the shape column.'
	});
}

export function ayEnvelopeColumnTooltip(value: number): InstrumentMacroValueTooltip {
	return ayEnvelopeTooltip(value, {
		heading: '.',
		detail: 'Keeps the current shape',
		hint: 'A blank cell keeps the current shape.'
	});
}

export function ayEnvelopeSyncbuzzerTooltip(value: number): InstrumentMacroValueTooltip {
	return ayEnvelopeTooltip(value, {
		heading: '0',
		detail: 'Uses the mixer shape, then the pattern digit',
		hint: '0 uses the mixer shape, then the pattern digit.'
	});
}

export function describeAyEnvelopePeriod(
	fieldKey: string,
	value: unknown,
	setup?: Pick<ChipSetup, 'getSetting'>
): string | null {
	if (
		fieldKey !== 'envelopeValue' ||
		typeof value !== 'number' ||
		!Number.isFinite(value) ||
		value <= 0 ||
		Number.isInteger(value)
	)
		return null;

	const low = Math.floor(value);
	const target = Number(value.toFixed(5));
	if (setup?.getSetting('envelopePitchDithering') !== true) {
		return `Period ${target} · Dithering off · Rounded to ${Math.round(value)}`;
	}
	const highPercent = Number(((value - low) * 100).toFixed(3));
	return `Period ${target} · ${low} for ${Number((100 - highPercent).toFixed(3))}% of ticks · ${low + 1} for ${highPercent}%`;
}

export function ayPatternColumnTooltip(
	fieldKey: string,
	value: number,
	setup?: Pick<ChipSetup, 'getSetting'>
): PatternColumnTooltip | null {
	const detail = describeAyEnvelopePeriod(fieldKey, value, setup);
	if (detail) {
		return {
			label: 'Envelope period (decimal)',
			accentColor: 'var(--color-pattern-envelope)',
			detail
		};
	}
	if (fieldKey !== 'envelopeShape') return null;
	const rich = ayEnvelopeColumnTooltip(value);
	return {
		label: `Envelope · ${rich.heading}`,
		accentColor: 'var(--color-pattern-envelope)',
		rich
	};
}
