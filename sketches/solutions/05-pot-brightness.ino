// Experiment 5: Potentiometer → brightness
// Pot ends to 5V and GND, middle leg to A0; LED on 13
const int potPin = A0;
const int ledPin = 13;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int potValue = analogRead(potPin);        // 0..1023
  int brightness = potValue / 4;            // 0..255
  analogWrite(ledPin, brightness);
  Serial.print("Pot: ");
  Serial.print(potValue);
  Serial.print("  Brightness: ");
  Serial.println(brightness);
  delay(100);
}
