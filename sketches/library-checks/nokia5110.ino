#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_PCD8544.h>
Adafruit_PCD8544 d(7, 6, 5, 4, 3);
void setup() { d.begin(); d.setContrast(50); d.clearDisplay(); d.println("MPMC"); d.display(); }
void loop() {}
