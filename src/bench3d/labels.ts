// Plain-word names for parts (no 3D code here, so any page can use them cheaply).
import { LED_COLORS, fmtOhm, type Part } from '../engine/parts';

/** Short human label for a part (parts list, hover tags). */
export function partLabel(p: Part): string {
  switch (p.kind) {
    case 'resistor': return `Resistor ${p.props.hidden ? '(value hidden)' : fmtOhm(+p.props.ohms)}`;
    case 'led': return `LED, ${String(LED_COLORS[String(p.props.color)]?.label ?? p.props.color).toLowerCase()}`;
    case 'ic': return /^74/.test(String(p.props.chip)) ? `Logic chip ${p.props.chip}` : String(p.props.chip) === 'NE555' ? '555 timer' : String(p.props.chip) === 'LM358' ? 'Op-amp LM358' : String(p.props.chip) === 'LM393' ? 'Comparator LM393' : String(p.props.chip);
    case 'vreg': return 'Regulator 7805';
    case 'cap': return `Capacitor ${+p.props.uF < 1 ? Math.round(+p.props.uF * 1000) + ' nF' : p.props.uF + ' µF'}`;
    case 'battery': return `Power ${p.props.volts} V`;
    case 'switch': return 'Slide switch';
    case 'button': return 'Push button';
    case 'wire': return 'Jumper wire';
    case 'npn': return 'NPN transistor 2N2222';
    case 'pnp': return 'PNP transistor 2N2907';
    case 'servo': return `Servo ${p.props.model}`;
    case 'uno': return 'Arduino Uno';
    default: return p.kind;
  }
}

