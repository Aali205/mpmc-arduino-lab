// Experiment 15: Count 0–9 on a 7-segment display (common cathode)
// Segments a..g on pins 2..8 (each through 220 Ω), COM to GND.
const int segPins[7] = {2, 3, 4, 5, 6, 7, 8};   // a b c d e f g

// which segments light for each digit (a b c d e f g)
const byte digits[10] = {
  0b1111110, // 0
  0b0110000, // 1
  0b1101101, // 2
  0b1111001, // 3
  0b0110011, // 4
  0b1011011, // 5
  0b1011111, // 6
  0b1110000, // 7
  0b1111111, // 8
  0b1111011  // 9
};

void showDigit(int d) {
  for (int i = 0; i < 7; i++) {
    bool on = (digits[d] >> (6 - i)) & 1;
    digitalWrite(segPins[i], on ? HIGH : LOW);
  }
}

void setup() {
  for (int i = 0; i < 7; i++) pinMode(segPins[i], OUTPUT);
}

void loop() {
  for (int d = 0; d < 10; d++) {
    showDigit(d);
    delay(600);
  }
}
