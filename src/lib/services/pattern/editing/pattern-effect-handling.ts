import {
	MAX_TABLE_ID,
	tableDisplayCharToId,
	tableIdToDisplayChar
} from '../../../utils/table-id';

export type EffectLikeObject = {
	effect: number;
	delay: number;
	parameter: number;
	tableIndex?: number;
};

const PT3_EDITOR_SPEED = 0xb;
const LETTER_EFFECTS = new Set([...'AVWSQPEDJ'].map((letter) => letter.charCodeAt(0)));

export class PatternEffectHandling {
	static effectIgnoresDelay(effect: number): boolean {
		return (
			effect === 'D'.charCodeAt(0) ||
			effect === 'S'.charCodeAt(0) ||
			effect === PT3_EDITOR_SPEED ||
			effect === 'Q'.charCodeAt(0) ||
			effect === 'J'.charCodeAt(0) ||
			effect === 4 ||
			effect === 5 ||
			effect === 6 ||
			effect === 7
		);
	}

	static effectIgnoresTable(effect: number): boolean {
		return effect === 4 || effect === 5 || effect === 7 || effect === 'J'.charCodeAt(0);
	}

	static isEmptyEffect(effect: EffectLikeObject | null | undefined): boolean {
		if (!effect) return true;
		const noTable =
			effect.tableIndex === undefined || effect.tableIndex < 0;
		return (
			effect.effect === 0 &&
			(effect.delay ?? 0) === 0 &&
			(effect.parameter ?? 0) === 0 &&
			noTable
		);
	}

	static formatEffectAsString(
		effect:
			| { effect: number; delay: number; parameter: number; tableIndex?: number }
			| null
			| undefined
	): string {
		if (!effect) return '....';
		if (effect.effect === 'Q'.charCodeAt(0)) return 'Q...';
		let type: string;
		if (effect.effect === 0) {
			type = '.';
		} else if (LETTER_EFFECTS.has(effect.effect)) {
			type = String.fromCharCode(effect.effect);
		} else {
			type = effect.effect.toString(16).toUpperCase();
		}
		const delay = PatternEffectHandling.formatEffectDelay(effect.effect, effect.delay);

		const noTableSyntax = PatternEffectHandling.effectIgnoresTable(effect.effect);
		if (
			!noTableSyntax &&
			effect.tableIndex !== undefined &&
			effect.tableIndex >= 0
		) {
			const tableChar = this.tableIndexToChar(effect.tableIndex);
			return type + delay + 'T' + tableChar;
		}

		const param = PatternEffectHandling.formatEffectParameter(effect.parameter);
		return type + delay + param;
	}

	private static formatEffectDelay(effect: number, delay: number): string {
		if (PatternEffectHandling.effectIgnoresDelay(effect)) {
			return '.';
		}
		return (delay ?? 0).toString(16).toUpperCase().padStart(1, '0');
	}

	private static formatEffectParameter(parameter: number): string {
		return (parameter ?? 0).toString(16).toUpperCase().padStart(2, '0');
	}

	static parseEffectFromString(value: string): {
		effect: number;
		delay: number;
		parameter: number;
		tableIndex?: number;
	} | null {
		const typeChar = (value[0] || '.').toUpperCase();
		const letterEffect = typeChar.charCodeAt(0);
		const type = LETTER_EFFECTS.has(letterEffect)
			? letterEffect
			: parseInt(typeChar, 16) || 0;
		const delay = parseInt(value[1] || '0', 16) || 0;
		if (type === 'Q'.charCodeAt(0)) {
			return { effect: type, delay: 0, parameter: 0 };
		}

		const char2 = value[2] || '.';
		const noTableSyntax = PatternEffectHandling.effectIgnoresTable(type);
		const noDelay = PatternEffectHandling.effectIgnoresDelay(type);
		const effectiveDelay = noDelay ? 0 : delay;
		if (!noTableSyntax && (char2 === 'T' || char2 === 't')) {
			const tableChar = value[3] || '.';
			let tableIndex = this.charToTableIndex(tableChar);
			if (tableIndex < 0) {
				tableIndex = 0;
			}
			const result = { effect: type, delay: effectiveDelay, parameter: 0, tableIndex };
			return this.isEmptyEffect(result) ? null : result;
		}

		const param = parseInt((value.slice(2, 4) || '00').replace(/\./g, '0'), 16) || 0;
		const result = { effect: type, delay: effectiveDelay, parameter: param };
		return this.isEmptyEffect(result) ? null : result;
	}

	private static tableIndexToChar(index: number): string {
		if (index < 0) return '.';
		return tableIdToDisplayChar(Math.min(index, MAX_TABLE_ID)) || '.';
	}

	private static charToTableIndex(char: string): number {
		return tableDisplayCharToId(char);
	}
}
