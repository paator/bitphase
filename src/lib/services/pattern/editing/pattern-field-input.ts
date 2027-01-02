import type { EditingContext, FieldInfo, PatternEditingResult } from './editing-context';
import { editEnvelopeDigit, FRACTION_OFFSET } from '../../../chips/ay/envelope-fixed-point';
import { PatternValueUpdates } from './pattern-value-updates';
import { StringManipulation } from './string-manipulation';
import { FieldStrategyFactory } from './field-strategies';
import { EffectField } from './effect-field';
import { PatternEnvelopeNoteInput } from './pattern-envelope-note-input';
import { fieldMaxValue } from '../../../chips/base/field-range';
import { isNoteEquivalentFieldKey } from '../../../chips/base/channel-effect-columns';
import { editorStateStore } from '../../../stores/editor-state.svelte';

export class PatternFieldInput {
	static handleHexInput(
		context: EditingContext,
		fieldInfo: FieldInfo,
		key: string,
		code: string
	): PatternEditingResult | null {
		const fixed = context.schema.globalFields?.[fieldInfo.fieldKey]?.fractionalHex;
		if (fixed && (fieldInfo.charOffset === FRACTION_OFFSET || !editorStateStore.envelopeAsNote)) {
			if (!/^[0-9A-F]$/i.test(key)) return null;
			const current = Number(PatternValueUpdates.getFieldValue(context, fieldInfo) ?? 0);
			const value = editEnvelopeDigit(current, fieldInfo.charOffset, key);
			if (value === current) return { updatedPattern: context.pattern, shouldMoveNext: false, didChange: false };
			return {
				updatedPattern: PatternValueUpdates.updateFieldValue(context, fieldInfo, value),
				shouldMoveNext: false
			};
		}
		if (isNoteEquivalentFieldKey(context.schema, fieldInfo.fieldKey) && context.tuningTable) {
			const envelopeAsNote = editorStateStore.envelopeAsNote;
			if (envelopeAsNote) {
				const noteInputResult = PatternEnvelopeNoteInput.handleEnvelopeNoteInput(
					context,
					fieldInfo,
					key,
					code
				);
				if (noteInputResult) {
					return noteInputResult;
				}
				return null;
			}
		}

		const upperKey = key.toUpperCase();
		const isEffectField = EffectField.isEffectField(fieldInfo.fieldKey, context.schema);

		if (isEffectField) {
			if (!/^[0-9A-Z\.]$/i.test(key)) {
				return null;
			}
		} else {
			if (!/^[0-9A-F]$/.test(upperKey)) {
				return null;
			}
		}

		const field = PatternValueUpdates.getFieldDefinition(context, fieldInfo.fieldKey);
		if (!field) return null;

		if (isEffectField) {
			return this.handleEffectFieldInput(context, fieldInfo, upperKey);
		}

		const strategy = FieldStrategyFactory.getStrategy('hex');
		const parse = (text: string) =>
			Math.min(
				fieldMaxValue(field),
				strategy.parse(text, field.length, field.allowZeroValue) ?? 0
			);
		const currentValue = PatternValueUpdates.getFieldValue(context, fieldInfo);
		if (typeof currentValue === 'object' && currentValue !== null) return null;
		const displayed = fieldInfo.fieldKey === 'envelopeValue' && typeof currentValue === 'number'
			? Math.round(currentValue) : currentValue;
		const currentStr = strategy.format(displayed, field.length, field.allowZeroValue);
		const newStr = StringManipulation.replaceCharAtOffset(
			currentStr,
			fieldInfo.charOffset,
			upperKey
		);
		if (newStr === currentStr) {
			if (
				this.shouldCommitDisplayedZero(
					currentValue,
					newStr,
					field.type,
					field.length,
					field.allowZeroValue
				)
			) {
				const newValue = parse(newStr);
				const updatedPattern = PatternValueUpdates.updateFieldValue(
					context,
					fieldInfo,
					newValue
				);
				return { updatedPattern, shouldMoveNext: false };
			}
			return { updatedPattern: context.pattern, shouldMoveNext: false, didChange: false };
		}
		const newValue = parse(newStr);

		const updatedPattern = PatternValueUpdates.updateFieldValue(context, fieldInfo, newValue);
		return { updatedPattern, shouldMoveNext: false };
	}

	static handleDecInput(
		context: EditingContext,
		fieldInfo: FieldInfo,
		key: string
	): PatternEditingResult | null {
		if (!/^[0-9]$/.test(key)) {
			return null;
		}

		const field = PatternValueUpdates.getFieldDefinition(context, fieldInfo.fieldKey);
		if (!field) return null;

		const strategy = FieldStrategyFactory.getStrategy('dec');
		const currentValue = PatternValueUpdates.getFieldValue(context, fieldInfo);
		if (typeof currentValue === 'object' && currentValue !== null) return null;
		const currentStr = strategy.format(currentValue, field.length, field.allowZeroValue);
		const newStr = StringManipulation.replaceCharAtOffset(
			currentStr,
			fieldInfo.charOffset,
			key
		);
		if (newStr === currentStr)
			return { updatedPattern: context.pattern, shouldMoveNext: false, didChange: false };
		const newValue = strategy.parse(newStr, field.length, field.allowZeroValue);

		const updatedPattern = PatternValueUpdates.updateFieldValue(context, fieldInfo, newValue);
		return { updatedPattern, shouldMoveNext: false };
	}

	static handleSymbolInput(
		context: EditingContext,
		fieldInfo: FieldInfo,
		key: string
	): PatternEditingResult | null {
		const upperKey = key.toUpperCase();
		if (!/^[A-Z0-9]$/i.test(key)) {
			return null;
		}

		const field = PatternValueUpdates.getFieldDefinition(context, fieldInfo.fieldKey);
		if (!field) return null;

		const strategy = FieldStrategyFactory.getStrategy('symbol');
		const currentValue = PatternValueUpdates.getFieldValue(context, fieldInfo);
		if (typeof currentValue === 'object' && currentValue !== null) return null;
		const currentStr = strategy.format(currentValue, field.length, field.allowZeroValue);
		const newStr = StringManipulation.replaceCharAtOffset(
			currentStr,
			fieldInfo.charOffset,
			upperKey
		);
		if (newStr === currentStr) {
			if (
				this.shouldCommitDisplayedZero(
					currentValue,
					newStr,
					field.type,
					field.length,
					field.allowZeroValue
				)
			) {
				const newValue = strategy.parse(newStr, field.length, field.allowZeroValue);
				const updatedPattern = PatternValueUpdates.updateFieldValue(
					context,
					fieldInfo,
					newValue
				);
				return { updatedPattern, shouldMoveNext: false };
			}
			return { updatedPattern: context.pattern, shouldMoveNext: false, didChange: false };
		}
		const newValue = strategy.parse(newStr, field.length, field.allowZeroValue);

		const updatedPattern = PatternValueUpdates.updateFieldValue(context, fieldInfo, newValue);
		return { updatedPattern, shouldMoveNext: false };
	}

	static handleTextInput(
		context: EditingContext,
		fieldInfo: FieldInfo,
		key: string
	): PatternEditingResult | null {
		if (key.length !== 1) {
			return null;
		}

		const field = PatternValueUpdates.getFieldDefinition(context, fieldInfo.fieldKey);
		if (!field) return null;

		const currentValue = PatternValueUpdates.getFieldValue(context, fieldInfo);
		const currentStr =
			typeof currentValue === 'number' ? currentValue.toString() : String(currentValue);
		const newStr = StringManipulation.replaceCharAtOffset(
			currentStr,
			fieldInfo.charOffset,
			key
		);
		if (newStr === currentStr)
			return { updatedPattern: context.pattern, shouldMoveNext: false, didChange: false };

		const updatedPattern = PatternValueUpdates.updateFieldValue(context, fieldInfo, newStr);
		return { updatedPattern, shouldMoveNext: false };
	}

	private static handleEffectFieldInput(
		context: EditingContext,
		fieldInfo: FieldInfo,
		key: string
	): PatternEditingResult | null {
		if (fieldInfo.charOffset === 0 && context.schema.excludedEffectCommands?.includes(key)) {
			return null;
		}
		const currentValue = PatternValueUpdates.getFieldValue(context, fieldInfo);
		let currentStr = EffectField.formatValue(currentValue);
		if (currentStr === null) {
			currentStr = '...';
		}
		const newStr = StringManipulation.replaceCharAtOffset(
			currentStr,
			fieldInfo.charOffset,
			key
		);
		if (newStr === currentStr)
			return { updatedPattern: context.pattern, shouldMoveNext: false, didChange: false };
		const newEffectObj = EffectField.parseValue(newStr);

		const updatedPattern = PatternValueUpdates.updateFieldValue(
			context,
			fieldInfo,
			newEffectObj
		);
		return { updatedPattern, shouldMoveNext: false };
	}

	private static shouldCommitDisplayedZero(
		currentValue: string | number | null,
		newStr: string,
		fieldType: string,
		fieldLength: number,
		allowZeroValue?: boolean
	): boolean {
		if (!/^0+$/.test(newStr)) return false;
		if (fieldType === 'hex' && !allowZeroValue) return false;
		if (fieldType === 'symbol' && allowZeroValue === false) return false;
		if (fieldType !== 'hex' && fieldType !== 'symbol') return false;
		return PatternValueUpdates.isDisplayedAsEmpty(
			currentValue,
			fieldType,
			fieldLength,
			allowZeroValue
		);
	}
}
