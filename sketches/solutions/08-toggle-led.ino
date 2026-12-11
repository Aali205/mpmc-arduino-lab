// Experiment 8: Toggle LED with button (edge detection + debounce)
// Button on pin 8 (pull-down), LED on 13
const int buttonPin = 8;
const int ledPin = 13;

int ledState = LOW;
int buttonState = LOW;          // debounced state
int lastReading = LOW;          // last raw reading
unsigned long lastDebounceTime = 0;
const unsigned long debounceDelay = 50;   // ms

void setup() {
  pinMode(buttonPin, INPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  int reading = digitalRead(buttonPin);

  if (reading != lastReading) {
    lastDebounceTime = millis();          // reset the timer on any change
  }

  if ((millis() - lastDebounceTime) > debounceDelay) {
    if (reading != buttonState) {
      buttonState = reading;
      if (buttonState == HIGH) {          // rising edge: toggle
        ledState = !ledState;
        digitalWrite(ledPin, ledState);
      }
    }
  }

  lastReading = reading;
}
