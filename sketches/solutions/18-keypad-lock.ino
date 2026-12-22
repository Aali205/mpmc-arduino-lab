// Experiment 18: Keypad lock (4x4 membrane keypad, scanned by hand)
// Rows R1..R4 on pins 2..5 (outputs), columns C1..C4 on pins 6..9 (inputs with pull-ups).
// Type the code 1234 then # to unlock the LED on pin 13.
const int rowPins[4] = {2, 3, 4, 5};
const int colPins[4] = {6, 7, 8, 9};
const int ledPin = 13;
const char keys[4][4] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};
const String code = "1234";
String typed = "";

char readKey() {
  for (int r = 0; r < 4; r++) {
    digitalWrite(rowPins[r], LOW);          // select one row
    for (int c = 0; c < 4; c++) {
      if (digitalRead(colPins[c]) == LOW) { // a pressed key pulls the column low
        delay(20);                           // debounce
        while (digitalRead(colPins[c]) == LOW) {}
        digitalWrite(rowPins[r], HIGH);
        return keys[r][c];
      }
    }
    digitalWrite(rowPins[r], HIGH);
  }
  return 0;
}

void setup() {
  for (int r = 0; r < 4; r++) { pinMode(rowPins[r], OUTPUT); digitalWrite(rowPins[r], HIGH); }
  for (int c = 0; c < 4; c++) pinMode(colPins[c], INPUT_PULLUP);
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  char k = readKey();
  if (k == 0) return;
  Serial.print("Key: ");
  Serial.println(k);
  if (k == '#') {
    if (typed == code) {
      Serial.println("Unlocked!");
      digitalWrite(ledPin, HIGH);
    } else {
      Serial.println("Wrong code");
      digitalWrite(ledPin, LOW);
    }
    typed = "";
  } else if (k == '*') {
    typed = "";
    digitalWrite(ledPin, LOW);
  } else {
    typed += k;
  }
}
