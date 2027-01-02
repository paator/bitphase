import { SINE_WAVE, TRIANGLE_WAVE } from './vibrato-waves.js';

class EffectAlgorithms {
	static ARPEGGIO = 'A'.charCodeAt(0);
	static SLIDE_UP = 1;
	static SLIDE_DOWN = 2;
	static PORTAMENTO = 'P'.charCodeAt(0);
	static SAMPLE_POSITION = 4;
	static ORNAMENT_POSITION = 5;
	static VIBRATO = 'V'.charCodeAt(0);
	static SINE_VIBRATO = 'W'.charCodeAt(0);
	static ON_OFF = 6;
	static NOTE_DELAY = 7;
	static VOLUME_SLIDE = 8;
	static ENVELOPE_SLIDE_UP = 9;
	static ENVELOPE_SLIDE_DOWN = 10;
	static SPEED = 'S'.charCodeAt(0);
	static SONG_END = 'Q'.charCodeAt(0);
	static PATTERN_JUMP = 'J'.charCodeAt(0);
	static AUTO_ENVELOPE = 'E'.charCodeAt(0);
	static DETUNE = 'D'.charCodeAt(0);

	static isSlideGroupEffect(effectType) {
		return (
			effectType === EffectAlgorithms.SLIDE_UP ||
			effectType === EffectAlgorithms.SLIDE_DOWN ||
			effectType === EffectAlgorithms.PORTAMENTO
		);
	}

	static isVibratoEffect(effectType) {
		return (
			effectType === EffectAlgorithms.VIBRATO || effectType === EffectAlgorithms.SINE_VIBRATO
		);
	}

	static stopsSineVibrato(effectType, depth) {
		return effectType === EffectAlgorithms.SINE_VIBRATO && depth === 0;
	}

	static vibratoWave(effectType) {
		return effectType === EffectAlgorithms.SINE_VIBRATO ? SINE_WAVE : TRIANGLE_WAVE;
	}

	static getEffectActivationResets(newEffectType) {
		if (
			newEffectType === EffectAlgorithms.SLIDE_UP ||
			newEffectType === EffectAlgorithms.SLIDE_DOWN
		) {
			return { portamento: true };
		}
		if (newEffectType === EffectAlgorithms.PORTAMENTO) {
			return { slide: true };
		}
		return {};
	}

	static initSlide(parameter, delay) {
		// VT2: if delay is 0 initial counter is 1, but delay stays 0 (effect applied only for first tick)
		const storedDelay = delay || 0;
		const initialCounter = storedDelay === 0 ? 1 : storedDelay;
		return {
			step: parameter,
			delay: storedDelay,
			counter: initialCounter,
			current: parameter
		};
	}

	static processSlideCounter(counter, delay, step, current) {
		if (counter > 0) {
			const newCounter = counter - 1;
			if (newCounter === 0) {
				return {
					counter: delay,
					current: current + step
				};
			}
			return {
				counter: newCounter,
				current
			};
		}
		return { counter, current };
	}

	static initPortamento(currentValue, targetValue, parameter, delay) {
		const delta = targetValue - currentValue;
		let step = parameter;
		if (delta < 0) {
			step = -parameter;
		}

		const normalizedDelay = delay || 1;
		const effectiveDelay = normalizedDelay === 0 ? 1 : normalizedDelay;

		return {
			target: targetValue,
			delta,
			step,
			delay: effectiveDelay,
			counter: effectiveDelay,
			active: true,
			currentSliding: 0
		};
	}

	static processPortamentoCounter(
		counter,
		delay,
		step,
		currentSliding,
		delta,
		target,
		baseValue
	) {
		if (counter > 0) {
			const newCounter = counter - 1;
			if (newCounter === 0) {
				if (
					(step >= 0 && currentSliding >= delta) ||
					(step < 0 && currentSliding <= delta)
				) {
					return {
						counter: 0,
						currentSliding: 0,
						baseValue: target,
						active: false
					};
				}
				return {
					counter: delay,
					currentSliding: currentSliding + step,
					baseValue,
					active: true
				};
			}
			return {
				counter: newCounter,
				currentSliding,
				baseValue,
				active: true
			};
		}
		return {
			counter,
			currentSliding,
			baseValue,
			active: true
		};
	}

	static parseOnOffParameter(parameter) {
		return {
			offDuration: parameter & 15,
			onDuration: parameter >> 4
		};
	}

	static initOnOff(parameter) {
		const { offDuration, onDuration } = EffectAlgorithms.parseOnOffParameter(parameter);
		const startsOff = onDuration === 0 && offDuration > 0;
		return {
			onDuration,
			offDuration,
			counter: startsOff ? offDuration : onDuration,
			enabled: !startsOff
		};
	}

	static slideVolume(level, parameter, max = 15) {
		let volume = level | 0;
		if (volume < 0) volume = 0;
		volume -= parameter & 0x0f;
		if (volume < 0) volume = 0;
		volume += (parameter >> 4) & 0x0f;
		if (volume > max) volume = max;
		return volume;
	}

	static processOnOffCounter(counter, onDuration, offDuration, enabled) {
		if (counter > 0) {
			const newCounter = counter - 1;
			if (newCounter === 0) {
				const newEnabled = !enabled;
				return {
					counter: newEnabled ? onDuration : offDuration,
					enabled: newEnabled
				};
			}
			return {
				counter: newCounter,
				enabled
			};
		}
		return { counter, enabled };
	}

	static initArpeggio(parameter, delay) {
		const semitone1 = (parameter >> 4) & 15;
		const semitone2 = parameter & 15;
		const normalizedDelay = delay || 1;
		const effectiveDelay = normalizedDelay === 0 ? 1 : normalizedDelay;
		return {
			semitone1,
			semitone2,
			delay: effectiveDelay,
			counter: effectiveDelay,
			position: 0
		};
	}

	static processArpeggioCounter(counter, delay, position) {
		if (counter > 0) {
			const newCounter = counter - 1;
			if (newCounter === 0) {
				const newPosition = (position + 1) % 3;
				return {
					counter: delay,
					position: newPosition
				};
			}
			return {
				counter: newCounter,
				position
			};
		}
		return { counter, position };
	}

	static processArpeggioCounterTable(counter, delay, position, tableLength, tableLoop) {
		if (counter > 0) {
			const newCounter = counter - 1;
			if (newCounter === 0) {
				let newPosition = 0;
				if (tableLength > 0) {
					newPosition = position + 1;
					if (newPosition >= tableLength) {
						newPosition = tableLoop >= 0 && tableLoop < tableLength ? tableLoop : 0;
					}
				}
				const nextCounter = delay > 0 ? delay : 1;
				return {
					counter: nextCounter,
					position: newPosition
				};
			}
			return { counter: newCounter, position };
		}
		return { counter, position };
	}

	static getArpeggioOffset(position, semitone1, semitone2) {
		if (position === 1) return semitone1;
		if (position === 2) return semitone2;
		return 0;
	}

	static parseVibratoParameter(parameter, effectType = EffectAlgorithms.VIBRATO) {
		return {
			speed: EffectAlgorithms.vibratoWave(effectType).speedOf((parameter >> 4) & 15),
			depth: parameter & 15
		};
	}

	static initVibrato(parameter, delay, effectType = EffectAlgorithms.VIBRATO) {
		const { speed, depth } = EffectAlgorithms.parseVibratoParameter(parameter, effectType);
		const normalizedDelay = delay || 0;
		const initialCounter = normalizedDelay === 0 ? 1 : normalizedDelay;
		return {
			effectType,
			speed,
			depth,
			delay: normalizedDelay,
			counter: initialCounter,
			position: 0
		};
	}

	static startVibrato(running, parameter, delay, effectType) {
		const started = EffectAlgorithms.initVibrato(parameter, delay, effectType);
		const carriesOn =
			running.effectType === effectType && running.counter > 0 && running.depth > 0;
		if (!carriesOn) return started;
		return {
			...started,
			counter: Math.min(running.counter, started.counter),
			position: EffectAlgorithms.vibratoWave(effectType).carryPosition(
				running.position,
				running.speed,
				started.speed
			)
		};
	}

	static getPortamentoStepSign(delta, currentSliding) {
		return delta - currentSliding < 0 ? -1 : 1;
	}

	static processVibratoCounter(
		counter,
		delay,
		speed,
		position,
		effectType = EffectAlgorithms.VIBRATO
	) {
		if (counter > 0) {
			const newCounter = counter - 1;
			if (newCounter === 0) {
				return {
					counter: delay === 0 ? 1 : delay,
					position: EffectAlgorithms.vibratoWave(effectType).advance(position, speed)
				};
			}
			return {
				counter: newCounter,
				position
			};
		}
		return { counter, position };
	}

	static getVibratoOffset(position, speed, depth, effectType = EffectAlgorithms.VIBRATO) {
		return EffectAlgorithms.vibratoWave(effectType).offset(position, speed, depth);
	}
}

export default EffectAlgorithms;
