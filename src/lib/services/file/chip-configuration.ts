export type ChipConfiguration = Readonly<Record<string, number>>;

export function buildChipConfiguration(chipTypes: readonly string[]): ChipConfiguration {
	const config: Record<string, number> = {};
	for (const type of chipTypes) {
		config[type] = (config[type] ?? 0) + 1;
	}
	return config;
}

export function chipCount(config: ChipConfiguration, chipType: string): number {
	return config[chipType] ?? 0;
}

export function totalChipCount(config: ChipConfiguration): number {
	return Object.values(config).reduce((total, count) => total + count, 0);
}
