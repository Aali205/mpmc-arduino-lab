// Experiment 19: Control an LED from a phone over Bluetooth (HC-05)
// HC-05 TXD → pin 10, RXD → pin 11 (SoftwareSerial, 9600 baud). LED on pin 13.
// Send "1" from the phone to switch the LED on, "0" to switch it off.
#include <SoftwareSerial.h>

SoftwareSerial bt(10, 11);   // RX, TX
const int ledPin = 13;

void setup() {
  pinMode(ledPin, OUTPUT);
  bt.begin(9600);
  Serial.begin(9600);
  bt.println("Hello from Arduino");
}

void loop() {
  if (bt.available()) {
    char c = bt.read();
    if (c == '1') {
      digitalWrite(ledPin, HIGH);
      bt.println("LED ON");
      Serial.println("LED ON");
    } else if (c == '0') {
      digitalWrite(ledPin, LOW);
      bt.println("LED OFF");
      Serial.println("LED OFF");
    }
  }
}
