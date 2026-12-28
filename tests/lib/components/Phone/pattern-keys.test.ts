import { describe, expect, it } from 'vitest';
import { AY_CHIP } from '@/lib/chips/ay';
import { patternEffectSections } from '@/lib/chips/ay/pt3-effect-sections';
import { AY_PT3_PATTERN_SCHEMA } from '@/lib/chips/ay/schema';
import {
	patternKeys,
	specialNoteKeys,
	type PatternKeyField
} from '@/lib/components/Phone/pattern-keys';

function keysFor(field: Partial<PatternKeyField>): string {
	return patternKeys({
		type: 'hex',
		isEffect: false,
		charOffset: 0,
		usesTable: false,
		...field
	})
		.map(({ key }) => key)
		.join('');
}

function commandsFor(pt3Mode: boolean, excluded: readonly string[] = []) {
	const hints = patternEffectSections([AY_CHIP], pt3Mode).flatMap((section) => section.hints);
	return patternKeys(
		{ type: 'hex', isEffect: true, charOffset: 0, usesTable: false },
		hints,
		excluded
	);
}

describe('patternKeys', () => {
	it('offers the digits that the field accepts', () => {
		expect(keysFor({ type: 'dec' })).toBe('0123456789');
		expect(keysFor({ type: 'hex' })).toBe('0123456789ABCDEF');
		expect(keysFor({ type: 'symbol' })).toHaveLength(36);
	});

	it('offers each effect command once, with its name', () => {
		const commands = commandsFor(false);
		const letters = commands.map(({ key }) => key);

		expect(new Set(letters).size).toBe(letters.length);
		expect(commands.find(({ key }) => key === 'A')?.name).toBe('Arpeggio');
	});

	it('leaves out the commands that a PT3 song names differently', () => {
		const letters = commandsFor(true, AY_PT3_PATTERN_SCHEMA.excludedEffectCommands).map(
			({ key }) => key
		);

		expect(letters).toEqual(expect.arrayContaining(['3', 'B']));
		expect(letters).not.toContain('P');
		expect(letters).not.toContain('S');
	});

	it('offers a PT3 song only what it accepts', () => {
		expect(keysFor({ type: 'symbol', slots: 31 }).at(-1)).toBe('V');
		expect(keysFor({ type: 'symbol', slots: 15 }).at(-1)).toBe('F');
		expect(keysFor({ isEffect: true, charOffset: 2, allowsTables: false })).toHaveLength(16);
		expect(specialNoteKeys(true).map(({ label }) => label)).toEqual(['OFF']);
		expect(specialNoteKeys(false).map(({ label }) => label)).toEqual([
			'OFF',
			'===',
			'0-0',
			'H-H'
		]);
	});

	it('offers a table only where an effect takes one', () => {
		expect(keysFor({ isEffect: true, charOffset: 1 })).not.toContain('T');
		expect(keysFor({ isEffect: true, charOffset: 2 })).toContain('T');
		expect(keysFor({ isEffect: true, charOffset: 3 })).toHaveLength(16);
		expect(keysFor({ isEffect: true, charOffset: 3, usesTable: true })).toHaveLength(36);
	});
});
