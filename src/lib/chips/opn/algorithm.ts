import { isOpnCarrier, OPN_ALGORITHM_COUNT, OPN_OPERATOR_COUNT } from './patch';

export type OpnConnection = readonly [from: number, to: number];

export type OpnAlgorithm = {
	connections: readonly OpnConnection[];
	columns: readonly number[];
	rows: readonly number[];
};

export const OPN_ALGORITHMS: readonly OpnAlgorithm[] = [
	{
		connections: [
			[0, 1],
			[1, 2],
			[2, 3]
		],
		columns: [0, 1, 2, 3],
		rows: [0, 0, 0, 0]
	},
	{
		connections: [
			[0, 2],
			[1, 2],
			[2, 3]
		],
		columns: [1, 1, 2, 3],
		rows: [0, 1, 0, 0]
	},
	{
		connections: [
			[0, 3],
			[1, 2],
			[2, 3]
		],
		columns: [2, 1, 2, 3],
		rows: [0, 1, 1, 0]
	},
	{
		connections: [
			[0, 1],
			[1, 3],
			[2, 3]
		],
		columns: [1, 2, 2, 3],
		rows: [0, 0, 1, 0]
	},
	{
		connections: [
			[0, 1],
			[2, 3]
		],
		columns: [2, 3, 2, 3],
		rows: [0, 0, 1, 1]
	},
	{
		connections: [
			[0, 1],
			[0, 2],
			[0, 3]
		],
		columns: [2, 3, 3, 3],
		rows: [1, 0, 1, 2]
	},
	{ connections: [[0, 1]], columns: [2, 3, 3, 3], rows: [0, 0, 1, 2] },
	{ connections: [], columns: [3, 3, 3, 3], rows: [0, 1, 2, 3] }
];

const OPERATORS = Array.from({ length: OPN_OPERATOR_COUNT }, (_, operator) => operator);

export const OPN_ALGORITHM_NUMBERS = Array.from({ length: OPN_ALGORITHM_COUNT }, (_, i) => i);

export function opnCarriers(algorithm: number): number[] {
	return OPERATORS.filter((operator) => isOpnCarrier(algorithm, operator));
}

export function opnModulators(algorithm: number, operator: number): number[] {
	return OPN_ALGORITHMS[algorithm]!.connections.filter(([, to]) => to === operator).map(
		([from]) => from
	);
}
