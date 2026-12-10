import { stripOf } from '../engine/board';
import { dipPins } from '../engine/parts';
import { joined } from '../engine/solver';
import type { CheckCtx, Stage } from './types';
import { P, ofKind, seen } from './types';

const bat5 = () => P('battery', ['bp:1', 'bn:1'], { volts: 5, rint: 0.1 }, 'bat');
const bridges = () => [P('wire', ['bp:30', 'tp:30']), P('wire', ['bn:29', 'tn:29'], { color: '#2b2b2b' })];
const lit = (c: CheckCtx, id: string) => (c.res?.parts[id]?.i ?? 0) > 0.003;
const closed = (c: CheckCtx, id: string) => +(c.parts.find(p => p.id === id)?.props.closed ?? 0) === 1;
const chipOn = (c: CheckCtx, id: string) => (c.res?.parts[id]?.v ?? 0) > 4;
const hasWire = (c: CheckCtx, a: string, b: string) => c.parts.some(p => p.kind === 'wire' && [stripOf(p.pins[0]), stripOf(p.pins[1])].sort().join() === [a, b].sort().join());

/** Two slide switches on the bottom half, each with a 10 kΩ pull-down: A drives column ax, B drives column bx. */
const switches = (a: number, b: number) => [
  P('switch', [`bp:${a}`, `h:${a}`], { closed: 0 }, 'swA'), P('resistor', [`g:${a}`, `bn:${a}`], { ohms: 10000 }),
  P('switch', [`bp:${b}`, `h:${b}`], { closed: 0 }, 'swB'), P('resistor', [`g:${b}`, `bn:${b}`], { ohms: 10000 }),
];

export const stageLogic: Stage = {
  id: 'sL', n: 3, title: 'Digital logic', color: '#22b8cf', depth: 'full',
  tagline: 'Binary, gates and truth tables on real 74HC chips, then adders, latches and flip-flops: how a computer is built from switches.',
  lessons: [
    {
      id: 'sL-binary', title: 'Binary: counting with switches', minutes: 10, kind: 'concept', widget: 'binary',
      summary: 'Why computers use two states, and how 8 of them make a byte.',
      body: [
        'Digital electronics deliberately throws away information. A wire is not "3.1 V": it is either **HIGH (1)** or **LOW (0)**. Anything near 5 V counts as 1, anything near 0 V counts as 0, and the noisy middle is forbidden.',
        { why: 'Noise. A 0.3 V wobble on a signal that encodes "3.1 V means 62%" ruins the value. The same wobble on a signal that only has to be "clearly high" or "clearly low" changes nothing. That robustness is why everything from your Uno to a data centre is binary.', title: 'Why only two states?' },
        { h: 'Place values' },
        'In decimal each digit is worth 10× the one to its right. In binary each **bit** is worth **2×**: 1, 2, 4, 8, 16, 32, 64, 128.',
        { eq: '0b1011 = 8 + 0 + 2 + 1 = 11' },
        { list: [
          '**8 bits = 1 byte** → 0–255. That\'s why `analogWrite()` takes 0–255.',
          'The Uno\'s ADC is **10 bits** → 0–1023.',
          'An `int` on the Uno is **16 bits** → −32 768 to 32 767.',
          '**Hex** (base 16) writes 4 bits as one digit: 0b1111 = 0xF = 15. Datasheets and registers use it constantly.',
        ] },
        'Shifting left multiplies by 2. Shifting right divides by 2. Click the buttons in the widget and watch the pattern move.',
      ],
      quiz: [
        { q: '0b0110 in decimal is…', options: ['4', '6', '10', '110'], answer: 1, why: '4 + 2 = 6.' },
        { q: 'How many different values can 10 bits hold?', options: ['100', '512', '1024', '10'], answer: 2, why: '2¹⁰ = 1024 (0–1023), the Uno ADC\'s range.' },
        { q: 'A byte holding 255 has 1 added. It becomes…', options: ['256', '0', '-1', 'an error'], answer: 1, why: 'There\'s no 9th bit, so it wraps to 0 (overflow).' },
      ],
    },
    {
      id: 'sL-gates', title: 'Logic gates and truth tables', minutes: 15, kind: 'concept', widget: 'gates',
      summary: 'AND, OR, NOT, NAND, NOR, XOR: the seven decisions everything else is built from.',
      body: [
        'A **logic gate** turns input bits into an output bit by a fixed rule. A **truth table** lists the output for every possible input combination: 2 inputs → 4 rows, 3 inputs → 8 rows (2ⁿ).',
        { table: [['A', 'B', 'AND', 'OR', 'XOR', 'NAND', 'NOR'], ['0', '0', '0', '0', '0', '1', '1'], ['0', '1', '0', '1', '1', '1', '0'], ['1', '0', '0', '1', '1', '1', '0'], ['1', '1', '1', '1', '0', '0', '0']] },
        { h: 'Inside a gate' },
        'A CMOS gate is made of MOSFETs (Stage 2): P-channel transistors pull the output up to VCC, N-channel transistors pull it down to GND, and exactly one side conducts at a time. A NAND gate is just 4 transistors. A NOT gate is 2.',
        { why: 'NAND (and NOR) are functionally complete: any logic function can be built from NAND gates alone. In CMOS, NAND is also the smallest and fastest 2-input gate. So real chips are mostly seas of NANDs, and "AND" is literally NAND followed by NOT.', title: 'Why NAND is special' },
        { h: 'Writing logic in code' },
        { code: 'bool both   = a && b;     // AND\nbool either = a || b;     // OR\nbool notA   = !a;         // NOT\nbool differ = a != b;     // XOR for bools\nbyte mask   = x & 0x0F;   // bitwise AND on 8 bits at once' },
      ],
      quiz: [
        { q: 'Two-way staircase switch: flipping EITHER switch toggles the light. Which gate?', options: ['AND', 'OR', 'XOR', 'NAND'], answer: 2, why: 'The output changes whenever exactly one input changes: XOR.' },
        { q: 'How many rows in the truth table for a 3-input gate?', options: ['3', '6', '8', '9'], answer: 2, why: '2³ = 8.' },
        { q: 'A NAND gate with both inputs tied together acts as…', options: ['AND', 'NOT', 'OR', 'a wire'], answer: 1, why: 'NAND(A, A) = NOT(A AND A) = NOT A.' },
      ],
    },
    {
      id: 'sL-and-chip', title: 'Your first logic chip: 74HC08', minutes: 15, kind: 'build',
      summary: 'A real quad-AND chip across the breadboard gap: power it, feed it two switches, read the output on an LED.',
      setup: () => [bat5(), ...bridges(), P('ic', dipPins(10), { chip: '74HC08' }, 'u'), ...switches(4, 7), P('wire', ['j:4', 'j:10']), P('wire', ['j:7', 'j:11'])],
      body: [
        'The black chip straddles the centre gap so that each of its 14 pins gets its own strip. The **notch/dot marks pin 1** (bottom-left, row f). Pins 1–7 run left to right along row f; pins 8–14 run right to left along row e.',
        { table: [['Pin', 'Function'], ['1, 2 → 3', 'Gate 1: inputs A, B → output Y'], ['4, 5 → 6', 'Gate 2'], ['7', 'GND'], ['9, 10 → 8', 'Gate 3'], ['12, 13 → 11', 'Gate 4'], ['14', 'VCC (2–6 V)']] },
        'Two slide switches are already wired to pins 1 and 2. Each has a **10 kΩ pull-down** so the input reads a solid 0 when the switch is open.',
        { why: 'Schematic symbols hide power pins, but a chip with no VCC/GND does nothing (or, worse, gets powered weirdly through its inputs\' protection diodes). First thing on any new chip: connect pin 14 to + and pin 7 to −.', title: 'Power pins aren\'t optional' },
        { warn: 'Never leave a CMOS input floating. Its input is a tiny capacitor that drifts between 0 and 1, so the output flickers and the chip can draw extra current. Tie unused inputs to + or −.' },
      ],
      tasks: [
        { text: 'Power the chip: pin 14 (column 10, top half) → + rail, pin 7 (column 16, bottom half) → − rail.', hint: 'Wire a:10 → top + rail, and j:16 → bottom − rail.', check: c => chipOn(c, 'u') },
        { text: 'Output: pin 3 (column 12) → 330 Ω → LED → − rail. Turn BOTH switches on: the LED lights.', hint: 'Wire j:12 → j:22, resistor i:22 → i:25, LED h:25 → h:26, wire j:26 → − rail.', check: c => chipOn(c, 'u') && closed(c, 'swA') && closed(c, 'swB') && ofKind(c, 'led').some(l => lit(c, l.id)) },
        { text: 'Prove it\'s AND: with only ONE switch on, the LED is off.', check: c => chipOn(c, 'u') && closed(c, 'swA') !== closed(c, 'swB') && ofKind(c, 'led').length > 0 && ofKind(c, 'led').every(l => !lit(c, l.id)) },
      ],
      after: ['You built the truth table in hardware. The chip\'s output is a real driven voltage (≈5 V for 1), strong enough to light an LED through a resistor. It\'s actually a small CMOS push-pull stage, the same structure as an Arduino pin.'],
    },
    {
      id: 'sL-nand', title: 'NAND is universal: build AND from NANDs', minutes: 15, kind: 'build',
      summary: 'Only a 74HC00 (four NAND gates) is available. Make an AND gate anyway.',
      setup: () => [bat5(), ...bridges(), P('ic', dipPins(10), { chip: '74HC00' }, 'u'), P('wire', ['a:10', 'tp:10']), P('wire', ['j:16', 'bn:16'], { color: '#2b2b2b' }),
        ...switches(4, 7), P('wire', ['j:4', 'j:10']), P('wire', ['j:7', 'j:11']),
        P('resistor', ['j:22', 'i:25'], { ohms: 330 }), P('led', ['h:25', 'h:26'], { color: 'green' }, 'led'), P('wire', ['j:26', 'bn:26'], { color: '#2b2b2b' })],
      body: [
        'The chip is powered, the switches drive gate 1 (pins 1 and 2), and an LED waits at column 22. Gate 1 outputs NAND(A, B) on pin 3. You need AND(A, B) = NOT(NAND(A, B)).',
        { why: 'A NAND with both inputs tied together is a NOT gate: NAND(x, x) = NOT x. So feed gate 1\'s output into BOTH inputs of gate 2 (pins 4 and 5), and gate 2\'s output (pin 6) is A AND B.', title: 'The trick' },
        'Real designers did this all the time: if a board already had a 74HC00 with spare gates, they\'d build the missing function out of it instead of adding another chip.',
      ],
      tasks: [
        { text: 'Wire gate 1\'s output (pin 3, column 12) into both inputs of gate 2 (pins 4 and 5, columns 13 and 14).', check: c => joined(c.parts, '12B', '13B', ['wire']) && joined(c.parts, '12B', '14B', ['wire']) },
        { text: 'Connect pin 6 (column 15) to the LED\'s resistor at column 22. With both switches on, the LED lights.', check: c => lit(c, 'led') && closed(c, 'swA') && closed(c, 'swB') },
        { text: 'Check the other combinations: with one or both switches off, the LED is off. (Try at least two.)', check: c => { const a = closed(c, 'swA') ? 1 : 0, b = closed(c, 'swB') ? 1 : 0; const ok = lit(c, 'led') === (a === 1 && b === 1); const s = seen(c, 'nand', ok && !(a && b) ? `${a}${b}` : null); return s.size >= 2; } },
      ],
    },
    {
      id: 'sL-combinational', title: 'Combinational logic: adders and multiplexers', minutes: 15, kind: 'concept', widget: 'logic-circuits',
      summary: 'Wire gates together and they compute: add binary numbers, choose between signals.',
      body: [
        '**Combinational** logic has no memory: the outputs depend only on the inputs right now. Change an input and the outputs follow a few nanoseconds later (the **propagation delay**, ~10 ns for 74HC).',
        { h: 'Adding in binary' },
        'Binary addition column by column: 0+0 = 0, 0+1 = 1, 1+1 = **10** (write 0, carry 1). The written bit is **A XOR B**, the carry is **A AND B**. That pair of gates is a **half adder**.',
        'A **full adder** also accepts a carry-in from the column to its right. Chain 8 full adders and you can add two bytes. That\'s literally the adder in the ALU of an 8-bit CPU like the Uno\'s ATmega328P.',
        { h: 'Choosing: the multiplexer' },
        'A multiplexer routes one of several inputs to its output, picked by "select" bits. Inside a CPU, multiplexers decide which register feeds the adder on each instruction.',
        'Explore each circuit in the widget and predict the output before you click.',
      ],
      quiz: [
        { q: 'Half adder with A = 1, B = 1 gives…', options: ['S=1, C=0', 'S=0, C=1', 'S=1, C=1', 'S=0, C=0'], answer: 1, why: '1 + 1 = 10₂: sum bit 0, carry 1.' },
        { q: 'To add two 8-bit numbers you chain…', options: ['8 half adders', '8 full adders (or 1 half + 7 full)', '1 big XOR', '256 gates in parallel'], answer: 1, why: 'Each column needs the carry from the previous one; only the lowest bit can use a half adder.' },
      ],
    },
    {
      id: 'sL-half-adder', title: 'Build a half adder with two chips', minutes: 20, kind: 'build',
      summary: 'A 74HC86 (XOR) for the sum bit, a 74HC08 (AND) for the carry: binary addition you can see.',
      setup: () => [bat5(), ...bridges(),
        P('ic', dipPins(2), { chip: '74HC86' }, 'ux'), P('wire', ['a:2', 'tp:2']), P('wire', ['j:8', 'bn:8'], { color: '#2b2b2b' }),
        P('ic', dipPins(12), { chip: '74HC08' }, 'ua'), P('wire', ['a:12', 'tp:12']), P('wire', ['j:18', 'bn:18'], { color: '#2b2b2b' }),
        P('switch', ['tp:22', 'c:22'], { closed: 0 }, 'swA'), P('resistor', ['b:22', 'tn:22'], { ohms: 10000 }),
        P('switch', ['tp:25', 'c:25'], { closed: 0 }, 'swB'), P('resistor', ['b:25', 'tn:25'], { ohms: 10000 }),
        P('resistor', ['j:21', 'j:24'], { ohms: 330 }), P('led', ['i:24', 'i:25'], { color: 'yellow' }, 'ledS'), P('wire', ['h:25', 'bn:25'], { color: '#2b2b2b' }),
        P('resistor', ['j:26', 'j:28'], { ohms: 330 }), P('led', ['i:28', 'i:29'], { color: 'red' }, 'ledC'), P('wire', ['h:29', 'bn:28'], { color: '#2b2b2b' })],
      body: [
        'Both chips are powered. Switches **A** (column 22) and **B** (column 25) sit on the top half with pull-downs. The **S** (sum, yellow) LED\'s resistor starts at column 21; the **C** (carry, red) LED\'s resistor starts at column 26.',
        { list: [
          'A → pin 1 of BOTH chips (columns 2 and 12).',
          'B → pin 2 of BOTH chips (columns 3 and 13).',
          'XOR pin 3 (column 4) → column 21 (S LED).',
          'AND pin 3 (column 14) → column 26 (C LED).',
        ], ordered: true },
        { why: 'One input signal can drive many gate inputs ("fan-out") because CMOS inputs draw almost no current. That\'s why A can feed both chips with a single wire per chip.', title: 'Fan-out' },
      ],
      tasks: [
        { text: 'Wire it up. Then show 1 + 0: A on, B off → S lit, C dark.', check: c => closed(c, 'swA') && !closed(c, 'swB') && lit(c, 'ledS') && !lit(c, 'ledC') },
        { text: 'Show 0 + 1 = 1.', check: c => !closed(c, 'swA') && closed(c, 'swB') && lit(c, 'ledS') && !lit(c, 'ledC') },
        { text: 'Show 1 + 1 = 10₂: S dark, C lit.', check: c => closed(c, 'swA') && closed(c, 'swB') && !lit(c, 'ledS') && lit(c, 'ledC') },
      ],
      after: ['Read the LEDs as a 2-bit number, C then S: 1 + 1 = "10" = two. Add a third switch (carry in), a second XOR, two more ANDs and an OR, and you have a full adder: the Projects page has it.'],
    },
    {
      id: 'sL-sequential', title: 'Sequential logic: memory from feedback', minutes: 15, kind: 'concept', widget: 'logic-seq',
      summary: 'Feed a gate\'s output back into its input and the circuit remembers. Latches, flip-flops, clocks.',
      body: [
        '**Sequential** logic depends on inputs **and history**. The trick is **feedback**: two NAND gates whose outputs feed each other\'s inputs settle into one of two stable states and stay there. That\'s the **SR latch**, one bit of memory.',
        { list: [
          '**SR latch**: set and reset buttons. Remembers which was pressed last.',
          '**D latch**: copies D to Q while EN = 1, holds when EN = 0.',
          '**D flip-flop**: copies D to Q only at the rising edge of a **clock**. This is the building block of registers, counters and the CPU\'s state.',
        ] },
        { why: 'A computer has to do things in order: fetch, decode, execute. The clock makes every flip-flop update at the same instant, so signals have time to settle through the combinational logic between ticks. The Uno\'s 16 MHz crystal is that clock, 16 million edges a second.', title: 'Why everything has a clock' },
        'Switch the widget to the SR latch, D latch and D flip-flop. Find the input change that does nothing on each.',
      ],
      quiz: [
        { q: 'A D flip-flop\'s Q changes…', options: ['whenever D changes', 'at the clock\'s rising edge', 'when Q̅ changes', 'never'], answer: 1, why: 'Edge-triggered: it samples D only at the clock edge.' },
        { q: 'What gives a latch its memory?', options: ['A capacitor', 'Feedback between gates', 'The clock', 'Pull-up resistors'], answer: 1, why: 'Each gate\'s output holds the other in place.' },
      ],
    },
    {
      id: 'sL-latch-build', title: 'Build a memory bit: NAND latch', minutes: 18, kind: 'build',
      summary: 'Two NAND gates, two buttons, one LED that remembers which button you pressed last.',
      setup: () => [bat5(), ...bridges(), P('ic', dipPins(10), { chip: '74HC00' }, 'u'), P('wire', ['bp:3', 'a:10']), P('wire', ['bn:16', 'j:16'], { color: '#2b2b2b' }),
        P('resistor', ['bp:9', 'j:9'], { ohms: 10000 }), P('wire', ['i:9', 'i:10']), P('button', ['h:9', 'bn:9'], {}, 'set'),
        P('resistor', ['bp:24', 'j:24'], { ohms: 10000 }), P('wire', ['i:24', 'i:14']), P('button', ['h:24', 'bn:24'], {}, 'rst'),
        P('resistor', ['g:12', 'c:18'], { ohms: 330 }), P('led', ['b:18', 'b:19'], { color: 'red' }, 'q'), P('wire', ['a:19', 'tn:19'], { color: '#2b2b2b' })],
      body: [
        'Gate 1 = pins 1, 2 → 3 (that\'s Q). Gate 2 = pins 4, 5 → 6 (that\'s Q̅). The **SET** button pulls pin 1 low; the **RESET** button pulls pin 5 low; 10 kΩ pull-ups hold them high otherwise. The LED shows Q.',
        'The latch is missing its two feedback wires:',
        { list: ['Q (pin 3, column 12) → pin 4 (column 13)', 'Q̅ (pin 6, column 15) → pin 2 (column 11)'] },
        { why: 'With both buttons released (both inputs HIGH), each NAND just inverts the other\'s output. Q=1, Q̅=0 is stable, and so is Q=0, Q̅=1. A press forces one of them; release it and the loop holds. Pull the power and it forgets: that\'s why SRAM is "volatile".', title: 'Why it remembers' },
      ],
      tasks: [
        { text: 'Add both feedback wires.', check: c => hasWire(c, '12B', '13B') && hasWire(c, '15B', '11B') },
        { text: 'Press SET: the LED turns on.', check: c => c.pressed.has('set') && lit(c, 'q') },
        { text: 'Release SET: the LED STAYS on.', check: c => !c.pressed.size && lit(c, 'q') },
        { text: 'Press RESET and release: the LED goes off and stays off.', check: c => { const s = seen(c, 'rstpress', c.pressed.has('rst') ? 'y' : null); return s.size > 0 && !c.pressed.size && !lit(c, 'q') && chipOn(c, 'u'); } },
      ],
      after: ['That LED is now a 1-bit register. Real use: an alarm that stays tripped after the trigger goes away, or a "button was pressed" flag. The Uno\'s 2 KB of RAM is 16 384 cells of this same idea (6 transistors each).'],
    },
    {
      id: 'sL-to-mcu', title: 'From gates to microcontrollers', minutes: 10, kind: 'concept',
      summary: 'Why you\'ll rarely build logic from chips again, and when you still should.',
      body: [
        'A microcontroller is millions of gates arranged into an **ALU** (adders, logic), **registers** (flip-flops), **memory** (latches) and a **control unit** that steps through your program on every clock edge. Your `if (a && b)` compiles to an AND instruction executed by real AND gates.',
        { table: [
          ['', '74HC logic chips', 'Microcontroller'],
          ['Speed', '~10 ns per gate', '62.5 ns per instruction at 16 MHz'],
          ['Change behaviour', 'Rewire the board', 'Upload new code'],
          ['Parts for "button-controlled timer"', '5–10 chips', '1 chip'],
          ['Good for', 'Glue logic, level shifting, very fast or guaranteed timing', 'Almost everything else'],
        ] },
        { h: 'Where logic chips still earn their place' },
        { list: [
          '**Level shifting**: a 74HCT chip powered from 5 V reads 3.3 V signals correctly (its HIGH threshold is ~2 V).',
          '**Buffering**: a 74HC244 drives long cables or many LEDs without loading a microcontroller pin.',
          '**Safety**: an emergency-stop AND gate that cuts motor drivers regardless of what the code does.',
          '**Expanding pins**: a 74HC595 shift register turns 3 Uno pins into 8 outputs.',
        ] },
        { why: 'Software can crash, hang or have bugs. A hardware AND gate between "E-stop not pressed" and the motor driver\'s enable pin works even if the MCU locks up. Robots that can hurt someone use this pattern.', title: 'Why robots still use hardware logic' },
      ],
      quiz: [{ q: 'A 3.3 V ESP32 signal must drive a 5 V logic input reliably. Which family?', options: ['74HC at 5 V', '74HCT at 5 V', 'Either'], answer: 1, why: '74HC at 5 V needs ≥3.5 V for HIGH; 74HCT accepts ≥2 V.' }],
    },
  ],
};
