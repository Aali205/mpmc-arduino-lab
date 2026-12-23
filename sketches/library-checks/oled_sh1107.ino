#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SH110X.h>
Adafruit_SH1107 d(128, 128, &Wire);
void setup() { d.begin(0x3C, true); d.clearDisplay(); d.setTextColor(SH110X_WHITE); d.println("MPMC"); d.display(); }
void loop() {}
