/**
 * MPU-6050 6-axis accelerometer / gyroscope over I2C (0x68, or 0x69 when
 * AD0 is high). The register map follows the real chip closely enough for
 * the Adafruit_MPU6050 and the jrowberg MPU6050 libraries: WHO_AM_I,
 * PWR_MGMT_1 (sleep / reset bits), SMPLRT_DIV, CONFIG, GYRO_CONFIG and
 * ACCEL_CONFIG (full-scale bits 4:3), SIGNAL_PATH_RESET, USER_CTRL,
 * INT_PIN_CFG, INT_ENABLE and the 14 big-endian data registers 0x3B..0x48.
 * Sensor values come from the inspector controls (ax/ay/az in g, gx/gy/gz
 * in °/s, temp in °C) and are scaled with the selected full-scale range.
 */
import type { I2cSlave, ModuleBehaviour, ModuleContext } from '../types';

const WHO_AM_I = 0x75;
const PWR_MGMT_1 = 0x6b;
const USER_CTRL = 0x6a;
const SIGNAL_PATH_RESET = 0x68;
const GYRO_CONFIG = 0x1b;
const ACCEL_CONFIG = 0x1c;
const INT_STATUS = 0x3a;
const ACCEL_XOUT_H = 0x3b;
const GYRO_ZOUT_L = 0x48;
const MEM_R_W = 0x6f;
const FIFO_R_W = 0x74;

const ACCEL_LSB_PER_G = [16384, 8192, 4096, 2048];
const GYRO_LSB_PER_DPS = [131, 65.5, 32.8, 16.4];

function int16(v: number): number {
  const c = Math.max(-32768, Math.min(32767, Math.round(v)));
  return c & 0xffff;
}

export function mpu6050(ctx: ModuleContext): ModuleBehaviour {
  const regs = new Uint8Array(128);
  let ptr = 0;
  let first = true; // next written byte is the register pointer

  const reset = (): void => {
    regs.fill(0);
    regs[PWR_MGMT_1] = 0x40; // sleep after power-up / reset
    regs[WHO_AM_I] = 0x68;
  };
  reset();

  /** the 14 data bytes ACCEL_XOUT_H .. GYRO_ZOUT_L from the controls */
  const data = (): number[] => {
    const aRange = (regs[ACCEL_CONFIG]! >> 3) & 0x03;
    const gRange = (regs[GYRO_CONFIG]! >> 3) & 0x03;
    const aLsb = ACCEL_LSB_PER_G[aRange]!;
    const gLsb = GYRO_LSB_PER_DPS[gRange]!;
    const words = [
      int16(ctx.control('ax') * aLsb),
      int16(ctx.control('ay') * aLsb),
      int16(ctx.control('az') * aLsb),
      int16((ctx.control('temp') - 36.53) * 340),
      int16(ctx.control('gx') * gLsb),
      int16(ctx.control('gy') * gLsb),
      int16(ctx.control('gz') * gLsb),
    ];
    const out: number[] = [];
    for (const w of words) out.push(w >> 8, w & 0xff);
    return out;
  };

  const readReg = (r: number): number => {
    if (r >= ACCEL_XOUT_H && r <= GYRO_ZOUT_L) return data()[r - ACCEL_XOUT_H]!;
    if (r === WHO_AM_I) return 0x68;
    if (r === INT_STATUS) return 0x01; // data always ready
    if (r === FIFO_R_W) return 0;
    return regs[r & 0x7f]!;
  };

  const writeReg = (r: number, v: number): void => {
    if (r === PWR_MGMT_1 && v & 0x80) {
      reset(); // DEVICE_RESET self-clears
      return;
    }
    if (r === WHO_AM_I || (r >= ACCEL_XOUT_H && r <= GYRO_ZOUT_L) || r === INT_STATUS) return; // read-only
    if (r === SIGNAL_PATH_RESET) return; // bits self-clear
    if (r === USER_CTRL) v &= ~0x07; // *_RESET bits self-clear
    if (r === MEM_R_W || r === FIFO_R_W) return; // DMP memory / FIFO not modelled
    regs[r & 0x7f] = v & 0xff;
  };

  const i2c: I2cSlave = {
    sdaLeg: 'SDA',
    sclLeg: 'SCL',
    address: () => (ctx.level('AD0') ? 0x69 : 0x68),
    start(write) {
      if (write) first = true;
      return true;
    },
    write(byte) {
      if (first) {
        ptr = byte & 0x7f;
        first = false;
        return true;
      }
      writeReg(ptr, byte);
      if (ptr !== MEM_R_W && ptr !== FIFO_R_W) ptr = (ptr + 1) & 0x7f;
      return true;
    },
    read() {
      const v = readReg(ptr);
      if (ptr !== FIFO_R_W) ptr = (ptr + 1) & 0x7f;
      return v;
    },
    stop() {
      first = true;
    },
  };
  return { i2c };
}
