# Third-party software

All components are free and open source. Full licence texts ship in the
installed application next to each component (`vendor/` and `node_modules/`).

| Component | Version | Licence | Role |
|---|---|---|---|
| Electron | 45.x | MIT | Desktop runtime (Chromium + Node.js) |
| arduino-cli | 1.6.0 | GPL-3.0 | Compiles sketches (`vendor/arduino-cli`) |
| Arduino AVR Boards core (`arduino:avr`) | 1.8.8 | LGPL-2.1 (core), GPL (bootloaders) | Arduino libraries, `variants/mega/pins_arduino.h` |
| avr-gcc toolchain (GCC, binutils, avr-libc) | 7.3.0-atmel3.6.1-arduino7 | GPL-3.0 (GCC/binutils), BSD-3 (avr-libc) | C++ compiler for the ATmega2560 |
| avrdude | 8.0.0-arduino1 | GPL-2.0 | Installed with the core; not used by the simulator |
| arduinoOTA | 1.3.0 | GPL-3.0 | Installed with the core; not used by the simulator |
| avr8js | 0.21.1 | MIT | AVR CPU and peripheral emulation |
| TypeScript | 7.x | Apache-2.0 | Build-time only |
| Vite / electron-vite | 8.x / 6.x | MIT | Build-time only |
| Vitest | 5.x | MIT | Tests only |

| electron-builder | 26.x | MIT | Build-time only: produces the Windows installer |
| NSIS | 3.x | zlib | Installer runtime (downloaded by electron-builder at build time) |

Not shipped: avrdude and arduinoOTA from the Arduino core (upload tools the
simulator never runs) and the Arduino library index are left out of the installer.
