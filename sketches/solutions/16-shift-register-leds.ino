// Experiment 16: 4 LEDs from a 74HC595 shift register (only 3 Arduino pins)
// DS (data) on 11, SHCP (clock) on 12, STCP (latch) on 8. LEDs on QA..QD with 220 Ω.
const int dataPin = 11;
const int clockPin = 12;
const int latchPin = 8;

void show(byte pattern) {
  digitalWrite(latchPin, LOW);
  shiftOut(dataPin, clockPin, MSBFIRST, pattern);
  digitalWrite(latchPin, HIGH);
}

void setup() {
  pinMode(dataPin, OUTPUT);
  pinMode(clockPin, OUTPUT);
  pinMode(latchPin, OUTPUT);
}

void loop() {
  // running light: one LED at a time, QA..QD are bits 0..3
  for (int i = 0; i < 4; i++) {
    show(1 << i);
    delay(250);
  }
  for (int i = 2; i > 0; i--) {
    show(1 << i);
    delay(250);
  }
}
