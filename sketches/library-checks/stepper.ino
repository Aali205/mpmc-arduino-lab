#include <Stepper.h>
Stepper m(2048, 8, 10, 9, 11);
void setup() { m.setSpeed(10); }
void loop() { m.step(2048); delay(500); }
