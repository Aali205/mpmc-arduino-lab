# Library check sketches

One minimal sketch per bundled Arduino library. `tests/libraries.test.ts` compiles
every one of them with the bundled toolchain, so a missing or broken library in
`vendor/arduino-user/libraries` fails the suite. They are also handy starting
points for writing a new experiment that uses that library.
