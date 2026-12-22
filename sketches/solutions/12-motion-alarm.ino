// Experiment 12: Motion alarm (PIR + buzzer)
// PIR OUT on pin 2, buzzer + on pin 9. Beeps while motion is detected.
const int pirPin = 2;
const int buzzerPin = 9;

void setup() {
  pinMode(pirPin, INPUT);
  pinMode(buzzerPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  if (digitalRead(pirPin) == HIGH) {
    tone(buzzerPin, 1500);
    Serial.println("Motion!");
  } else {
    noTone(buzzerPin);
  }
  delay(100);
}
