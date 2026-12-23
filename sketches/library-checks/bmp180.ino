#include <Wire.h>
#include <Adafruit_BMP085.h>
Adafruit_BMP085 bmp;
void setup() { Serial.begin(9600); bmp.begin(); }
void loop() { Serial.println(bmp.readPressure()); delay(1000); }
