// Runs firmware/circuitlab_uno on a PC against a script on stdin (used by tests/firmware-conformance.test.ts).
//   B <ms>     power on at <ms>: setup()
//   F <text>   bytes <text> + "\n" arrive on serial, then loop() until they are consumed
//   P <text>   the same without the newline (a partial line)
//   T <ms>     time is now <ms>; loop() once
//   S          print "#S armed=<0|1> bound=<sid>", each output pin's state (see stubs/Arduino.h), and whether the AVR watchdog is on
//   E blank    (before B) start with an erased EEPROM, so the sketch makes a new board id
// Everything the sketch writes to serial is printed as it happens.
#include <stdio.h>
#include <stdlib.h>
#include <iostream>
#include "Arduino.h"
#include "EEPROM.h"
#include "../circuitlab_uno/cldp.h"

namespace stub {
uint32_t ms = 0; std::string pin[20]; int mode[20]; std::string rx, tx; uint8_t eeprom[1024]; int wdtResets = 0, wdtEnabled = 0;
}
SerialStub Serial; EEPROMStub EEPROM;
extern cldp::Device cl;
void setup(); void loop();

static void flush() { if (!stub::tx.empty()) { fputs(stub::tx.c_str(), stdout); stub::tx.clear(); } }
static void run() { do { loop(); flush(); } while (!stub::rx.empty()); }

int main() {
  for (int i = 0; i < 20; i++) stub::mode[i] = 0;
  memset(stub::eeprom, 0xFF, sizeof stub::eeprom);
  stub::eeprom[0] = 'C'; stub::eeprom[1] = 'L'; stub::eeprom[2] = 0xEE; stub::eeprom[3] = 0xFF; stub::eeprom[4] = 0xC0;
  std::string l;
  while (std::getline(std::cin, l)) {
    if (l.empty()) continue;
    char c = l[0]; std::string arg = l.size() > 2 ? l.substr(2) : "";
    if (c == 'E') memset(stub::eeprom, 0xFF, sizeof stub::eeprom);
    else if (c == 'B') { stub::ms = (uint32_t)strtoul(arg.c_str(), 0, 10); setup(); flush(); }
    else if (c == 'F') { stub::rx += arg + "\n"; run(); }
    else if (c == 'P') { stub::rx += arg; run(); }
    else if (c == 'T') { stub::ms = (uint32_t)strtoul(arg.c_str(), 0, 10); run(); }
    else if (c == 'S') {
      printf("#S armed=%d bound=%u", cl.armed ? 1 : 0, cl.bound);
      for (int p = 0; p < 20; p++) if (stub::mode[p] == OUTPUT) printf(" p%d=%s", p, stub::pin[p].c_str());
      printf(" wdt=%d\n", stub::wdtEnabled);
    }
  }
  flush();
  return 0;
}
