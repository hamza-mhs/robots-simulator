#pragma once
#include "Arduino.h"
// Like the AVR Servo library: write() before attach() sets the angle the first pulse will use.
class Servo {
  int pin_ = -1, deg_ = 90;
 public:
  uint8_t attach(int p) { pin_ = p; stub::pin[p] = "servo:" + std::to_string(deg_); return 0; }
  void detach() { pin_ = -1; } // pulses stop; the line is left where the last pulse ended (low)
  void write(int d) { deg_ = d < 0 ? 0 : d > 180 ? 180 : d; if (pin_ >= 0) stub::pin[pin_] = "servo:" + std::to_string(deg_); }
  bool attached() { return pin_ >= 0; }
};
