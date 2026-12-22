/**
 * Live checker for student sketches: runs in the editor while typing, before
 * any compile, and explains the usual beginner mistakes in Arabic and English
 * with a concrete fix. It is a set of targeted heuristics on a masked copy of
 * the source (comments and strings blanked), not a C++ parser: every check
 * is written to stay quiet when unsure, so a clean sketch shows nothing and
 * the real compiler remains the final word.
 */

export interface Msg {
  en: string;
  ar: string;
}

export interface LintIssue {
  /** 1-based line */
  line: number;
  /** 0-based character range inside the line */
  from: number;
  to: number;
  severity: 'error' | 'warning';
  /** what is wrong */
  message: Msg;
  /** how to write it correctly */
  fix: Msg;
  /** text that replaces [from, to) when the student clicks the quick fix */
  replacement?: string | undefined;
}

const m = (en: string, ar: string): Msg => ({ en, ar });

// ---------------------------------------------------------------- vocabulary
const KEYWORDS = [
  'void', 'int', 'long', 'short', 'unsigned', 'signed', 'char', 'float', 'double', 'bool', 'boolean', 'byte', 'word', 'const', 'static',
  'volatile', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return', 'true', 'false', 'struct',
  'enum', 'typedef', 'sizeof', 'String', 'auto', 'class', 'public', 'private', 'protected', 'this', 'new', 'delete', 'goto', 'union',
  'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t', 'size_t', 'NULL', 'nullptr', 'PROGMEM',
  'extern', 'inline', 'register', 'operator', 'template', 'typename', 'namespace', 'using', 'virtual', 'friend', 'explicit', 'constexpr',
];
const TYPES = new Set([
  'void', 'int', 'long', 'short', 'unsigned', 'signed', 'char', 'float', 'double', 'bool', 'boolean', 'byte', 'word', 'String', 'auto',
  'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t', 'size_t', 'const', 'static', 'volatile', 'extern',
]);
/** Arduino / C functions a course sketch may call without any #include */
const FUNCTIONS = [
  'pinMode', 'digitalWrite', 'digitalRead', 'analogWrite', 'analogRead', 'analogReference', 'delay', 'delayMicroseconds', 'millis', 'micros',
  'tone', 'noTone', 'map', 'constrain', 'min', 'max', 'abs', 'sq', 'sqrt', 'pow', 'sin', 'cos', 'tan', 'random', 'randomSeed', 'pulseIn',
  'pulseInLong', 'shiftOut', 'shiftIn', 'attachInterrupt', 'detachInterrupt', 'digitalPinToInterrupt', 'interrupts', 'noInterrupts', 'sei',
  'cli', 'bit', 'bitRead', 'bitWrite', 'bitSet', 'bitClear', 'lowByte', 'highByte', 'isDigit', 'isAlpha', 'isAlphaNumeric', 'isSpace',
  'isUpperCase', 'isLowerCase', 'toUpperCase', 'toLowerCase', 'setup', 'loop', 'main', 'yield', 'F', 'ISR', '_BV', 'strlen', 'strcpy',
  'strncpy', 'strcmp', 'strcat', 'memset', 'memcpy', 'sprintf', 'snprintf', 'printf', 'itoa', 'atoi', 'atol', 'atof', 'dtostrf', 'rand',
  'srand', 'exit', 'floor', 'ceil', 'round', 'fabs', 'fmod', 'log', 'exp', 'isnan', 'isinf', 'digitalPinToPort', 'digitalPinToBitMask',
  'portOutputRegister', 'portInputRegister', 'portModeRegister', 'pgm_read_byte', 'pgm_read_word', 'malloc', 'free', 'wdt_enable',
  'wdt_disable', 'wdt_reset', '_delay_ms', '_delay_us', 'Serial', 'Serial1', 'Serial2', 'Serial3', 'EEPROM', 'Wire', 'SPI',
];
const CONSTANTS = [
  'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN', 'PI', 'HALF_PI', 'TWO_PI', 'DEG_TO_RAD', 'RAD_TO_DEG', 'EULER',
  'CHANGE', 'RISING', 'FALLING', 'DEC', 'HEX', 'OCT', 'BIN', 'DEFAULT', 'INTERNAL', 'INTERNAL1V1', 'INTERNAL2V56', 'EXTERNAL', 'F_CPU',
  'ARDUINO', 'SERIAL_8N1', 'LSBFIRST', 'MSBFIRST', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12',
  'A13', 'A14', 'A15', 'NOT_AN_INTERRUPT', 'NOT_A_PIN', 'NOT_A_PORT',
];
const SERIAL_MEMBERS = [
  'begin', 'end', 'print', 'println', 'write', 'available', 'availableForWrite', 'read', 'peek', 'flush', 'setTimeout', 'parseInt',
  'parseFloat', 'readString', 'readStringUntil', 'readBytes', 'readBytesUntil', 'find', 'findUntil',
];
const KNOWN = new Set([...KEYWORDS, ...FUNCTIONS, ...CONSTANTS]);
const KNOWN_LOWER = new Map<string, string>();
for (const k of KNOWN) if (!KNOWN_LOWER.has(k.toLowerCase())) KNOWN_LOWER.set(k.toLowerCase(), k);
const CONTROL = new Set(['if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'return', 'break', 'continue']);

/** words students write instead of the real constant */
const ALIASES: Record<string, string> = { ON: 'HIGH', OFF: 'LOW', TRUE: 'true', FALSE: 'false', HI: 'HIGH', LO: 'LOW', True: 'true', False: 'false', NULL_: 'NULL' };

/** argument counts (min, max) and a human-readable example */
const ARITY: Record<string, { min: number; max: number; example: string; params: Msg }> = {
  pinMode: { min: 2, max: 2, example: 'pinMode(13, OUTPUT);', params: m('pin, mode', 'الرجل، النمط') },
  digitalWrite: { min: 2, max: 2, example: 'digitalWrite(13, HIGH);', params: m('pin, HIGH or LOW', 'الرجل، HIGH أو LOW') },
  digitalRead: { min: 1, max: 1, example: 'int v = digitalRead(8);', params: m('pin', 'الرجل') },
  analogWrite: { min: 2, max: 2, example: 'analogWrite(13, 128);', params: m('pin, value 0–255', 'الرجل، قيمة 0–255') },
  analogRead: { min: 1, max: 1, example: 'int v = analogRead(A0);', params: m('analog pin', 'رجل تناظرية') },
  delay: { min: 1, max: 1, example: 'delay(1000);', params: m('milliseconds', 'ميلي ثانية') },
  delayMicroseconds: { min: 1, max: 1, example: 'delayMicroseconds(10);', params: m('microseconds', 'ميكرو ثانية') },
  millis: { min: 0, max: 0, example: 'unsigned long t = millis();', params: m('nothing', 'لا شيء') },
  micros: { min: 0, max: 0, example: 'unsigned long t = micros();', params: m('nothing', 'لا شيء') },
  tone: { min: 2, max: 3, example: 'tone(9, 1000);', params: m('pin, frequency[, duration]', 'الرجل، التردد[، المدة]') },
  noTone: { min: 1, max: 1, example: 'noTone(9);', params: m('pin', 'الرجل') },
  map: { min: 5, max: 5, example: 'map(v, 0, 1023, 0, 255)', params: m('value, fromLow, fromHigh, toLow, toHigh', 'القيمة، من، إلى، من، إلى') },
  constrain: { min: 3, max: 3, example: 'constrain(v, 0, 255)', params: m('value, low, high', 'القيمة، الأدنى، الأعلى') },
  randomSeed: { min: 1, max: 1, example: 'randomSeed(analogRead(A0));', params: m('seed', 'البذرة') },
  'Serial.begin': { min: 1, max: 2, example: 'Serial.begin(9600);', params: m('baud rate', 'سرعة الاتصال') },
};
const PIN_MODES = new Set(['INPUT', 'OUTPUT', 'INPUT_PULLUP']);
const LEVELS = new Set(['HIGH', 'LOW', 'true', 'false', '0', '1']);

/** register / bit names from <avr/io.h> are valid without any include; keep quiet about ALL-CAPS names */
const looksLikeMacro = (w: string): boolean => /^[A-Z][A-Z0-9_]+$/.test(w);

// ---------------------------------------------------------------- helpers
function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}

function suggest(word: string, pool: Iterable<string>): string | null {
  const exact = KNOWN_LOWER.get(word.toLowerCase());
  if (exact && exact !== word) return exact;
  if (word.length < 4) return null;
  let best: string | null = null;
  let bestD = 3;
  for (const k of pool) {
    if (Math.abs(k.length - word.length) > 2) continue;
    const d = levenshtein(word.toLowerCase(), k.toLowerCase());
    if (d < bestD || (d === bestD && best && k.length > best.length)) {
      bestD = d;
      best = k;
    }
  }
  return bestD <= 2 ? best : null;
}

interface Masked {
  /** source with comments and string/char literals blanked (newlines kept) */
  code: string;
  issues: LintIssue[];
  lines: string[];
  rawLines: string[];
}

/** blank out comments and literals; report unterminated ones and non-ASCII characters in code */
function mask(src: string): Masked {
  const out: string[] = [];
  const issues: LintIssue[] = [];
  let state: 'code' | 'line' | 'block' | 'str' | 'chr' = 'code';
  let line = 1;
  let col = 0;
  let litStart = { line: 1, col: 0 };
  let blockStart = { line: 1, col: 0 };
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    const n = src[i + 1];
    if (c === '\n') {
      if (state === 'str' || state === 'chr') {
        issues.push({
          line: litStart.line,
          from: litStart.col,
          to: col,
          severity: 'error',
          message: m('This text is not closed: the closing quote is missing.', 'هذا النص غير مغلق: علامة الاقتباس الختامية ناقصة.'),
          fix: m('Add the closing quote on the same line, e.g. Serial.println("hello");', 'أضف علامة الاقتباس الختامية في السطر نفسه، مثل Serial.println("hello");'),
        });
        state = 'code';
      }
      if (state === 'line') state = 'code';
      out.push('\n');
      line++;
      col = 0;
      continue;
    }
    switch (state) {
      case 'code':
        if (c === '/' && n === '/') {
          state = 'line';
          out.push(' ');
        } else if (c === '/' && n === '*') {
          state = 'block';
          blockStart = { line, col };
          out.push(' ');
        } else if (c === '"') {
          state = 'str';
          litStart = { line, col };
          out.push('"');
        } else if (c === "'") {
          state = 'chr';
          litStart = { line, col };
          out.push("'");
        } else {
          if (c.charCodeAt(0) > 127) {
            const arabicDigit = /[٠-٩۰-۹]/.test(c);
            const quote = /[‘’“”]/.test(c);
            const comma = c === '،' || c === '؛';
            issues.push({
              line,
              from: col,
              to: col + 1,
              severity: 'error',
              message: arabicDigit
                ? m(`Arabic digit "${c}" in code.`, `رقم عربي "${c}" داخل الكود.`)
                : quote
                  ? m(`Curly quote ${c} in code: the compiler only knows straight quotes.`, `علامة اقتباس منحنية ${c} داخل الكود: المترجم لا يعرف إلا علامات الاقتباس المستقيمة.`)
                  : comma
                    ? m(`Arabic comma "${c}" in code.`, `فاصلة عربية "${c}" داخل الكود.`)
                    : m(`The character "${c}" is not allowed in code (only inside "text" or // comments).`, `الحرف "${c}" غير مسموح في الكود (فقط داخل "نص" أو تعليق //).`),
              fix: arabicDigit
                ? m('Use English digits 0–9.', 'استعمل الأرقام الإنجليزية 0–9.')
                : quote
                  ? m('Use straight quotes: "text" or \'c\'.', 'استعمل علامات مستقيمة: "نص" أو \'c\'.')
                  : comma
                    ? m('Use the English comma , between arguments.', 'استعمل الفاصلة الإنجليزية , بين المعاملات.')
                    : m('Switch the keyboard to English and retype this part.', 'حوّل لوحة المفاتيح إلى الإنجليزية وأعد كتابة هذا الجزء.'),
              replacement: arabicDigit ? String('0123456789'['٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(c) % 10]) : quote ? (c === '‘' || c === '’' ? "'" : '"') : comma ? ',' : undefined,
            });
          }
          out.push(c);
        }
        break;
      case 'line':
        out.push(' ');
        break;
      case 'block':
        if (c === '*' && n === '/') {
          out.push('  ');
          i++;
          col++;
          state = 'code';
        } else out.push(' ');
        break;
      case 'str':
      case 'chr': {
        const q = state === 'str' ? '"' : "'";
        if (c === '\\' && n !== undefined && n !== '\n') {
          out.push('  ');
          i++;
          col++;
        } else if (c === q) {
          out.push(q);
          state = 'code';
        } else out.push(' ');
        break;
      }
    }
    col++;
  }
  if (state === 'block') {
    issues.push({
      line: blockStart.line,
      from: blockStart.col,
      to: blockStart.col + 2,
      severity: 'error',
      message: m('This comment /* is never closed.', 'هذا التعليق /* لم يُغلق أبداً.'),
      fix: m('Add */ where the comment ends.', 'أضف */ حيث ينتهي التعليق.'),
    });
  }
  if (state === 'str' || state === 'chr') {
    issues.push({
      line: litStart.line,
      from: litStart.col,
      to: col,
      severity: 'error',
      message: m('This text is not closed: the closing quote is missing.', 'هذا النص غير مغلق: علامة الاقتباس الختامية ناقصة.'),
      fix: m('Add the closing quote.', 'أضف علامة الاقتباس الختامية.'),
    });
  }
  const code = out.join('');
  return { code, issues, lines: code.split('\n'), rawLines: src.split('\n') };
}

/** names declared in the sketch: variables, functions, parameters, #defines, enum members */
function declaredNames(code: string): Set<string> {
  const names = new Set<string>();
  for (const mm of code.matchAll(/^\s*#\s*define\s+(\w+)/gm)) names.add(mm[1]!);
  for (const mm of code.matchAll(/\benum\b[^{]*\{([^}]*)\}/g)) for (const w of mm[1]!.matchAll(/[A-Za-z_]\w*/g)) names.add(w[0]);
  for (const mm of code.matchAll(/\b(?:struct|class|union)\s+(\w+)/g)) names.add(mm[1]!);
  // a type word starts a declaration segment that runs to the next ; { ) or line end of a header
  const typeRe = new RegExp(`\\b(${[...TYPES].join('|')})\\b`, 'g');
  for (const mm of code.matchAll(typeRe)) {
    let end = mm.index! + mm[0].length;
    while (end < code.length && !';{)'.includes(code[end]!)) end++;
    const seg = code.slice(mm.index! + mm[0].length, end);
    // first name after the type (skipping * & and more type words), then names after top-level commas
    const first = /^\s*(?:(?:unsigned|signed|long|short|int|char|const|static|volatile|\*|&)\s*)*([A-Za-z_]\w*)/.exec(seg);
    if (first) names.add(first[1]!);
    let depth = 0;
    for (let i = 0; i < seg.length; i++) {
      const ch = seg[i]!;
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      else if (ch === ',' && depth === 0) {
        const w = /^\s*[*&]?\s*([A-Za-z_]\w*)/.exec(seg.slice(i + 1));
        if (w) names.add(w[1]!);
      }
    }
  }
  // function definitions and prototypes: name before "(" at the start of a line after a type
  for (const mm of code.matchAll(/^\s*(?:[\w:<>]+\s+)+[*&]?\s*(\w+)\s*\(/gm)) names.add(mm[1]!);
  return names;
}

/** split the text inside a call into top-level arguments */
function splitArgs(inner: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of inner) {
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) {
      args.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim() || args.length) args.push(cur);
  return args.filter((a, i, arr) => !(arr.length === 1 && a.trim() === ''));
}

// ---------------------------------------------------------------- the checks
export function lintSketch(source: string): LintIssue[] {
  const { code, issues, lines, rawLines } = mask(source);
  const declared = declaredNames(code);
  const hasInclude = /^\s*#\s*include\b/m.test(code);
  const push = (i: LintIssue): void => {
    issues.push(i);
  };

  // --- setup() / loop() present and well-formed
  const hasSetup = /\bvoid\s+setup\s*\(\s*(void)?\s*\)/.test(code);
  const hasLoop = /\bvoid\s+loop\s*\(\s*(void)?\s*\)/.test(code);
  for (const [i, ln] of lines.entries()) {
    const headerNoVoid = /^\s*(setup|loop)\s*\(\s*\)\s*\{?\s*$/.exec(ln);
    if (headerNoVoid) {
      push({ line: i + 1, from: ln.indexOf(headerNoVoid[1]!), to: ln.indexOf(headerNoVoid[1]!) + headerNoVoid[1]!.length, severity: 'error',
        message: m(`${headerNoVoid[1]}() has no return type.`, `${headerNoVoid[1]}() بلا نوع إرجاع.`),
        fix: m(`Write void ${headerNoVoid[1]}() {`, `اكتب void ${headerNoVoid[1]}() {`), replacement: `void ${headerNoVoid[1]}` });
    }
    const headerNoParens = /^\s*void\s+(setup|loop)\s*\{/.exec(ln);
    if (headerNoParens) {
      const at = ln.indexOf(headerNoParens[1]!);
      push({ line: i + 1, from: at, to: at + headerNoParens[1]!.length, severity: 'error',
        message: m(`${headerNoParens[1]} is a function: it needs ().`, `${headerNoParens[1]} دالة: تحتاج إلى ().`),
        fix: m(`Write void ${headerNoParens[1]}() {`, `اكتب void ${headerNoParens[1]}() {`), replacement: `${headerNoParens[1]}()` });
    }
  }
  if (!hasSetup || !hasLoop) {
    const missing = !hasSetup && !hasLoop ? 'setup() and loop()' : !hasSetup ? 'setup()' : 'loop()';
    const missingAr = !hasSetup && !hasLoop ? 'setup() و loop()' : !hasSetup ? 'setup()' : 'loop()';
    // do not double-report when a misspelt/typo header is already flagged
    const alreadyFlagged = issues.some((x) => /setup|loop/.test(x.message.en));
    if (!alreadyFlagged && source.trim().length > 0) {
      const firstNonEmpty = Math.max(0, lines.findIndex((l) => l.trim().length > 0));
      push({ line: firstNonEmpty + 1, from: 0, to: Math.max(1, lines[firstNonEmpty]!.length), severity: 'error',
        message: m(`No void ${missing} in this sketch.`, `لا توجد void ${missingAr} في هذا الكود.`),
        fix: m('Every Arduino sketch needs both:\nvoid setup() { ... }   // runs once\nvoid loop() { ... }    // repeats forever', 'كل كود أردوينو يحتاج الاثنتين:\nvoid setup() { ... }   // تعمل مرة واحدة\nvoid loop() { ... }    // تتكرر دائماً') });
    }
  }

  // --- identifiers: typos, wrong case, undeclared, Serial members, aliases
  const idRe = /(?<!\w)[A-Za-z_]\w*/g; // not the b/x of 0b1010 / 0xFF
  const pinModeSet = new Set<string>();
  for (const mm of code.matchAll(/\bpinMode\s*\(\s*([A-Za-z_]\w*|\d+)\s*,\s*OUTPUT\s*\)/g)) pinModeSet.add(mm[1]!);
  const hasSerialBegin = /\bSerial\.begin\s*\(/.test(code);
  let serialWarned = false;
  for (const [li, ln] of lines.entries()) {
    if (/^\s*#/.test(ln)) continue; // preprocessor lines are handled elsewhere
    for (const mm of ln.matchAll(idRe)) {
      const w = mm[0];
      const at = mm.index!;
      const before = ln.slice(0, at);
      const after = ln.slice(at + w.length);
      const isCall = /^\s*\(/.test(after);
      const afterDot = /(\.|->)\s*$/.test(before);
      if (afterDot) {
        const obj = /([A-Za-z_]\w*)\s*(\.|->)\s*$/.exec(before)?.[1];
        if (obj && /^Serial[0-3]?$/.test(obj) && !SERIAL_MEMBERS.includes(w)) {
          const s = suggest(w, SERIAL_MEMBERS) ?? (SERIAL_MEMBERS.find((x) => x.toLowerCase() === w.toLowerCase()) ?? null);
          push({ line: li + 1, from: at, to: at + w.length, severity: 'error',
            message: m(`Serial has no function "${w}".`, `Serial لا تملك دالة باسم "${w}".`),
            fix: s ? m(`Did you mean Serial.${s}( )?`, `هل تقصد Serial.${s}( )؟`) : m('Use Serial.begin, Serial.print, Serial.println, Serial.available or Serial.read.', 'استعمل Serial.begin أو Serial.print أو Serial.println أو Serial.available أو Serial.read.'),
            ...(s ? { replacement: s } : {}) });
        }
        continue;
      }
      if (/^\d/.test(w)) continue;
      if (KNOWN.has(w) || declared.has(w)) {
        if (w === 'Serial' && !hasSerialBegin && !serialWarned && /^\s*\.\s*print/.test(after)) {
          serialWarned = true;
          push({ line: li + 1, from: at, to: at + w.length, severity: 'warning',
            message: m('Serial is used but Serial.begin() is never called.', 'تُستعمل Serial لكن Serial.begin() لم تُستدعَ أبداً.'),
            fix: m('Add Serial.begin(9600); inside setup().', 'أضف Serial.begin(9600); داخل setup().') });
        }
        continue;
      }
      // not known, not declared
      if (ALIASES[w]) {
        push({ line: li + 1, from: at, to: at + w.length, severity: 'error',
          message: m(`"${w}" does not exist in Arduino.`, `"${w}" غير موجودة في أردوينو.`),
          fix: m(`Write ${ALIASES[w]} instead.`, `اكتب ${ALIASES[w]} بدلاً منها.`), replacement: ALIASES[w]! });
        continue;
      }
      const s = suggest(w, isCall ? FUNCTIONS : KNOWN);
      if (s && s.toLowerCase() === w.toLowerCase()) {
        push({ line: li + 1, from: at, to: at + w.length, severity: 'error',
          message: m(`"${w}" is written with the wrong capital letters. C++ is case-sensitive.`, `"${w}" مكتوبة بأحرف كبيرة/صغيرة خاطئة. لغة C++ تفرّق بين الأحرف الكبيرة والصغيرة.`),
          fix: m(`Write exactly: ${s}`, `اكتبها هكذا بالضبط: ${s}`), replacement: s });
        continue;
      }
      if (s && !declared.has(s)) {
        push({ line: li + 1, from: at, to: at + w.length, severity: 'error',
          message: m(`"${w}" is misspelt: there is no such ${isCall ? 'function' : 'name'}.`, `"${w}" مكتوبة خطأ: لا توجد ${isCall ? 'دالة' : 'كلمة'} بهذا الاسم.`),
          fix: m(`Did you mean ${s}?`, `هل تقصد ${s}؟`), replacement: s });
        continue;
      }
      if (looksLikeMacro(w) || hasInclude) continue; // register names / library symbols: the compiler decides
      if (isCall) {
        push({ line: li + 1, from: at, to: at + w.length, severity: 'error',
          message: m(`The function "${w}" is not defined in this sketch and is not an Arduino function.`, `الدالة "${w}" غير معرّفة في هذا الكود وليست من دوال أردوينو.`),
          fix: m(`Check the spelling, or define it: void ${w}() { ... }`, `تأكد من الإملاء، أو عرّفها: void ${w}() { ... }`) });
      } else {
        push({ line: li + 1, from: at, to: at + w.length, severity: 'error',
          message: m(`"${w}" is used but never declared.`, `"${w}" مستعملة لكنها لم تُعرَّف.`),
          fix: m(`Declare it first with its type, e.g. int ${w} = 13; (or check the spelling).`, `عرّفها أولاً مع نوعها، مثل int ${w} = 13; (أو تأكد من الإملاء).`) });
      }
    }
  }

  // --- known calls: argument count, missing commas, bad constants, pinMode warning
  const badCharLines = new Set(issues.filter((x) => /in code/.test(x.message.en)).map((x) => x.line));
  const callRe = /\b(Serial\.begin|pinMode|digitalWrite|digitalRead|analogWrite|analogRead|delay|delayMicroseconds|millis|micros|tone|noTone|map|constrain|randomSeed)\s*\(/g;
  for (const [li, ln] of lines.entries()) {
    if (badCharLines.has(li + 1)) continue;
    for (const mm of ln.matchAll(callRe)) {
      const name = mm[1]!;
      const open = mm.index! + mm[0].length - 1;
      // find the matching ")" on this line
      let depth = 0;
      let close = -1;
      for (let i = open; i < ln.length; i++) {
        if (ln[i] === '(') depth++;
        else if (ln[i] === ')' && --depth === 0) {
          close = i;
          break;
        }
      }
      if (close < 0) continue; // multi-line or missing ) — handled by the paren check
      const inner = ln.slice(open + 1, close);
      const args = splitArgs(inner);
      const spec = ARITY[name]!;
      const nameAt = mm.index!;
      // two bare tokens with only spaces between them → a comma is missing
      const missingComma = args.find((a) => /^\s*[\w.]+\s+[\w.]+\s*$/.test(a) && !/^\s*(unsigned|signed|long|short|int|const)\b/.test(a));
      if (missingComma) {
        const at = open + 1 + inner.indexOf(missingComma);
        push({ line: li + 1, from: at, to: at + missingComma.length, severity: 'error',
          message: m(`Missing comma between the arguments of ${name}.`, `فاصلة ناقصة بين معاملات ${name}.`),
          fix: m(`Separate them with , like: ${spec.example}`, `افصل بينها بفاصلة , هكذا: ${spec.example}`),
          replacement: missingComma.trim().replace(/\s+/, ', ') });
        continue;
      }
      if (args.length < spec.min || args.length > spec.max) {
        push({ line: li + 1, from: nameAt, to: close + 1, severity: 'error',
          message: m(`${name} takes ${spec.min === spec.max ? spec.min : `${spec.min}–${spec.max}`} argument(s) (${spec.params.en}); you gave ${args.length}.`,
            `${name} تأخذ ${spec.min === spec.max ? spec.min : `${spec.min}–${spec.max}`} معامل/معاملات (${spec.params.ar})؛ أعطيتها ${args.length}.`),
          fix: m(`Example: ${spec.example}`, `مثال: ${spec.example}`) });
        continue;
      }
      const a1 = args[1]?.trim() ?? '';
      if (name === 'pinMode' && a1 && !PIN_MODES.has(a1) && !declared.has(a1) && !/^\d+$/.test(a1)) {
        const at = open + 1 + inner.indexOf(args[1]!) + (args[1]!.length - args[1]!.trimStart().length);
        const s = suggest(a1, PIN_MODES) ?? 'OUTPUT';
        push({ line: li + 1, from: at, to: at + a1.length, severity: 'error',
          message: m(`pinMode's second argument must be INPUT, OUTPUT or INPUT_PULLUP, not "${a1}".`, `المعامل الثاني لـ pinMode يجب أن يكون INPUT أو OUTPUT أو INPUT_PULLUP، لا "${a1}".`),
          fix: m(`Write pinMode(${args[0]!.trim()}, ${s});`, `اكتب pinMode(${args[0]!.trim()}, ${s});`), replacement: s });
      }
      if (name === 'digitalWrite' && a1 && !LEVELS.has(a1) && !declared.has(a1) && !/^[\w.]+\s*\(|[!<>=&|^~+\-*/%?]/.test(a1) && !KNOWN.has(a1)) {
        const at = open + 1 + inner.indexOf(args[1]!) + (args[1]!.length - args[1]!.trimStart().length);
        const s = ALIASES[a1] ?? suggest(a1, LEVELS) ?? 'HIGH';
        push({ line: li + 1, from: at, to: at + a1.length, severity: 'error',
          message: m(`digitalWrite's second argument must be HIGH or LOW, not "${a1}".`, `المعامل الثاني لـ digitalWrite يجب أن يكون HIGH أو LOW، لا "${a1}".`),
          fix: m(`Write digitalWrite(${args[0]!.trim()}, ${s});`, `اكتب digitalWrite(${args[0]!.trim()}, ${s});`), replacement: s });
      }
      if ((name === 'digitalWrite' || name === 'analogWrite') && args[0]) {
        const pin = args[0].trim();
        if (/^(\d+|[A-Za-z_]\w*)$/.test(pin) && !pinModeSet.has(pin) && !/^A\d+$/.test(pin) && name === 'digitalWrite') {
          // only warn when no pinMode at all mentions this pin (covers pinMode(pin, mode) with a variable mode)
          if (!new RegExp(`\\bpinMode\\s*\\(\\s*${pin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*,`).test(code)) {
            const at = open + 1 + inner.indexOf(args[0]);
            push({ line: li + 1, from: nameAt, to: at + args[0].length + 1, severity: 'warning',
              message: m(`Pin ${pin} is written with digitalWrite but never set as an output.`, `الرجل ${pin} تُكتب بـ digitalWrite لكنها لم تُضبط كمخرج.`),
              fix: m(`Add pinMode(${pin}, OUTPUT); inside setup().`, `أضف pinMode(${pin}, OUTPUT); داخل setup().`) });
          }
        }
      }
    }
  }

  // --- control statements
  for (const [li, ln] of lines.entries()) {
    const noParen = /^\s*(if|while|for|switch)\s+([^(\s{].*)$/.exec(ln);
    if (noParen) {
      const at = ln.indexOf(noParen[1]!);
      push({ line: li + 1, from: at, to: ln.trimEnd().length, severity: 'error',
        message: m(`${noParen[1]} needs parentheses around its condition.`, `${noParen[1]} تحتاج إلى قوسين حول الشرط.`),
        fix: m(`Write ${noParen[1]} (${noParen[2]!.replace(/\s*\{\s*$/, '')}) {`, `اكتب ${noParen[1]} (${noParen[2]!.replace(/\s*\{\s*$/, '')}) {`) });
      continue;
    }
    const cond = /^\s*(if|while)\s*\((.*)\)\s*(;)?\s*(\{)?\s*$/.exec(ln);
    if (cond) {
      const inner = cond[2]!;
      const eq = /(^|[^=!<>])=([^=]|$)/.exec(inner);
      if (eq) {
        const at = ln.indexOf('(') + 1 + eq.index + eq[1]!.length;
        push({ line: li + 1, from: at, to: at + 1, severity: 'error',
          message: m('A single = inside a condition assigns a value instead of comparing.', 'علامة = واحدة داخل الشرط تُسند قيمة بدل أن تقارن.'),
          fix: m('To compare, use == (two equal signs): if (x == HIGH)', 'للمقارنة استعمل == (علامتا يساوي): if (x == HIGH)'), replacement: '==' });
      }
      if (cond[3]) {
        const at = ln.lastIndexOf(';');
        push({ line: li + 1, from: at, to: at + 1, severity: 'error',
          message: m(`A ; right after ${cond[1]} (...) ends it: the next block always runs.`, `علامة ; مباشرة بعد ${cond[1]} (...) تنهيه: الكتلة التالية تعمل دائماً.`),
          fix: m(`Remove the ; and open a block: ${cond[1]} (...) {`, `احذف ; وافتح كتلة: ${cond[1]} (...) {`), replacement: '' });
      }
    }
    const cmpAssign = /^\s*([A-Za-z_]\w*)\s*==\s*[^;=]+;\s*$/.exec(ln);
    if (cmpAssign) {
      const at = ln.indexOf('==');
      push({ line: li + 1, from: at, to: at + 2, severity: 'warning',
        message: m('== compares two values and throws the result away; nothing is stored.', '== تقارن قيمتين وتهمل النتيجة؛ لا يُخزَّن شيء.'),
        fix: m(`To store a value write ${cmpAssign[1]} = ...;`, `لتخزين قيمة اكتب ${cmpAssign[1]} = ...;`), replacement: '=' });
    }
    const defineSemi = /^\s*#\s*define\s+\w+\s+.*;\s*$/.exec(ln);
    if (defineSemi) {
      const at = ln.lastIndexOf(';');
      push({ line: li + 1, from: at, to: at + 1, severity: 'warning',
        message: m('A ; at the end of #define becomes part of the value and breaks the code that uses it.', 'علامة ; في نهاية #define تصبح جزءاً من القيمة وتكسر الكود الذي يستعملها.'),
        fix: m('Remove the ; — #define lines have none.', 'احذف ; — أسطر #define لا تنتهي بها.'), replacement: '' });
    }
    if (/^\s*#\s*include\b.*;\s*$/.test(ln)) {
      const at = ln.lastIndexOf(';');
      push({ line: li + 1, from: at, to: at + 1, severity: 'error',
        message: m('#include does not end with ;', '#include لا تنتهي بـ ;'), fix: m('Remove the ;', 'احذف ;'), replacement: '' });
    }
  }

  // --- parentheses per line and braces overall
  let brace = 0;
  let braceNegLine = -1;
  let depth = 0;
  for (const [li, ln] of lines.entries()) {
    const lineStartDepth = depth;
    let neg = -1;
    for (let i = 0; i < ln.length; i++) {
      const ch = ln[i]!;
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth < 0 && neg < 0) {
          neg = i;
          depth = 0;
        }
      } else if (ch === '{') brace++;
      else if (ch === '}') {
        brace--;
        if (brace < 0 && braceNegLine < 0) braceNegLine = li;
      }
    }
    const t = ln.trim();
    if (neg >= 0) {
      push({ line: li + 1, from: neg, to: neg + 1, severity: 'error',
        message: m('This ) has no matching (.', 'هذا ) ليس له ( مقابل.'), fix: m('Remove it, or add the missing ( earlier on the line.', 'احذفه، أو أضف ( الناقص قبله في السطر.'), replacement: '' });
    } else if (depth > 0 && lineStartDepth === 0 && t.endsWith(';')) {
      const missing = depth;
      depth = 0; // the statement ended here; do not drag the error into the next lines
      const at = ln.lastIndexOf(';');
      push({ line: li + 1, from: at, to: at + 1, severity: 'error',
        message: m(`Missing ${missing} closing ) before the ;`, `ينقص ${missing} قوس إغلاق ) قبل ;`), fix: m(`Write ${')'.repeat(missing)}; at the end.`, `اكتب ${')'.repeat(missing)}; في النهاية.`), replacement: `${')'.repeat(missing)};` });
    }
  }
  if (brace > 0) {
    const last = Math.max(0, lines.length - 1);
    const lastNonEmpty = (() => {
      for (let i = last; i >= 0; i--) if (lines[i]!.trim()) return i;
      return last;
    })();
    push({ line: lastNonEmpty + 1, from: 0, to: Math.max(1, lines[lastNonEmpty]!.length), severity: 'error',
      message: m(`${brace} block(s) opened with { but never closed with }.`, `${brace} كتلة فُتحت بـ { ولم تُغلق بـ }.`),
      fix: m(`Add ${'}'.repeat(brace)} at the end — every { needs its }.`, `أضف ${'}'.repeat(brace)} في النهاية — كل { تحتاج إلى }.`) });
  } else if (braceNegLine >= 0) {
    const ln = lines[braceNegLine]!;
    const at = ln.indexOf('}');
    push({ line: braceNegLine + 1, from: at, to: at + 1, severity: 'error',
      message: m('This } has no matching {.', 'هذا } ليس له { مقابل.'), fix: m('Remove it, or add the missing { above.', 'احذفه، أو أضف { الناقص قبله.'), replacement: '' });
  }

  // --- missing semicolons (conservative)
  let parenDepth = 0;
  /** brace stack: true for an initializer / argument list brace ("= {", ", {", "( {", "{ {"), false for a block */
  const braceKinds: boolean[] = [];
  let prevSig = '';
  for (const [li, ln] of lines.entries()) {
    const startDepth = parenDepth;
    const inInitializer = braceKinds.includes(true);
    for (const ch of ln) {
      if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth--;
      else if (ch === '{') braceKinds.push(/[=,({\[]/.test(prevSig));
      else if (ch === '}') braceKinds.pop();
      if (!/\s/.test(ch)) prevSig = ch;
    }
    const t = ln.trim();
    if (!t || startDepth > 0 || parenDepth !== 0 || inInitializer) continue;
    if (/^#/.test(t)) continue;
    if (/[;{}:,(]$/.test(t)) continue;
    if (/[+\-*/%=<>&|!?.^]$/.test(t)) continue;
    const firstWord = /^[A-Za-z_]\w*/.exec(t)?.[0] ?? '';
    if (firstWord && CONTROL.has(firstWord) && firstWord !== 'return' && firstWord !== 'break' && firstWord !== 'continue') continue;
    if (/^(public|private|protected)\s*:?$/.test(t)) continue;
    // function header "type name(args)" followed by "{" on the next line
    const next = lines.slice(li + 1).find((l) => l.trim())?.trim() ?? '';
    if (/^(?:[\w:<>]+\s+)+[*&]?\s*\w+\s*\([^;]*\)\s*(const)?$/.test(t) && (next.startsWith('{') || next === '')) continue;
    if (/^[+\-*/%=<>&|?.:]|^\)/.test(next) || next.startsWith('{') && /\)$/.test(t) && CONTROL.has(firstWord)) continue;
    if (next.startsWith('{')) continue; // "} else" / struct / unknown header styles
    if (/^\}\s*while\b/.test(t)) {
      /* do { } while (x) needs ; — falls through */
    } else if (/^(else|do|try)\b/.test(t) || t === '}' || /^\}/.test(t) && !/\)$/.test(t)) continue;
    // must end like a statement: ) ] identifier number or quote
    if (!/[\w)\]"']$/.test(t)) continue;
    const at = ln.trimEnd().length;
    push({ line: li + 1, from: Math.max(0, at - 1), to: at, severity: 'error',
      message: m('Missing ; at the end of this statement.', 'تنقص ; في نهاية هذه الجملة.'),
      fix: m(`End it with a semicolon: ${t.slice(-24)};`, `أنهِها بفاصلة منقوطة: ${t.slice(-24)};`), replacement: `${ln.trimEnd().slice(-1)};` });
  }

  // keep one issue per range, errors first, in document order
  const seen = new Set<string>();
  return issues
    .filter((x) => {
      const k = `${x.line}:${x.from}:${x.to}`; // one note per place: the first (most specific) wins
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.line - b.line || a.from - b.from || (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1))
    .map((x) => ({ ...x, to: Math.min(x.to, (rawLines[x.line - 1] ?? '').length) }));
}
