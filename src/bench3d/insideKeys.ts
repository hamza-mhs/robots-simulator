// The components that have a "look inside" model (kept free of three.js so pages can list them cheaply).
export const INSIDE_TITLES = { led: 'LED', cap: 'Electrolytic capacitor', resistor: 'Resistor', button: 'Push button', ic: 'DIP chip (74HC08)' } as const;
export type InsideKey = keyof typeof INSIDE_TITLES;
export const INSIDE_KEYS = Object.keys(INSIDE_TITLES) as InsideKey[];
export const isInside = (k: string): k is InsideKey => k in INSIDE_TITLES;
