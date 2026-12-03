export function ayPatternColumnHelp(fieldKey: string): string | null {
	switch (fieldKey) {
		case 'envelopeEffect':
			return 'Envelope Effect: Set envelope effect command (e.g., A158, 2112). Check effects list for available commands.';
		case 'envelopeValue':
			return 'Envelope Value: Set envelope generator period value. Hex: (0000-FFFF).';
		case 'envelopeShape':
			return 'Envelope Shape: Set envelope generator shape. Hex: (1-F).';
		case 'noiseValue':
			return 'Noise: Set noise generator value. Hex: (00-1F).';
		default:
			return null;
	}
}
