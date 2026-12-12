import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lintSketch, type LintIssue } from '../src/lint/sketchLint';

const errors = (src: string): LintIssue[] => lintSketch(src).filter((i) => i.severity === 'error');
const en = (src: string): string[] => lintSketch(src).map((i) => `${i.line}:${i.severity}:${i.message.en}`);

const OK = `// Blink
const int ledPin = 13;
unsigned long last = 0;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
  Serial.println("ready");
}

void loop() {
  if (millis() - last >= 1000) {
    last = millis();
    digitalWrite(ledPin, !digitalRead(ledPin));
  }
  int v = analogRead(A0);
  int b = map(v, 0, 1023, 0, 255);
  analogWrite(9, constrain(b, 0, 255));
  for (int i = 0; i < 3; i++) {
    tone(8, 440 + i * 100, 50);
    delay(60);
  }
}
`;

describe('sketch linter', () => {
  it('is silent on a correct sketch', () => {
    expect(en(OK)).toEqual([]);
  });

  it('is silent on every course solution and the blink demo', () => {
    const dir = resolve(__dirname, '..', 'sketches', 'solutions');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ino'))) {
      const src = readFileSync(resolve(dir, f), 'utf8');
      expect(en(src), f).toEqual([]);
    }
    const demo = readFileSync(resolve(__dirname, '..', 'sketches', 'blink', 'blink.ino'), 'utf8');
    expect(en(demo)).toEqual([]);
  });

  it('flags wrong capitalisation with the exact spelling as the fix', () => {
    const [i] = errors('void setup() {\n  pinmode(13, OUTPUT);\n}\nvoid loop() {}\n');
    expect(i).toMatchObject({ line: 2, from: 2, to: 9, replacement: 'pinMode' });
    expect(i!.message.en).toMatch(/wrong capital/);
    expect(i!.fix.ar).toContain('pinMode');
  });

  it('suggests the nearest Arduino function for a typo', () => {
    const [i] = errors('void setup() {}\nvoid loop() {\n  dealy(500);\n}\n');
    expect(i).toMatchObject({ line: 3, replacement: 'delay' });
    expect(i!.fix.en).toBe('Did you mean delay?');
  });

  it('explains ON/OFF, missing semicolons, = in conditions and a missing )', () => {
    const src = ['void setup() {', '  pinMode(13, OUTPUT)', '}', 'void loop() {', '  digitalWrite(13, ON);', '  if (x = 1) {', '    delay((100);', '  }', '}', ''].join('\n');
    const list = en(src);
    expect(list).toContain('2:error:Missing ; at the end of this statement.');
    expect(list).toContain('5:error:"ON" does not exist in Arduino.');
    expect(list).toContain('6:error:A single = inside a condition assigns a value instead of comparing.');
    expect(list).toContain('6:error:"x" is used but never declared.');
    expect(list).toContain('7:error:Missing 1 closing ) before the ;');
  });

  it('reports a missing comma and a wrong argument count with an example', () => {
    const list = lintSketch('void setup() {\n  pinMode(13 OUTPUT);\n  digitalWrite(13);\n}\nvoid loop() {}\n');
    expect(list.map((i) => i.message.en)).toEqual([
      'Missing comma between the arguments of pinMode.',
      'digitalWrite takes 2 argument(s) (pin, HIGH or LOW); you gave 1.',
    ]);
    expect(list[0]!.replacement).toBe('13, OUTPUT');
    expect(list[1]!.fix.ar).toContain('digitalWrite(13, HIGH);');
  });

  it('wants setup() and loop(), with void and parentheses', () => {
    expect(en('int x = 1;\n')).toEqual(['1:error:No void setup() and loop() in this sketch.']);
    expect(en('setup() {\n}\nvoid loop() {}\n')[0]).toBe('1:error:setup() has no return type.');
    expect(en('void setup() {}\nvoid loop {\n}\n')[0]).toBe('2:error:loop is a function: it needs ().');
  });

  it('catches unbalanced braces, unclosed strings and Arabic characters in code', () => {
    expect(en('void setup() {\nvoid loop() {\n}\n')).toContain('3:error:1 block(s) opened with { but never closed with }.');
    expect(en('void setup() {\n  Serial.begin(9600);\n  Serial.println("hi);\n}\nvoid loop() {}\n')).toContain('3:error:This text is not closed: the closing quote is missing.');
    const ar = lintSketch('void setup() {\n  pinMode(13، OUTPUT);\n}\nvoid loop() {}\n');
    expect(ar[0]).toMatchObject({ line: 2, replacement: ',' });
    expect(ar[0]!.message.ar).toContain('فاصلة عربية');
  });

  it('knows Serial members and warns about a missing Serial.begin', () => {
    const list = lintSketch('void setup() {}\nvoid loop() {\n  Serial.printn("x");\n}\n');
    expect(list.map((i) => `${i.severity}:${i.message.en}`)).toEqual([
      'warning:Serial is used but Serial.begin() is never called.',
      'error:Serial has no function "printn".',
    ]);
    expect(list[1]!.replacement).toBe('println');
  });

  it('warns when a pin is written without pinMode, but not for pins set up with a variable mode', () => {
    expect(en('void setup() {}\nvoid loop() {\n  digitalWrite(13, HIGH);\n}\n')).toEqual(['3:warning:Pin 13 is written with digitalWrite but never set as an output.']);
    expect(en('int mode = OUTPUT;\nvoid setup() { pinMode(13, mode); }\nvoid loop() { digitalWrite(13, HIGH); }\n')).toEqual([]);
  });

  it('stays quiet about register names and library symbols', () => {
    expect(en('void setup() {\n  DDRB |= (1 << PB7);\n  TCCR1A = 0;\n}\nvoid loop() {\n  PORTB ^= _BV(PB7);\n}\n')).toEqual([]);
    expect(en('#include <Servo.h>\nServo s;\nvoid setup() {\n  s.attach(9);\n}\nvoid loop() {\n  s.write(90);\n}\n')).toEqual([]);
  });

  it('does not report semicolons for multi-line calls, headers, else and do-while', () => {
    const src = [
      'int add(int a,', '        int b)', '{', '  return a +', '         b;', '}', 'void setup()', '{', '  int i = 0;', '  do {', '    i++;', '  } while (i < 3);',
      '  if (i > 1)', '    delay(1);', '  else', '    delay(2);', '}', 'void loop() {}', '',
    ].join('\n');
    expect(en(src)).toEqual([]);
  });
});
