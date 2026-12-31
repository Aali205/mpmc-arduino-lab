// Experiment 20: Phone station — distance on the LCD and over Bluetooth, night light
// HC-SR04: TRIG → pin 9, ECHO → pin 8.
// HC-05:   TXD → pin 10, RXD → pin 11 (SoftwareSerial, 9600 baud).
// LCD 16×2 with I2C backpack (address 0x27): SDA → pin 20, SCL → pin 21.
// LDR from 5V to A0 with 10 kΩ to GND; LED on pin 13 (lights in the dark).
// Every half second the distance in cm is shown on the LCD, sent to the phone
// and printed on the Serial monitor. Connect the phone in the 📱 Phone panel:
// the phone's Bluetooth signal strength gives the HC-SR04 distance (approx.)
// and its light sensor sets the room light.
// The phone's quick buttons talk back: "1" / "LED ON" → LED on, "0" / "LED OFF"
// → LED off, "B" → blink, "A" → automatic night light again.
#include <SoftwareSerial.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

SoftwareSerial bt(10, 11);          // RX, TX
LiquidCrystal_I2C lcd(0x27, 16, 2);
const int trigPin = 9;
const int echoPin = 8;
const int ldrPin = A0;
const int ledPin = 13;
const int threshold = 500;          // below this it is "dark"
char mode = 'A';                    // 'A' automatic (night light), '1' on, '0' off, 'B' blink
char cmd[16];                       // the line the phone is typing
int cmdLen = 0;
bool blinkOn = false;

// one complete line from the phone
void handleCommand(const char* line) {
  if (line[0] == '@') return;       // "@hello", "@hb", "@sens …": the phone app's lines for the PC lab, not for us
  if (strcmp(line, "1") == 0 || strcmp(line, "LED ON") == 0) mode = '1';
  else if (strcmp(line, "0") == 0 || strcmp(line, "LED OFF") == 0) mode = '0';
  else if (strcmp(line, "B") == 0) mode = 'B';
  else if (strcmp(line, "A") == 0) mode = 'A';
  else { bt.print("? "); bt.println(line); return; }
  bt.print("LED mode: ");
  bt.println(mode == 'A' ? "auto (night light)" : mode == '1' ? "on" : mode == '0' ? "off" : "blink");
}

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  pinMode(ledPin, OUTPUT);
  bt.begin(9600);
  Serial.begin(9600);
  lcd.init();
  lcd.backlight();
  lcd.print("Phone distance");
  bt.println("Distance meter ready");
}

void loop() {
  // --- commands from the phone, one per line
  while (bt.available()) {
    char c = bt.read();
    if (c == '\n' || c == '\r') {
      if (cmdLen > 0) { cmd[cmdLen] = 0; handleCommand(cmd); }
      cmdLen = 0;
    } else if (cmdLen < 15) {
      cmd[cmdLen++] = c;
    }
  }

  // --- the LED: night light unless the phone said otherwise
  int light = analogRead(ldrPin);
  bool dark = light < threshold;
  blinkOn = !blinkOn;
  bool led = mode == 'A' ? dark : mode == '1' ? true : mode == '0' ? false : blinkOn;
  digitalWrite(ledPin, led ? HIGH : LOW);

  // --- a 10 µs pulse starts a measurement
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  // echo HIGH time = round trip; sound travels 0.0343 cm per µs
  long duration = pulseIn(echoPin, HIGH, 30000);
  float distance = duration * 0.0343 / 2;

  // --- second LCD line: the live distance, and the light state at the end
  lcd.setCursor(0, 1);
  lcd.print("                ");
  lcd.setCursor(0, 1);
  if (duration == 0) {
    lcd.print("out of range");
  } else {
    lcd.print(distance, 1);
    lcd.print(" cm");
  }
  lcd.setCursor(11, 1);
  if (mode == 'A') {
    lcd.print(dark ? "dark " : "light");
  } else {
    lcd.print(mode == '1' ? "ON   " : mode == '0' ? "OFF  " : "blink");
  }

  // --- to the phone and the Serial monitor
  bt.print("Distance: ");
  bt.print(distance);
  bt.print(" cm, light ");
  bt.println(light);

  Serial.print("Distance: ");
  Serial.print(distance);
  Serial.print(" cm, light ");
  Serial.println(light);
  delay(500);
}
