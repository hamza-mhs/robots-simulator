#pragma once
#include <stdint.h>
namespace stub { extern uint8_t eeprom[1024]; }
struct EEPROMStub {
  uint8_t read(int a) { return stub::eeprom[a]; }
  void update(int a, uint8_t v) { stub::eeprom[a] = v; }
};
extern EEPROMStub EEPROM;
