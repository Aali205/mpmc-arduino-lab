// Experiment 10: LDR night light
// LDR from 5V to A0, 10 kΩ from A0 to GND, LED on 13
const int ldrPin = A0;
const int ledPin = 13;
const int threshold = 500;   // below this it is "dark"

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(ldrPin);   // bright room → high value
  if (light < threshold) {
    digitalWrite(ledPin, HIGH);     // dark → turn the light on
  } else {
    digitalWrite(ledPin, LOW);
  }
  Serial.print("Light: ");
  Serial.println(light);
  delay(200);
}
