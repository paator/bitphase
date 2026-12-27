export function opllPatternColumnHelp(fieldKey: string): string | null {
	if (fieldKey !== 'volume') return null;
	return 'Volume: Set channel volume (1-F) in steps of 3 dB, 0 = lowest, . = keep previous.';
}
