export function nesPatternColumnHelp(fieldKey: string): string | null {
	if (fieldKey !== 'volume') return null;
	return 'Volume: Set channel volume (1-F), 0 = mute, . = keep previous.';
}
