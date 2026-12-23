#include <HX711.h>
HX711 scale;
void setup() { Serial.begin(9600); scale.begin(3, 2); }
void loop() { if (scale.is_ready()) Serial.println(scale.read()); delay(500); }
