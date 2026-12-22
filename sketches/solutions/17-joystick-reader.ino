// Experiment 17: Read an analog joystick
// VRx on A0, VRy on A1, SW on pin 2 (pressed = LOW, internal pull-up). Prints the values.
const int xPin = A0;
const int yPin = A1;
const int swPin = 2;

void setup() {
  pinMode(swPin, INPUT_PULLUP);
  Serial.begin(9600);
}

void loop() {
  int x = analogRead(xPin);
  int y = analogRead(yPin);
  bool pressed = digitalRead(swPin) == LOW;
  Serial.print("X=");
  Serial.print(x);
  Serial.print(" Y=");
  Serial.print(y);
  Serial.println(pressed ? " pressed" : "");
  delay(200);
}
