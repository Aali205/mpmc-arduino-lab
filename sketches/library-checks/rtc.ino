#include <Wire.h>
#include <RTClib.h>
RTC_DS1307 rtc;
void setup() { Serial.begin(9600); rtc.begin(); }
void loop() { DateTime now = rtc.now(); Serial.print(now.hour()); Serial.print(":"); Serial.println(now.minute()); delay(1000); }
