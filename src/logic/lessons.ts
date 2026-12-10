import type { Bit, Circuit, LNode, LWire } from './model';
import type { SeqStep } from './sim';

export interface Lesson {
  id: string;
  sec: string;
  title: string;
  intro: string[];
  task?: string;
  hint?: string;
  why?: string;
  palette: string[];          // part kinds offered; 'MY' adds your saved chips
  start: Circuit;
  ins?: string[];             // switch labels the check drives
  outs?: string[];            // light labels the check reads
  fn?: (i: Bit[]) => number[];
  seq?: SeqStep[];
  hideGoal?: boolean;
  exam?: boolean;             // test yourself: correctness shown only after Simulate
  math?: string[];            // the Boolean algebra behind it         // mystery lessons: don't print the answer
  best?: number;              // par: a part count that is known to work
}

const sw = (id: string, label: string, y: number, x = 40): LNode => ({ id, kind: 'IN', x, y, label, on: 0, lock: true });
const led = (id: string, label: string, y: number, x = 460): LNode => ({ id, kind: 'OUT', x, y, label, lock: true });
const part = (id: string, kind: string, x: number, y: number, extra: Partial<LNode> = {}): LNode => ({ id, kind, x, y, ...extra });
const w = (a: string, ao: number, b: string, bi: number): LWire => ({ id: `${b}:${bi}`, a, ao, b, bi });
const io = (ins: string[], outs: string[], gap = 80): Circuit => ({
  nodes: [
    ...ins.map((l, i) => sw('i' + l, l, 60 + i * gap)),
    ...outs.map((l, i) => led('o' + l, l, 60 + i * gap + ((ins.length - outs.length) * gap) / 2)),
  ],
  wires: [],
});
const B = (x: boolean | number) => (x ? 1 : 0);
const ALL = ['NOT', 'AND', 'OR', 'XOR', 'NAND', 'NOR', 'XNOR'];
const s = (set: Record<string, Bit>, expect: Record<string, Bit>): SeqStep => ({ set, expect });

const meet = (): Circuit => {
  const gates = ['NOT', 'AND', 'OR', 'XOR', 'NAND', 'NOR', 'XNOR'];
  const nodes: LNode[] = [sw('iA', 'A', 170), sw('iB', 'B', 290)];
  const wires: LWire[] = [];
  gates.forEach((g, i) => {
    const y = 20 + i * 66;
    nodes.push(part('g' + g, g, 300, y, { lock: true }));
    nodes.push(led('o' + g, g, y + 4, 480));
    wires.push(w('iA', 0, 'g' + g, 0));
    if (g !== 'NOT') wires.push(w('iB', 0, 'g' + g, 1));
    wires.push(w('g' + g, 0, 'o' + g, 0));
  });
  return { nodes, wires };
};

export const SECTIONS = ['Basics', 'Gates from gates', 'Adding numbers', 'Choosing', 'Memory', 'Put it together', 'Test yourself'];

export const LESSONS: Lesson[] = [
  {
    id: 'switches', sec: 'Basics', title: 'Switches and lights',
    intro: [
      'Every computer, from a robot\'s ESP32 to your laptop, works with wires that are either on or off. We call on 1 and off 0. That\'s all a "bit" is.',
      'On the left is a switch. On the right is a light.',
    ],
    task: 'Drag from the switch\'s dot to the light\'s dot to connect them, then click the switch.',
    hint: 'Press on the small circle at the right edge of the switch, drag to the circle on the left of the light, and let go.',
    palette: [], start: io(['A'], ['Y']), ins: ['A'], outs: ['Y'], fn: ([a]) => [a], best: 0,
  },
  {
    id: 'meet', sec: 'Basics', title: 'Meet the seven gates',
    intro: [
      'A gate is a tiny decision-maker. It looks at its inputs and turns its output on or off by a fixed rule. Flip A and B and watch the lights.',
      'NOT is the opposite. AND is on only when both inputs are on. OR is on when either is on. XOR is on when exactly one is on.',
      'NAND, NOR and XNOR are AND, OR and XOR flipped. The little circle on the tip of a gate always means "flip it".',
    ],
    why: 'Inside a real chip each gate is a handful of transistors. An ESP32 has millions of them.',
    palette: ALL, start: meet(),
  },
  {
    id: 'not', math: ['NOT is written with a bar: Y = Ā (say "A bar" or "not A").', 'Double NOT cancels: (Ā)̄ = A.'], sec: 'Basics', title: 'NOT: the opposite',
    intro: ['A NOT gate flips its input: 1 becomes 0, 0 becomes 1.'],
    task: 'Make the light come on when the switch is OFF.',
    why: 'A robot\'s "battery low" warning is just NOT of its "battery OK" signal.',
    hint: 'Drag a NOT gate from the parts bar, then wire switch to NOT, NOT to light.',
    palette: ['NOT'], start: io(['A'], ['Y']), ins: ['A'], outs: ['Y'], fn: ([a]) => [B(!a)], best: 1,
  },
  {
    id: 'and', math: ['AND is written like multiplication: Y = A·B.', 'It IS multiplication on 0 and 1: 1·1 = 1, anything·0 = 0.'], sec: 'Basics', title: 'AND: both',
    intro: ['An AND gate is on only when all of its inputs are on.'],
    task: 'Turn on Y only when A and B are both on.',
    why: 'Factory presses need both hands on two buttons at once, so neither hand can be under the press. That\'s an AND.',
    palette: ['AND'], start: io(['A', 'B'], ['Y']), ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [B(a && c)], best: 1,
  },
  {
    id: 'or', math: ['OR is written like addition: Y = A + B.', 'Except 1 + 1 = 1 here: OR only asks "is any input on?"'], sec: 'Basics', title: 'OR: either',
    intro: ['An OR gate is on when any of its inputs is on.'],
    task: 'Ring the bell Y if the front door A or the back door B opens.',
    palette: ['OR'], start: io(['A', 'B'], ['Y']), ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [B(a || c)], best: 1,
  },
  {
    id: 'stairs', math: ['XOR: Y = A ⊕ B = A·B̄ + Ā·B.', 'Read it as: (A and not B) or (not A and B). Each term is one row of the truth table where Y = 1.'], sec: 'Basics', title: 'Stair light (XOR by hand)',
    intro: [
      'One light, two switches: one at the bottom of the stairs and one at the top. Flipping either switch must change the light.',
      'That means: on when exactly one switch is on. That rule is called XOR, but here you build it from AND, OR and NOT.',
    ],
    task: 'Light Y when exactly one of A or B is on.',
    hint: 'Y = (A AND NOT B) OR (NOT A AND B). Gates can have more inputs: select one and change "Inputs".',
    palette: ['NOT', 'AND', 'OR'], start: io(['A', 'B'], ['Y']), ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [a ^ c], best: 5,
  },
  {
    id: 'bumpers', math: ['LEFT = R̄ and RIGHT = L̄.', 'Write the four rules as a truth table first; the answer falls out of the columns.'], sec: 'Basics', title: 'Your first robot brain',
    intro: [
      'A small robot has two bumper switches, L and R, and two motors. A motor output of 1 means forward and 0 means backward.',
      'Nothing hit: drive forward. Left bumper hit: turn right (left motor forward, right motor back). Right bumper hit: turn left. Both hit: reverse.',
    ],
    task: 'Wire LEFT and RIGHT so the robot follows those four rules.',
    hint: 'Ask: when does the LEFT motor go backward? Only when the right bumper is hit.',
    why: 'The obstacle car in Robots does this in code, but early robots did it with exactly these gates.',
    palette: ['NOT', 'AND', 'OR'], start: io(['L', 'R'], ['LEFT', 'RIGHT']), ins: ['L', 'R'], outs: ['LEFT', 'RIGHT'], fn: ([l, r]) => [B(!r), B(!l)], best: 2,
  },

  {
    id: 'nand-not', math: ['NAND(A, A) = ¬(A·A) = Ā, because A·A = A.'], sec: 'Gates from gates', title: 'NOT from NAND',
    intro: [
      'NAND is special: every other gate can be built from NAND alone. Real chips use mostly NAND and NOR because they take the fewest transistors.',
    ],
    task: 'Build a NOT using only NAND gates.',
    hint: 'What does NAND do when both of its inputs are the same?',
    palette: ['NAND'], start: io(['A'], ['Y']), ins: ['A'], outs: ['Y'], fn: ([a]) => [B(!a)], best: 1,
  },
  {
    id: 'nand-and', math: ['A·B = ¬(¬(A·B)): NAND, then NOT (which is itself a NAND).'], sec: 'Gates from gates', title: 'AND from NAND',
    intro: ['NAND is "AND, then flip". So how do you un-flip it?'],
    task: 'Build an AND using only NAND gates.',
    hint: 'Follow a NAND with the NOT you just built.',
    palette: ['NAND'], start: io(['A', 'B'], ['Y']), ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [B(a && c)], best: 2,
  },
  {
    id: 'nand-or', math: ['De Morgan: A + B = ¬(Ā·B̄).', 'So OR = NAND of the two flipped inputs.'], sec: 'Gates from gates', title: 'OR from NAND',
    intro: ['This one needs a trick called De Morgan\'s law: "A OR B" is the same as "NOT (NOT A AND NOT B)".'],
    task: 'Build an OR using only NAND gates.',
    hint: 'Flip A and flip B (one NAND each), then NAND the two results.',
    palette: ['NAND'], start: io(['A', 'B'], ['Y']), ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [B(a || c)], best: 3,
  },
  {
    id: 'nand-xor', math: ['With M = ¬(A·B): Y = ¬(¬(A·M) · ¬(B·M)) = A ⊕ B.', "M is shared by both halves; that's why 4 gates are enough."], sec: 'Gates from gates', title: 'XOR from four NANDs',
    intro: ['A classic puzzle. It can be done with exactly four NAND gates.'],
    task: 'Build an XOR using only NAND gates. Four is the record.',
    hint: 'NAND A and B into M. Then NAND (A, M) and NAND (B, M). NAND those two together.',
    palette: ['NAND'], start: io(['A', 'B'], ['Y']), ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [a ^ c], best: 4,
  },
  {
    id: 'demorgan', math: ['¬(A·B) = Ā + B̄   and   ¬(A + B) = Ā·B̄.', 'Flip every input, swap · and +, flip the output.'], sec: 'Gates from gates', title: 'De Morgan\'s law',
    intro: [
      'De Morgan\'s law says NOT (A AND B) equals (NOT A) OR (NOT B). Flip the inputs, swap AND for OR, flip the output: same answer.',
      'The NAND light at the bottom is already wired. Build the other side and check they always match.',
    ],
    task: 'Build Y = (NOT A) OR (NOT B) with NOT and OR.',
    why: 'Engineers use this to swap a gate they don\'t have for ones they do.',
    palette: ['NOT', 'OR'],
    start: { nodes: [sw('iA', 'A', 60), sw('iB', 'B', 140), led('oY', 'Y', 100), part('gN', 'NAND', 280, 250, { lock: true }), led('oN', 'NAND', 254)], wires: [w('iA', 0, 'gN', 0), w('iB', 0, 'gN', 1), w('gN', 0, 'oN', 0)] },
    ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [B(!(a && c))], best: 3,
  },
  {
    id: 'mystery1', sec: 'Gates from gates', title: 'Mystery gate',
    intro: [
      'The box marked ? hides a gate. Flip P and Q to work out its rule. Write the four results down if it helps.',
    ],
    task: 'Build a circuit between A, B and Y that does the same thing as the mystery box.',
    hint: 'It\'s on in only one of the four cases. Which one?',
    palette: ['NOT', 'AND', 'OR'],
    start: { nodes: [sw('iP', 'P', 300), sw('iQ', 'Q', 370), part('m', 'MYS1', 240, 312, { lock: true }), led('oM', '?', 330), sw('iA', 'A', 50), sw('iB', 'B', 130), led('oY', 'Y', 90)], wires: [w('iP', 0, 'm', 0), w('iQ', 0, 'm', 1), w('m', 0, 'oM', 0)] },
    ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [B(a && !c)], best: 2, hideGoal: true,
  },
  {
    id: 'majority', math: ['Y = A·B + A·C + B·C.', 'Each AND checks one pair; the OR says "any pair agrees".'], sec: 'Gates from gates', title: 'Majority vote',
    intro: [
      'A robot has three distance sensors. Any one of them might glitch, so it only believes "obstacle" when at least two of them agree.',
    ],
    task: 'Turn on Y when two or more of A, B and C are on.',
    hint: 'Three ANDs (A·B, A·C, B·C) into one OR with three inputs.',
    why: 'Spacecraft and planes vote between three computers in exactly this way.',
    palette: ['NOT', 'AND', 'OR'], start: io(['A', 'B', 'C'], ['Y']), ins: ['A', 'B', 'C'], outs: ['Y'], fn: ([a, c, d]) => [B(a + c + d >= 2)], best: 4,
  },

  {
    id: 'half-adder', math: ['S = A ⊕ B   (the ones digit)', 'C = A·B   (the carry: only 1 + 1 makes one)', 'Check: A + B = 2·C + S.'], sec: 'Adding numbers', title: 'Half adder',
    intro: [
      'Computers add in binary. 0+0 = 0, 0+1 = 1, and 1+1 = 10: that\'s two, written as a 0 with a 1 carried to the next column.',
      'So adding two bits gives two outputs: the sum S and the carry C.',
    ],
    task: 'Build S and C for A + B.',
    hint: 'Look at the S column: it\'s a gate you already know. So is the C column.',
    palette: ['NOT', 'AND', 'OR', 'XOR'], start: io(['A', 'B'], ['S', 'C']), ins: ['A', 'B'], outs: ['S', 'C'], fn: ([a, c]) => [a ^ c, B(a && c)], best: 2,
  },
  {
    id: 'full-adder', math: ['S = A ⊕ B ⊕ Cin', 'Cout = A·B + Cin·(A ⊕ B)', 'Check: A + B + Cin = 2·Cout + S.'], sec: 'Adding numbers', title: 'Full adder',
    intro: ['To add longer numbers, each column also has to add the carry from the column to its right. That\'s a full adder: A + B + Cin.'],
    task: 'Build S and Cout. The HALF ADD chip is unlocked.',
    hint: 'Two half adders in a row, then OR the two carries.',
    palette: ['AND', 'OR', 'XOR', 'HA'], start: io(['A', 'B', 'Cin'], ['S', 'Cout']), ins: ['A', 'B', 'Cin'], outs: ['S', 'Cout'],
    fn: ([a, c, d]) => [a ^ c ^ d, B(a + c + d >= 2)], best: 3,
  },
  {
    id: 'adder2', math: ['Value of a binary number: A1A0 = 2·A1 + A0.', 'Ones column: S0 = A0 ⊕ B0, carry c = A0·B0. Twos column adds A1 + B1 + c.'], sec: 'Adding numbers', title: 'Two-bit adder',
    intro: [
      'Chain adders together and you can add bigger numbers. A1 A0 is a two-bit number (0 to 3), so is B1 B0. The answer C S1 S0 runs 0 to 6.',
      'Try dropping in a HEX display to see the answer as a digit.',
    ],
    task: 'Add A1A0 + B1B0. FULL ADD is unlocked.',
    hint: 'The ones column (A0, B0) has no carry in. Its carry feeds the twos column.',
    why: 'A 32-bit CPU does the same thing with 32 adders in a row.',
    palette: ['HA', 'FA', 'HEX', 'AND', 'OR', 'XOR'], start: io(['A1', 'A0', 'B1', 'B0'], ['C', 'S1', 'S0'], 70),
    ins: ['A1', 'A0', 'B1', 'B0'], outs: ['C', 'S1', 'S0'],
    fn: ([a1, a0, b1, b0]) => { const t = a1 * 2 + a0 + b1 * 2 + b0; return [(t >> 2) & 1, (t >> 1) & 1, t & 1]; }, best: 2,
  },
  {
    id: 'equal', math: ['EQ = ¬(A1 ⊕ B1) · ¬(A0 ⊕ B0).', 'XNOR is the "bits match" gate.'], sec: 'Adding numbers', title: 'Are they equal?',
    intro: ['Two numbers are equal when every bit matches. One gate tells you whether two bits match.'],
    task: 'Light EQ when A1A0 equals B1B0.',
    hint: 'XNOR is 1 when its inputs match. Do it per column, then AND.',
    palette: ['NOT', 'AND', 'OR', 'XOR', 'XNOR'], start: io(['A1', 'A0', 'B1', 'B0'], ['EQ'], 70), ins: ['A1', 'A0', 'B1', 'B0'], outs: ['EQ'],
    fn: ([a1, a0, b1, b0]) => [B(a1 === b1 && a0 === b0)], best: 3,
  },

  {
    id: 'mux', math: ['Y = A·S̄ + B·S.', 'S chooses which AND is allowed to pass its input through.'], sec: 'Choosing', title: 'Multiplexer',
    intro: [
      'A multiplexer is a switch made of gates. When S is 0, Y copies A. When S is 1, Y copies B.',
      'A CPU uses thousands of these to pick which result to keep.',
    ],
    task: 'Build the multiplexer.',
    hint: '(A AND NOT S) OR (B AND S).',
    palette: ['NOT', 'AND', 'OR'], start: io(['A', 'B', 'S'], ['Y']), ins: ['A', 'B', 'S'], outs: ['Y'], fn: ([a, c, d]) => [d ? c : a], best: 4,
  },
  {
    id: 'decoder', math: ['Y0 = Ā1·Ā0,  Y1 = Ā1·A0,  Y2 = A1·Ā0,  Y3 = A1·A0.', 'Each output is one row of the truth table, called a minterm.'], sec: 'Choosing', title: 'Decoder',
    intro: ['A decoder turns a binary number into "one of N" lines. Two bits pick one of four outputs, like choosing which of four motors to drive.'],
    task: 'Turn on exactly one of Y0 to Y3, the one numbered A1A0.',
    hint: 'Y0 = NOT A1 AND NOT A0. Y3 = A1 AND A0. The middle two mix them.',
    palette: ['NOT', 'AND', 'NOR'], start: io(['A1', 'A0'], ['Y0', 'Y1', 'Y2', 'Y3'], 70), ins: ['A1', 'A0'], outs: ['Y0', 'Y1', 'Y2', 'Y3'],
    fn: ([a1, a0]) => { const v = a1 * 2 + a0; return [0, 1, 2, 3].map(i => B(i === v)); }, best: 6,
  },

  {
    id: 'loop', sec: 'Memory', title: 'A loop that never settles',
    intro: [
      'Wire a NOT gate\'s output back into its own input. If the output is 1 the input becomes 1, so the output becomes 0, so the input becomes 0... It flips forever. The simulator gives up and marks it unstable.',
      'Real chips use loops like this (ring oscillators) to make clocks. A clock is a signal that flips at a steady beat. Press Run on the clock below.',
      'Loops can also remember things. That\'s the rest of this section.',
    ],
    palette: ['NOT', 'CLK'],
    start: { nodes: [part('n', 'NOT', 220, 80, { lock: true }), led('oL', 'loop', 84, 420), part('c', 'CLK', 100, 240, { label: 'CLK', lock: true }), led('oC', 'tick', 244, 420)], wires: [w('n', 0, 'n', 0), w('n', 0, 'oL', 0), w('c', 0, 'oC', 0)] },
  },
  {
    id: 'sr', math: ['Q = ¬(R + Q̄),   Q̄ = ¬(S + Q).', "Q appears on both sides: the output feeds back. That's memory."], sec: 'Memory', title: 'SR latch: one bit of memory',
    intro: [
      'Feed two gates into each other and the loop can hold a value. S (set) turns Q on. R (reset) turns it off. When both are off, Q stays where it was: it remembers.',
    ],
    task: 'Build an SR latch. Press "Run test" to check it.',
    hint: 'Two NOR gates. Q = NOR(R, the other gate). The other gate = NOR(S, Q).',
    palette: ['NOR', 'NAND', 'NOT'], start: io(['S', 'R'], ['Q']), ins: ['S', 'R'], outs: ['Q'],
    seq: [s({ R: 1 }, { Q: 0 }), s({ R: 0 }, { Q: 0 }), s({ S: 1 }, { Q: 1 }), s({ S: 0 }, { Q: 1 }), s({ R: 1 }, { Q: 0 }), s({ R: 0 }, { Q: 0 })], best: 2,
  },
  {
    id: 'dlatch', math: ['S = D·E,   R = D̄·E.', 'With E = 0, both S and R are 0, so the latch holds.'], sec: 'Memory', title: 'D latch',
    intro: [
      'An SR latch is awkward to use. A D latch has a data input D and an enable E. While E is on, Q copies D. When E goes off, Q keeps the last value.',
    ],
    task: 'Build a D latch.',
    hint: 'Make S = D AND E and R = (NOT D) AND E, and feed them into your SR latch.',
    palette: ['NOT', 'AND', 'OR', 'NAND', 'NOR'], start: io(['D', 'E'], ['Q']), ins: ['D', 'E'], outs: ['Q'],
    seq: [s({ E: 1 }, { Q: 0 }), s({ D: 1 }, { Q: 1 }), s({ E: 0 }, { Q: 1 }), s({ D: 0 }, { Q: 1 }), s({ E: 1 }, { Q: 0 }), s({ E: 0, D: 1 }, { Q: 0 })], best: 4,
  },
  {
    id: 'dff', math: ['Master: enabled when CLK = 0.  Slave: enabled when CLK = 1.', 'They are never both open, so D can only pass at the 0 → 1 edge.'], sec: 'Memory', title: 'D flip-flop',
    intro: [
      'A latch copies D the whole time E is on. A flip-flop copies D only at the instant the clock goes from 0 to 1: the "rising edge".',
      'That\'s what lets every part of a CPU step forward together, once per clock tick.',
    ],
    task: 'Build an edge-triggered flip-flop. D LATCH is unlocked.',
    hint: 'Two D latches in a row. The first is enabled while CLK is 0, the second while CLK is 1.',
    palette: ['NOT', 'DL'], start: io(['D', 'CLK'], ['Q']), ins: ['D', 'CLK'], outs: ['Q'],
    seq: [s({ CLK: 1 }, { Q: 0 }), s({ CLK: 0 }, { Q: 0 }), s({ D: 1 }, { Q: 0 }), s({ CLK: 1 }, { Q: 1 }), s({ D: 0 }, { Q: 1 }), s({ CLK: 0 }, { Q: 1 }), s({ CLK: 1 }, { Q: 0 }), s({ D: 1 }, { Q: 0 }), s({ CLK: 0 }, { Q: 0 })], best: 3,
  },
  {
    id: 'div2', math: ['D = Q̄, so after each edge Q(next) = Q̄(now).', 'Output frequency = clock ÷ 2.'], sec: 'Memory', title: 'Divide by two',
    intro: [
      'Feed a flip-flop\'s Q\' (the opposite of Q) back into its own D. Every clock edge flips it, so Q runs at half the clock\'s speed.',
    ],
    task: 'Make Q flip once per rising edge of CLK.',
    why: 'This is how a fast crystal clock is divided down to slower beats, like the 50 Hz frames a servo listens for.',
    palette: ['DFF', 'NOT'], start: io(['CLK'], ['Q']), ins: ['CLK'], outs: ['Q'],
    seq: [s({ CLK: 1 }, { Q: 1 }), s({ CLK: 0 }, { Q: 1 }), s({ CLK: 1 }, { Q: 0 }), s({ CLK: 0 }, { Q: 0 }), s({ CLK: 1 }, { Q: 1 })], best: 1,
  },
  {
    id: 'counter', math: ['Q0(next) = Q̄0,   Q1(next) = Q1 ⊕ Q0.', 'The count goes 00 → 01 → 10 → 11 → 00: binary counting.'], sec: 'Memory', title: 'Two-bit counter',
    intro: ['Count 0, 1, 2, 3, 0 ... one step per clock edge. Q1 Q0 is the count. Add a HEX display to watch it count.'],
    task: 'Build the counter.',
    hint: 'Q0 is a divide-by-two. Q1 flips when Q0 goes from 1 to 0: clock it from Q0\'.',
    palette: ['DFF', 'NOT', 'AND', 'XOR', 'HEX'], start: io(['CLK'], ['Q1', 'Q0']), ins: ['CLK'], outs: ['Q1', 'Q0'],
    seq: [s({ CLK: 1 }, { Q1: 0, Q0: 1 }), s({ CLK: 0 }, { Q1: 0, Q0: 1 }), s({ CLK: 1 }, { Q1: 1, Q0: 0 }), s({ CLK: 0 }, { Q1: 1, Q0: 0 }), s({ CLK: 1 }, { Q1: 1, Q0: 1 }), s({ CLK: 0 }, { Q1: 1, Q0: 1 }), s({ CLK: 1 }, { Q1: 0, Q0: 0 })], best: 2,
  },

  {
    id: 'alu', math: ['Op 00: Y = A·B   01: Y = A + B   10: Y = A ⊕ B   11: Y = A ⊕ B ⊕ Cin.', 'A 4-way MUX picks one: Y = Ō1·Ō0·r0 + Ō1·O0·r1 + O1·Ō0·r2 + O1·O0·r3.'], sec: 'Put it together', title: 'A one-bit ALU',
    intro: [
      'The ALU is the part of a CPU that does the maths. Two operation bits pick what it does with A and B:',
      '00 is AND, 01 is OR, 10 is XOR, and 11 is ADD (A + B + Cin, with a carry out). Cout must be 0 for everything except ADD.',
    ],
    task: 'Build it. All gates and chips are unlocked, including chips you saved.',
    hint: 'Work out all four results side by side, then use three MUXes (or two levels of them) to pick one with Op1 and Op0.',
    palette: [...ALL, 'HA', 'FA', 'MUX', 'MY'], start: io(['Op1', 'Op0', 'A', 'B', 'Cin'], ['Y', 'Cout'], 66), ins: ['Op1', 'Op0', 'A', 'B', 'Cin'], outs: ['Y', 'Cout'],
    fn: ([o1, o0, a, c, d]) => { const op = o1 * 2 + o0; return op === 0 ? [B(a && c), 0] : op === 1 ? [B(a || c), 0] : op === 2 ? [a ^ c, 0] : [a ^ c ^ d, B(a + c + d >= 2)]; }, best: 8,
  },
  {
    id: 'mystery2', sec: 'Put it together', title: 'Mystery box',
    intro: ['Three inputs this time. Experiment with P, Q and R, then copy the box using A, B and C.'],
    task: 'Make Y match the mystery box for every input.',
    hint: 'Look at what happens when P is 0, then when P is 1. Is one of the other inputs being copied?',
    palette: ALL,
    start: { nodes: [sw('iP', 'P', 330), sw('iQ', 'Q', 390), sw('iR', 'R', 450), part('m', 'MYS2', 240, 362, { lock: true }), led('oM', '?', 390), sw('iA', 'A', 30), sw('iB', 'B', 100), sw('iC', 'C', 170), led('oY', 'Y', 100)], wires: [w('iP', 0, 'm', 0), w('iQ', 0, 'm', 1), w('iR', 0, 'm', 2), w('m', 0, 'oM', 0)] },
    ins: ['A', 'B', 'C'], outs: ['Y'], fn: ([a, c, d]) => [a ? d : c], best: 4, hideGoal: true,
  },
  {
    id: 'x-sub', sec: 'Test yourself', title: 'Half subtractor', exam: true,
    intro: ['Subtract one bit from another: A − B. D is the difference, Bo is "borrow" (you had to borrow from the next column, because 0 − 1).'],
    task: 'Build D and Bo. Press Simulate when you think it works.',
    hint: 'D looks like the half adder\'s S. Borrow happens only when A = 0 and B = 1.',
    math: ['D = A ⊕ B', 'Bo = Ā·B', 'Check: A − B = D − 2·Bo'],
    palette: ['NOT', 'AND', 'OR', 'XOR', 'NAND', 'NOR'], start: io(['A', 'B'], ['D', 'Bo']), ins: ['A', 'B'], outs: ['D', 'Bo'], fn: ([a, c]) => [a ^ c, B(!a && c)], best: 3,
  },
  {
    id: 'x-parity', sec: 'Test yourself', title: 'Parity checker', exam: true,
    intro: ['Radios and memory chips add a "parity" bit so they can tell when one bit got flipped by noise. P is 1 when an odd number of A, B, C, D are 1.'],
    task: 'Build P for four inputs.',
    hint: 'XOR of two bits is their parity. Parity of four = XOR of the two pair-parities.',
    math: ['P = A ⊕ B ⊕ C ⊕ D'],
    palette: ['NOT', 'AND', 'OR', 'XOR', 'XNOR'], start: io(['A', 'B', 'C', 'D'], ['P'], 70), ins: ['A', 'B', 'C', 'D'], outs: ['P'], fn: i => [i.reduce<number>((x, y) => x ^ y, 0)], best: 3,
  },
  {
    id: 'x-greater', sec: 'Test yourself', title: 'Bigger than', exam: true,
    intro: ['Compare two 2-bit numbers. GT is 1 when A1A0 is bigger than B1B0. A robot uses this to ask "is the obstacle closer than my limit?"'],
    task: 'Build GT.',
    hint: 'A wins if A1 > B1 (A1·B̄1). Or, if the twos digits are equal, A wins when A0 > B0.',
    math: ['GT = A1·B̄1 + ¬(A1 ⊕ B1)·A0·B̄0'],
    palette: ['NOT', 'AND', 'OR', 'XOR', 'XNOR'], start: io(['A1', 'A0', 'B1', 'B0'], ['GT'], 70), ins: ['A1', 'A0', 'B1', 'B0'], outs: ['GT'], fn: ([a1, a0, b1, b0]) => [B(a1 * 2 + a0 > b1 * 2 + b0)],
  },
  {
    id: 'x-mux4', sec: 'Test yourself', title: 'Four-way selector', exam: true,
    intro: ['Two select bits S1 S0 pick one of four inputs. That\'s how a robot\'s brain picks which sensor to read.'],
    task: 'Y copies D0, D1, D2 or D3, numbered by S1S0.',
    hint: 'Three 2-way MUXes: two pick with S0, the last picks between them with S1.',
    math: ['Y = S̄1·S̄0·D0 + S̄1·S0·D1 + S1·S̄0·D2 + S1·S0·D3'],
    palette: ['NOT', 'AND', 'OR', 'MUX'], start: io(['S1', 'S0', 'D0', 'D1', 'D2', 'D3'], ['Y'], 62), ins: ['S1', 'S0', 'D0', 'D1', 'D2', 'D3'], outs: ['Y'], fn: ([s1, s0, ...d]) => [d[s1 * 2 + s0]], best: 3,
  },
  {
    id: 'x-alarm', sec: 'Test yourself', title: 'Car alarm', exam: true,
    intro: ['The alarm sounds if the car is ARMED and either the door opens or the tilt sensor fires. But never while the KEY is in.'],
    task: 'Build ALARM from ARM, DOOR, TILT and KEY.',
    hint: 'Write it in words first: ARM and (DOOR or TILT) and not KEY.',
    math: ['ALARM = ARM · (DOOR + TILT) · ¬KEY'],
    palette: ['NOT', 'AND', 'OR', 'NAND', 'NOR'], start: io(['ARM', 'DOOR', 'TILT', 'KEY'], ['ALARM'], 70), ins: ['ARM', 'DOOR', 'TILT', 'KEY'], outs: ['ALARM'], fn: ([a, d, t, k]) => [B(a && (d || t) && !k)], best: 3,
  },
  {
    id: 'x-nor-only', sec: 'Test yourself', title: 'XNOR from NOR only', exam: true,
    intro: ['NOR is universal too. Build an XNOR (1 when A and B match) using only NOR gates.'],
    task: 'Y = A XNOR B, with NOR gates only.',
    hint: 'It\'s the mirror image of XOR-from-4-NANDs: N = NOR(A, B), then NOR(A, N) and NOR(B, N), then NOR those two.',
    math: ['With N = ¬(A + B):  Y = ¬(¬(A + N) + ¬(B + N)) = ¬(A ⊕ B)'],
    palette: ['NOR'], start: io(['A', 'B'], ['Y']), ins: ['A', 'B'], outs: ['Y'], fn: ([a, c]) => [B(a === c)], best: 4,
  },
  {
    id: 'x-seg', sec: 'Test yourself', title: 'Seven-segment: segment "a"', exam: true,
    intro: ['A 7-segment display lights segment "a" (the top bar) for the digits 0, 2, 3, 5, 6, 7, 8, 9. Inputs are the 4-bit number B3 B2 B1 B0 (0 to 9; 10–15 can be anything, here treat them as off).'],
    task: 'Build a: 1 for 0, 2, 3, 5, 6, 7, 8, 9.',
    hint: 'Look at the "How it settles" panel after you try: it shows the simplest sum-of-products for your table. The off digits are 1 and 4.',
    math: ['a is 0 only for 1 (0001), 4 (0100) and 10–15.'],
    palette: ['NOT', 'AND', 'OR', 'XOR', 'XNOR', 'NAND', 'NOR'], start: io(['B3', 'B2', 'B1', 'B0'], ['a'], 70), ins: ['B3', 'B2', 'B1', 'B0'], outs: ['a'], fn: ([b3, b2, b1, b0]) => { const n = b3 * 8 + b2 * 4 + b1 * 2 + b0; return [B(n < 10 && n !== 1 && n !== 4)]; },
  },
];

export const FREE: Lesson = {
  id: 'free', sec: '', title: 'Free build',
  intro: ['Anything goes. Build a circuit, then press "Save as chip" to turn it into a part you can reuse. Its switches become the chip\'s inputs and its lights become the outputs, top to bottom.'],
  palette: [...ALL, 'BUF', 'CLK', 'HEX', 'HA', 'FA', 'MUX', 'DL', 'DFF', 'MY'],
  start: { nodes: [{ id: 'iA', kind: 'IN', x: 40, y: 60, label: 'A', on: 0 }, { id: 'iB', kind: 'IN', x: 40, y: 140, label: 'B', on: 0 }, { id: 'oY', kind: 'OUT', x: 460, y: 100, label: 'Y' }], wires: [] },
};

export const lessonById = (id?: string) => (id === 'free' ? FREE : LESSONS.find(l => l.id === id));
