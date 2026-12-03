/**
 * @param {import('./ay-instrument-utils.js').AyTimerRow} row
 * @returns {import('./ay-instrument-utils.js').AyTimerRow}
 */
export function resolveSidSyncbuzzerExclusive(row) {
	if (row.sid) {
		return { ...row, syncbuzzer: false };
	}
	if (row.syncbuzzer) {
		return { ...row, sid: false };
	}
	return row;
}
