/**
 * Module behaviours by part kind. A kind without a behaviour is a passive
 * part solved by the resistive solver.
 */
import type { ModuleFactory } from './types';
import { analogSensor } from './modules/analogSensor';
import { clockGen } from './modules/clockGen';
import { dht22 } from './modules/dht22';
import { ds18b20 } from './modules/ds18b20';
import { gate } from './modules/gates';
import { hcsr04 } from './modules/hcsr04';
import { esp01, hc05 } from './modules/hc05';
import { joystick } from './modules/joystick';
import { keypad } from './modules/keypad';
import { ky040 } from './modules/ky040';
import { lcdHd44780, lcdI2c } from './modules/lcd';
import { neopixel } from './modules/neopixel';
import { pir } from './modules/pir';
import { relayModule } from './modules/relay';
import { servo } from './modules/servo';
import { shift595 } from './modules/shift595';
import { ssd1306 } from './modules/ssd1306';
import { a4988, stepper } from './modules/stepper';
import { tm1637 } from './modules/tm1637';
import { passiveControlled } from './modules/passive';
import { mpu6050 } from './modules/mpu6050';
import { bmp180 } from './modules/bmp180';
import { ds1307 } from './modules/ds1307';
import { hx711 } from './modules/hx711';
import { shift165 } from './modules/shift165';
import { max7219 } from './modules/max7219';
import { nokia5110 } from './modules/nokia5110';
import { ili9341 } from './modules/ili9341';
import { microsd } from './modules/microsd';
import { irReceiver } from './modules/irReceiver';
import { mfrc522 } from './modules/mfrc522';

export const MODULES: Record<string, ModuleFactory> = {
  // passives with UI state: nothing to simulate, but the bus must own nothing for them
  'slide-switch': passiveControlled,
  'tilt-switch': passiveControlled,
  'dip-switch-8': passiveControlled,
  'slide-pot': passiveControlled,
  ntc: passiveControlled,
  dht22,
  'hc-sr04': hcsr04,
  ds18b20,
  pir,
  'gas-sensor': analogSensor('gas', 'thr'),
  'flame-sensor': analogSensor('flame', 'thr'),
  'sound-sensor': analogSensor('level', 'thr'),
  'ky-040': ky040,
  joystick,
  keypad,
  servo,
  stepper,
  a4988,
  'relay-module': relayModule,
  neopixel,
  'neopixel-ring': neopixel,
  'neopixel-matrix': neopixel,
  tm1637,
  '74hc595': shift595,
  '74hc165': shift165,
  mpu6050,
  bmp180,
  ds1307,
  hx711,
  max7219,
  lcd1602: lcdHd44780(16, 2),
  lcd2004: lcdHd44780(20, 4),
  'lcd1602-i2c': lcdI2c(16, 2),
  'lcd2004-i2c': lcdI2c(20, 4),
  ssd1306: ssd1306(128, 64),
  sh1107: ssd1306(128, 128, true),
  'hc-05': hc05,
  'esp-01': esp01,
  nokia5110,
  ili9341,
  microsd,
  'ir-receiver': irReceiver,
  mfrc522,
  'gate-not': gate('not'),
  'gate-and': gate('and'),
  'gate-or': gate('or'),
  'gate-xor': gate('xor'),
  'gate-nand': gate('nand'),
  'clock-gen': clockGen,
};

/** register a behaviour added later (second wave) */
export function registerModule(kind: string, factory: ModuleFactory): void {
  MODULES[kind] = factory;
}
