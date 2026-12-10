import * as THREE from 'three';
import { button, inmp441, max98357, roundTft, speaker } from '../../models/components';
import { screwMesh } from '../../models/mount';
import { box, group } from '../../models/kit';
import { FILAMENT, HEX, PETG } from '../../models/printed';
import type { ProjectDef, RunHooks, WireDef } from '../types';
import { hexBaseWires, hexBuilt, hexNameOf, servoWires } from './hexapod';
import { HEX_PARTS } from './hexShared';
import { L, hideDecor, screenTexture } from './util';

const yTop = HEX.plateT + HEX.plateGap + HEX.plateT, deckY = yTop + 20;

const CHAT: [string, string][] = [
  ['What can you see?', 'Mostly your feet. I am very short.'],
  ['Walk to the door', 'Okay! Walking forward. I will stop if something is close.'],
  ['Tell me a joke', 'Why did the robot cross the road? It was programmed to.'],
  ['How many legs do you have?', 'Six. Three on the ground at all times, so I never fall over.'],
];

const AI_WIRES: WireDef[] = [
  { id: 't-v', from: 'tft.VCC', to: 'esp32.3V3', color: 'red', carries: '3.3 V for the round screen', why: 'This GC9A01 screen runs on 3.3 V, same as the ESP32.', volts: 3.3, amps: 0.03 },
  { id: 't-g', from: 'tft.GND', to: 'esp32.GND2', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
  { id: 't-scl', from: 'tft.SCL', to: 'esp32.D18', color: 'yellow', carries: 'SPI clock', why: 'The screen uses SPI (fast), not I²C: a face animation needs ~30 pictures a second.', volts: 3.3 },
  { id: 't-sda', from: 'tft.SDA', to: 'esp32.D23', color: 'blue', carries: 'SPI data (pixels)', why: 'Labelled SDA on the board, but it is SPI data out (MOSI).', avoid: 'Not I²C, despite the "SDA" name. Do not put it on the I²C bus.', volts: 3.3 },
  { id: 't-dc', from: 'tft.DC', to: 'esp32.D2', color: 'green', carries: 'Data / command select', why: 'Tells the screen whether the next bytes are pixels or an instruction.', volts: 3.3 },
  { id: 't-cs', from: 'tft.CS', to: 'esp32.D15', color: 'white', carries: 'Chip select', why: '"You, screen: listen now."', volts: 3.3 },
  { id: 't-rst', from: 'tft.RST', to: 'esp32.D4', color: 'grey', carries: 'Reset', why: 'Lets the code restart the screen cleanly.', volts: 3.3 },
  { id: 't-bl', from: 'tft.BL', to: 'esp32.D5', color: 'purple', carries: 'Backlight brightness', why: 'A PWM pin dims the screen to save power.', volts: 3.3 },
  { id: 'm-v', from: 'mic.VDD', to: 'esp32.3V3', color: 'red', carries: '3.3 V for the microphone', why: 'The INMP441 is a 3.3 V part.', volts: 3.3, amps: 0.0014 },
  { id: 'm-g', from: 'mic.GND', to: 'esp32.GND', color: 'black', carries: 'Ground (and L/R tied to it)', why: 'L/R to ground = "I am the left channel".', volts: 0 },
  { id: 'm-sck', from: 'mic.SCK', to: 'esp32.D32', color: 'yellow', carries: 'I²S bit clock', why: 'I²S is a bus made for sound: a clock, a left/right select and the data.', volts: 3.3 },
  { id: 'm-ws', from: 'mic.WS', to: 'esp32.D33', color: 'green', carries: 'I²S word select', why: 'Flips once per sample: left, right, left…', volts: 3.3 },
  { id: 'm-sd', from: 'mic.SD', to: 'esp32.D35', color: 'white', carries: 'Sound samples (mic → ESP32)', why: 'GPIO35 is input-only, which is all a microphone needs.', volts: 3.3 },
  { id: 'a-v', from: 'amp.VIN', to: 'buck.OUT+', color: 'red', carries: '5 V for the amplifier', why: 'Louder from 5 V, and kept off the servo supply so the voice doesn\'t crackle.', avoid: 'Not from the ESP32\'s 3.3 V pin: the amp can pull 0.6 A on loud bits.', volts: 5, amps: 0.6 },
  { id: 'a-g', from: 'amp.GND', to: 'buck.OUT-', color: 'black', carries: 'Ground', why: 'Shared ground.', volts: 0 },
  { id: 'a-bclk', from: 'amp.BCLK', to: 'esp32.D26', color: 'yellow', carries: 'I²S bit clock (to the amp)', why: 'A second I²S bus just for the speaker.', volts: 3.3 },
  { id: 'a-lrc', from: 'amp.LRC', to: 'esp32.D25', color: 'green', carries: 'I²S word select', why: 'Left/right select for the amp.', volts: 3.3 },
  { id: 'a-din', from: 'amp.DIN', to: 'esp32.D27', color: 'blue', carries: 'Sound samples (ESP32 → amp)', why: 'The amp turns these numbers into speaker movement.', volts: 3.3 },
  { id: 'b-s', from: 'talkBtn.S', to: 'esp32.D13', color: 'orange', carries: 'Push-to-talk button', why: 'Pressed = pin pulled to ground = "listen now".', volts: 3.3 },
  { id: 'b-g', from: 'talkBtn.GND', to: 'esp32.GND', color: 'black', carries: 'Ground', why: 'The button connects the pin to this.', volts: 0 },
];

export const aiHexapod: ProjectDef = {
  id: 'ai-hexapod', name: 'Talking hexapod with a face', tagline: 'The 18-servo hexapod gets a round screen face, a microphone and a speaker. Hold the button, ask something, and it answers using an AI model.',
  category: 'AI robots', level: 'Advanced', time: '3–4 weekends', brain: 'ESP32 + a cloud AI', sensors: ['Microphone', 'IMU (tilt)', 'Round screen', 'Speaker'],
  honest: 'The AI does not run on the robot. The ESP32 records your voice and sends it over Wi-Fi to a small program on your laptop, which calls a speech-to-text + LLM + text-to-speech service and sends audio back. Expect 2–5 seconds of "thinking", an API key, and a small cost per question. The answers here are pre-written so the simulator works offline.',
  howItWorks: [
    'Hold the button and talk. The tiny microphone turns your voice into numbers (16,000 a second).',
    'The ESP32 sends those numbers over Wi-Fi to a helper program on your laptop.',
    'The laptop asks an AI service: turn the sound into words, think of a reply, turn the reply into sound.',
    'The reply comes back; the ESP32 plays it through the amplifier and speaker, and animates the mouth on the round screen.',
    'If the reply contains a command ("walk"), the robot walks. Legs work exactly like the plain hexapod.',
  ],
  sequence: [['You', 'Button', 'hold to talk'], ['Mic', 'ESP32', 'I²S: 16 000 samples/s for 4 s'], ['ESP32', 'Laptop', 'Wi-Fi: POST the WAV'], ['Laptop', 'AI service', 'speech → text → reply → speech'], ['AI service', 'Laptop', 'reply audio'], ['Laptop', 'ESP32', 'WAV + X-Command'], ['ESP32', 'Screen', 'SPI: mouth frames'], ['ESP32', 'Amp + speaker', 'I²S: play reply']],
  build: () => {
    const b = hexBuilt();
    hideDecor(b.asm, ['head', 'hcsr04']);
    const body = b.asm.parts.find(p => p.key === 'plateBottom')!.obj.parent!;
    // face plate standing on the top plate; a slot lets the screen's header pins through to the back
    const fs = new THREE.Shape(); fs.moveTo(-25, yTop); fs.lineTo(25, yTop); fs.lineTo(25, yTop + 50); fs.lineTo(-25, yTop + 50); fs.closePath();
    { const h = new THREE.Path(); h.moveTo(-19.5, yTop + 15); h.lineTo(-14.5, yTop + 15); h.lineTo(-14.5, yTop + 39); h.lineTo(-19.5, yTop + 39); h.closePath(); fs.holes.push(h); }
    const fg = new THREE.ExtrudeGeometry(fs, { depth: 4, bevelEnabled: false }); fg.rotateY(Math.PI / 2); fg.translate(56, 0, 0); // shape x → world −z
    const plate = new THREE.Mesh(fg, PETG(FILAMENT.leg)); plate.castShadow = true; b.asm.add(body, 'faceMount', plate, 12, [60, 40, 0], 'faceMount');
    const tft = roundTft(); tft.rotation.z = -Math.PI / 2; tft.position.set(60, yTop + 27, 0); b.asm.add(body, 'roundTft', tft, 12, [90, 40, 0], 'tft');
    const mc = inmp441(); mc.position.set(58, yTop + 50 + 6, 0); b.asm.add(body, 'inmp441', mc, 13, [30, 60, 0], 'mic');
    // rear shelf: same level as the deck, with a tongue that slides under the deck's back edge and two M3 screws up into it
    const shelf = group('shelf', box(31, 2.4, 48, PETG(FILAMENT.deck), [-64.5, deckY + 1.2, 0], 1), box(9, 2.4, 20, PETG(FILAMENT.deck), [-44.5, deckY - 1.2, 0], 0.6)); b.asm.add(body, 'shelf', shelf, 13, [-50, 40, 0], 'shelf');
    [-6, 6].forEach((z, k) => { const sc = screwMesh(6, 'M3', 0x2b2d31, true); sc.rotation.x = Math.PI; sc.position.set(-44.5, deckY - 2.4, z); b.asm.add(body, 'm3screw', sc, 13, [-50, 20, 0], 'shelf.screw' + k); });
    const amp = max98357(); amp.position.set(-66, deckY + 2.4 + 6, -12); b.asm.add(body, 'max98357', amp, 13, [-60, 60, -20], 'amp');
    const sp = speaker(26); sp.position.set(-66, deckY + 2.4, 11); b.asm.add(body, 'speaker', sp, 13, [-60, 60, 20], 'speaker');
    const bt = button(); bt.position.set(20, deckY + 2.4 + 6, -16); b.asm.add(body, 'button', bt, 13, [0, 60, -20], 'talkBtn');
    const face = screenTexture(tft.userData.screen as THREE.Mesh, 256, 256);
    const base = b.run;
    let talkN = 0, t0 = -99, q = 0, blink = 0;
    const draw = (mode: 'idle' | 'listen' | 'think' | 'talk', t: number) => {
      const { g, tex } = face; g.fillStyle = '#05070a'; g.fillRect(0, 0, 256, 256);
      const blinkK = mode === 'idle' && (blink % 3.2) > 3.05 ? 0.1 : 1;
      g.fillStyle = mode === 'think' ? '#9fb4ff' : '#7df0ff';
      for (const x of [88, 168]) { g.beginPath(); g.ellipse(x, 104, 22, 30 * blinkK, 0, 0, Math.PI * 2); g.fill(); }
      if (mode === 'listen') { g.strokeStyle = `rgba(125,240,255,${0.4 + 0.4 * Math.sin(t * 8)})`; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 116, 0, Math.PI * 2); g.stroke(); }
      if (mode === 'think') for (let k = 0; k < 3; k++) { g.globalAlpha = 0.3 + 0.7 * ((Math.floor(t * 3) % 3) === k ? 1 : 0); g.beginPath(); g.arc(104 + k * 24, 180, 8, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
      if (mode === 'talk') { const o = 6 + Math.abs(Math.sin(t * 13) * Math.sin(t * 5)) * 22; g.beginPath(); g.ellipse(128, 180, 30, o, 0, 0, Math.PI * 2); g.fill(); }
      if (mode === 'idle') { g.strokeStyle = '#7df0ff'; g.lineWidth = 6; g.beginPath(); g.arc(128, 160, 28, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
      tex.needsUpdate = true;
    };
    draw('idle', 0);
    const run: RunHooks = {
      controls: [{ id: 'talk', label: 'Ask it something', kind: 'button', value: 0 }, ...(base.controls ?? []).map(c => c.id === 'walk' ? { ...c, value: 0 } : c)],
      rest: () => { base.rest?.(); t0 = -99; draw('idle', 0); },
      frame: (s) => {
        blink += s.dt;
        if (s.params.talk !== talkN) { talkN = s.params.talk; t0 = s.t; q = (q + 1) % CHAT.length; }
        const e = s.t - t0, [ask, ans] = CHAT[q];
        const walkCmd = q === 1 && e > 5 && e < 14;
        const r = base.frame({ ...s, params: { ...s.params, walk: s.params.walk || walkCmd ? 1 : 0 } });
        if (e < 2.4) { draw('listen', s.t); return { status: `Listening… "${ask}"`, load: 0.5 }; }
        if (e < 5) { draw('think', s.t); return { status: 'Thinking (waiting for the AI over Wi-Fi)…', load: 0.45 }; }
        if (e < 9) { draw('talk', s.t); return { status: `"${ans}"`, load: 0.9 }; }
        draw('idle', s.t);
        return t0 < 0 ? { status: 'Press "Ask it something" to talk to it', load: r.load } : r;
      },
    };
    return { ...b, run };
  },
  parts: {
    ...HEX_PARTS,
    roundTft: { logic: 3.3, name: '1.28" round screen (GC9A01)', cat: 'screen', what: 'A small round colour screen, 240 × 240 pixels.', why: 'It\'s the face: eyes blink, a ring glows while listening, the mouth moves while talking.', without: 'It still works, but you can\'t tell if it\'s listening or thinking.', spot: 'On the front, where a face goes.', specs: [['Bus', 'SPI (fast)'], ['Power', '3.3 V']], amps: 0.03, rail: '3v3' },
    inmp441: { logic: 3.3, name: 'INMP441 microphone', cat: 'sensor', what: 'A digital microphone that sends sound as numbers.', why: 'Digital (I²S) means no noise from the servo wires gets into your voice.', without: 'It can\'t hear you.', spot: 'On top of the face, away from the noisy servos and speaker.', specs: [['Bus', 'I²S'], ['Power', '3.3 V']], amps: 0.0014, rail: '3v3' },
    max98357: { logic: 3.3, tol5: true, vin: [2.5, 5.5], peakAmps: 0.7, name: 'MAX98357A amplifier', cat: 'power', what: 'Turns sound numbers into a signal strong enough to move a speaker.', why: 'The ESP32 pins are far too weak to drive a speaker directly.', without: 'Silence.', specs: [['Bus', 'I²S'], ['Output', '~3 W into 4 Ω']], amps: 0.02, runAmps: 0.4, rail: 'logic' },
    speaker: { name: 'Small speaker (28 mm)', cat: 'hardware', what: 'A paper cone pushed by a magnet.', why: 'Its voice.', without: 'Silence.', spot: 'At the back, facing up, as far from the mic as possible so it doesn\'t hear itself.' },
    button: { name: 'Push-to-talk button', cat: 'hardware', what: 'A tiny push button.', why: 'You decide when it listens. Simpler and more private than "always listening".', without: 'You\'d need wake-word detection, which is much harder.' },
    faceMount: { name: 'Face plate', cat: 'printed', what: 'Printed upright plate.', why: 'Holds the round screen at the front.', without: 'No face.', printed: { material: 'PETG', infill: '30%', time: '40 m' } },
    shelf: { name: 'Speaker shelf', cat: 'printed', what: 'Printed shelf on the back of the deck.', why: 'Room for the amp and speaker.', without: 'Nowhere to put them.', printed: { material: 'PETG', infill: '25%', time: '30 m' } },
  },
  nameOf: hexNameOf,
  rails: [
    { id: 'batt', name: 'Battery (2S LiPo)', volts: 7.4, capA: 37, from: '', kind: 'battery', cells: 2, mAh: 1500 },
    { id: 'servo', name: 'Servo power (UBEC)', volts: 6, capA: 5, from: 'batt', kind: 'ubec', peakA: 7, vinMax: 25 },
    { id: 'logic', name: 'Logic 5 V (buck)', volts: 5, capA: 2, from: 'batt', kind: 'buck', vinMax: 28 },
    { id: '3v3', name: '3.3 V (ESP32 regulator)', volts: 3.3, capA: 0.6, from: 'logic', kind: 'linear', dropout: 1.1 },
  ],
  wires: [...hexBaseWires.filter(w => !w.id.startsWith('so-')), ...servoWires, ...AI_WIRES],
  steps: [
    { title: 'Start from the walking hexapod', say: 'Build the 18-servo hexapod body, legs, power and servo boards first (see that project).', why: 'Walking is the hard part. The AI is added on top without touching it.', add: ['plateBottom', 'servo.*.coxa', 'm2screw', 'hornScrew', 'standoff21', 'plateScrewB.*', 'plateTop', 'plateScrew.*', 'horn', 'coxa', 'servo.*.femur', 'femur', 'servo.*.tibia', 'tibia', 'foot', 'lipo', 'strap', 'rocker', 'ubec', 'buck', 'pca9685'] },
    { title: 'Power and servo boards', say: 'Battery → switch → 6 V for servos and 5 V for the brain. Two servo boards get 6 V.', why: 'Same as the hexapod: noisy servos get their own supply.', wires: ['bat-sw', 'sw-ubec', 'sw-buck', 'bat-ubec-g', 'bat-buck-g', 'ubec-a', 'ubec-a-g', 'ubec-b', 'ubec-b-g'] },
    { title: 'Brain, bus and servos', say: 'ESP32 on the deck, the I²C bus to both boards and the tilt sensor, all 18 servos plugged in.', why: 'This is the plain hexapod, finished.', add: ['standoff20', 'deck', 'esp32', 'mpu6050'], wires: ['buck-vin', 'buck-gnd', 'esp-vcc-a', 'esp-gnd-a', 'sda-a', 'scl-a', 'a-b-vcc', 'a-b-gnd', 'a-b-sda', 'a-b-scl', 'imu-vcc', 'imu-gnd', 'imu-sda', 'imu-scl', ...servoWires.map(w => w.id)] },
    { title: 'A face', say: 'A round screen on a printed plate at the front: power, then five SPI wires.', why: 'SPI is much faster than I²C, fast enough to animate a face smoothly.', careful: 'The pin marked SDA on this screen is SPI data, not I²C. Keep it off the servo-board bus.', add: ['faceMount', 'tft'], wires: ['t-v', 't-g', 't-scl', 't-sda', 't-dc', 't-cs', 't-rst', 't-bl'], code: [[4, 4], [7, 7], [14, 20], [23, 24]] },
    { title: 'Ears', say: 'The INMP441 microphone sits on top of the face: power plus three I²S wires.', why: 'It\'s digital, so motor noise can\'t sneak into the recording.', careful: 'Tie L/R to ground, or it sends silence.', add: ['mic'], wires: ['m-v', 'm-g', 'm-sck', 'm-ws', 'm-sd'], code: [[8, 8], [25, 26]] },
    { title: 'Voice', say: 'The amplifier and speaker go on a shelf at the back. The amp takes 5 V from the buck and three I²S wires.', why: 'Far from the mic, so the robot doesn\'t hear itself talk.', careful: 'Power the amp from 5 V, not from the ESP32\'s 3.3 V pin.', add: ['shelf', 'amp', 'speaker'], wires: ['a-v', 'a-g', 'a-bclk', 'a-lrc', 'a-din'], code: [[27, 28]] },
    { title: 'Push to talk', say: 'One button between pin 13 and ground.', why: 'It only listens while you hold it: simple, and nothing is recorded by accident.', add: ['talkBtn'], wires: ['b-s', 'b-g'], code: [[9, 9], [29, 29], [36, 36]] },
    { title: 'Wi-Fi and the helper program', say: 'Put your Wi-Fi name and your laptop\'s address in the code, start the helper program on the laptop, upload.', why: 'The ESP32 is too small to run an AI model. The laptop (and an AI service) does the thinking.', careful: 'Keep the API key on the laptop, never in the robot\'s code.', power: true, code: [[10, 12], [30, 31]] },
    { title: 'Talk to it', say: 'Hold the button, ask a question, let go. The face listens, thinks, then talks.', why: 'Record → send → wait → play. The wait is the AI working far away.', power: true, code: [[37, 51]] },
  ],
  code: {
    file: 'talking_hexapod.ino', lines: [
      L('#include <WiFi.h>', 'Connects to your Wi-Fi.'),
      L('#include <HTTPClient.h>', 'Sends the recording to the laptop and gets the answer.'),
      L('#include <ESP_I2S.h>', 'Sound in and out (ESP32 Arduino core 3.x).'),
      L('#include <TFT_eSPI.h>', 'Draws on the round screen. Set GC9A01 + these pins in its User_Setup.h.'),
      L('#include "legs.h"', 'The walking code from the hexapod project, unchanged.'),
      L(''),
      L('TFT_eSPI tft;'),
      L('I2SClass mic, spk;', 'Two separate sound buses: one in, one out.'),
      L('const int BTN = 13;'),
      L('const char* WIFI = "your-wifi";', 'Your network name…'),
      L('const char* PASS = "your-password";', '…and password.'),
      L('const char* HELPER = "http://192.168.1.50:8000/talk";', 'Your laptop\'s address, running the helper program.'),
      L(''),
      L('void face(int mode) {', '0 idle · 1 listening · 2 thinking · 3 talking.'),
      L('  tft.fillScreen(TFT_BLACK);'),
      L('  tft.fillEllipse(80, 100, 18, 26, TFT_CYAN);', 'Left eye.'),
      L('  tft.fillEllipse(160, 100, 18, 26, TFT_CYAN);', 'Right eye.'),
      L('  if (mode == 1) tft.drawCircle(120, 120, 116, TFT_CYAN);', 'A ring = "I\'m listening".'),
      L('  if (mode == 3) tft.fillEllipse(120, 170, 26, 12, TFT_CYAN);', 'An open mouth while talking.'),
      L('}'),
      L(''),
      L('void setup() {'),
      L('  tft.init();', 'Start the screen.'),
      L('  face(0);'),
      L('  mic.setPins(32, 33, -1, 35);', 'Bit clock 32, word select 33, no output, data IN on 35.'),
      L('  mic.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO);', '16,000 samples a second is plenty for speech.'),
      L('  spk.setPins(26, 25, 27);', 'Bit clock 26, word select 25, data OUT on 27.'),
      L('  spk.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO);'),
      L('  pinMode(BTN, INPUT_PULLUP);', 'Pin reads HIGH until the button pulls it to ground.'),
      L('  WiFi.begin(WIFI, PASS);'),
      L('  while (WiFi.status() != WL_CONNECTED) delay(200);', 'Wait until we\'re online.'),
      L('  legsBegin();', 'Stand up (from legs.h).'),
      L('}'),
      L('void loop() {'),
      L('  legsUpdate();', 'Keep walking (or standing) smoothly.'),
      L('  if (digitalRead(BTN) == HIGH) return;', 'Not pressed? Nothing else to do.'),
      L('  face(1);'),
      L('  size_t len; uint8_t* wav = mic.recordWAV(4, &len);', 'Record 4 seconds as a WAV file in memory.'),
      L('  face(2);'),
      L('  HTTPClient http; http.begin(HELPER);'),
      L('  const char* keys[] = {"X-Command"}; http.collectHeaders(keys, 1);', 'Ask HTTPClient to keep this one reply header.'),
      L('  http.addHeader("Content-Type", "audio/wav");'),
      L('  int code = http.POST(wav, len);', 'Send it. The laptop does speech-to-text, the LLM, and text-to-speech.'),
      L('  free(wav);', 'Give the memory back.'),
      L('  if (code == 200) {'),
      L('    int n = http.getSize(); uint8_t* out = (uint8_t*)malloc(n);', 'Room for the answer (WAV bytes).'),
      L('    http.getStreamPtr()->readBytes(out, n);'),
      L('    if (http.header("X-Command") == "walk") walking = true;', 'The helper adds this header when you asked it to walk.'),
      L('    face(3); spk.playWAV(out, n); free(out);', 'Talk!'),
      L('  }'),
      L('  http.end(); face(0);'),
      L('}'),
    ],
  },
  breaks: [
    { title: 'Long silence before the answer', see: '3–6 seconds of "thinking".', why: 'Your voice goes to the laptop, then to an AI service on the internet, and back.', fix: 'Normal. Shorter questions and a faster model help a little.' },
    { title: 'Crackly voice when walking', see: 'Buzz in the speaker while legs move.', why: 'Servo current makes the supply noisy.', fix: 'Amp on the clean 5 V buck, never on servo power.' },
    { title: 'It hears itself', see: 'Echoes and garbage replies.', why: 'Speaker too close to the mic.', fix: 'Mic at the front, speaker at the back, and only record while the button is held.' },
    { title: 'Out of memory', see: 'ESP32 reboots when recording.', why: '4 s of 16-bit sound is 128 KB, a lot for an ESP32.', fix: 'Shorter recordings, or an ESP32 with PSRAM (WROVER / S3).' },
    { title: 'API key in the robot', see: 'Someone finds it in your code on GitHub.', why: 'Anything in the firmware can be read back out.', fix: 'Key on the laptop helper only.' },
  ],
};
