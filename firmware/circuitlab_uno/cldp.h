// CircuitLab Device Protocol v1 (CLDP/1), device side.
//
// Plain C++11: no Arduino calls, no heap, no String. The same file runs on an ATmega328P (2 KB RAM) and
// in the host test harness (firmware/test), where tests/firmware-conformance.test.ts feeds it the same
// inputs as the TypeScript reference device (src/hardware/device.ts) and requires byte-identical output.
//
// Frame:  $CL1,<TYPE>,<seq>,<ms>[,key=value]*<CRC>\n
//   CRC-16/CCITT-FALSE over the text between '$' and '*', 4 upper-case hex digits; at most 160 characters.
//   key [a-z][a-z0-9_]{0,7}; value [A-Za-z0-9._:-/]{0,24}; at most 12 pairs, no duplicates.
//
// Rules for each CMD, in order:
//   1. sid must be 1..65535, digits only                                   else FAULT syntax
//   2. while armed, only the session that armed the device is obeyed       else FAULT session
//   3. seq must be above the last accepted from that sid (4 sids kept)     else FAULT replay
//   4. op: hello | arm | disarm | stop | set | servo                       else FAULT op
//   5. set/servo only while armed                                          else FAULT unarmed
//   6. pin declared for that op, value 0-9999 digits inside its range      else FAULT pin / range
// While armed, no HB from the bound session for WDT_MS: outputs safe, disarmed, FAULT wdt.
#pragma once
#include <stdint.h>
#include <string.h>

namespace cldp {

static const uint8_t MAX_LINE = 160;
static const uint32_t WDT_MS = 500, TEL_MS = 100, HB_MS = 1000;
static const uint8_t MAX_CAPS = 8, MAX_KV = 12, SEEN = 4;

enum Mode : uint8_t { IN, PWM, SERVO, DIGITAL };
struct Cap { const char *pin; Mode mode; uint16_t min, max; const char *what; };
struct Io {
  void (*write)(const char *line);            // one complete frame, ending in '\n'
  void (*apply)(uint8_t cap, int16_t value);  // pwm/digital value; servo degrees; -1 = servo off (no pulses)
  uint16_t (*read)(uint8_t cap);              // an input cap's current reading
};

inline uint16_t crc16(const char *s, uint8_t n) {
  uint16_t c = 0xFFFF;
  for (uint8_t i = 0; i < n; i++) {
    c ^= (uint16_t)((uint8_t)s[i]) << 8;
    for (uint8_t b = 0; b < 8; b++) c = (c & 0x8000) ? (uint16_t)((c << 1) ^ 0x1021) : (uint16_t)(c << 1);
  }
  return c;
}

class Device {
 public:
  bool armed = false;
  uint16_t bound = 0;  // session that armed the device, 0 = none

  Device(const Cap *caps, uint8_t ncaps, const char *dev, const char *board, const char *fw, Io io)
      : caps_(caps), ncaps_(ncaps > MAX_CAPS ? MAX_CAPS : ncaps), dev_(dev), board_(board), fw_(fw), io_(io) {
    for (uint8_t i = 0; i < MAX_CAPS; i++) val_[i] = 0;
  }

  void boot(uint32_t ms) {
    now_ = ms;
    safe();
    armed = false; bound = 0;
    hello();
  }

  // One byte from the host. Lines longer than MAX_LINE are discarded up to their newline.
  void feed(char c) {
    if (c == '\n') {
      if (!skipping_ && len_) { buf_[len_] = 0; line(); }
      len_ = 0; skipping_ = false;
      return;
    }
    if (skipping_) return;
    if (c == '$') len_ = 0;  // a frame starts: drop anything before it
    buf_[len_++] = c;
    if (len_ > MAX_LINE) { len_ = 0; skipping_ = true; }
  }

  // Advance time: watchdog, telemetry, the device's own heartbeat.
  void tick(uint32_t ms) {
    now_ = ms;
    if (armed && ms - lastHb_ > WDT_MS) { safe(); armed = false; bound = 0; fault("wdt", false, 0); }
    if (ms - lastTel_ >= TEL_MS) {
      lastTel_ = ms;
      bool any = false;
      for (uint8_t i = 0; i < ncaps_; i++) if (caps_[i].mode == IN) any = true;
      if (any) {
        begin("TEL");
        for (uint8_t i = 0; i < ncaps_; i++) {
          if (caps_[i].mode != IN) continue;
          char k[4]; uint8_t j = 0;
          for (const char *p = caps_[i].pin; *p && j < 3; p++) k[j++] = (*p >= 'A' && *p <= 'Z') ? (char)(*p + 32) : *p;
          k[j] = 0;
          kvU(k, io_.read(i));
        }
        end();
      }
    }
    if (ms - lastOwnHb_ >= HB_MS) { lastOwnHb_ = ms; begin("HB"); kv("armed", armed ? "1" : "0"); end(); }
  }

  int16_t value(uint8_t cap) const { return val_[cap]; }

 private:
  const Cap *caps_; uint8_t ncaps_;
  const char *dev_, *board_, *fw_;
  Io io_;
  int16_t val_[MAX_CAPS];
  uint32_t now_ = 0, seq_ = 0, lastHb_ = 0, lastTel_ = 0, lastOwnHb_ = 0;
  struct Seen { uint16_t sid; uint32_t seq; } seen_[SEEN];
  uint8_t nseen_ = 0;
  char buf_[MAX_LINE + 1];
  uint8_t len_ = 0;
  bool skipping_ = false;
  char out_[MAX_LINE + 2];
  uint8_t on_ = 0;

  // ---- output -------------------------------------------------------------------------------
  void put(char c) { if (on_ < MAX_LINE - 5) out_[on_++] = c; }
  void puts_(const char *s) { while (*s) put(*s++); }
  void putU(uint32_t v) { char t[11]; uint8_t n = 0; do { t[n++] = (char)('0' + v % 10); v /= 10; } while (v); while (n) put(t[--n]); }
  void begin(const char *type) { on_ = 0; out_[on_++] = '$'; puts_("CL1,"); puts_(type); put(','); putU(++seq_); put(','); putU(now_); }
  void kv(const char *k, const char *v) { put(','); puts_(k); put('='); puts_(v); }
  void kvU(const char *k, uint32_t v) { put(','); puts_(k); put('='); putU(v); }
  void end() {
    uint16_t c = crc16(out_ + 1, (uint8_t)(on_ - 1));
    static const char H[] = "0123456789ABCDEF";
    out_[on_++] = '*';
    for (int8_t s = 12; s >= 0; s -= 4) out_[on_++] = H[(c >> s) & 0xF];
    out_[on_++] = '\n'; out_[on_] = 0;
    io_.write(out_);
  }
  void fault(const char *code, bool hasOf, uint32_t of) { begin("FAULT"); kv("code", code); if (hasOf) kvU("of", of); end(); }
  void ack(uint32_t of) { begin("ACK"); kvU("of", of); kv("ok", "1"); end(); }
  void hello() {
    begin("HELLO"); kv("dev", dev_); kv("board", board_); kv("fw", fw_); kv("proto", "1"); end();
    begin("CAP"); kvU("n", ncaps_);
    static const char *M[] = {"in", "pwm", "servo", "digital"};
    for (uint8_t i = 0; i < ncaps_; i++) {
      char k[4] = {'p', (char)('0' + i), 0, 0};
      put(','); puts_(k); put('='); puts_(caps_[i].pin); put(':'); puts_(M[caps_[i].mode]);
      put(':'); putU(caps_[i].min); put('-'); putU(caps_[i].max);
      if (caps_[i].what && *caps_[i].what) { put(':'); puts_(caps_[i].what); }
    }
    end();
  }
  void set(uint8_t i, int16_t v) { val_[i] = v; io_.apply(i, v); }
  void safe() {
    for (uint8_t i = 0; i < ncaps_; i++) {
      if (caps_[i].mode == PWM || caps_[i].mode == DIGITAL) set(i, 0);
      else if (caps_[i].mode == SERVO) set(i, -1);
    }
  }

  // ---- input --------------------------------------------------------------------------------
  static bool digits(const char *s, uint8_t lo, uint8_t hi) {
    uint8_t n = 0;
    for (; *s; s++, n++) if (*s < '0' || *s > '9') return false;
    return n >= lo && n <= hi;
  }
  static uint32_t num(const char *s) { uint32_t v = 0; for (; *s; s++) v = v * 10 + (uint32_t)(*s - '0'); return v; }
  static bool keyOk(const char *k) {
    if (!(*k >= 'a' && *k <= 'z')) return false;
    uint8_t n = 1;
    for (k++; *k; k++, n++) if (!((*k >= 'a' && *k <= 'z') || (*k >= '0' && *k <= '9') || *k == '_')) return false;
    return n <= 8;
  }
  static bool valOk(const char *v) {
    uint8_t n = 0;
    for (; *v; v++, n++) {
      char c = *v;
      if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == ':' || c == '-' || c == '/')) return false;
    }
    return n <= 24;
  }

  // Parsed frame (pointers into buf_).
  uint8_t type_; uint32_t fseq_;
  const char *keys_[MAX_KV], *vals_[MAX_KV]; uint8_t nkv_;
  const char *get(const char *k) const { for (uint8_t i = 0; i < nkv_; i++) if (!strcmp(keys_[i], k)) return vals_[i]; return 0; }

  // Returns 0 on success, or the fault code.
  const char *decode() {
    if (len_ && buf_[len_ - 1] == '\r') buf_[--len_] = 0;
    if (len_ > MAX_LINE) return "len";
    if (len_ < 7 || buf_[0] != '$') return "syntax";
    uint8_t star = 0;
    for (uint8_t i = 1; i < len_; i++) if (buf_[i] == '*') { star = i; break; }
    if (star < 2 || star != len_ - 5) return "syntax";
    uint16_t want = 0;
    for (uint8_t i = star + 1; i < len_; i++) {
      char c = buf_[i];
      if (c >= '0' && c <= '9') want = (uint16_t)(want * 16 + (c - '0'));
      else if (c >= 'A' && c <= 'F') want = (uint16_t)(want * 16 + (c - 'A' + 10));
      else return "syntax";
    }
    if (crc16(buf_ + 1, (uint8_t)(star - 1)) != want) return "crc";
    buf_[star] = 0;
    // split on ','
    const char *part[4 + MAX_KV + 1]; uint8_t np = 0;
    char *p = buf_ + 1;
    part[np++] = p;
    for (; *p; p++) if (*p == ',') { *p = 0; if (np < sizeof(part) / sizeof(part[0])) part[np] = p + 1; np++; }
    if (strcmp(part[0], "CL1")) return "ver";
    static const char *T[] = {"HELLO", "CAP", "TEL", "HB", "CMD", "ACK", "FAULT"};
    if (np < 2) return "type";
    type_ = 255;
    for (uint8_t i = 0; i < 7; i++) if (!strcmp(part[1], T[i])) type_ = i;
    if (type_ == 255) return "type";
    if (np < 4 || !digits(part[2], 1, 10) || !digits(part[3], 1, 10)) return "syntax";
    // 10 digits can exceed 2^32 - 1
    for (uint8_t i = 2; i <= 3; i++) if (strlen(part[i]) == 10 && strcmp(part[i], "4294967295") > 0) return "syntax";
    fseq_ = num(part[2]);
    if (np > 4 + MAX_KV) return "syntax";
    nkv_ = 0;
    for (uint8_t i = 4; i < np; i++) {
      char *eq = strchr((char *)part[i], '=');
      if (!eq || eq == part[i]) return "syntax";
      *eq = 0;
      if (!keyOk(part[i]) || !valOk(eq + 1) || get(part[i])) return "syntax";
      keys_[nkv_] = part[i]; vals_[nkv_] = eq + 1; nkv_++;
    }
    return 0;
  }

  void line() {
    const char *err = decode();
    if (err) { fault(err, false, 0); return; }
    const char *s = get("sid");
    uint32_t sid = (s && digits(s, 1, 5)) ? num(s) : 0;
    if (type_ == 3 /*HB*/) { if (armed && sid == bound) lastHb_ = now_; return; }
    if (type_ != 4 /*CMD*/) return;  // devices ignore device-type frames
    if (sid < 1 || sid > 65535) { fault("syntax", true, fseq_); return; }
    if (armed && sid != bound) { fault("session", true, fseq_); return; }
    int8_t at = -1;
    for (uint8_t i = 0; i < nseen_; i++) if (seen_[i].sid == sid) at = (int8_t)i;
    if (at >= 0 && fseq_ <= seen_[at].seq) { fault("replay", true, fseq_); return; }
    if (at >= 0) {  // most recent goes last
      for (uint8_t i = (uint8_t)at; i + 1 < nseen_; i++) seen_[i] = seen_[i + 1];
      seen_[nseen_ - 1].sid = (uint16_t)sid; seen_[nseen_ - 1].seq = fseq_;
    } else {
      if (nseen_ == SEEN) { for (uint8_t i = 0; i + 1 < SEEN; i++) seen_[i] = seen_[i + 1]; nseen_--; }
      seen_[nseen_].sid = (uint16_t)sid; seen_[nseen_].seq = fseq_; nseen_++;
    }
    command((uint16_t)sid);
  }

  void command(uint16_t sid) {
    const char *op = get("op");
    if (!op) op = "";
    if (!strcmp(op, "hello")) { ack(fseq_); hello(); return; }
    if (!strcmp(op, "arm")) { armed = true; bound = sid; lastHb_ = now_; ack(fseq_); return; }
    if (!strcmp(op, "disarm") || !strcmp(op, "stop")) { safe(); armed = false; bound = 0; ack(fseq_); return; }
    bool servo = !strcmp(op, "servo");
    if (!servo && strcmp(op, "set")) { fault("op", true, fseq_); return; }
    if (!armed) { fault("unarmed", true, fseq_); return; }
    const char *pin = get("pin");
    int8_t c = -1;
    for (uint8_t i = 0; pin && i < ncaps_; i++)
      if (!strcmp(caps_[i].pin, pin) && (servo ? caps_[i].mode == SERVO : (caps_[i].mode == PWM || caps_[i].mode == DIGITAL))) { c = (int8_t)i; break; }
    if (c < 0) { fault("pin", true, fseq_); return; }
    const char *raw = get(servo ? "deg" : "val");
    if (!raw || !digits(raw, 1, 4)) { fault("range", true, fseq_); return; }
    uint32_t v = num(raw);
    if (v < caps_[c].min || v > caps_[c].max) { fault("range", true, fseq_); return; }
    set((uint8_t)c, (int16_t)v);
    ack(fseq_);
  }
};

}  // namespace cldp
