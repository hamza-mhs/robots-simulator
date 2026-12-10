/** Simulator projects that rehearse one subsystem of a full robot build (#/p/:id). */
export const PROJECT_ROBOT: Record<string, { id: string; name: string }> = {
  'p-hex-leg': { id: 'hexapod', name: '18-servo hexapod' },
  'p-hex-physics': { id: 'hexapod', name: '18-servo hexapod' },
  'p-rover': { id: 'rover', name: '2WD obstacle rover' },
  'p-motor-ctrl': { id: 'rover', name: '2WD obstacle rover' },
  'p-parking': { id: 'rover', name: '2WD obstacle rover' },
  'p-ik-arm': { id: 'arm', name: '4-DOF desktop robot arm' },
  'p-teach-arm': { id: 'arm', name: '4-DOF desktop robot arm' },
};
