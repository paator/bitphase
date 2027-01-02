const OPERATOR_4 = 0b1000;
const OPERATORS_2_4 = 0b1010;
const OPERATORS_2_3_4 = 0b1110;
const OPERATORS_ALL = 0b1111;

const CARRIERS = [
	OPERATOR_4,
	OPERATOR_4,
	OPERATOR_4,
	OPERATOR_4,
	OPERATORS_2_4,
	OPERATORS_2_3_4,
	OPERATORS_2_3_4,
	OPERATORS_ALL
];

export const OPN_ALGORITHM_COUNT = CARRIERS.length;

/**
 * @param {number} algorithm
 * @param {number} operator
 */
export function isOpnCarrier(algorithm, operator) {
	return (CARRIERS[algorithm] & (1 << operator)) !== 0;
}
