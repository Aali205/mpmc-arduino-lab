#include <DHT.h>
DHT dht(2, DHT22);
void setup() { Serial.begin(9600); dht.begin(); }
void loop() { Serial.print(dht.readTemperature()); Serial.print(" "); Serial.println(dht.readHumidity()); delay(2000); }
