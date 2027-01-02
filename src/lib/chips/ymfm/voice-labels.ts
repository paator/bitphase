export function formatFmMultiplier(multiplier: number): string {
	return multiplier === 0.5 ? '×½' : `×${multiplier}`;
}
