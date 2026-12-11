// Experiment 6: Potentiometer → blink speed
// Pot middle leg on A0, LED on 13
const int potPin = A0;
const int ledPin = 13;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  int potValue = analogRead(potPin);
  int blinkDelay = map(potValue, 0, 1023, 50, 1000);   // 50 ms .. 1000 ms
  digitalWrite(ledPin, HIGH);
  delay(blinkDelay);
  digitalWrite(ledPin, LOW);
  delay(blinkDelay);
}
