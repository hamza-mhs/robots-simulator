// Where to buy parts in Pakistan.
// Product links below were opened and checked on Nov 8 2026; stock changes, so every part also
// gets search links (Digilog, Electrobes, Daraz) that always work.
import type { PartInfo } from './types';

interface Entry { re: RegExp; q: string; digilog?: string; electrobes?: string; alt?: string; soldOut?: ('digilog' | 'electrobes')[] }
const D = (slug: string) => `https://digilog.pk/products/${slug}`;
const E = (slug: string) => `https://electrobes.com/product/${slug}/`;

const CAT: Entry[] = [
  { re: /ESP32-CAM/i, q: 'esp32 cam', digilog: D('esp32-cam-wifi-bluetooth-camera-module-development-board-esp32-with-camera-module-ov2640-for-arduino'), electrobes: E('esp32-cam-wifi-bluetooth-camera-module-development-board-esp32-with-camera-module-ov2640-2mp') },
  { re: /\bESP32\b/i, q: 'esp32 devkit', digilog: D('38-nodemcu-esp32s-microcontroller-wifi-bluetooth-wroom-32-development-board'), electrobes: E('esp32-wroom-32-38-pins-wifibluetooth-mcu-module') },
  { re: /PCA9685/i, q: 'pca9685', digilog: D('servo-motor-driver-module-pca9685-in-pakistan'), electrobes: E('16channel-12bit-pwm-servo-driver-i2c-interface-pca9685-for-arduino-diy-servo-shield-module') },
  { re: /MG90S/i, q: 'mg90s servo', digilog: D('towerpro-mg90s-mini-digital-180-degree-servo-motor-2-08sec'), electrobes: E('tower-pro-mg90s-metal-gear-pwm-controlled-micro-servo-motor-180-degree-rotation') },
  { re: /MG996R/i, q: 'mg996r servo', digilog: D('mg996r-metal-gear-servo-motor-mg946-servo-motor-in-pakistan-servo-motor-in-islamabad-servo-motor-in-karachi'), electrobes: E('mg996r-metal-gear-micro-servo-motor-180-degree-2') },
  { re: /SG90/i, q: 'sg90 servo', digilog: D('towerpro-sg90-sg-90-180-degree-degree-servo-motor-in-pakistan'), electrobes: E('towerpro-sg-90-servo-motor-180-degree-rotation') },
  { re: /HC-SR04/i, q: 'hc-sr04', digilog: D('sr04-arduino-ultrasonic-sensor'), electrobes: E('sr-04-ultrasonic-distance-measuring-sensor-module') },
  { re: /MPU-?6050/i, q: 'mpu6050', digilog: D('gy521-mpu6050-3-axis-digital-gyroscope-accelerometer-sensor-module'), electrobes: E('mpu6050-gy-521-6dof-3-axis-analog-gyro-sensor-3-axis-accelerometer-module') },
  { re: /Arduino Uno/i, q: 'arduino uno r3', digilog: D('arduino-uno-kit-in-pakistan'), electrobes: E('arduino-uno-r3-16u2-dip-version-development-board-with-cable') },
  { re: /Arduino Nano/i, q: 'arduino nano', digilog: D('arduino-nano-v3-with-usb-cable-in-pakistan'), electrobes: E('arduino-nano-v3-with-usb-cable') },
  { re: /L298N/i, q: 'l298n', digilog: D('motor-driver-module-l298n-arduino-dual-bridge'), electrobes: E('l298n-h-bridge-motor-driver-module') },
  { re: /TB6612/i, q: 'tb6612', digilog: D('tb6612fng-motor-driver-module-for-arduino-in-pakistan'), electrobes: E('tb6612-dual-motor-driver-1a-tb6612fng-for-arduino-microcontroller') },
  { re: /DRV8833/i, q: 'drv8833', alt: 'Digilog has no DRV8833: a TB6612FNG board does the same job (2 motors, 1.2 A each, 3.3 V logic).' },
  { re: /LM2596|Buck converter|\bbuck\b/i, q: 'lm2596 buck', digilog: D('411a-lm2596-buck-converter-step-down-module-power-supply'), electrobes: E('lm2596-buck-adjustable-step-down-power-supply-module-dc-dc-converter') },
  { re: /UBEC/i, q: 'ubec', digilog: D('dc-to-dc-buck-converter-5a-xl4015-in-pakistan'), alt: 'Few shops list RC "UBECs". An XL4015 5 A buck module set to 6 V works for up to ~4 A continuous; for 10 A use a hobby-shop UBEC or two bucks.' },
  { re: /OLED/i, q: '0.96 oled ssd1306', digilog: D('arduino-0-96-inch-iic-oled-display-128x64-i2c-ssd1306-lcd-screen-in-pakistan'), electrobes: E('0-96-inch-128x64-iic-i2c-oled-blue-display-module-for-arduino') },
  { re: /ILI9341|2\.8" colour/i, q: 'ili9341 2.8', digilog: D('msp2807-2-8-inch-320-240-spi-serial-tft-lcd-module-display-screen-with-touch-panel-driver-ic-ili9341-for-mcu'), soldOut: ['digilog'] },
  { re: /GC9A01|round screen/i, q: 'gc9a01 round display' },
  { re: /WS2812|LED ring/i, q: 'ws2812 ring 12', digilog: D('rgb-led-ring-12bit-ws2812-5050-integrated-driver-module-for-arduino'), electrobes: E('rgb-led-ring-ws2812-12-bit-rgb-leds-5v-arduino-controlled-addressable-led-module'), soldOut: ['digilog'] },
  { re: /INMP441/i, q: 'inmp441', digilog: D('inmp441-mems-high-precision-omnidirectional-microphone-i2s-snr-low-power-module') },
  { re: /MAX98357/i, q: 'max98357', digilog: D('max98357-i2s-pcm-digital-audio-amplifier-board-3w-class-d-dac-decoder') },
  { re: /Raspberry Pi Zero 2/i, q: 'raspberry pi zero 2 w', digilog: D('raspberry-pi-zero-2-w-in-pakistan'), soldOut: ['digilog'], alt: 'If the Zero 2 W is out of stock, a Raspberry Pi 3B/4 runs the same code (bigger, more power).' },
  { re: /VL53L0X/i, q: 'vl53l0x', digilog: D('distance-sensor-vl53l0x-arduino-in-pakistan'), electrobes: E('vl53l0x-time-of-flight-distance-sensor-flight-measurement-tof-sensor-module') },
  { re: /BME280/i, q: 'bme280', digilog: D('barometric-pressure-sensor-module-bme280-in-pakistan') },
  { re: /LD2410/i, q: 'ld2410', digilog: D('hlk-ld2410-human-presence-sensor-radar-module-for-smart-home-automation-and-security') },
  { re: /TT gear motor/i, q: 'tt gear motor', digilog: D('rc-car-tt-gear-motor-dc-3v-6v-robot-smart-robot-car-tyre-wheel-gear-motor-set-dc-3-6v') },
  { re: /N20/i, q: 'n20 gear motor', digilog: D('300rpm-n20-gear-motor-in-pakistan'), alt: 'Pick the rpm the project lists; N20s come in many gear ratios.' },
  { re: /nRF24/i, q: 'nrf24l01', digilog: D('2-4ghz-nrf24l01palna-sma-wireless-transceiver-module-with-antenna'), electrobes: E('2-4ghz-nrf24l01palna-wireless-rf-module') },
  { re: /A4988/i, q: 'a4988', digilog: D('a4988-stepper-motor-driver-in-pakistan') },
  { re: /NEMA 17/i, q: 'nema 17 stepper', digilog: D('nema-17-stepper-motor-bipolar-1-8-degree-1-6-ohm-for-3d-printer-robotics-1') },
  { re: /IRLZ44N|MOSFET/i, q: 'irlz44n', digilog: D('irlz34n-n-channel-mosfet-55v-30a-logic-level-to-220-power-transistor'), alt: 'Digilog lists the IRLZ34N: also logic-level, 30 A, a fine swap for the IRLZ44N here.' },
  { re: /LiPo/i, q: 'lipo battery 2s', electrobes: E('1100mah-7-4v-2s-20c-lipo-battery-for-rc-drone'), alt: 'Match the cell count (2S = 7.4 V, 4S = 14.8 V) and the connector. Electrobes\' listed 2S pack is 1100 mAh: fine for a test, shorter runtime.' },
  { re: /18650/i, q: '18650 battery' },
  { re: /Jetson/i, q: 'jetson orin', alt: 'Rarely stocked in Pakistan. Order from an NVIDIA distributor (Seeed, Arrow) or run the GR00T server on a rented GPU and connect over Wi-Fi.' },
  { re: /STS3215/i, q: 'sts3215 servo', alt: 'Usually imported as a full SO-101 kit (Seeed Studio, WowRobo). Local hobby shops rarely stock bus servos.' },
  { re: /ExpressLRS|ELRS/i, q: 'elrs receiver', alt: 'FPV parts are mostly imported (AliExpress, RaceDayQuads) or bought from local FPV groups.' },
  { re: /brushless|ESC|flight controller|propeller|FPV camera/i, q: 'brushless motor 2207', alt: 'FPV quad parts: check local FPV dealers; Daraz has generic 2212 motors that are too weak for a 5" racer.' },
  { re: /joystick/i, q: 'joystick module' },
  { re: /flex sensor/i, q: 'flex sensor' },
  { re: /FSR|force sensor/i, q: 'fsr force sensor' },
  { re: /MAX9814/i, q: 'max9814' },
  { re: /QMC5883|compass/i, q: 'qmc5883l' },
  { re: /GPS/i, q: 'gps module' },
  { re: /line sensor/i, q: 'ir line sensor 5 channel' },
  { re: /AMS1117/i, q: 'ams1117 3.3v' },
  { re: /solenoid/i, q: '12v push solenoid' },
  { re: /buzzer/i, q: 'buzzer 5v' },
  { re: /Pi camera/i, q: 'raspberry pi camera' },
  { re: /USB camera|webcam/i, q: 'usb webcam' },
  { re: /microphone|mic\b/i, q: 'usb microphone' },
  { re: /speaker/i, q: 'speaker 3w 40mm' },
  { re: /2N2222|transistor/i, q: '2n2222' },
  { re: /1N4007|diode/i, q: '1n4007' },
  { re: /resistor|pull-down/i, q: 'resistor kit' },
  { re: /capacitor/i, q: 'electrolytic capacitor kit' },
  { re: /breadboard/i, q: 'mini breadboard' },
  { re: /perfboard|base board/i, q: 'perfboard' },
  { re: /Power switch|rocker/i, q: 'rocker switch' },
  { re: /wheel/i, q: 'robot wheel 65mm' },
  { re: /caster/i, q: 'ball caster' },
  { re: /standoff|brass post|spacer/i, q: 'm3 brass standoff' },
  { re: /\bM\d\b|screw|threaded rod/i, q: 'm3 screw kit' },
  { re: /horn/i, q: 'servo horn' },
  { re: /power (supply|input)|adapter|DC jack/i, q: 'dc power adapter' },
  { re: /power bank/i, q: 'power bank' },
  { re: /Sensor Shield/i, q: 'sensor shield v5' },
  { re: /\bLED\b/i, q: '5mm led' },
];

export interface BuyLinks { links: { shop: string; url: string; exact: boolean; soldOut?: boolean }[]; alt?: string; printed?: boolean }

export function buyFor(info: PartInfo): BuyLinks {
  if (info.cat === 'printed') return { links: [], printed: true };
  const e = CAT.find(c => c.re.test(info.name));
  const q = encodeURIComponent(e?.q ?? info.name.replace(/\(.*?\)/g, '').trim());
  const links: BuyLinks['links'] = [];
  links.push(e?.digilog ? { shop: 'Digilog', url: e.digilog, exact: true, soldOut: e.soldOut?.includes('digilog') } : { shop: 'Digilog', url: `https://digilog.pk/search?q=${q}`, exact: false });
  links.push(e?.electrobes ? { shop: 'Electrobes', url: e.electrobes, exact: true, soldOut: e.soldOut?.includes('electrobes') } : { shop: 'Electrobes', url: `https://electrobes.com/?s=${q}&post_type=product`, exact: false });
  links.push({ shop: 'Daraz', url: `https://www.daraz.pk/catalog/?q=${q}`, exact: false });
  return { links, alt: e?.alt };
}
