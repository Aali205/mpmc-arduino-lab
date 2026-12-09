/**
 * The 10 course experiments: identity, pins and the expected ideal wiring.
 * Solution sketches live in sketches/solutions/ for now (plain text until
 * Milestone 5 encrypts them). Titles follow the user's prototype.
 */
export type PartKind = 'led' | 'button' | 'pot' | 'buzzer' | 'ldr';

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
];

export function experimentById(id: number): Experiment {
  const e = EXPERIMENTS.find((x) => x.id === id);
  if (!e) throw new Error(`No experiment ${id}`);
  return e;
}
