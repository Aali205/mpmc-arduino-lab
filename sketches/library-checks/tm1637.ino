#include <TM1637Display.h>
TM1637Display d(2, 3);
void setup() { d.setBrightness(7); }
void loop() { d.showNumberDec(millis() / 1000); delay(1000); }
