import { useEffect, useRef, useState } from 'react';
import { Card } from './Calc';

interface VM { pc: number; t: number; pin13: number; pwm9: number; vars: Record<string, number>; serial: string[]; btn: boolean; pot: number; waitUntil: number }
interface Line { code: string; run?: (s: VM) => number | void; wait?: number }

const PROGRAMS: Record<string, { title: string; lines: Line[]; loopStart: number; inputs: ('btn' | 'pot')[] }> = {
  blink: {
    title: 'Blink', loopStart: 5, inputs: [],
    lines: [
      { code: 'void setup() {' },
      { code: '  pinMode(13, OUTPUT);' },
      { code: '}' },
      { code: '' },
      { code: 'void loop() {' },
      { code: '  digitalWrite(13, HIGH);', run: s => { s.pin13 = 1; } },
      { code: '  delay(1000);', wait: 1000 },
      { code: '  digitalWrite(13, LOW);', run: s => { s.pin13 = 0; } },
      { code: '  delay(1000);', wait: 1000 },
      { code: '}', run: () => 5 },
    ],
  },
  button: {
    title: 'Button with INPUT_PULLUP', loopStart: 5, inputs: ['btn'],
    lines: [
      { code: 'void setup() {' },
      { code: '  pinMode(2, INPUT_PULLUP);' },
      { code: '  pinMode(13, OUTPUT);' },
      { code: '}' },
      { code: 'void loop() {' },
      { code: '  int s = digitalRead(2);   // pressed → LOW', run: v => { v.vars.s = v.btn ? 0 : 1; } },
      { code: '  if (s == LOW) {', run: v => (v.vars.s === 0 ? undefined : 9) },
      { code: '    digitalWrite(13, HIGH);', run: v => { v.pin13 = 1; } },
      { code: '  } else {', run: () => 10 },
      { code: '    digitalWrite(13, LOW);', run: v => { v.pin13 = 0; } },
      { code: '  }' },
      { code: '}', run: () => 5 },
    ],
  },
  analog: {
    title: 'Pot → PWM brightness', loopStart: 3, inputs: ['pot'],
    lines: [
      { code: 'void setup() { Serial.begin(9600); }' },
      { code: '' },
      { code: 'void loop() {' },
      { code: '  int raw = analogRead(A0);          // 0..1023', run: v => { v.vars.raw = Math.round(v.pot * 1023); } },
      { code: '  int b = map(raw, 0, 1023, 0, 255);', run: v => { v.vars.b = Math.floor((v.vars.raw * 255) / 1023); } },
      { code: '  analogWrite(9, b);                 // PWM', run: v => { v.pwm9 = v.vars.b; } },
      { code: '  Serial.println(raw);', run: v => { v.serial = [...v.serial.slice(-5), String(v.vars.raw)]; } },
      { code: '  delay(100);', wait: 100 },
      { code: '}', run: () => 3 },
    ],
  },
};

const fresh = (): VM => ({ pc: 0, t: 0, pin13: 0, pwm9: 0, vars: {}, serial: [], btn: false, pot: 0.5, waitUntil: 0 });

export default function ArduinoWidget({ program }: { program: 'blink' | 'button' | 'analog' }) {
  const prog = PROGRAMS[program];
  const vm = useRef<VM>(fresh());
  const [, force] = useState(0);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1);

  const stepOnce = () => {
    const s = vm.current;
    if (s.t < s.waitUntil) { s.t = s.waitUntil; }
    const line = prog.lines[s.pc];
    let next = s.pc + 1;
    const r = line.run?.(s);
    if (typeof r === 'number') next = r;
    if (line.wait) s.waitUntil = s.t + line.wait;
    s.t += 0.0625; // one line ≈ a few CPU cycles at 16 MHz, negligible
    s.pc = next >= prog.lines.length ? prog.loopStart : next;
    while (!prog.lines[s.pc].code.trim()) s.pc = (s.pc + 1) % prog.lines.length;
    force(n => n + 1);
  };

  useEffect(() => {
    if (!running) return;
    let raf = 0, last = performance.now();
    const f = (now: number) => {
      const dt = (now - last) * speed; last = now;
      const s = vm.current;
      const target = s.t + dt;
      let guard = 0;
      while (guard++ < 200) {
        if (s.t < s.waitUntil) { if (target < s.waitUntil) { s.t = target; break; } s.t = s.waitUntil; }
        stepOnce();
      }
      force(n => n + 1);
      raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, speed]);

  const s = vm.current;
  const waiting = s.t < s.waitUntil;
  return (
    <Card title={`Arduino Uno: ${prog.title}`} foot="A simplified line-by-line model of what the Uno does. Live code on the breadboard arrives in Milestone 2.">
      <div className="ard">
        <pre className="ard-code">
          {prog.lines.map((l, i) => (
            <div key={i} className={'ard-line' + (i === s.pc ? (waiting ? ' wait' : ' cur') : '')}>
              <span className="ln">{i + 1}</span>{l.code || ' '}
            </div>
          ))}
        </pre>
        <div className="ard-board">
          <div className="ard-uno">
            <span className="ard-chip">ATmega328P</span>
            <div className="ard-pin"><span>D13</span><i className={'ard-led' + (s.pin13 ? ' on' : '')} /><b>{s.pin13 ? 'HIGH 5 V' : 'LOW 0 V'}</b></div>
            {program === 'analog' && <div className="ard-pin"><span>D9 ~</span><i className="ard-led amber" style={{ opacity: 0.12 + (s.pwm9 / 255) * 0.88, boxShadow: `0 0 ${s.pwm9 / 12}px #ffb347` }} /><b>PWM {s.pwm9}</b></div>}
            {prog.inputs.includes('btn') && (
              <div className="ard-pin"><span>D2</span>
                <button className={'ard-btn' + (s.btn ? ' down' : '')} onPointerDown={() => { s.btn = true; force(n => n + 1); }} onPointerUp={() => { s.btn = false; force(n => n + 1); }} onPointerLeave={() => { s.btn = false; }}>hold</button>
                <b>{s.btn ? 'LOW (pressed)' : 'HIGH (pull-up)'}</b>
              </div>
            )}
            {prog.inputs.includes('pot') && (
              <div className="ard-pin"><span>A0</span>
                <input type="range" min={0} max={1} step={0.001} value={s.pot} onChange={e => { s.pot = +e.target.value; force(n => n + 1); }} />
                <b>{(s.pot * 5).toFixed(2)} V</b>
              </div>
            )}
          </div>
          <div className="ard-vars">
            <div><span>millis()</span><b>{Math.floor(s.t)}</b></div>
            {Object.entries(s.vars).map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
            {waiting && <div className="ard-wait">delay(): CPU blocked {Math.ceil(s.waitUntil - s.t)} ms</div>}
          </div>
          {program === 'analog' && <pre className="ard-serial">{s.serial.join('\n') || 'Serial monitor'}</pre>}
        </div>
      </div>
      <div className="ard-ctrl">
        <button onClick={() => { setRunning(false); stepOnce(); }}>Step line</button>
        <button className="primary" onClick={() => setRunning(r => !r)}>{running ? 'Pause' : 'Run'}</button>
        <button className="ghost" onClick={() => { vm.current = fresh(); setRunning(false); force(n => n + 1); }}>Reset</button>
        <div className="seg">{[0.25, 1, 4].map(x => <button key={x} className={speed === x ? 'on' : ''} onClick={() => setSpeed(x)}>{x}×</button>)}</div>
      </div>
    </Card>
  );
}
