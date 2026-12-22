// Experiment 13: Relay controls a lamp
// Button on pin 8 toggles the relay on pin 7; the LED "lamp" is fed through the relay contacts.
const int buttonPin = 8;
const int relayPin = 7;
bool lampOn = false;
bool lastButton = LOW;

void setup() {
  pinMode(buttonPin, INPUT);
  pinMode(relayPin, OUTPUT);
  digitalWrite(relayPin, LOW);
}

void loop() {
  bool now = digitalRead(buttonPin);
  if (now == HIGH && lastButton == LOW) {   // rising edge = one press
    lampOn = !lampOn;
    digitalWrite(relayPin, lampOn ? HIGH : LOW);
    delay(30);                               // debounce
  }
  lastButton = now;
}
