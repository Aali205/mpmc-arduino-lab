#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
Adafruit_MPU6050 mpu;
void setup() { Serial.begin(9600); mpu.begin(); }
void loop() { sensors_event_t a, g, t; mpu.getEvent(&a, &g, &t); Serial.println(a.acceleration.x); delay(200); }
