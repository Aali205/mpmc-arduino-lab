#include <Servo.h>
Servo s;
void setup() { s.attach(9); }
void loop() { s.write(0); delay(500); s.write(180); delay(500); }
