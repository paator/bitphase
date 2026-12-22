const PLAIN_EQUIVALENTS: Record<string, string> = {
	Ł: 'L',
	ł: 'l',
	Đ: 'D',
	đ: 'd',
	Ħ: 'H',
	ħ: 'h',
	ı: 'i',
	Œ: 'OE',
	œ: 'oe',
	'‘': "'",
	'’': "'",
	'‚': "'",
	'“': '"',
	'”': '"',
	'„': '"',
	'–': '-',
	'—': '-',
	'…': '...'
};

function isSingleByte(char: string): boolean {
	return char.length === 1 && char.charCodeAt(0) <= 0xff;
}

function toSingleByte(char: string): string {
	if (isSingleByte(char)) return char.charCodeAt(0) < 0x20 ? ' ' : char;
	const [base] = char.normalize('NFD');
	return PLAIN_EQUIVALENTS[char] ?? (isSingleByte(base) ? base : '?');
}

export function toSingleByteText(value: string): string {
	return Array.from(value.normalize('NFC'), toSingleByte).join('');
}
