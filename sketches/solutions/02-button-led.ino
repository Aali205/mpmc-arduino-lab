// Experiment 2: Button controls LED
// Button on pin 8 (other side to 5V, 10 kΩ pull-down to GND), LED on 13
const int buttonPin = 8;
const int ledPin = 13;

void setup() {
  pinMode(buttonPin, INPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  if (digitalRead(buttonPin) == HIGH) {
    digitalWrite(ledPin, HIGH);
  } else {
    digitalWrite(ledPin, LOW);
  }
}
