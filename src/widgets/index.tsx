import { lazy, Suspense } from 'react';
import type { WidgetId } from '../content/types';
import { BatteryWidget, ColorCodeWidget, DividerWidget, HBridgeWidget, LogicLevelsWidget, OhmWidget, PWMWidget, RCWidget, ServoWidget, TorqueWidget, TraceWidthWidget } from './Calc';
import ArduinoWidget from './Arduino';
import IK2Widget from './IK2';
import { BinaryWidget, GatesWidget, LogicCircuitsWidget } from './Logic';

const Robot3D = lazy(() => import('./Robot3D'));
const Cad = lazy(() => import('./Cad'));
const Physics = lazy(() => import('./Physics'));

export default function Widget({ id }: { id: WidgetId }) {
  const w = (() => {
    switch (id) {
      case 'ohm': return <OhmWidget />;
      case 'divider': return <DividerWidget />;
      case 'rc': return <RCWidget />;
      case 'colorcode': return <ColorCodeWidget />;
      case 'pwm': return <PWMWidget />;
      case 'servo': return <ServoWidget />;
      case 'torque': return <TorqueWidget />;
      case 'battery': return <BatteryWidget />;
      case 'tracewidth': return <TraceWidthWidget />;
      case 'logic-levels': return <LogicLevelsWidget />;
      case 'hbridge': return <HBridgeWidget />;
      case 'regulator': return <BatteryWidget />;
      case 'arduino-blink': return <ArduinoWidget program="blink" />;
      case 'arduino-button': return <ArduinoWidget program="button" />;
      case 'arduino-analog': return <ArduinoWidget program="analog" />;
      case 'ik2': return <IK2Widget />;
      case 'cad': return <Cad />;
      case 'robot-hexapod': return <Robot3D kind="hexapod" />;
      case 'robot-rover': return <Robot3D kind="rover" />;
      case 'robot-arm': return <Robot3D kind="arm" />;
      case 'binary': return <BinaryWidget />;
      case 'gates': return <GatesWidget />;
      case 'logic-circuits': return <LogicCircuitsWidget />;
      case 'logic-seq': return <LogicCircuitsWidget initial="sr" />;
      case 'physics-hexapod': return <Physics />;
    }
  })();
  return <Suspense fallback={<div className="widget loading">Loading 3D…</div>}>{w}</Suspense>;
}
