// All guided labs built on LabRunner. (The LED-resistor lab predates the runner and lives in src/lab.)
import { buttonBounce } from './buttonBounce';
import { diodeProtect } from './diodeProtect';
import { dividerLoad } from './dividerLoad';
import { ldrAdc } from './ldrAdc';
import { motorPid } from './motorPid';
import { oneLegIk } from './oneLegIk';
import { openCircuit } from './openCircuit';
import { powerHeat } from './powerHeat';
import { pullupFloating } from './pullupFloating';
import { pwmDimmer } from './pwmDimmer';
import { rcCharging } from './rcCharging';
import { seriesParallel } from './seriesParallel';
import { supportPolygon } from './supportPolygon';
import { tiltFilter } from './tiltFilter';
import { transistorSwitch } from './transistorSwitch';
import type { LabDef } from './types';

/** In curriculum order (spec 03 stages). */
export const LABS: LabDef[] = [openCircuit, powerHeat, seriesParallel, dividerLoad, diodeProtect, rcCharging, transistorSwitch, pullupFloating, buttonBounce, pwmDimmer, ldrAdc, oneLegIk, supportPolygon, motorPid, tiltFilter];
export const labById = (id: string) => LABS.find(l => l.id === id);
