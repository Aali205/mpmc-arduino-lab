// Experiment 4: Fade while the button is pressed
// Button on pin 8 (pull-down), LED on 13
const int buttonPin = 8;
const int ledPin = 13;
int brightness = 0;
int fadeAmount = 5;

void setup() {
  pinMode(buttonPin, INPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  if (digitalRead(buttonPin) == HIGH) {
    analogWrite(ledPin, brightness);
    brightness = brightness + fadeAmount;
    if (brightness <= 0 || brightness >= 255) {
      fadeAmount = -fadeAmount;
    }
    delay(30);
  } else {
    analogWrite(ledPin, 0);
    brightness = 0;
    fadeAmount = 5;
  }
}
