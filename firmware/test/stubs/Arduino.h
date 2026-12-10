// Minimal Arduino API for compiling the sketch on a PC (firmware/test). Records what the sketch does
// to each pin so the harness can print it. Not an emulator: timing and electrical behaviour are not modelled.
#pragma once
#include <stdint.h>
#include <string.h>
#include <string>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
enum { A0 = 14, A1, A2, A3, A4, A5 };
namespace stub {
extern uint32_t ms;
// What each pin is doing, electrically: "low", "high", "pwm:<0-255>", "servo:<deg>" (pulses), "" = untouched.
extern std::string pin[20];
extern int mode[20];
extern std::string rx, tx;
}
inline uint32_t millis() { return stub::ms; }
inline uint32_t micros() { return stub::ms * 1000u; }
inline void pinMode(uint8_t p, uint8_t m) { stub::mode[p] = m; }
inline void digitalWrite(uint8_t p, uint8_t v) { stub::pin[p] = v ? "high" : "low"; }
// Like the AVR core: 0 and 255 are plain digital levels.
inline void analogWrite(uint8_t p, int v) { stub::pin[p] = v <= 0 ? "low" : v >= 255 ? "high" : "pwm:" + std::to_string(v); }
// Deterministic "sensor": pin An reads (n*100 + ms) mod 1024. The TS side of the conformance test uses the same.
inline int analogRead(uint8_t p) { return (int)(((p - A0) * 100u + stub::ms) % 1024u); }
struct SerialStub {
  void begin(unsigned long) {}
  int available() { return (int)stub::rx.size(); }
  int read() { if (stub::rx.empty()) return -1; int c = (unsigned char)stub::rx[0]; stub::rx.erase(0, 1); return c; }
  size_t write(const char *s) { stub::tx += s; return strlen(s); }
};
extern SerialStub Serial;
