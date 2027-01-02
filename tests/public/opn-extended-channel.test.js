import { beforeEach, describe, expect, it } from 'vitest';
import {
	OPN_ALGORITHM_BYTE,
	OPN_CSM_ROLE,
	OPN_LEVEL_BYTE,
	OPN_OPERATOR_BYTES,
	OPN_OPERATOR_ROLES
} from '../../public/opn/opn-constants.js';
import OpnRegisterState from '../../public/opn/opn-register-state.js';
import { OpnRegisterWriter } from '../../public/opn/opn-register-writer.js';
import OpnVirtualChannelMixer from '../../public/opn/opn-virtual-channel-mixer.js';

const FM3 = 2;
const KEY = 0x28;
const LEVELS = [0x42, 0x4a, 0x46, 0x4e];
const PITCHES = [0xa9, 0xaa, 0xa8, 0xa2];

let mixer;
let state;
let writer;
let writes;
let lastKeyId;

function configure(roles) {
	mixer = new OpnVirtualChannelMixer();
	mixer.configure({ [FM3]: roles.length + 1 }, 3, {
		[FM3]: Object.fromEntries(roles.map((role, index) => [index + 1, role]))
	});
	state = new OpnRegisterState(3 + roles.length);
}

function play(column, fnum, { level = 0, algorithm = 7, attenuation = 0 } = {}) {
	const channel = state.channels[FM3 + column];
	const pitch = { fnum, block: 0 };
	Object.assign(channel, {
		...pitch,
		timerPitch: pitch,
		key: true,
		keyId: ++lastKeyId,
		attenuation
	});
	for (let operator = 0; operator < 4; operator++) {
		channel.voice[operator * OPN_OPERATOR_BYTES + OPN_LEVEL_BYTE] = level + operator;
	}
	channel.voice[OPN_ALGORITHM_BYTE] = algorithm;
}

const release = (column) => (state.channels[FM3 + column].key = false);

function tick() {
	writes = [];
	writer.clocked();
	if (writer.apply(mixer.resolve(state, null))) {
		writer.clocked();
		writer.apply(mixer.resolve(state, null));
	}
	return writes;
}

const keys = () => writes.filter(([register]) => register === KEY).map(([, value]) => value >> 4);
const read = (registers) => registers.map((register) => writer.getRegisters()[register]);

beforeEach(() => {
	lastKeyId = 0;
	writer = new OpnRegisterWriter((register, value) => writes.push([register, value]));
});

describe('OPN extended channel 3', () => {
	it('stays out of extended mode while no operator column plays', () => {
		configure(['operator2']);
		play(0, 100);
		tick();
		expect(read([0x27, ...PITCHES])).toEqual([0, 0, 0, 0, 100]);
		expect(keys()).toEqual([0b1111]);
	});

	it('gives one operator its own pitch, level and key', () => {
		configure(['operator2']);
		play(0, 100, { level: 10 });
		play(1, 200, { level: 50, attenuation: 5 });
		tick();
		expect(read([0x27])).toEqual([0x40]);
		expect(read(PITCHES)).toEqual([100, 200, 100, 100]);
		expect(read(LEVELS)).toEqual([10, 56, 12, 13]);

		play(1, 250);
		tick();
		expect(keys()).toEqual([0b1101, 0b1111]);
		expect(read(PITCHES)).toEqual([100, 250, 100, 100]);
	});

	it('plays four pitches from FM 3 and three operator columns', () => {
		configure(OPN_OPERATOR_ROLES.slice(0, 3));
		[240, 100, 200, 220].forEach((fnum, column) => play(column, fnum));
		tick();
		expect(read(PITCHES)).toEqual([100, 200, 220, 240]);
	});

	it('lets the volume of an operator column reach a modulator', () => {
		configure(['operator1']);
		play(0, 100, { algorithm: 0, attenuation: 20 });
		play(1, 200, { algorithm: 0, attenuation: 7 });
		tick();
		expect(read(LEVELS)).toEqual([7, 1, 2, 23]);
	});

	it('takes algorithm and feedback from FM 3', () => {
		configure(['operator1']);
		play(0, 100, { algorithm: 0x2c });
		play(1, 200, { algorithm: 0x11 });
		tick();
		expect(read([0xb2])).toEqual([0x2c]);
	});

	it('takes the algorithm from the operator column until FM 3 has played', () => {
		configure(['operator4']);
		play(1, 200, { algorithm: 0x11 });
		tick();
		expect(read([0xb2])).toEqual([0x11]);
		expect(keys()).toEqual([0b1000]);
	});

	it('hands a released operator back to FM 3 on its next note', () => {
		configure(['operator2']);
		play(0, 100);
		play(1, 200);
		tick();
		release(1);
		tick();
		expect(keys()).toEqual([0b1101]);
		tick();
		expect(writes).toEqual([]);
		expect(read(PITCHES)).toEqual([100, 200, 100, 100]);

		play(0, 150);
		tick();
		expect(keys().at(-1)).toBe(0b1111);
		expect(read(PITCHES)).toEqual([150, 150, 150, 150]);
	});

	it('changes the level of a released operator until FM 3 takes it back', () => {
		configure(['operator2']);
		play(0, 100);
		play(1, 200);
		tick();
		release(1);
		state.channels[FM3 + 1].attenuation = 30;
		tick();
		expect(read(LEVELS)).toEqual([0, 31, 2, 3]);

		play(0, 150);
		tick();
		expect(read(LEVELS)).toEqual([0, 1, 2, 3]);
	});

	it('leaves the taken operators playing when FM 3 stops', () => {
		configure(['operator2']);
		play(0, 100);
		play(1, 200);
		tick();
		release(0);
		tick();
		expect(keys()).toEqual([0b0010]);
	});

	it('keeps the pitch of a sounding FM 3 note when the mode starts', () => {
		configure(['operator2']);
		play(0, 100);
		tick();
		play(1, 200);
		tick();
		expect(keys()).toEqual([0b1101, 0b1111]);
		expect(read(PITCHES)).toEqual([100, 200, 100, 100]);
	});

	it('copies the taken operators into a captured frame', () => {
		configure(['operator2']);
		play(1, 200);
		const frame = mixer.resolve(state, null).clone();
		play(1, 250);
		expect(frame.channels[FM3].operatorSources[1].fnum).toBe(200);
	});
});

describe('OPN extended channel 3 split into four operators', () => {
	function configureSplit(roles = OPN_OPERATOR_ROLES) {
		mixer = new OpnVirtualChannelMixer();
		mixer.configure({ [FM3]: roles.length }, 3, { [FM3]: { ...roles } });
		state = new OpnRegisterState(2 + roles.length);
	}

	it('plays one operator per column', () => {
		configureSplit();
		[100, 200, 220, 240].forEach((fnum, column) => play(column, fnum));
		tick();
		expect(read(PITCHES)).toEqual([100, 200, 220, 240]);
		expect(keys()).toEqual([0b1111]);
	});

	it('keeps a note of operator 1 away from the silent operators', () => {
		configureSplit();
		play(1, 200);
		tick();
		release(1);
		play(0, 100);
		tick();
		expect(keys()).toEqual([0, 0b0001]);
		expect(read(PITCHES)).toEqual([100, 200, 0, 0]);
	});

	it('takes the algorithm from operator 1 and its volume on a modulator', () => {
		configureSplit();
		play(0, 100, { algorithm: 0x04, attenuation: 20 });
		play(3, 200, { algorithm: 0x07 });
		tick();
		expect(read([0xb2])).toEqual([0x04]);
		expect(read(LEVELS)).toEqual([20, 0, 0, 3]);
	});

	it('runs CSM with the operators that hold a note', () => {
		configureSplit([...OPN_OPERATOR_ROLES, OPN_CSM_ROLE]);
		play(1, 200, { level: 10 });
		play(2, 220, { level: 10 });
		play(4, 1024);
		tick();
		release(2);
		tick();
		expect(read([0x27])).toEqual([0x81]);
		expect(read(LEVELS)).toEqual([127, 11, 127, 127]);
	});

	it('lets operators without a column follow operator 1', () => {
		configureSplit(['operator1', 'operator2']);
		play(0, 100);
		play(1, 200);
		tick();
		expect(read(PITCHES)).toEqual([100, 200, 100, 100]);
	});
});

describe('OPN CSM', () => {
	const TIMER = [0x24, 0x25];
	const ON = { level: 10 };

	function startCsm() {
		configure([OPN_CSM_ROLE]);
		play(0, 100, ON);
		play(1, 1024, { level: 90 });
	}

	it('starts timer A at the pitch of the CSM column, with the keys off', () => {
		startCsm();
		state.channels[FM3 + 1].timerPitch.block = 3;
		tick();
		expect(keys()).toEqual([]);
		expect(writes.at(-1)).toEqual([0x27, 0x81]);
		expect(read(TIMER)).toEqual([(1024 - 256) >> 2, 0]);
		expect(read(LEVELS)).toEqual([10, 11, 12, 13]);
		expect(read(PITCHES)).toEqual([100, 100, 100, 100]);
	});

	it('stays within the range of the timer', () => {
		startCsm();
		state.channels[FM3 + 1].timerPitch.fnum = 1;
		tick();
		expect(read(TIMER)).toEqual([0, 0]);
	});

	it('releases a sounding note before it starts', () => {
		startCsm();
		release(1);
		tick();
		play(1, 1024);
		tick();
		expect(keys()).toEqual([0]);
		expect(read([0x27])).toEqual([0x81]);
	});

	it('needs a note on FM 3', () => {
		startCsm();
		tick();
		release(0);
		tick();
		expect(writes).toEqual([[0x27, 0x40]]);
	});

	it('goes back to normal keys on the next note of FM 3', () => {
		startCsm();
		tick();
		release(1);
		tick();
		expect(writes).toEqual([[0x27, 0x40]]);
		tick();
		expect(writes).toEqual([]);
		play(0, 100, ON);
		tick();
		expect(keys()).toEqual([0b1111]);
	});

	it('keeps the pitch of an operator column', () => {
		configure(['operator2', OPN_CSM_ROLE]);
		play(0, 100);
		play(1, 200);
		play(2, 1024);
		tick();
		expect(read(PITCHES)).toEqual([100, 200, 100, 100]);
		expect(keys()).toEqual([]);
	});

	it('silences an operator that the instrument turns off', () => {
		startCsm();
		state.channels[FM3].operators = 0b0111;
		tick();
		expect(read(LEVELS)).toEqual([10, 11, 12, 127]);
	});
});
