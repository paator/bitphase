export function opnPatternColumnHelp(fieldKey: string): string | null {
	if (fieldKey !== 'volume') return null;
	return 'Volume: Set channel volume (01-7F) in steps of 0.75 dB, 00 = lowest, .. = keep previous.';
}
