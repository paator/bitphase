import type { OpnInstrument, OpnOperator } from './patch';

export function editOpnOperator(
	instrument: OpnInstrument,
	index: number,
	change: Partial<OpnOperator>
): OpnInstrument {
	return {
		...instrument,
		operators: instrument.operators.map((operator, position) =>
			position === index ? { ...operator, ...change } : operator
		)
	};
}
