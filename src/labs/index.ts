// Lightweight list of every guided lab (no lab code), for menus. Kept in sync by tests/labs.test.ts.
export interface LabEntry { id: string; title: string; minutes: number; stageLink: string; blurb: string }
export const LAB_INDEX: LabEntry[] = [
  { id: 'open-circuit', title: 'Find the break in a circuit', minutes: 10, stageLink: 's1', blurb: 'Why a circuit needs a closed loop, and how a voltmeter finds the gap.' },
  { id: 'power-heat', title: 'Why resistors get hot', minutes: 10, stageLink: 's1', blurb: 'P = V²/R, power ratings, and a resistor that burns on purpose.' },
  { id: 'led-resistor', title: 'Pick the right resistor for an LED', minutes: 10, stageLink: 's1', blurb: 'The most common first-circuit mistake, predicted, tested and explained.' },
  { id: 'series-parallel', title: 'Series and parallel', minutes: 12, stageLink: 's1', blurb: 'Where the current goes, and where the voltage goes.' },
  { id: 'divider-load', title: 'When a voltage divider sags', minutes: 12, stageLink: 's1', blurb: 'Load a divider, watch it drop, then make it stiff enough.' },
  { id: 'diode-protect', title: 'A diode that saves your board', minutes: 10, stageLink: 's2', blurb: 'Reverse-polarity protection, and the 0.7 V it costs.' },
  { id: 'rc-charging', title: 'How fast does a capacitor charge?', minutes: 12, stageLink: 's2', blurb: 'τ = RC, measured, then used to design a delay.' },
  { id: 'transistor-switch', title: 'Switch a motor with a transistor', minutes: 14, stageLink: 's2', blurb: 'Base resistors, saturation, and why motors need a flyback diode.' },
  { id: 'pullup-floating', title: 'Buttons, pull-ups and floating inputs', minutes: 12, stageLink: 's3', blurb: 'Why an unconnected pin reads noise, with a real sketch running.' },
  { id: 'button-bounce', title: 'One press, many clicks: debouncing', minutes: 14, stageLink: 's3', blurb: 'Why one press counts as five, and how to pick a debounce time that is neither too short nor too long.' },
  { id: 'pwm-dimmer', title: 'Dimming with PWM', minutes: 10, stageLink: 's3', blurb: 'analogWrite() switches; the average sets the brightness.' },
  { id: 'ldr-adc', title: 'A light sensor and the ADC', minutes: 12, stageLink: 's3', blurb: 'Turn light into a number, and pick the resistor for the best range.' },
  { id: 'one-leg-ik', title: 'One leg: put the foot there', minutes: 14, stageLink: 's6', blurb: 'The cosine rule turns a foot position into two servo angles. The hexapod\'s first step.' },
  { id: 'support-polygon', title: 'Will it tip? Support polygons and slopes', minutes: 15, stageLink: 's6', blurb: 'Three feet, a battery and a ramp: find the stance that stays up, and why tall robots tip sooner.' },
  { id: 'motor-pid', title: 'Hold a motor\'s speed with PID', minutes: 18, stageLink: 's4', blurb: 'Tune P, I and D against a spec and a load, and find what no tuning can fix.' },
  { id: 'tilt-filter', title: 'Which way is up? Fusing a gyro and an accelerometer', minutes: 16, stageLink: 's6', blurb: 'Elective: a drifting gyro plus a shaky accelerometer make one good tilt estimate.' },
];
