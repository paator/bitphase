export type EffectStatusHint = {
	format: string;
	name: string;
	params: string;
};

export function formatEffectStatusHint(hint: EffectStatusHint): string {
	return `${hint.format}: ${hint.name} (${hint.params})`;
}
