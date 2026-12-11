// Experiment 9: Traffic light — red 12, yellow 11, green 10 (each +220 Ω)
const int redPin = 12;
const int yellowPin = 11;
const int greenPin = 10;

void setup() {
  pinMode(redPin, OUTPUT);
  pinMode(yellowPin, OUTPUT);
  pinMode(greenPin, OUTPUT);
}

void loop() {
  digitalWrite(redPin, LOW);
  digitalWrite(greenPin, HIGH);     // go
  delay(3000);
  digitalWrite(greenPin, LOW);
  digitalWrite(yellowPin, HIGH);    // get ready to stop
  delay(1000);
  digitalWrite(yellowPin, LOW);
  digitalWrite(redPin, HIGH);       // stop
  delay(3000);
}
