/**
 * @typedef {'boolean' | 'integer' | 'enum' | 'waveform'} MacroFieldKind
 * @typedef {{
 *   id: string,
 *   kind: MacroFieldKind,
 *   defaultValue: boolean | number | string,
 *   min?: number,
 *   max?: number,
 *   allowedValues?: readonly number[],
 *   normalizeValue?: (value: unknown) => unknown,
 *   toRow?: (value: boolean | number | string, row: Record<string, unknown>) => void
 * }} MacroField
 * @typedef {MacroField} WorkletMacroField
 * @typedef {{
 *   values: readonly (boolean | number | string)[],
 *   loop: number,
 *   release?: number
 * }} WorkletInstrumentMacro
 */

export const INSTRUMENT_MACRO_MAX_LENGTH = 512;

/**
 * @param {number} loop
 * @param {number} length
 */
export function clampInstrumentMacroLoop(loop, length) {
	if (length <= 0) return 0;
	return Math.max(0, Math.min(loop | 0, length - 1));
}

export const INSTRUMENT_MACRO_NO_RELEASE = -1;

/**
 * @param {number | undefined} release
 * @param {number} length
 */
function clampInstrumentMacroRelease(release, length) {
	if (release === undefined || !Number.isFinite(release) || release < 0 || length <= 0) {
		return INSTRUMENT_MACRO_NO_RELEASE;
	}
	return Math.min(release | 0, length - 1);
}

/**
 * @param {number} loop
 * @param {number} length
 */
function macroLoopStart(loop, length) {
	return loop > 0 && loop < length ? loop : 0;
}

/**
 * @param {number} tick
 * @param {number} length
 * @param {number} loop
 * @param {number} [release]
 * @param {number} [releaseTick]
 */
export function sampleInstrumentMacroIndex(
	tick,
	length,
	loop,
	release = INSTRUMENT_MACRO_NO_RELEASE,
	releaseTick = INSTRUMENT_MACRO_NO_RELEASE
) {
	const len = length > 0 ? length : 1;
	const t = tick | 0;
	if (t < 0) return 0;
	const loopStart = macroLoopStart(loop, len);
	const releaseAt = clampInstrumentMacroRelease(release, len);
	if (releaseAt >= 0 && releaseTick >= 0) {
		const into = t - (releaseTick | 0);
		const pos = releaseAt + (into > 0 ? into : 0);
		if (pos < len) return pos;
		if (loopStart >= releaseAt) {
			const span = len - loopStart;
			if (span <= 0) return len - 1;
			return loopStart + ((pos - len) % span);
		}
		return len - 1;
	}
	if (releaseAt === 0) return 0;
	if (releaseAt > 0) {
		if (t < releaseAt) return t;
		if (loopStart < releaseAt) {
			const span = releaseAt - loopStart;
			if (span <= 0) return releaseAt - 1;
			return loopStart + ((t - releaseAt) % span);
		}
		return releaseAt - 1;
	}
	if (t < len) return t;
	const span = len - loopStart;
	if (span <= 0) return len - 1;
	return loopStart + ((t - len) % span);
}

/**
 * @param {unknown} value
 * @param {boolean} fallback
 */
function clampBoolean(value, fallback) {
	if (value === undefined) return Boolean(fallback);
	return Boolean(value);
}

/**
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 */
function clampInteger(value, min, max, fallback) {
	const parsed = Number(value);
	const numeric = Number.isFinite(parsed) ? Math.round(parsed) : fallback;
	return Math.max(min, Math.min(max, numeric));
}

/**
 * @param {unknown} value
 * @param {MacroField} field
 * @returns {boolean | number | string}
 */
function clampFieldValue(value, field) {
	if (field.kind === 'boolean') {
		return clampBoolean(value, /** @type {boolean} */ (field.defaultValue));
	}
	if (field.kind === 'waveform') {
		return typeof value === 'string' ? value : String(value ?? field.defaultValue);
	}
	let next = value;
	if (typeof field.normalizeValue === 'function') {
		next = field.normalizeValue(next);
	}
	if (Array.isArray(field.allowedValues) && field.allowedValues.length > 0) {
		const numeric = /** @type {number} */ (next) | 0;
		return field.allowedValues.includes(numeric) ? numeric : field.defaultValue;
	}
	if (field.kind === 'enum') {
		return clampInteger(
			next,
			field.min ?? Number.MIN_SAFE_INTEGER,
			field.max ?? Number.MAX_SAFE_INTEGER,
			/** @type {number} */ (field.defaultValue)
		);
	}
	return clampInteger(
		next,
		/** @type {number} */ (field.min),
		/** @type {number} */ (field.max),
		/** @type {number} */ (field.defaultValue)
	);
}

/**
 * @param {Record<string, unknown>} row
 * @param {MacroField} field
 * @param {unknown} value
 */
function writeField(row, field, value) {
	const clamped = clampFieldValue(value, field);
	if (field.toRow) {
		field.toRow(clamped, row);
		return;
	}
	row[field.id] = clamped;
}

/**
 * @param {readonly MacroField[]} fields
 */
function createDefaultRow(fields) {
	/** @type {Record<string, unknown>} */
	const row = {};
	for (const field of fields) {
		writeField(row, field, field.defaultValue);
	}
	return row;
}

/**
 * @param {unknown} macros
 * @param {readonly MacroField[]} fields
 */
function hasKnownMacros(macros, fields) {
	if (!macros || typeof macros !== 'object') return false;
	const record = /** @type {Record<string, unknown>} */ (macros);
	return fields.some((field) => record[field.id] != null);
}

/**
 * @param {unknown} macro
 * @param {MacroField} field
 */
function normalizeMacro(macro, field) {
	const source =
		/** @type {{ values?: unknown, loop?: unknown, release?: unknown } | null | undefined} */ (
			macro
		);
	const sourceValues = Array.isArray(source?.values) ? source.values : [];
	const values =
		sourceValues.length > 0
			? sourceValues
					.slice(0, INSTRUMENT_MACRO_MAX_LENGTH)
					.map((value) => clampFieldValue(value, field))
			: [field.defaultValue];
	const release = clampInstrumentMacroRelease(
		typeof source?.release === 'number' ? source.release : undefined,
		values.length
	);
	/** @type {{ values: (boolean | number | string)[], loop: number, release?: number }} */
	const normalized = {
		values,
		loop: clampInstrumentMacroLoop(
			typeof source?.loop === 'number' ? source.loop : 0,
			values.length
		)
	};
	if (release >= 0) normalized.release = release;
	return normalized;
}

/**
 * @param {readonly MacroField[]} fields
 */
function createDefaultMacros(fields) {
	/** @type {Record<string, { values: (boolean | number | string)[], loop: number, release?: number }>} */
	const macros = {};
	for (const field of fields) {
		macros[field.id] = normalizeMacro(undefined, field);
	}
	return macros;
}

/**
 * @param {unknown} stored
 * @param {readonly MacroField[]} fields
 */
export function resolveStoredMacros(stored, fields) {
	if (hasKnownMacros(stored, fields)) {
		const record = /** @type {Record<string, unknown>} */ (stored);
		/** @type {Record<string, { values: (boolean | number | string)[], loop: number, release?: number }>} */
		const resolved = {};
		for (const field of fields) {
			resolved[field.id] = normalizeMacro(record[field.id], field);
		}
		return resolved;
	}
	return createDefaultMacros(fields);
}

/**
 * @param {Record<string, { values?: readonly unknown[], loop?: number, release?: number } | undefined>} macros
 * @param {number} tick
 * @param {readonly MacroField[]} fields
 * @param {number} [releaseTick]
 */
export function sampleStoredMacroRow(
	macros,
	tick,
	fields,
	releaseTick = INSTRUMENT_MACRO_NO_RELEASE
) {
	const row = createDefaultRow(fields);
	for (const field of fields) {
		const macro = macros[field.id];
		const values = macro?.values ?? [field.defaultValue];
		const index = sampleInstrumentMacroIndex(
			tick,
			values.length,
			macro?.loop ?? 0,
			macro?.release ?? INSTRUMENT_MACRO_NO_RELEASE,
			releaseTick
		);
		writeField(row, field, values[index] ?? field.defaultValue);
	}
	return row;
}
