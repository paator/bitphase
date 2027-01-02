import EffectAlgorithms from './effect-algorithms.js';
import {
	assignPatternRowInstrument,
	clearChannelInstrumentRelease,
	NOTE_RELEASE,
	releaseChannelInstrument
} from './tracker-instrument-channel.js';
import { findPatternJumpRow } from './pattern-jump.js';
import { noteIndexOf, offsetNoteIndex, tuningValueAt } from './tracker-notes.js';
import {
	clearAllEffectTableSlots,
	clearEffectTableSlot,
	clearEffectTableSlotsExcept,
	clearOtherSlideGroupTables,
	clearOtherVibratoTables,
	getEffectTableSlot,
	initEffectTableSlot
} from './tracker-effect-tables.js';

function isPitchedNote(note) {
	return note.name !== 0 && note.name !== 1 && note.name !== NOTE_RELEASE;
}

class TrackerPatternProcessor {
	constructor(state, chipAudioDriver, port) {
		this.state = state;
		this.chipAudioDriver = chipAudioDriver;
		this.port = port;
		this._noteDelayPending = [];
		this._delayHoldsNote = [];
		this._registerState = null;
		this._patternRowDelayArmed = false;
		this._patternRowDelayCounter = 0;
		this._patternRowDelayPayload = undefined;
	}

	_applyPlaybackSpeed(speed) {
		if (!(speed > 0)) return;
		this.state.publishPlaybackSpeed(speed);
	}

	parsePatternRow(pattern, rowIndex, registerState) {
		if (!pattern || rowIndex >= pattern.length || rowIndex < 0) return;

		const patternRow = pattern.patternRows[rowIndex];
		if (!patternRow) return;

		this._noteSongEnd(pattern, rowIndex);
		this._notePatternJump(pattern, rowIndex);
		this._registerState = registerState;
		if (this._patternRowDelayArmed && this._patternRowDelayCounter === 0) {
			this._flushPatternRowDelay();
		}

		for (let channelIndex = 0; channelIndex < pattern.channels.length; channelIndex++) {
			const channel = pattern.channels[channelIndex];
			const row = channel.rows[rowIndex];

			if (
				this.state.channelNoteDelayArmed?.[channelIndex] &&
				this.state.channelNoteDelayCounter[channelIndex] === 0
			) {
				this._flushNoteDelay(channelIndex);
			}
			const delayTicks = this._noteDelayParameter(row);
			if (delayTicks > 0) {
				this._armNoteDelay(channelIndex, delayTicks, pattern, rowIndex, patternRow);
				this._delayHoldsNote[channelIndex] = true;
				continue;
			}
			this._delayHoldsNote[channelIndex] = false;
			this._applyChannelContent(channelIndex, row);
		}

		for (let channelIndex = 0; channelIndex < pattern.channels.length; channelIndex++) {
			const channel = pattern.channels[channelIndex];
			const row = channel.rows[rowIndex];
			this._processSpeedOnly(channelIndex, row);
		}

		const patternRowDelay = this.chipAudioDriver.readPatternRowDelay?.(patternRow) ?? null;
		let patternRowForDispatch = patternRow;
		if (patternRowDelay && patternRowDelay.ticks > 0) {
			this._armPatternRowDelay(patternRowDelay.ticks, patternRowDelay.payload);
			patternRowForDispatch = patternRowDelay.patternRow ?? patternRow;
		}
		this._dispatchPatternRow(pattern, rowIndex, patternRowForDispatch, registerState);

		for (let channelIndex = 0; channelIndex < pattern.channels.length; channelIndex++) {
			if (this._delayHoldsNote[channelIndex]) continue;
			this._applyInstrumentPosition(
				channelIndex,
				pattern.channels[channelIndex].rows[rowIndex]
			);
		}
	}

	_dispatchPatternRow(pattern, rowIndex, patternRow, registerState) {
		const saved = [];
		const channels = pattern.channels;
		for (let channelIndex = 0; channelIndex < channels.length; channelIndex++) {
			if (!this._delayHoldsNote[channelIndex]) continue;
			const row = channels[channelIndex].rows[rowIndex];
			if (!row) continue;
			saved.push([channelIndex, row]);
			channels[channelIndex].rows[rowIndex] = {
				...row,
				note: { name: 0, octave: 0 },
				instrument: 0,
				effects: null,
				holdPlayback: true
			};
		}
		try {
			this.chipAudioDriver.processPatternRow(
				this.state,
				pattern,
				rowIndex,
				patternRow,
				registerState
			);
		} finally {
			for (const [channelIndex, row] of saved) {
				channels[channelIndex].rows[rowIndex] = row;
			}
		}
	}

	processTables() {
		this.tickNoteDelays();
		for (let channelIndex = 0; channelIndex < this.state.channelTables.length; channelIndex++) {
			const tableIndex = this.state.channelTables[channelIndex];
			const baseNote = this.state.channelBaseNotes[channelIndex];

			if (tableIndex < 0) {
				this.state.channelCurrentNotes[channelIndex] = baseNote;
				continue;
			}

			const onOffHalted =
				this.state.channelOnOffCounter[channelIndex] > 0 &&
				!this.state.channelSoundEnabled[channelIndex];
			if (onOffHalted) continue;

			const table = this.state.getTable(tableIndex);
			if (!table || !table.rows || table.rows.length === 0) {
				this.state.channelCurrentNotes[channelIndex] = baseNote;
				continue;
			}

			if (tuningValueAt(this.state, channelIndex, baseNote) === null) {
				this.state.channelCurrentNotes[channelIndex] = baseNote;
				continue;
			}

			const tableOffset = this._getTableOffset(channelIndex, table);
			this.state.channelCurrentNotes[channelIndex] = offsetNoteIndex(
				this.state,
				baseNote,
				tableOffset
			);

			this.state.tableCounters[channelIndex]++;
			if (this.state.tableCounters[channelIndex] >= 1) {
				this.state.tableCounters[channelIndex] = 0;
				this.state.tablePositions[channelIndex]++;

				if (this.state.tablePositions[channelIndex] >= table.rows.length) {
					if (table.loop > 0 && table.loop < table.rows.length) {
						this.state.tablePositions[channelIndex] = table.loop;
					} else {
						this.state.tablePositions[channelIndex] = 0;
					}
				}
			}
		}
	}

	_effectDelayTicks(effect) {
		if (!effect || effect.effect !== EffectAlgorithms.NOTE_DELAY) return 0;
		const ticks = effect.parameter ?? 0;
		return ticks > 0 ? ticks & 0xff : 0;
	}

	_noteDelayParameter(row) {
		const effects = row?.effects;
		if (!Array.isArray(effects)) return 0;
		for (const effect of effects) {
			const ticks = this._effectDelayTicks(effect);
			if (ticks > 0) return ticks;
		}
		return 0;
	}

	_armPatternRowDelay(ticks, payload) {
		this._patternRowDelayArmed = true;
		this._patternRowDelayCounter = ticks;
		this._patternRowDelayPayload = payload;
	}

	_tickPatternRowDelay() {
		if (!this._patternRowDelayArmed) return;
		if (this._patternRowDelayCounter === 0) {
			this._flushPatternRowDelay();
			return;
		}
		this._patternRowDelayCounter--;
	}

	_flushPatternRowDelay() {
		if (!this._patternRowDelayArmed) return;
		const payload = this._patternRowDelayPayload;
		this._patternRowDelayArmed = false;
		this._patternRowDelayCounter = 0;
		this._patternRowDelayPayload = undefined;
		if (!this._registerState) return;
		this.chipAudioDriver.applyPatternRowDelay?.(this.state, this._registerState, payload);
	}

	_armNoteDelay(channelIndex, ticks, pattern, rowIndex, patternRow) {
		if (!this.state.channelNoteDelayArmed) return;
		this.state.channelNoteDelayArmed[channelIndex] = true;
		this.state.channelNoteDelayCounter[channelIndex] = ticks;
		this._noteDelayPending[channelIndex] = { pattern, rowIndex, patternRow };
		const row = pattern.channels[channelIndex]?.rows?.[rowIndex];
		if (!row) return;
		assignPatternRowInstrument(this.state, channelIndex, row, { restartPlayback: false });
		this._processVolume(channelIndex, row);
	}

	_applyChannelContent(channelIndex, row) {
		this._processNote(channelIndex, row);
		this._processTable(channelIndex, row);
		this._processVolume(channelIndex, row);
		this._processEffects(channelIndex, row, true);
	}

	_flushNoteDelay(channelIndex) {
		if (!this.state.channelNoteDelayArmed?.[channelIndex]) return;
		const pending = this._noteDelayPending[channelIndex];
		this.state.channelNoteDelayArmed[channelIndex] = false;
		this.state.channelNoteDelayCounter[channelIndex] = 0;
		this._noteDelayPending[channelIndex] = null;
		if (!pending) return;
		const row = pending.pattern.channels[channelIndex]?.rows?.[pending.rowIndex];
		if (!row) return;
		this._applyChannelContent(channelIndex, row);
		if (row.note?.name === NOTE_RELEASE) {
			releaseChannelInstrument(this.state, channelIndex);
		}
		if (!this.state.channelMuted?.[channelIndex]) {
			this.chipAudioDriver.applyChannelRow?.(
				this.state,
				channelIndex,
				row,
				this._registerState
			);
		}
		this._applyInstrumentPosition(channelIndex, row);
	}

	tickNoteDelays() {
		const armed = this.state.channelNoteDelayArmed;
		if (armed) {
			for (let channelIndex = 0; channelIndex < armed.length; channelIndex++) {
				if (!armed[channelIndex]) continue;
				if (this.state.channelNoteDelayCounter[channelIndex] === 0) {
					this._flushNoteDelay(channelIndex);
				} else {
					this.state.channelNoteDelayCounter[channelIndex]--;
				}
			}
		}
		this._tickPatternRowDelay();
	}

	_processNote(channelIndex, row) {
		const effects = row.effects || [];

		if (!this.state.channelSlideAlreadyApplied) {
			this.state.channelSlideAlreadyApplied = [];
		}

		if (row.note.name === NOTE_RELEASE) {
			return;
		}

		if (row.note.name === 1) {
			clearChannelInstrumentRelease(this.state, channelIndex);
			this._resetAllChannelEffects(channelIndex);
			this.state.channelSoundEnabled[channelIndex] = false;
			if (this.state.channelKeyOn) {
				this.state.channelKeyOn[channelIndex] = false;
			}
		} else if (row.note.name !== 0) {
			clearChannelInstrumentRelease(this.state, channelIndex);
			this.state.channelSoundEnabled[channelIndex] = true;
			if (this.state.instrumentPositions) {
				this.state.instrumentPositions[channelIndex] = 0;
			}
			if (this.state.channelKeyOn) {
				this.state.channelKeyOn[channelIndex] = true;
			}
			const noteValue = noteIndexOf(row.note, this.state.lowestOctave);

			this.state.channelPreviousNotes[channelIndex] = this.state.channelHasPlayedNote[
				channelIndex
			]
				? this.state.channelBaseNotes[channelIndex]
				: -1;
			this.state.channelHasPlayedNote[channelIndex] = true;

			this.state.channelBaseNotes[channelIndex] = noteValue;
			this.state.channelCurrentNotes[channelIndex] = noteValue;

			if (this.state.channelTables[channelIndex] >= 0) {
				this._resetTableChannelState(channelIndex);
			}

			const hasPortamentoCommand = effects.some(
				(e) => e && e.effect === EffectAlgorithms.PORTAMENTO
			);
			const hasSlideCommand = effects.some(
				(e) => e && EffectAlgorithms.isSlideGroupEffect(e.effect)
			);

			this._resetChannelEffectsOnNewNote(channelIndex, effects);

			if (!hasPortamentoCommand) {
				this.state.channelToneSliding[channelIndex] = 0;
			}
			if (!hasSlideCommand) {
				this.state.channelSlideStep[channelIndex] = 0;
				this.state.channelSlideAlreadyApplied[channelIndex] = false;
			}
		}
	}

	_resetAllChannelEffects(channelIndex) {
		this.state.channelToneSliding[channelIndex] = 0;
		this.state.channelSlideStep[channelIndex] = 0;
		this.state.channelSlideAlreadyApplied[channelIndex] = false;
		this.state.channelPortamentoActive[channelIndex] = false;
		this.state.channelOnOffCounter[channelIndex] = 0;
		this.state.channelArpeggioCounter[channelIndex] = 0;
		this.state.channelVibratoCounter[channelIndex] = 0;
		this._resetChannelVibratoOffset(channelIndex);
		clearAllEffectTableSlots(this.state.channelEffectTableSlots, channelIndex);
	}

	_resetChannelVibratoOffset(channelIndex) {
		if (this.state.channelVibratoSliding) {
			this.state.channelVibratoSliding[channelIndex] = 0;
		}
	}

	_resetChannelEffectsOnNewNote(channelIndex, effects) {
		const hasEffectOfType = (type) => effects.some((e) => e && e.effect === type);
		const rowHasExplicitEffect = effects.some(
			(e) =>
				e != null &&
				e.effect !== 0 &&
				e.effect !== EffectAlgorithms.NOTE_DELAY &&
				e.effect !== EffectAlgorithms.PATTERN_JUMP
		);

		if (!hasEffectOfType(EffectAlgorithms.ARPEGGIO)) {
			this.state.channelArpeggioCounter[channelIndex] = 0;
		}
		if (!effects.some((e) => e && EffectAlgorithms.isVibratoEffect(e.effect))) {
			this.state.channelVibratoCounter[channelIndex] = 0;
		}
		this.state.channelVibratoType[channelIndex] = 0;
		this._resetChannelVibratoOffset(channelIndex);
		if (!hasEffectOfType(EffectAlgorithms.ON_OFF)) {
			this.state.channelOnOffCounter[channelIndex] = 0;
		}

		if (!rowHasExplicitEffect) return;

		const keepTableTypes = new Set();
		for (const effect of effects) {
			if (effect && effect.tableIndex !== undefined && effect.tableIndex >= 0) {
				keepTableTypes.add(effect.effect);
			}
		}
		clearEffectTableSlotsExcept(
			this.state.channelEffectTableSlots,
			channelIndex,
			keepTableTypes
		);
	}

	_processTable(channelIndex, row) {
		const TABLE_OFF = -1;

		const table = this.chipAudioDriver.resolvePatternTable?.(this.state, row) ?? row.table;
		if (table === TABLE_OFF) {
			this._disableTable(channelIndex);
		} else if (table > 0) {
			this._enableTable(channelIndex, table - 1);
		}
	}

	_disableTable(channelIndex) {
		this.state.channelTables[channelIndex] = -1;
		this._resetTableChannelState(channelIndex);
	}

	_enableTable(channelIndex, tableIndex) {
		if (this.state.getTable(tableIndex)) {
			this.state.channelTables[channelIndex] = tableIndex;
			this._resetTableChannelState(channelIndex);
		}
	}

	_resetTableChannelState(channelIndex) {
		this.state.tablePositions[channelIndex] = 0;
		this.state.tableCounters[channelIndex] = 0;
		this.state.tableAccumulators[channelIndex] = 0;
	}

	_getTableOffset(channelIndex, table) {
		const position = this.state.tablePositions[channelIndex];
		const rowValue = table.rows[position] ?? 0;
		if (table.additive) {
			this.state.tableAccumulators[channelIndex] += rowValue;
			return this.state.tableAccumulators[channelIndex];
		}
		return rowValue;
	}

	_processVolume(channelIndex, row) {
		if (row.volume === -1) {
			this.state.channelPatternVolumes[channelIndex] = 0;
		} else if (row.volume > 0) {
			this.state.channelPatternVolumes[channelIndex] = row.volume;
		}
	}

	_processEffects(channelIndex, row, skipSpeed = false) {
		const effects = row.effects;
		if (!effects) return;
		for (let column = 0; column < effects.length; column++) {
			const effect = effects[column];
			if (!effect) continue;
			this._processOneEffect(channelIndex, row, effect, skipSpeed, column);
		}
	}

	_noteSongEnd(pattern, rowIndex) {
		let hasEnd = false;
		const channels = pattern.channels ?? [];
		for (let channelIndex = 0; channelIndex < channels.length && !hasEnd; channelIndex++) {
			const effects = channels[channelIndex]?.rows?.[rowIndex]?.effects;
			if (!effects) continue;
			for (const effect of effects) {
				if (effect && effect.effect === EffectAlgorithms.SONG_END) {
					hasEnd = true;
					break;
				}
			}
		}
		if (!hasEnd) {
			hasEnd =
				this.chipAudioDriver.patternRowMarksSongEnd?.(pattern.patternRows?.[rowIndex]) ===
				true;
		}
		this.state.timeline.noteSongEnd(rowIndex, hasEnd);
	}

	_notePatternJump(pattern, rowIndex) {
		const targetRow = findPatternJumpRow(pattern, rowIndex);
		if (targetRow !== null) this.state.timeline.notePatternJump(rowIndex, targetRow);
	}

	_processOneEffect(channelIndex, row, effect, skipSpeed = false, column = 0) {
		if (effect.effect === EffectAlgorithms.NOTE_DELAY) return;
		if (effect.effect === EffectAlgorithms.SONG_END) return;
		if (effect.effect === EffectAlgorithms.PATTERN_JUMP) return;
		const hasTableIndex = effect.tableIndex !== undefined && effect.tableIndex >= 0;
		const usesChannelEffectTable =
			effect.effect !== EffectAlgorithms.SPEED &&
			effect.effect !== EffectAlgorithms.SAMPLE_POSITION &&
			effect.effect !== EffectAlgorithms.ORNAMENT_POSITION &&
			effect.effect !== EffectAlgorithms.AUTO_ENVELOPE;

		if (usesChannelEffectTable) {
			if (hasTableIndex) {
				this._initEffectTable(channelIndex, effect);
			} else {
				clearEffectTableSlot(
					this.state.channelEffectTableSlots,
					channelIndex,
					effect.effect
				);
			}
		}
		if (EffectAlgorithms.isSlideGroupEffect(effect.effect)) {
			clearOtherSlideGroupTables(
				this.state.channelEffectTableSlots,
				channelIndex,
				effect.effect
			);
		}

		if (EffectAlgorithms.isVibratoEffect(effect.effect)) {
			clearOtherVibratoTables(
				this.state.channelEffectTableSlots,
				channelIndex,
				effect.effect
			);
		}

		this._replaceColumnEffect(channelIndex, row, effect, column);

		const resets = EffectAlgorithms.getEffectActivationResets(effect.effect);
		if (resets.portamento) {
			this.state.channelPortamentoActive[channelIndex] = false;
		}
		if (resets.slide) {
			this.state.channelSlideStep[channelIndex] = 0;
			this.state.channelSlideCount[channelIndex] = 0;
		}

		switch (effect.effect) {
			case EffectAlgorithms.ARPEGGIO:
				this._initChannelArpeggio(channelIndex, effect, hasTableIndex);
				break;
			case EffectAlgorithms.VIBRATO:
			case EffectAlgorithms.SINE_VIBRATO:
				this._initChannelVibrato(channelIndex, effect, hasTableIndex);
				break;
			case EffectAlgorithms.SPEED:
				if (!skipSpeed) this._initSpeed(effect, hasTableIndex);
				break;
			case EffectAlgorithms.SLIDE_UP:
				this._initChannelSlide(channelIndex, effect, hasTableIndex, 1);
				break;
			case EffectAlgorithms.SLIDE_DOWN:
				this._initChannelSlide(channelIndex, effect, hasTableIndex, -1);
				break;
			case EffectAlgorithms.PORTAMENTO:
				this._initChannelPortamento(channelIndex, row, effect, hasTableIndex);
				break;
			case EffectAlgorithms.ON_OFF:
				this._initChannelOnOff(channelIndex, effect, hasTableIndex);
				break;
			case EffectAlgorithms.DETUNE:
				this._initChannelDetune(channelIndex, effect, hasTableIndex);
				break;
			case EffectAlgorithms.VOLUME_SLIDE:
				this._initChannelVolumeSlide(channelIndex, effect, hasTableIndex);
				break;
			case EffectAlgorithms.ORNAMENT_POSITION:
				this._initChannelOrnamentPosition(channelIndex, effect);
				break;
		}
	}

	_processSpeedOnly(channelIndex, row) {
		if (!row.effects) return;
		for (const effect of row.effects) {
			if (!effect || effect.effect !== EffectAlgorithms.SPEED) continue;
			const hasTableIndex = effect.tableIndex !== undefined && effect.tableIndex >= 0;
			this._initSpeed(effect, hasTableIndex);
		}
	}

	_initChannelArpeggio(channelIndex, effect, hasTableIndex) {
		if (!hasTableIndex && (effect.parameter ?? 0) === 0) {
			this.state.channelArpeggioCounter[channelIndex] = 0;
			this.state.channelArpeggioSemitone1[channelIndex] = 0;
			this.state.channelArpeggioSemitone2[channelIndex] = 0;
			this.state.channelArpeggioPosition[channelIndex] = 0;
			this.state.channelCurrentNotes[channelIndex] =
				this.state.channelBaseNotes[channelIndex];
			return;
		}

		if (hasTableIndex) {
			const arpeggioState = EffectAlgorithms.initArpeggio(0, effect.delay);
			this.state.channelArpeggioSemitone1[channelIndex] = 0;
			this.state.channelArpeggioSemitone2[channelIndex] = 0;
			this.state.channelArpeggioDelay[channelIndex] = arpeggioState.delay;
			this.state.channelArpeggioCounter[channelIndex] = arpeggioState.counter;
			this.state.channelArpeggioPosition[channelIndex] = arpeggioState.position;
		} else {
			const arpeggioState = EffectAlgorithms.initArpeggio(effect.parameter, effect.delay);
			this.state.channelArpeggioSemitone1[channelIndex] = arpeggioState.semitone1;
			this.state.channelArpeggioSemitone2[channelIndex] = arpeggioState.semitone2;
			this.state.channelArpeggioDelay[channelIndex] = arpeggioState.delay;
			this.state.channelArpeggioCounter[channelIndex] = arpeggioState.counter;
			this.state.channelArpeggioPosition[channelIndex] = arpeggioState.position;
		}
	}

	_initChannelVibrato(channelIndex, effect, hasTableIndex) {
		const param = hasTableIndex
			? this._getEffectTableValue(channelIndex, effect.effect)
			: effect.parameter;
		const vibratoState = EffectAlgorithms.startVibrato(
			{
				effectType: this.state.channelVibratoType[channelIndex],
				speed: this.state.channelVibratoSpeed[channelIndex],
				depth: this.state.channelVibratoDepth[channelIndex],
				counter: this.state.channelVibratoCounter[channelIndex],
				position: this.state.channelVibratoPosition[channelIndex]
			},
			param,
			effect.delay,
			effect.effect
		);
		this.state.channelVibratoType[channelIndex] = vibratoState.effectType;
		this.state.channelVibratoSpeed[channelIndex] = vibratoState.speed;
		this.state.channelVibratoDepth[channelIndex] = vibratoState.depth;
		this.state.channelVibratoDelay[channelIndex] = vibratoState.delay;
		this.state.channelVibratoCounter[channelIndex] = vibratoState.counter;
		this.state.channelVibratoPosition[channelIndex] = vibratoState.position;
		if (EffectAlgorithms.stopsSineVibrato(effect.effect, vibratoState.depth)) {
			this._resetChannelVibratoOffset(channelIndex);
		}
	}

	_initSpeed(effect, hasTableIndex) {
		if (hasTableIndex) {
			this.state.speedTable = effect.tableIndex;
			this.state.speedTablePosition = 0;
			const firstSpeed = this._getFirstNonZeroSpeedTableValue();
			this._applyPlaybackSpeed(firstSpeed);
		} else {
			this.state.speedTable = -1;
			if (effect.parameter > 0) {
				this._applyPlaybackSpeed(effect.parameter);
			}
		}
	}

	_initChannelSlide(channelIndex, effect, hasTableIndex, direction) {
		const param = hasTableIndex
			? this._getEffectTableValue(channelIndex, effect.effect)
			: effect.parameter;
		const slideState = EffectAlgorithms.initSlide(
			direction * param,
			this.state.resolveSlideDelay(effect.delay)
		);
		this.state.channelSlideStep[channelIndex] = slideState.step;
		this.state.channelSlideDelay[channelIndex] = slideState.delay;
		this.state.channelSlideCount[channelIndex] = slideState.counter;
	}

	_initChannelPortamento(channelIndex, row, effect, hasTableIndex) {
		if (!isPitchedNote(row.note)) return;

		const currentNote = this.state.channelBaseNotes[channelIndex];
		const previousNote = this.state.channelPreviousNotes[channelIndex];

		const previousTone = tuningValueAt(this.state, channelIndex, previousNote);
		const currentTone = tuningValueAt(this.state, channelIndex, currentNote);

		if (previousTone === null || currentTone === null) return;

		const delta = currentTone - previousTone;

		const currentSliding = this.state.channelToneSliding
			? this.state.channelToneSliding[channelIndex]
			: 0;

		this.state.channelPortamentoTarget[channelIndex] = currentNote;
		this.state.channelPortamentoDelta[channelIndex] = delta;
		this.state.channelPortamentoActive[channelIndex] = true;

		this.state.channelBaseNotes[channelIndex] = previousNote;
		this.state.channelCurrentNotes[channelIndex] = previousNote;

		const param = hasTableIndex
			? this._getEffectTableValue(channelIndex, effect.effect)
			: effect.parameter;
		this.state.channelSlideStep[channelIndex] = param;
		if (delta - currentSliding < 0) {
			this.state.channelSlideStep[channelIndex] = -param;
		}

		if (this.state.channelToneSliding) {
			this.state.channelToneSliding[channelIndex] = currentSliding;
		}

		let delay = effect.delay || 1;
		if (delay === 0) delay = 1;
		this.state.channelPortamentoDelay[channelIndex] = delay;
		this.state.channelPortamentoCount[channelIndex] = delay;
	}

	_replaceColumnEffect(channelIndex, row, effect, column) {
		if (effect.effect === EffectAlgorithms.ON_OFF) {
			this.state.channelOnOffColumn[channelIndex] = column;
			if (this.state.channelSlideColumn[channelIndex] === column) {
				this._stopChannelSlide(channelIndex);
			}
			return;
		}
		if (!EffectAlgorithms.isSlideGroupEffect(effect.effect)) return;
		if (effect.effect === EffectAlgorithms.PORTAMENTO && !isPitchedNote(row.note)) return;
		this.state.channelSlideColumn[channelIndex] = column;
		if (this.state.channelOnOffColumn[channelIndex] === column) {
			this._stopChannelOnOff(channelIndex);
		}
	}

	_stopChannelSlide(channelIndex) {
		this.state.channelSlideColumn[channelIndex] = -1;
		this.state.channelSlideStep[channelIndex] = 0;
		this.state.channelSlideCount[channelIndex] = 0;
		this.state.channelPortamentoActive[channelIndex] = false;
		this.state.channelToneSliding[channelIndex] = 0;
		clearOtherSlideGroupTables(
			this.state.channelEffectTableSlots,
			channelIndex,
			EffectAlgorithms.ON_OFF
		);
	}

	_stopChannelOnOff(channelIndex) {
		this.state.channelOnOffColumn[channelIndex] = -1;
		this.state.channelOnOffCounter[channelIndex] = 0;
		clearEffectTableSlot(
			this.state.channelEffectTableSlots,
			channelIndex,
			EffectAlgorithms.ON_OFF
		);
	}

	_initChannelOnOff(channelIndex, effect, hasTableIndex) {
		const param = hasTableIndex
			? this._getEffectTableValue(channelIndex, effect.effect)
			: effect.parameter;
		const { onDuration, offDuration } = EffectAlgorithms.parseOnOffParameter(param);
		this.state.channelOffDuration[channelIndex] = offDuration;
		this.state.channelOnDuration[channelIndex] = onDuration;
		this.state.channelOnOffCounter[channelIndex] = onDuration;
	}

	_initChannelDetune(channelIndex, effect, hasTableIndex) {
		const param = hasTableIndex
			? this._getEffectTableValue(channelIndex, effect.effect)
			: effect.parameter;
		this.state.channelDetune[channelIndex] = (param & 0xff) - 0x80;
	}

	_initChannelVolumeSlide(channelIndex, effect, hasTableIndex) {
		const param =
			(hasTableIndex
				? this._getEffectTableValue(channelIndex, effect.effect)
				: effect.parameter) & 0xff;
		const delay = effect.delay || 0;
		if (this.state.channelVolumeSlide) {
			this.state.channelVolumeSlide[channelIndex] = param;
		}
		if (this.state.channelVolumeSlideDelay) {
			this.state.channelVolumeSlideDelay[channelIndex] = delay;
		}
		if (this.state.channelVolumeSlideCounter) {
			this.state.channelVolumeSlideCounter[channelIndex] =
				param === 0 ? 0 : delay === 0 ? 1 : delay;
		}
	}

	processVolumeSlides() {
		const slides = this.state.channelVolumeSlide;
		const volumes = this.state.channelPatternVolumes;
		const counters = this.state.channelVolumeSlideCounter;
		const delays = this.state.channelVolumeSlideDelay;
		if (!slides || !volumes || !counters) return;
		const count = Math.min(slides.length, volumes.length, counters.length);
		for (let channelIndex = 0; channelIndex < count; channelIndex++) {
			const counter = counters[channelIndex] | 0;
			if (counter <= 0) continue;
			const newCounter = counter - 1;
			if (newCounter > 0) {
				counters[channelIndex] = newCounter;
				continue;
			}
			const delay = delays?.[channelIndex] | 0;
			counters[channelIndex] = delay === 0 ? 1 : delay;
			const param = slides[channelIndex] | 0;
			if (!param) continue;
			volumes[channelIndex] = EffectAlgorithms.slideVolume(
				volumes[channelIndex],
				param,
				this.state.volumeMax
			);
			this.chipAudioDriver.applyVolumeSlide?.(this.state, channelIndex, param);
		}
	}

	_applyInstrumentPosition(channelIndex, row) {
		if (!this.state.instrumentPositions) return;
		for (const effect of row?.effects ?? []) {
			if (effect?.effect !== EffectAlgorithms.SAMPLE_POSITION) continue;
			const position = effect.parameter & 0xff;
			this.state.instrumentPositions[channelIndex] =
				this.chipAudioDriver.resolveInstrumentPosition?.(
					this.state,
					channelIndex,
					position
				) ?? position;
		}
	}

	_initChannelOrnamentPosition(channelIndex, effect) {
		this.state.tablePositions[channelIndex] = effect.parameter & 0xff;
		this.state.tableAccumulators[channelIndex] = 0;
	}

	_initEffectTable(channelIndex, effect) {
		initEffectTableSlot(this.state.channelEffectTableSlots, channelIndex, effect);
	}

	_getEffectTableValue(channelIndex, effectType) {
		const slot = getEffectTableSlot(
			this.state.channelEffectTableSlots,
			channelIndex,
			effectType
		);
		if (!slot || slot.tableIndex < 0) return 0;

		const table = this.state.getTable(slot.tableIndex);
		if (!table || !table.rows || table.rows.length === 0) return 0;

		return table.rows[slot.position] || 0;
	}

	_getSpeedTableValue() {
		const tableIndex = this.state.speedTable;
		if (tableIndex < 0) return 0;

		const table = this.state.getTable(tableIndex);
		if (!table || !table.rows || table.rows.length === 0) return 0;

		const position = this.state.speedTablePosition;
		return table.rows[position] || 0;
	}

	_getFirstNonZeroSpeedTableValue() {
		const tableIndex = this.state.speedTable;
		if (tableIndex < 0) return 0;

		const table = this.state.getTable(tableIndex);
		if (!table || !table.rows || table.rows.length === 0) return 0;

		let position = 0;
		const rows = table.rows;
		while (position < rows.length && (rows[position] || 0) <= 0) {
			position++;
		}
		if (position >= rows.length) return 0;

		this.state.speedTablePosition = position;
		return rows[position] || 0;
	}

	_advanceSpeedTable() {
		const tableIndex = this.state.speedTable;
		if (tableIndex < 0) return;

		const table = this.state.getTable(tableIndex);
		if (!table || !table.rows || table.rows.length === 0) return;

		this.state.speedTablePosition++;
		if (this.state.speedTablePosition >= table.rows.length) {
			if (table.loop >= 0 && table.loop < table.rows.length) {
				this.state.speedTablePosition = table.loop;
			} else {
				this.state.speedTablePosition = 0;
			}
		}
	}

	processSpeedTable() {
		if (this.state.speedTable < 0) return;

		const newSpeed = this._getSpeedTableValue();
		this._applyPlaybackSpeed(newSpeed);
		this._advanceSpeedTable();
	}

	processEffectTables() {
		const slotsByChannel = this.state.channelEffectTableSlots;
		if (!slotsByChannel) return;

		for (let channelIndex = 0; channelIndex < slotsByChannel.length; channelIndex++) {
			const channelSlots = slotsByChannel[channelIndex];
			if (!channelSlots) continue;

			for (const key of Object.keys(channelSlots)) {
				const effectType = Number(key);
				if (effectType === EffectAlgorithms.ARPEGGIO) continue;

				const slot = channelSlots[key];
				const table = this.state.getTable(slot.tableIndex);
				if (!table || !table.rows || table.rows.length === 0) continue;

				slot.counter--;
				if (slot.counter <= 0) {
					slot.counter = slot.delay;
					slot.position++;

					if (slot.position >= table.rows.length) {
						if (table.loop >= 0 && table.loop < table.rows.length) {
							slot.position = table.loop;
						} else {
							slot.position = 0;
						}
					}

					this._applyEffectTableParameter(channelIndex, effectType);
				}
			}
		}
	}

	_applyEffectTableParameter(channelIndex, effectType) {
		const param = this._getEffectTableValue(channelIndex, effectType);

		switch (effectType) {
			case EffectAlgorithms.VIBRATO:
			case EffectAlgorithms.SINE_VIBRATO: {
				const { speed, depth } = EffectAlgorithms.parseVibratoParameter(param, effectType);
				this.state.channelVibratoSpeed[channelIndex] = speed;
				this.state.channelVibratoDepth[channelIndex] = depth;
				break;
			}
			case EffectAlgorithms.SLIDE_UP:
				this.state.channelSlideStep[channelIndex] = param;
				break;
			case EffectAlgorithms.SLIDE_DOWN:
				this.state.channelSlideStep[channelIndex] = -param;
				break;
			case EffectAlgorithms.PORTAMENTO: {
				const delta = this.state.channelPortamentoDelta[channelIndex];
				const currentSliding = this.state.channelToneSliding[channelIndex];
				this.state.channelSlideStep[channelIndex] =
					param * EffectAlgorithms.getPortamentoStepSign(delta, currentSliding);
				break;
			}
			case EffectAlgorithms.ON_OFF: {
				const { offDuration, onDuration } = EffectAlgorithms.parseOnOffParameter(param);
				this.state.channelOffDuration[channelIndex] = offDuration;
				this.state.channelOnDuration[channelIndex] = onDuration;
				break;
			}
			case EffectAlgorithms.SPEED:
				this._applyPlaybackSpeed(param);
				break;
			case EffectAlgorithms.DETUNE:
				this.state.channelDetune[channelIndex] = (param & 0xff) - 0x80;
				break;
			case EffectAlgorithms.VOLUME_SLIDE:
				if (this.state.channelVolumeSlide) {
					this.state.channelVolumeSlide[channelIndex] = param & 0xff;
				}
				break;
		}
	}

	processTrackerTick(registerState) {
		this.processTables();
		this.processArpeggio();
		this.processVolumeSlides();
		this.chipAudioDriver.processInstruments(this.state, registerState);
		this.processVibrato();
		this.processSlides();
		this.processEffectTables();
	}

	processSlides() {
		for (
			let channelIndex = 0;
			channelIndex < this.state.channelSlideStep.length;
			channelIndex++
		) {
			const slideStep = this.state.channelSlideStep[channelIndex];
			if (slideStep !== 0) {
				if (this.state.channelPortamentoActive[channelIndex]) {
					if (this.state.channelPortamentoCount[channelIndex] > 0) {
						this.state.channelPortamentoCount[channelIndex]--;
						if (this.state.channelPortamentoCount[channelIndex] === 0) {
							this.state.channelPortamentoCount[channelIndex] =
								this.state.channelPortamentoDelay[channelIndex];
							this.state.channelToneSliding[channelIndex] += slideStep;

							const delta = this.state.channelPortamentoDelta[channelIndex];
							const currentSliding = this.state.channelToneSliding[channelIndex];

							if (
								(slideStep < 0 && currentSliding <= delta) ||
								(slideStep >= 0 && currentSliding >= delta)
							) {
								const targetNote = this.state.channelPortamentoTarget[channelIndex];
								this.state.channelBaseNotes[channelIndex] = targetNote;
								this.state.channelCurrentNotes[channelIndex] = targetNote;
								this.state.channelToneSliding[channelIndex] = 0;
								this.state.channelSlideStep[channelIndex] = 0;
								this.state.channelPortamentoActive[channelIndex] = false;
							}
						}
					}
				} else {
					if (this.state.channelSlideCount[channelIndex] > 0) {
						const result = EffectAlgorithms.processSlideCounter(
							this.state.channelSlideCount[channelIndex],
							this.state.channelSlideDelay[channelIndex],
							slideStep,
							this.state.channelToneSliding[channelIndex]
						);
						this.state.channelSlideCount[channelIndex] = result.counter;
						this.state.channelToneSliding[channelIndex] = result.current;
					}
				}
			}
		}
	}

	processArpeggio() {
		for (
			let channelIndex = 0;
			channelIndex < this.state.channelArpeggioCounter.length;
			channelIndex++
		) {
			if (this.state.channelArpeggioCounter[channelIndex] > 0) {
				const arpeggioSlot = getEffectTableSlot(
					this.state.channelEffectTableSlots,
					channelIndex,
					EffectAlgorithms.ARPEGGIO
				);
				const tableIndex = arpeggioSlot?.tableIndex ?? -1;
				const isArpeggioTable = tableIndex >= 0;

				let result;
				let semitoneOffset;

				if (isArpeggioTable) {
					const table = this.state.getTable(tableIndex);
					const rows = table?.rows ?? [];
					const tableLength = rows.length;
					const tableLoop =
						table?.loop != null && table.loop >= 0 && table.loop < tableLength
							? table.loop
							: -1;
					const pos = this.state.channelArpeggioPosition[channelIndex];

					result = EffectAlgorithms.processArpeggioCounterTable(
						this.state.channelArpeggioCounter[channelIndex],
						this.state.channelArpeggioDelay[channelIndex],
						pos,
						tableLength,
						tableLoop
					);
					semitoneOffset = tableLength > 0 ? (rows[pos] ?? 0) : 0;
				} else {
					const currentPosition = this.state.channelArpeggioPosition[channelIndex];
					result = EffectAlgorithms.processArpeggioCounter(
						this.state.channelArpeggioCounter[channelIndex],
						this.state.channelArpeggioDelay[channelIndex],
						currentPosition
					);
					semitoneOffset = EffectAlgorithms.getArpeggioOffset(
						currentPosition,
						this.state.channelArpeggioSemitone1[channelIndex],
						this.state.channelArpeggioSemitone2[channelIndex]
					);
				}

				this.state.channelArpeggioCounter[channelIndex] = result.counter;
				this.state.channelArpeggioPosition[channelIndex] = result.position;

				this.state.channelCurrentNotes[channelIndex] = offsetNoteIndex(
					this.state,
					this.state.channelBaseNotes[channelIndex],
					semitoneOffset
				);
			}
		}
	}

	processVibrato() {
		for (
			let channelIndex = 0;
			channelIndex < this.state.channelVibratoCounter.length;
			channelIndex++
		) {
			if (this.state.channelVibratoCounter[channelIndex] > 0) {
				const result = EffectAlgorithms.processVibratoCounter(
					this.state.channelVibratoCounter[channelIndex],
					this.state.channelVibratoDelay[channelIndex],
					this.state.channelVibratoSpeed[channelIndex],
					this.state.channelVibratoPosition[channelIndex],
					this.state.channelVibratoType[channelIndex]
				);
				this.state.channelVibratoCounter[channelIndex] = result.counter;
				this.state.channelVibratoPosition[channelIndex] = result.position;

				const offset = EffectAlgorithms.getVibratoOffset(
					result.position,
					this.state.channelVibratoSpeed[channelIndex],
					this.state.channelVibratoDepth[channelIndex],
					this.state.channelVibratoType[channelIndex]
				);

				if (!this.state.channelVibratoSliding) {
					this.state.channelVibratoSliding = Array(
						this.state.channelVibratoCounter.length
					).fill(0);
				}
				this.state.channelVibratoSliding[channelIndex] = offset;
			}
		}
	}
}

export default TrackerPatternProcessor;
