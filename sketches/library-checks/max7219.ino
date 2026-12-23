#include <LedControl.h>
LedControl lc(11, 13, 10, 1);
void setup() { lc.shutdown(0, false); lc.setIntensity(0, 8); lc.clearDisplay(0); }
void loop() { for (int r = 0; r < 8; r++) { lc.setRow(0, r, 0b10101010); } delay(500); lc.clearDisplay(0); delay(500); }
