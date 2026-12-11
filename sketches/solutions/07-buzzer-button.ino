void setup() {
  pinMode(9, OUTPUT);     // buzzer
  pinMode(8, INPUT);      // button
}

void loop() {
  if (digitalRead(8) == HIGH) {
    tone(9, 1000);        // 1000 Hz beep
  } else {
    noTone(9);
  }
}
