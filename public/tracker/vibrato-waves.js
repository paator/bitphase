const TRIANGLE_QUARTERS = 4;
const SINE_CYCLE = 64;
const SINE_TOP_SPEED = 16;

/**
 * @typedef {{
 *   speedOf: (digit: number) => number,
 *   advance: (position: number, speed: number) => number,
 *   offset: (position: number, speed: number, depth: number) => number,
 *   carryPosition: (position: number, speed: number, nextSpeed: number) => number
 * }} VibratoWave
 */

/** @type {VibratoWave} */
export const TRIANGLE_WAVE = {
	speedOf: (digit) => digit || 1,
	advance: (position, speed) => (position + 1) % (speed * TRIANGLE_QUARTERS),
	offset(position, speed, depth) {
		if (depth === 0) return 0;
		const phase = position % (speed * TRIANGLE_QUARTERS);
		const quarter = Math.floor(phase / speed);
		const travelled = Math.floor(((phase - quarter * speed) / speed) * depth);
		return [travelled, depth - travelled, -travelled, travelled - depth][quarter];
	},
	carryPosition: (position, speed, nextSpeed) =>
		Math.round((position * nextSpeed) / speed) % (nextSpeed * TRIANGLE_QUARTERS)
};

/** @type {VibratoWave} */
export const SINE_WAVE = {
	speedOf: (digit) => SINE_TOP_SPEED - digit,
	advance: (position, speed) => (position + speed) % SINE_CYCLE,
	offset: (position, _speed, depth) =>
		0 - Math.round(depth * Math.sin((2 * Math.PI * position) / SINE_CYCLE)),
	carryPosition: (position) => position
};
