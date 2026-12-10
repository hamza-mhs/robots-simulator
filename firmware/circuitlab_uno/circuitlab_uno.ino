// CircuitLab "Uno sensor starter" firmware: light sensor on A0, LED on D6, hobby servo on D9.
//
// It does one thing: speak CLDP/1 (cldp.h) over USB serial at 115200 baud so the CircuitLab web app can
// read the sensor and, only after you press ARM, drive the LED and the servo. It never runs code sent
// to it; it only accepts named operations on the pins declared below, inside their declared ranges.
//
// Safety, in layers:
//   - outputs start safe (LED off, servo unpowered pulses-off) and return there on STOP, on disarm,
//     and when the app's heartbeat stops for 500 ms (tab closed, cable pulled, laptop asleep);
//   - the AVR hardware watchdog resets the board if this loop ever hangs for 1 s; after a reset every
//     pin is an input again, so outputs are off;
//   - commands from any other app session are refused while one session holds the board.
//
// Why D6 for the LED, not D9: on an Uno the Servo library takes Timer1, which disables analogWrite()
// on BOTH D9 and D10. D6 is driven by Timer0, so it dims properly next to a servo.
//
// Wiring (see the manifest in the app, src/hardware/manifests.ts):
//   A0  — LDR from 5V to A0, 10 kΩ from A0 to GND (brighter light → higher reading)
//   D6  — 220 Ω → LED anode, LED cathode → GND
//   D9  — servo signal (orange/yellow); servo red → 5V, brown/black → GND. A small SG90 only: the Uno's
//         USB port is fused at 500 mA, and a stalled servo draws several hundred mA (figures vary by
//         maker; measure yours). Anything bigger needs its own 5–6 V supply with the grounds joined.
#include <Servo.h>
#include <EEPROM.h>
#include <avr/wdt.h>
#include "cldp.h"

#define FW_VERSION "cl-uno-1.0.0"

// The servo range is deliberately 15–165°, not 0–180°: cheap servos hit their end stops before 0/180
// and stall there, drawing their full stall current.
static const cldp::Cap CAPS[] = {
  {"A0", cldp::IN, 0, 1023, "ldr"},
  {"D6", cldp::PWM, 0, 255, "led"},
  {"D9", cldp::SERVO, 15, 165, "servo"},
};
static const uint8_t PINS[] = {A0, 6, 9};
static const uint8_t NCAPS = sizeof(CAPS) / sizeof(CAPS[0]);
static Servo servos[NCAPS];
static char devId[11] = "UNO-000000";

static void clWrite(const char *line) { Serial.write(line); }

static void clApply(uint8_t i, int16_t v) {
  switch (CAPS[i].mode) {
    case cldp::PWM: analogWrite(PINS[i], v); break;
    case cldp::DIGITAL: digitalWrite(PINS[i], v ? HIGH : LOW); break;
    case cldp::SERVO:
      if (v < 0) {
        servos[i].detach();          // no more pulses: the servo goes limp instead of holding
        digitalWrite(PINS[i], LOW);
      } else {
        servos[i].write(v);          // set the angle first, so the first pulse after attach is this angle
        if (!servos[i].attached()) servos[i].attach(PINS[i]);
      }
      break;
    default: break;
  }
}

static uint16_t clRead(uint8_t i) { return (uint16_t)analogRead(PINS[i]); }

cldp::Device cl(CAPS, NCAPS, devId, "uno", FW_VERSION, cldp::Io{clWrite, clApply, clRead});

// A per-board id, made once and kept in EEPROM bytes 0–4, so the app can tell two Unos apart.
// It is an identifier, not a secret: the noise of a floating analog pin is good enough for that.
static void loadId() {
  if (EEPROM.read(0) != 'C' || EEPROM.read(1) != 'L') {
    uint32_t s = micros();
    for (uint8_t k = 0; k < 32; k++) s = s * 33u + (uint32_t)analogRead(A5) + micros();
    for (uint8_t k = 0; k < 3; k++) EEPROM.update(2 + k, (uint8_t)(s >> (8 * k)));
    EEPROM.update(0, 'C');
    EEPROM.update(1, 'L');
  }
  static const char H[] = "0123456789ABCDEF";
  for (uint8_t k = 0; k < 3; k++) {
    uint8_t b = EEPROM.read(2 + k);
    devId[4 + 2 * k] = H[b >> 4];
    devId[5 + 2 * k] = H[b & 15];
  }
}

void setup() {
  wdt_disable();
  for (uint8_t i = 0; i < NCAPS; i++) {
    if (CAPS[i].mode == cldp::IN) pinMode(PINS[i], INPUT);
    else { pinMode(PINS[i], OUTPUT); digitalWrite(PINS[i], LOW); }
  }
  loadId();
  Serial.begin(115200);
  cl.boot(millis());
  wdt_enable(WDTO_1S);
}

void loop() {
  wdt_reset();
  // At most 64 bytes per pass, so a flood of input can never starve the watchdog and telemetry below.
  for (uint8_t n = 0; n < 64 && Serial.available() > 0; n++) cl.feed((char)Serial.read());
  cl.tick(millis());
}
