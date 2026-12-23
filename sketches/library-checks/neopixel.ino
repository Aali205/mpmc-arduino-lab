#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);
void setup() { strip.begin(); }
void loop() { for (int i = 0; i < 8; i++) { strip.setPixelColor(i, strip.Color(0, 50, 0)); strip.show(); delay(100); } strip.clear(); }
