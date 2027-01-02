import type { EditingContext, FieldInfo, PatternEditingResult } from './editing/editing-context';
import { PatternFieldDetection } from './editing/pattern-field-detection';
import { PatternNoteInput } from './editing/pattern-note-input';
import { PatternEnvelopeNoteInput } from './editing/pattern-envelope-note-input';
import { PatternFieldInput } from './editing/pattern-field-input';
import { PatternDeleteHandler } from './editing/pattern-delete-handler';
import { isNoteEquivalentFieldKey } from '../../chips/base/channel-effect-columns';
import { editorStateStore } from '../../stores/editor-state.svelte';

export type { EditingContext, FieldInfo } from './editing/editing-context';

export class PatternEditingService {
	static getFieldAtCursor(context: EditingContext): FieldInfo | null {
		return PatternFieldDetection.detectFieldAtCursor(context);
	}

	static handleKeyInput(
		rowContext: EditingContext,
		key: string,
		code: string
	): PatternEditingResult | null {
		if (key === 'Delete' || key === 'Backspace') {
			const result = PatternDeleteHandler.handleDelete(rowContext);
			return result ? { ...result, shouldPreview: false } : null;
		}

		const fieldInfo = this.getFieldAtCursor(rowContext);
		if (!fieldInfo) {
			return null;
		}
		const context = PatternFieldDetection.narrowToField(rowContext, fieldInfo);

		switch (fieldInfo.fieldType) {
			case 'note':
				return PatternNoteInput.handleNoteInput(context, fieldInfo, key, code);
			case 'hex':
				return PatternFieldInput.handleHexInput(context, fieldInfo, key, code);
			case 'dec':
				return PatternFieldInput.handleDecInput(context, fieldInfo, key);
			case 'symbol':
				return PatternFieldInput.handleSymbolInput(context, fieldInfo, key);
			case 'text':
				return PatternFieldInput.handleTextInput(context, fieldInfo, key);
			default:
				return null;
		}
	}

	static handleMidiNote(
		rowContext: EditingContext,
		midiNote: number
	): PatternEditingResult | null {
		const fieldInfo = this.getFieldAtCursor(rowContext);
		if (!fieldInfo) {
			return null;
		}
		const context = PatternFieldDetection.narrowToField(rowContext, fieldInfo);
		if (fieldInfo.fieldType === 'note') {
			return PatternNoteInput.handleMidiNoteInput(context, fieldInfo, midiNote);
		}
		if (
			isNoteEquivalentFieldKey(context.schema, fieldInfo.fieldKey) &&
			context.tuningTable &&
			editorStateStore.envelopeAsNote
		) {
			return PatternEnvelopeNoteInput.handleMidiNoteInput(context, fieldInfo, midiNote);
		}
		return null;
	}
}
