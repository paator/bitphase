import { describe, expect, it } from 'vitest';
import { toSingleByteText } from '@/lib/utils/single-byte-text';

describe('toSingleByteText', () => {
	it.each([
		['ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż', 'ACELNÓSZZ acelnószz'],
		['Déjà vu', 'Déjà vu'],
		['o\u0301', 'ó'],
		['“Łódź” – it’s…', '"Lódz" - it\'s...'],
		['Мир 🎵', '??? ?'],
		['tab\there', 'tab here']
	])('writes %s as %s', (value, expected) => {
		expect(toSingleByteText(value)).toBe(expected);
	});
});
