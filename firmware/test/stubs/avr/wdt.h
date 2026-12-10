#pragma once
#define WDTO_1S 6
namespace stub { extern int wdtResets; extern int wdtEnabled; }
inline void wdt_enable(int) { stub::wdtEnabled = 1; }
inline void wdt_disable() { stub::wdtEnabled = 0; }
inline void wdt_reset() { stub::wdtResets++; }
