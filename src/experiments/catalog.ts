/**
 * The course experiments (10 classic ones + the module experiments, 20 in all): identity, pins and the expected ideal wiring.
 * Solution sketches live in sketches/solutions/ for now (plain text until
 * Milestone 5 encrypts them). Titles follow the user's prototype.
 */
export type PartKind = string;

export interface ExperimentPin {
  pin: number;
  role: string;
  /** PWM output expected on this pin */
  pwm?: boolean;
  /** this pin is an input driven by the bench (button) */
  input?: boolean;
  /** analog channel feeding this pin (A0 = 0) */
  analogChannel?: number;
}

export interface Experiment {
  id: number;
  slug: string;
  title: { en: string; ar: string };
  /** what the student should achieve */
  description: { en: string; ar: string };
  /** how to wire it, in words (the schematic shows it) */
  wiring: { en: string; ar: string };
  /** parts list as shown on the card */
  partsList: { en: string; ar: string };
  parts: PartKind[];
  pins: ExperimentPin[];
  /** file name under sketches/solutions/ */
  solutionFile: string;
  /**
   * 'signal': selecting the experiment opens the phone panel and takes the
   * HC-SR04 distance from the phone's Bluetooth signal strength (RSSI) instead
   * of the phone's slider
   */
  phoneDistance?: 'signal';
}

export const EXPERIMENTS: readonly Experiment[] = [
  {
    id: 1,
    slug: 'blink',
    title: { en: 'Blink an LED', ar: 'وميض الليد كل ثانية' },
    description: { en: 'Make the LED on pin 13 blink: one second on, one second off.', ar: 'اجعل الليد على الرجل 13 يومض: ثانية مضاء وثانية مطفأ.' },
    wiring: { en: 'Pin 13 → 220 Ω resistor → LED anode (long leg); LED cathode → GND.', ar: 'الرجل 13 ← مقاومة 220Ω ← الرجل الطويلة للّيد (الموجب)؛ الرجل القصيرة ← GND.' },
    partsList: { en: '1 LED, 1 × 220 Ω resistor, 2 wires', ar: 'ليد واحد، مقاومة 220Ω، سلكان' },
    parts: ['led'],
    pins: [{ pin: 13, role: 'LED' }],
    solutionFile: '01-blink.ino',
  },
  {
    id: 2,
    slug: 'button-led',
    title: { en: 'Button controls LED', ar: 'الزر يتحكم بالليد' },
    description: { en: 'The LED on pin 13 lights only while the button on pin 8 is pressed.', ar: 'يضيء الليد على الرجل 13 فقط أثناء ضغط الزر الموصول بالرجل 8.' },
    wiring: { en: 'Button: one side to 5V, the other side to pin 8 and through a 10 kΩ pull-down to GND. LED as in experiment 1.', ar: 'الزر: طرف إلى 5V، والطرف الآخر إلى الرجل 8 وعبر مقاومة سحب 10kΩ إلى GND. الليد كما في التجربة 1.' },
    partsList: { en: '1 LED, 1 button, 220 Ω + 10 kΩ resistors', ar: 'ليد، زر، مقاومتان 220Ω و 10kΩ' },
    parts: ['button', 'led'],
    pins: [
      { pin: 8, role: 'button', input: true },
      { pin: 13, role: 'LED' },
    ],
    solutionFile: '02-button-led.ino',
  },
  {
    id: 3,
    slug: 'fade',
    title: { en: 'Fade an LED (PWM)', ar: 'تدريج سطوع الليد (PWM)' },
    description: { en: 'Fade the LED on pin 13 smoothly up and down using analogWrite() (PWM).', ar: 'درّج سطوع الليد على الرجل 13 صعوداً وهبوطاً باستخدام analogWrite() (PWM).' },
    wiring: { en: 'Same circuit as experiment 1: pin 13 → 220 Ω → LED → GND.', ar: 'نفس دائرة التجربة 1: الرجل 13 ← 220Ω ← ليد ← GND.' },
    partsList: { en: '1 LED, 1 × 220 Ω resistor', ar: 'ليد واحد، مقاومة 220Ω' },
    parts: ['led'],
    pins: [{ pin: 13, role: 'LED', pwm: true }],
    solutionFile: '03-fade.ino',
  },
  {
    id: 4,
    slug: 'fade-button',
    title: { en: 'Fade when button pressed', ar: 'تدريج السطوع عند ضغط الزر' },
    description: { en: 'Fade the LED while the button is held; the LED is off when released.', ar: 'درّج سطوع الليد أثناء ضغط الزر؛ ويطفأ عند تركه.' },
    wiring: { en: 'Button with 10 kΩ pull-down on pin 8 (experiment 2) and the LED on pin 13.', ar: 'الزر مع مقاومة سحب 10kΩ على الرجل 8 (التجربة 2) والليد على الرجل 13.' },
    partsList: { en: '1 LED, 1 button, 220 Ω + 10 kΩ resistors', ar: 'ليد، زر، مقاومتان 220Ω و 10kΩ' },
    parts: ['button', 'led'],
    pins: [
      { pin: 8, role: 'button', input: true },
      { pin: 13, role: 'LED', pwm: true },
    ],
    solutionFile: '04-fade-button.ino',
  },
  {
    id: 5,
    slug: 'pot-brightness',
    title: { en: 'Potentiometer → brightness', ar: 'المقاومة المتغيرة تتحكم بالسطوع' },
    description: { en: 'Read the potentiometer on A0 and set the LED brightness; print the values on Serial.', ar: 'اقرأ المقاومة المتغيرة على A0 واضبط سطوع الليد؛ اطبع القيم على Serial.' },
    wiring: { en: 'Pot ends to 5V and GND, middle leg (wiper) to A0. LED on pin 13 with 220 Ω.', ar: 'طرفا المقاومة المتغيرة إلى 5V و GND، والرجل الوسطى إلى A0. الليد على الرجل 13 مع 220Ω.' },
    partsList: { en: '1 pot 10 kΩ, 1 LED, 1 × 220 Ω', ar: 'مقاومة متغيرة 10kΩ، ليد، مقاومة 220Ω' },
    parts: ['pot', 'led'],
    pins: [
      { pin: 54, role: 'pot wiper (A0)', analogChannel: 0 },
      { pin: 13, role: 'LED', pwm: true },
    ],
    solutionFile: '05-pot-brightness.ino',
  },
  {
    id: 6,
    slug: 'pot-blink-speed',
    title: { en: 'Potentiometer → blink speed', ar: 'المقاومة المتغيرة تتحكم بسرعة الوميض' },
    description: { en: 'The potentiometer sets how fast the LED blinks (50 ms … 1000 ms).', ar: 'المقاومة المتغيرة تحدد سرعة وميض الليد (من 50 إلى 1000 ملّي ثانية).' },
    wiring: { en: 'Same circuit as experiment 5.', ar: 'نفس دائرة التجربة 5.' },
    partsList: { en: '1 pot 10 kΩ, 1 LED, 1 × 220 Ω', ar: 'مقاومة متغيرة 10kΩ، ليد، مقاومة 220Ω' },
    parts: ['pot', 'led'],
    pins: [
      { pin: 54, role: 'pot wiper (A0)', analogChannel: 0 },
      { pin: 13, role: 'LED' },
    ],
    solutionFile: '06-pot-blink-speed.ino',
  },
  {
    id: 7,
    slug: 'buzzer-button',
    title: { en: 'Buzzer with button', ar: 'البازر مع الزر' },
    description: { en: 'The buzzer on pin 9 sounds a 1000 Hz tone while the button on pin 8 is pressed.', ar: 'يصدر البازر على الرجل 9 نغمة 1000 هرتز أثناء ضغط الزر الموصول بالرجل 8.' },
    wiring: { en: 'Buzzer + to pin 9, − to GND. Button with 10 kΩ pull-down on pin 8.', ar: 'البازر: الموجب إلى الرجل 9 والسالب إلى GND. الزر مع مقاومة سحب 10kΩ على الرجل 8.' },
    partsList: { en: '1 buzzer, 1 button, 1 × 10 kΩ', ar: 'بازر، زر، مقاومة 10kΩ' },
    parts: ['button', 'buzzer'],
    pins: [
      { pin: 8, role: 'button', input: true },
      { pin: 9, role: 'buzzer' },
    ],
    solutionFile: '07-buzzer-button.ino',
  },
  {
    id: 8,
    slug: 'toggle-led',
    title: { en: 'Toggle LED with button', ar: 'ضغطة تشغّل وضغطة تطفي' },
    description: { en: 'Each press toggles the LED: press to turn on, press again to turn off (debounced).', ar: 'كل ضغطة تبدّل حالة الليد: ضغطة تشغّل وضغطة تطفئ (مع إزالة الارتداد).' },
    wiring: { en: 'Button with 10 kΩ pull-down on pin 8 and the LED on pin 13 (experiment 2).', ar: 'الزر مع مقاومة سحب 10kΩ على الرجل 8 والليد على الرجل 13 (التجربة 2).' },
    partsList: { en: '1 LED, 1 button, 220 Ω + 10 kΩ resistors', ar: 'ليد، زر، مقاومتان 220Ω و 10kΩ' },
    parts: ['button', 'led'],
    pins: [
      { pin: 8, role: 'button', input: true },
      { pin: 13, role: 'LED' },
    ],
    solutionFile: '08-toggle-led.ino',
  },
  {
    id: 9,
    slug: 'traffic-light',
    title: { en: 'Traffic light', ar: 'إشارة المرور' },
    description: { en: 'Traffic light: green 3 s, yellow 1 s, red 3 s, repeating.', ar: 'إشارة مرور: أخضر 3 ثوانٍ، أصفر ثانية، أحمر 3 ثوانٍ، وتتكرر.' },
    wiring: { en: 'Red LED on pin 12, yellow on 11, green on 10, each through 220 Ω to GND.', ar: 'ليد أحمر على الرجل 12، أصفر على 11، أخضر على 10، كلٌّ عبر 220Ω إلى GND.' },
    partsList: { en: '3 LEDs (red, yellow, green), 3 × 220 Ω', ar: 'ثلاثة ليدات (أحمر، أصفر، أخضر)، ثلاث مقاومات 220Ω' },
    parts: ['led', 'led', 'led'],
    pins: [
      { pin: 12, role: 'red LED' },
      { pin: 11, role: 'yellow LED' },
      { pin: 10, role: 'green LED' },
    ],
    solutionFile: '09-traffic-light.ino',
  },
  {
    id: 10,
    slug: 'ldr-night-light',
    title: { en: 'LDR night light', ar: 'مقاومة ضوئية: الليد يشتغل بالعتمة' },
    description: { en: 'Night light: the LED turns on when the room gets dark (LDR below a threshold).', ar: 'ضوء ليلي: يشتغل الليد عندما تعتم الغرفة (قراءة المقاومة الضوئية تحت حدّ معيّن).' },
    wiring: { en: 'LDR from 5V to A0, 10 kΩ from A0 to GND (voltage divider). LED on pin 13 with 220 Ω.', ar: 'المقاومة الضوئية من 5V إلى A0، ومقاومة 10kΩ من A0 إلى GND (مجزئ جهد). الليد على الرجل 13 مع 220Ω.' },
    partsList: { en: '1 LDR, 1 LED, 220 Ω + 10 kΩ', ar: 'مقاومة ضوئية، ليد، مقاومتان 220Ω و 10kΩ' },
    parts: ['ldr', 'led'],
    pins: [
      { pin: 54, role: 'LDR divider (A0)', analogChannel: 0 },
      { pin: 13, role: 'LED' },
    ],
    solutionFile: '10-ldr-night-light.ino',
  },
  {
    id: 11,
    slug: 'ultrasonic-distance',
    title: { en: 'Ultrasonic distance (HC-SR04)', ar: 'قياس المسافة بالموجات فوق الصوتية' },
    description: { en: 'Measure the distance to an object with the HC-SR04 and print it in cm on the Serial monitor.', ar: 'قِس المسافة إلى جسم بحساس HC-SR04 واطبعها بالسنتيمتر على شاشة Serial.' },
    wiring: { en: 'HC-SR04: VCC → 5V, GND → GND, TRIG → pin 9, ECHO → pin 8.', ar: 'HC-SR04: ‏VCC ← 5V، ‏GND ← GND، ‏TRIG ← الرجل 9، ‏ECHO ← الرجل 8.' },
    partsList: { en: '1 HC-SR04, 4 wires', ar: 'حساس HC-SR04، 4 أسلاك' },
    parts: ['hc-sr04'],
    pins: [
      { pin: 9, role: 'TRIG' },
      { pin: 8, role: 'ECHO', input: true },
    ],
    solutionFile: '11-ultrasonic-distance.ino',
  },
  {
    id: 12,
    slug: 'motion-alarm',
    title: { en: 'Motion alarm (PIR + buzzer)', ar: 'إنذار حركة (PIR + بازر)' },
    description: { en: 'Sound the buzzer while the PIR sensor detects motion.', ar: 'شغّل البازر أثناء اكتشاف حساس PIR للحركة.' },
    wiring: { en: 'PIR: VCC → 5V, GND → GND, OUT → pin 2. Buzzer: + → pin 9, − → GND.', ar: 'PIR: ‏VCC ← 5V، ‏GND ← GND، ‏OUT ← الرجل 2. البازر: + ← الرجل 9، − ← GND.' },
    partsList: { en: '1 PIR sensor, 1 buzzer, 5 wires', ar: 'حساس PIR، بازر، 5 أسلاك' },
    parts: ['pir', 'buzzer'],
    pins: [
      { pin: 2, role: 'PIR OUT', input: true },
      { pin: 9, role: 'buzzer' },
    ],
    solutionFile: '12-motion-alarm.ino',
  },
  {
    id: 13,
    slug: 'relay-lamp',
    title: { en: 'Relay controls a lamp', ar: 'الريليه يتحكم بمصباح' },
    description: { en: 'One press of the button toggles the relay; the LED "lamp" is powered through the relay contacts.', ar: 'ضغطة واحدة على الزر تبدّل حالة الريليه؛ الليد "المصباح" يتغذى عبر تلامسات الريليه.' },
    wiring: {
      en: 'Relay: VCC → 5V, GND → GND, IN → pin 7, COM → 5V, NO → 220 Ω → LED → GND. Button on pin 8 with a 10 kΩ pull-down.',
      ar: 'الريليه: ‏VCC ← 5V، ‏GND ← GND، ‏IN ← الرجل 7، ‏COM ← 5V، ‏NO ← 220Ω ← ليد ← GND. الزر على الرجل 8 مع مقاومة سحب 10kΩ.',
    },
    partsList: { en: '1 relay module, 1 button, 1 LED, 220 Ω + 10 kΩ', ar: 'وحدة ريليه، زر، ليد، مقاومتان 220Ω و10kΩ' },
    parts: ['relay-module', 'button', 'led'],
    pins: [
      { pin: 8, role: 'button', input: true },
      { pin: 7, role: 'relay IN' },
    ],
    solutionFile: '13-relay-lamp.ino',
  },
  {
    id: 14,
    slug: 'rgb-colours',
    title: { en: 'RGB LED colours', ar: 'ألوان الليد RGB' },
    description: { en: 'Mix red, green and blue with analogWrite() to show seven colours in turn.', ar: 'امزج الأحمر والأخضر والأزرق بـ analogWrite() لعرض سبعة ألوان بالتتابع.' },
    wiring: { en: 'RGB LED (common cathode): COM → GND; R → 220 Ω → pin 9, G → 220 Ω → pin 10, B → 220 Ω → pin 11.', ar: 'ليد RGB (كاثود مشترك): COM ← GND؛ R ← 220Ω ← الرجل 9، G ← 220Ω ← الرجل 10، B ← 220Ω ← الرجل 11.' },
    partsList: { en: '1 RGB LED, 3 × 220 Ω', ar: 'ليد RGB، 3 مقاومات 220Ω' },
    parts: ['rgb-led'],
    pins: [
      { pin: 9, role: 'red', pwm: true },
      { pin: 10, role: 'green', pwm: true },
      { pin: 11, role: 'blue', pwm: true },
    ],
    solutionFile: '14-rgb-colours.ino',
  },
  {
    id: 15,
    slug: 'seven-segment-counter',
    title: { en: 'Count on a 7-segment display', ar: 'عدّ على شاشة 7 قطع' },
    description: { en: 'Show the digits 0 to 9 one after the other on a common-cathode 7-segment display.', ar: 'اعرض الأرقام من 0 إلى 9 بالتتابع على شاشة 7 قطع بكاثود مشترك.' },
    wiring: { en: 'Segments a–g → 220 Ω → pins 2–8; COM → GND.', ar: 'القطع a–g ← 220Ω ← الأرجل 2–8؛ COM ← GND.' },
    partsList: { en: '1 7-segment display, 7 × 220 Ω', ar: 'شاشة 7 قطع، 7 مقاومات 220Ω' },
    parts: ['7seg'],
    pins: [
      { pin: 2, role: 'a' },
      { pin: 3, role: 'b' },
      { pin: 4, role: 'c' },
      { pin: 5, role: 'd' },
      { pin: 6, role: 'e' },
      { pin: 7, role: 'f' },
      { pin: 8, role: 'g' },
    ],
    solutionFile: '15-seven-segment-counter.ino',
  },
  {
    id: 16,
    slug: 'shift-register-leds',
    title: { en: '4 LEDs from a 74HC595', ar: '4 ليدات من مسجل إزاحة 74HC595' },
    description: { en: 'Drive four LEDs with only three Arduino pins through a 74HC595 shift register (shiftOut).', ar: 'شغّل أربعة ليدات بثلاث أرجل فقط عبر مسجل الإزاحة 74HC595 (shiftOut).' },
    wiring: {
      en: '74HC595: VCC → 5V, GND → GND, MR → 5V, OE → GND, DS → pin 11, SHCP → pin 12, STCP → pin 8. LEDs on QA–QD through 220 Ω to GND.',
      ar: '74HC595: ‏VCC ← 5V، ‏GND ← GND، ‏MR ← 5V، ‏OE ← GND، ‏DS ← الرجل 11، ‏SHCP ← الرجل 12، ‏STCP ← الرجل 8. الليدات على QA–QD عبر 220Ω إلى GND.',
    },
    partsList: { en: '1 74HC595, 4 LEDs, 4 × 220 Ω', ar: 'مسجل 74HC595، 4 ليدات، 4 مقاومات 220Ω' },
    parts: ['74hc595', 'led'],
    pins: [
      { pin: 11, role: 'DS data' },
      { pin: 12, role: 'SHCP clock' },
      { pin: 8, role: 'STCP latch' },
    ],
    solutionFile: '16-shift-register-leds.ino',
  },
  {
    id: 17,
    slug: 'joystick-reader',
    title: { en: 'Read an analog joystick', ar: 'قراءة عصا تحكم تناظرية' },
    description: { en: 'Print the X/Y position of the joystick and whether it is pressed.', ar: 'اطبع موضع X/Y لعصا التحكم وهل هي مضغوطة.' },
    wiring: { en: 'Joystick: +5V → 5V, GND → GND, VRx → A0, VRy → A1, SW → pin 2 (internal pull-up).', ar: 'عصا التحكم: ‏+5V ← 5V، ‏GND ← GND، ‏VRx ← A0، ‏VRy ← A1، ‏SW ← الرجل 2 (مقاومة رفع داخلية).' },
    partsList: { en: '1 joystick, 5 wires', ar: 'عصا تحكم، 5 أسلاك' },
    parts: ['joystick'],
    pins: [
      { pin: 54, role: 'VRx (A0)', analogChannel: 0 },
      { pin: 55, role: 'VRy (A1)', analogChannel: 1 },
      { pin: 2, role: 'SW', input: true },
    ],
    solutionFile: '17-joystick-reader.ino',
  },
  {
    id: 18,
    slug: 'keypad-lock',
    title: { en: 'Keypad lock', ar: 'قفل بلوحة مفاتيح' },
    description: { en: 'Scan the 4×4 keypad by hand; the code 1234 followed by # unlocks the LED on pin 13.', ar: 'امسح لوحة المفاتيح 4×4 يدوياً؛ الرمز 1234 ثم # يفتح القفل (الليد على الرجل 13).' },
    wiring: { en: 'Keypad rows R1–R4 → pins 2–5, columns C1–C4 → pins 6–9. LED on pin 13 with 220 Ω.', ar: 'صفوف لوحة المفاتيح R1–R4 ← الأرجل 2–5، الأعمدة C1–C4 ← الأرجل 6–9. الليد على الرجل 13 مع 220Ω.' },
    partsList: { en: '1 keypad 4×4, 1 LED, 220 Ω', ar: 'لوحة مفاتيح 4×4، ليد، مقاومة 220Ω' },
    parts: ['keypad', 'led'],
    pins: [
      { pin: 2, role: 'R1' },
      { pin: 6, role: 'C1', input: true },
      { pin: 13, role: 'LED' },
    ],
    solutionFile: '18-keypad-lock.ino',
  },
  {
    id: 19,
    slug: 'bluetooth-led',
    title: { en: 'Bluetooth LED control (HC-05)', ar: 'التحكم بالليد عبر البلوتوث (HC-05)' },
    description: { en: 'A phone sends "1" or "0" over Bluetooth; the Arduino switches the LED and answers back.', ar: 'يرسل الهاتف "1" أو "0" عبر البلوتوث؛ يشغّل الأردوينو الليد أو يطفئه ويردّ على الهاتف.' },
    wiring: { en: 'HC-05: VCC → 5V, GND → GND, TXD → pin 10, RXD → pin 11 (SoftwareSerial). LED on pin 13 with 220 Ω. Use the phone terminal in the inspector.', ar: 'HC-05: ‏VCC ← 5V، ‏GND ← GND، ‏TXD ← الرجل 10، ‏RXD ← الرجل 11 (SoftwareSerial). الليد على الرجل 13 مع 220Ω. استعمل طرفية الهاتف في لوحة التحكم.' },
    partsList: { en: '1 HC-05 module, 1 LED, 220 Ω', ar: 'وحدة HC-05، ليد، مقاومة 220Ω' },
    parts: ['hc-05', 'led'],
    pins: [
      { pin: 10, role: 'RX from HC-05', input: true },
      { pin: 11, role: 'TX to HC-05' },
      { pin: 13, role: 'LED' },
    ],
    solutionFile: '19-bluetooth-led.ino',
  },
  {
    id: 20,
    slug: 'bluetooth-distance',
    title: { en: 'Phone station: distance on the LCD and over Bluetooth, night light', ar: 'محطة الهاتف: المسافة على الشاشة وعبر البلوتوث، وإنارة ليلية' },
    description: { en: 'Measure the distance with the HC-SR04, show it live on the LCD and send it every half second to the phone over the HC-05; the LDR switches the LED on in the dark and off in daylight. The distance the sensor sees is the real distance between the phone and this PC, estimated from the phone\'s Bluetooth signal strength (rough, ±1 m): switch on «Advertise for distance» in the phone app, press «Find phone» in the 📱 panel, put the phone 1 m away once and press calibrate. The phone\'s light sensor sets the room light, and its quick buttons drive the LED: «1» / «LED ON» on, «0» / «LED OFF» off, «B» blink, «A» night light again.', ar: 'قِس المسافة بحساس HC-SR04، اعرضها حيّةً على الشاشة LCD، وأرسلها كل نصف ثانية إلى الهاتف عبر HC-05؛ وحساس الإنارة LDR يضيء الليد في العتمة ويطفئه في النهار. المسافة التي يراها الحساس هي المسافة الحقيقية بين الهاتف وهذا الكمبيوتر، مقدّرةً من قوة إشارة بلوتوث الهاتف (تقريبية، ±1 م): فعّل «الإعلان للمسافة» في تطبيق الهاتف، اضغط «ابحث عن الهاتف» في لوحة 📱، ضع الهاتف على بعد متر مرة واحدة واضغط المعايرة. وحساس إضاءة الهاتف يحدد إنارة الغرفة، وأزراره السريعة تتحكم بالليد: «1» / «LED ON» إضاءة، «0» / «LED OFF» إطفاء، «B» وميض، «A» عودة إلى الإنارة الليلية.' },
    wiring: { en: 'HC-SR04: VCC → 5V, GND → GND, TRIG → pin 9, ECHO → pin 8. HC-05: VCC → 5V, GND → GND, TXD → pin 10, RXD → pin 11 (SoftwareSerial). LCD 16×2 I2C (0x27): GND → GND, VCC → 5V, SDA → pin 20, SCL → pin 21. LDR from 5V to A0, 10 kΩ from A0 to GND, LED on pin 13 with 220 Ω. Open the 📱 Phone panel, open the link and connect the phone app.', ar: 'HC-SR04: ‏VCC ← 5V، ‏GND ← GND، ‏TRIG ← الرجل 9، ‏ECHO ← الرجل 8. ‏HC-05: ‏VCC ← 5V، ‏GND ← GND، ‏TXD ← الرجل 10، ‏RXD ← الرجل 11 (SoftwareSerial). شاشة LCD 16×2 I2C ‏(0x27): ‏GND ← GND، ‏VCC ← 5V، ‏SDA ← الرجل 20، ‏SCL ← الرجل 21. المقاومة الضوئية LDR من 5V إلى A0، مقاومة 10kΩ من A0 إلى GND، الليد على الرجل 13 مع 220Ω. افتح لوحة 📱 الهاتف، افتح الربط، وصِل تطبيق الهاتف.' },
    partsList: { en: '1 HC-SR04, 1 HC-05 module, 1 LCD 16×2 (I2C), 1 LDR, 1 LED, 220 Ω + 10 kΩ resistors, 17 wires', ar: 'حساس HC-SR04، وحدة HC-05، شاشة LCD 16×2 ‏(I2C)، مقاومة ضوئية LDR، ليد، مقاومتان 220Ω و10kΩ، 17 سلكاً' },
    parts: ['hc-sr04', 'hc-05', 'lcd1602-i2c', 'ldr', 'led'],
    pins: [
      { pin: 9, role: 'TRIG' },
      { pin: 8, role: 'ECHO', input: true },
      { pin: 10, role: 'RX from HC-05', input: true },
      { pin: 11, role: 'TX to HC-05' },
      { pin: 20, role: 'LCD SDA' },
      { pin: 21, role: 'LCD SCL' },
      { pin: 54, role: 'LDR divider (A0)', analogChannel: 0 },
      { pin: 13, role: 'LED' },
    ],
    solutionFile: '20-bluetooth-distance.ino',
    phoneDistance: 'signal',
  },
];

export function experimentById(id: number): Experiment {
  const e = EXPERIMENTS.find((x) => x.id === id);
  if (!e) throw new Error(`No experiment ${id}`);
  return e;
}
