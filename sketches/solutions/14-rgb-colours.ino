// Experiment 14: RGB LED colours
// Common cathode RGB LED: R on 9, G on 10, B on 11 (PWM), each through 220 Ω; COM to GND.
const int redPin = 9;
const int greenPin = 10;
const int bluePin = 11;

void setColour(int r, int g, int b) {
  analogWrite(redPin, r);
  analogWrite(greenPin, g);
  analogWrite(bluePin, b);
}

void setup() {
  pinMode(redPin, OUTPUT);
  pinMode(greenPin, OUTPUT);
  pinMode(bluePin, OUTPUT);
}

void loop() {
  setColour(255, 0, 0);   delay(700);   // red
  setColour(0, 255, 0);   delay(700);   // green
  setColour(0, 0, 255);   delay(700);   // blue
  setColour(255, 255, 0); delay(700);   // yellow
  setColour(0, 255, 255); delay(700);   // cyan
  setColour(255, 0, 255); delay(700);   // magenta
  setColour(255, 255, 255); delay(700); // white
  setColour(0, 0, 0);     delay(400);
}
