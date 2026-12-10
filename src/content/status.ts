// Content status labels (light module: no lab or project code), shared by cards, pages and the register.
export type Status = 'illustrative' | 'checked' | 'validated' | 'calibrated';
export const STATUS: Record<Status, { label: string; means: string }> = {
  illustrative: { label: 'Illustrative', means: 'Drawn from authored data to explain the idea. Not checked against firmware, fabrication files or hardware.' },
  checked: { label: 'Checked', means: 'Automated checks back its stated behaviour (listed). Not measured on hardware.' },
  validated: { label: 'Validated', means: 'Numerically checked against analytic or reference results, with the error recorded.' },
  calibrated: { label: 'Calibrated', means: 'Compared with a named physical build and instruments. Nothing in CircuitLab has this yet.' },
};

/**
 * Robot projects whose 3D wiring, firmware pins and joint limits are reconciled by tests, with checked
 * print files (Phase 3). Every other robot project is illustrative.
 */
export const CHECKED_PROJECTS = new Set(['arm', 'hexapod', 'mars-rover']);

export const projectStatus = (id: string): Status => (CHECKED_PROJECTS.has(id) ? 'checked' : 'illustrative');
