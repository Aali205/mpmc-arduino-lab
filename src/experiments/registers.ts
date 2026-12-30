/**
 * The Registers tab's experiments: short assembly programs the student writes
 * and then watches run register by register. Each one names what must be true
 * at the end (a register, a memory byte, a port) so "Check result" can judge it.
 */
export interface Msg {
  en: string;
  ar: string;
}

export type RegCheck = { kind: 'reg'; reg: 'A' | 'B' | 'C' | 'D' | 'E' | 'H' | 'L'; value: number } | { kind: 'mem'; addr: number; value: number } | { kind: 'port'; port: number; value: number };

export interface RegExperiment {
  id: string;
  title: Msg;
  description: Msg;
  /** memory the program reads (input data) */
  memory: { addr: number; bytes: number[] }[];
  /** the reference program */
  solution: string;
  /** what the student's program must leave behind */
  expect: RegCheck[];
}

export const REG_TEMPLATE = `; Write your 8085 program here / اكتب برنامجك هنا
; Labels end with a colon, numbers end with H for hex (e.g. 2100H).

        MVI A,00H
        HLT
`;

export const REG_EXPERIMENTS: RegExperiment[] = [
  {
    id: 'r1',
    title: { en: 'Multiply by repeated addition', ar: 'الضرب بالجمع المتكرر' },
    description: {
      en: 'Compute 3 × 4 with ADD inside a loop: B holds the number, C counts the repeats, DCR C and JNZ run the loop. Store the result at 2100H.',
      ar: 'احسب 3 × 4 بأمر ADD داخل حلقة: B يحمل العدد، C يعدّ التكرارات، DCR C و JNZ يديران الحلقة. خزّن النتيجة في 2100H.',
    },
    memory: [],
    solution: `; 3 x 4 = 12 (0CH) by adding B four times
        MVI A,00H       ; A = 0 (the sum)
        MVI B,03H       ; B = 3
        MVI C,04H       ; C = 4 (counter)
AGAIN:  ADD B           ; A = A + B
        DCR C           ; C = C - 1
        JNZ AGAIN       ; repeat while C is not zero
        STA 2100H       ; store the result
        HLT
`,
    expect: [
      { kind: 'reg', reg: 'A', value: 0x0c },
      { kind: 'mem', addr: 0x2100, value: 0x0c },
    ],
  },
  {
    id: 'r2',
    title: { en: 'Add two bytes with carry', ar: 'جمع بايتين مع الحمل' },
    description: {
      en: 'The two numbers are at 2000H and 2001H. Store the sum at 2002H and the carry (0 or 1) at 2003H. Data: 7FH + 85H = 104H.',
      ar: 'العددان في 2000H و 2001H. خزّن المجموع في 2002H والحمل (0 أو 1) في 2003H. البيانات: 7FH + 85H = 104H.',
    },
    memory: [{ addr: 0x2000, bytes: [0x7f, 0x85] }],
    solution: `; sum of two bytes, carry kept in a third byte
        LXI H,2000H     ; HL points at the first number
        MOV A,M         ; A = first number
        INX H
        ADD M           ; A = A + second number, CY = carry
        INX H
        MOV M,A         ; 2002H = sum
        MVI A,00H
        ADC A           ; A = 0 + 0 + CY = the carry
        INX H
        MOV M,A         ; 2003H = carry
        HLT
`,
    expect: [
      { kind: 'mem', addr: 0x2002, value: 0x04 },
      { kind: 'mem', addr: 0x2003, value: 0x01 },
    ],
  },
  {
    id: 'r3',
    title: { en: 'Subtract two bytes', ar: 'طرح بايتين' },
    description: {
      en: 'Subtract the byte at 2001H from the byte at 2000H and store the difference at 2002H. Data: 59H − 2CH = 2DH. Watch the flags after SUB.',
      ar: 'اطرح البايت في 2001H من البايت في 2000H وخزّن الفرق في 2002H. البيانات: 59H − 2CH = 2DH. راقب الأعلام بعد SUB.',
    },
    memory: [{ addr: 0x2000, bytes: [0x59, 0x2c] }],
    solution: `; difference of two bytes
        LDA 2000H       ; A = first number
        MOV B,A
        LDA 2001H       ; A = second number
        MOV C,A
        MOV A,B
        SUB C           ; A = first - second
        STA 2002H
        HLT
`,
    expect: [{ kind: 'mem', addr: 0x2002, value: 0x2d }],
  },
  {
    id: 'r4',
    title: { en: 'Largest number in an array', ar: 'أكبر عدد في مصفوفة' },
    description: {
      en: 'The count is at 2000H and the numbers follow from 2001H. Find the largest with CMP and JNC, store it at 2100H. Data: 5 numbers 12H 7FH 03H A5H 44H.',
      ar: 'العدد في 2000H والأرقام تليه من 2001H. جد الأكبر بـ CMP و JNC وخزّنه في 2100H. البيانات: 5 أرقام 12H 7FH 03H A5H 44H.',
    },
    memory: [{ addr: 0x2000, bytes: [0x05, 0x12, 0x7f, 0x03, 0xa5, 0x44] }],
    solution: `; largest of N bytes
        LXI H,2000H
        MOV C,M         ; C = count
        INX H
        MOV A,M         ; A = first number (largest so far)
        DCR C
LOOP:   INX H
        CMP M           ; compare A with the next number
        JNC SKIP        ; A >= M: keep A
        MOV A,M         ; M is bigger: take it
SKIP:   DCR C
        JNZ LOOP
        STA 2100H
        HLT
`,
    expect: [{ kind: 'mem', addr: 0x2100, value: 0xa5 }],
  },
  {
    id: 'r5',
    title: { en: 'Sum of N bytes (16-bit result)', ar: 'مجموع N بايت (نتيجة 16 بت)' },
    description: {
      en: 'Add the bytes that follow the count at 2000H. The sum can pass FFH, so count the carries in another register. Store the low byte at 2100H and the high byte at 2101H. Data: F0H 10H 20H 30H = 0150H.',
      ar: 'اجمع البايتات التي تلي العدد في 2000H. قد يتجاوز المجموع FFH، لذا عدّ الحمل في مسجل آخر. خزّن البايت الأدنى في 2100H والأعلى في 2101H. البيانات: F0H 10H 20H 30H = 0150H.',
    },
    memory: [{ addr: 0x2000, bytes: [0x04, 0xf0, 0x10, 0x20, 0x30] }],
    solution: `; 16-bit sum of N bytes
        LXI H,2000H
        MOV C,M         ; C = count
        XRA A           ; A = 0 (low byte), CY = 0
        MOV B,A         ; B = 0 (high byte)
LOOP:   INX H
        ADD M
        JNC NOCY
        INR B           ; a carry: high byte + 1
NOCY:   DCR C
        JNZ LOOP
        STA 2100H       ; low byte
        MOV A,B
        STA 2101H       ; high byte
        HLT
`,
    expect: [
      { kind: 'mem', addr: 0x2100, value: 0x50 },
      { kind: 'mem', addr: 0x2101, value: 0x01 },
    ],
  },
  {
    id: 'r6',
    title: { en: 'Swap two bytes in memory', ar: 'تبديل بايتين في الذاكرة' },
    description: {
      en: 'Exchange the bytes at 2000H and 2001H using two registers. Data: 11H and 22H.',
      ar: 'بدّل البايتين في 2000H و 2001H باستخدام مسجلين. البيانات: 11H و 22H.',
    },
    memory: [{ addr: 0x2000, bytes: [0x11, 0x22] }],
    solution: `; swap through B and C
        LXI H,2000H
        MOV B,M         ; B = first
        INX H
        MOV C,M         ; C = second
        MOV M,B         ; 2001H = first
        DCX H
        MOV M,C         ; 2000H = second
        HLT
`,
    expect: [
      { kind: 'mem', addr: 0x2000, value: 0x22 },
      { kind: 'mem', addr: 0x2001, value: 0x11 },
    ],
  },
  {
    id: 'r7',
    title: { en: 'Count the 1 bits of a byte', ar: 'عدّ البتات ذات القيمة 1' },
    description: {
      en: 'Rotate the byte at 2000H eight times with RRC; after each rotate the carry holds one bit. Count the ones in a register and store the count at 2001H. Data: B7H = 10110111 has six ones.',
      ar: 'دوّر البايت في 2000H ثماني مرات بـ RRC؛ بعد كل تدوير يحمل علم الحمل بتاً واحداً. عدّ الآحاد في مسجل وخزّن العدد في 2001H. البيانات: B7H = 10110111 فيه ستة آحاد.',
    },
    memory: [{ addr: 0x2000, bytes: [0xb7] }],
    solution: `; number of 1 bits
        LDA 2000H
        MVI B,08H       ; 8 bits to look at
        MVI C,00H       ; C = count of ones
NEXT:   RRC             ; bit 0 -> CY
        JNC ZERO
        INR C
ZERO:   DCR B
        JNZ NEXT
        MOV A,C
        STA 2001H
        HLT
`,
    expect: [{ kind: 'mem', addr: 0x2001, value: 0x06 }],
  },
  {
    id: 'r8',
    title: { en: 'BCD to binary', ar: 'من BCD إلى ثنائي' },
    description: {
      en: 'The byte at 2000H is a packed BCD number (47H means 47). Convert it to binary: tens × 10 + units, and store it at 2001H (47 = 2FH).',
      ar: 'البايت في 2000H عدد BCD مضغوط (47H يعني 47). حوّله إلى ثنائي: العشرات × 10 + الآحاد، وخزّنه في 2001H (47 = 2FH).',
    },
    memory: [{ addr: 0x2000, bytes: [0x47] }],
    solution: `; packed BCD -> binary
        LDA 2000H
        MOV B,A
        ANI 0FH         ; A = units
        MOV C,A
        MOV A,B
        ANI 0F0H        ; A = tens in the high nibble
        RRC
        RRC
        RRC
        RRC             ; A = tens
        MOV D,A
        XRA A           ; A = 0
        MVI E,0AH       ; add 10 once per ten
TENS:   ADD E
        DCR D
        JNZ TENS
        ADD C           ; + units
        STA 2001H
        HLT
`,
    expect: [{ kind: 'mem', addr: 0x2001, value: 0x2f }],
  },
  {
    id: 'r9',
    title: { en: 'Factorial with a subroutine', ar: 'المضروب بإجراء فرعي' },
    description: {
      en: 'Compute N! for N at 2000H (N = 5 → 120 = 78H) and store it at 2100H. Multiply with a subroutine (CALL / RET) and watch the stack pointer save the return address.',
      ar: 'احسب N! للعدد N في 2000H (N = 5 ← 120 = 78H) وخزّنه في 2100H. اضرب بإجراء فرعي (CALL / RET) وراقب مؤشر المكدس وهو يحفظ عنوان العودة.',
    },
    memory: [{ addr: 0x2000, bytes: [0x05] }],
    solution: `; N! with a multiply subroutine: B = B * C
        LXI SP,3000H    ; the stack lives below 3000H
        LDA 2000H
        MOV C,A         ; C = N
        MVI B,01H       ; B = 1 (the product)
FACT:   CALL MUL        ; B = B * C
        DCR C
        JNZ FACT
        MOV A,B
        STA 2100H
        HLT
; MUL: B = B * C by repeated addition (C is preserved)
MUL:    PUSH D
        MOV D,C         ; D counts
        XRA A
ADDB:   ADD B
        DCR D
        JNZ ADDB
        MOV B,A
        POP D
        RET
`,
    expect: [{ kind: 'mem', addr: 0x2100, value: 0x78 }],
  },
  {
    id: 'r10',
    title: { en: 'Reverse a block of bytes', ar: 'عكس كتلة من البايتات' },
    description: {
      en: 'Copy the 5 bytes at 2000H..2004H to 2100H..2104H in reverse order, using HL as the source pointer and DE as the destination pointer. Data: 01H 02H 03H 04H 05H.',
      ar: 'انسخ البايتات الخمس في 2000H..2004H إلى 2100H..2104H بترتيب معكوس، باستخدام HL مؤشراً للمصدر و DE مؤشراً للوجهة. البيانات: 01H 02H 03H 04H 05H.',
    },
    memory: [{ addr: 0x2000, bytes: [0x01, 0x02, 0x03, 0x04, 0x05] }],
    solution: `; reverse copy with two pointers
        LXI H,2004H     ; HL = last source byte
        LXI D,2100H     ; DE = first destination byte
        MVI C,05H
COPY:   MOV A,M
        STAX D          ; M[DE] = A
        DCX H
        INX D
        DCR C
        JNZ COPY
        HLT
`,
    expect: [
      { kind: 'mem', addr: 0x2100, value: 0x05 },
      { kind: 'mem', addr: 0x2101, value: 0x04 },
      { kind: 'mem', addr: 0x2104, value: 0x01 },
    ],
  },
  {
    id: 'r11',
    title: { en: 'Counter on an output port', ar: 'عدّاد على منفذ إخراج' },
    description: {
      en: 'Send 00H, 01H, 02H, 03H one after another to port 01H with OUT, with a short delay loop between them. The port ends at 03H. Watch the I/O ports card.',
      ar: 'أرسل 00H ثم 01H ثم 02H ثم 03H إلى المنفذ 01H بأمر OUT، مع حلقة تأخير قصيرة بينها. ينتهي المنفذ عند 03H. راقب بطاقة منافذ الإدخال/الإخراج.',
    },
    memory: [],
    solution: `; 0..3 on port 01H with a delay between steps
        MVI A,00H
NEXT:   OUT 01H         ; port 01H = A
        MVI B,03H       ; delay: count B down
WAIT:   DCR B
        JNZ WAIT
        INR A
        CPI 04H
        JNZ NEXT
        HLT
`,
    expect: [{ kind: 'port', port: 0x01, value: 0x03 }],
  },
  {
    id: 'r12',
    title: { en: 'Stack: save and restore', ar: 'المكدس: حفظ واسترجاع' },
    description: {
      en: 'Load B and C, push them, change them, then pop them back. Watch SP go down by two on PUSH and up on POP, and the bytes appear in memory below 3000H. End: B = 12H, C = 34H.',
      ar: 'حمّل B و C، ادفعهما إلى المكدس، غيّرهما، ثم استرجعهما بـ POP. راقب SP ينقص اثنين عند PUSH ويزيد عند POP، والبايتات تظهر في الذاكرة تحت 3000H. النهاية: B = 12H، C = 34H.',
    },
    memory: [],
    solution: `; PUSH / POP
        LXI SP,3000H
        LXI B,1234H     ; B = 12H, C = 34H
        PUSH B          ; 2FFFH = 12H, 2FFEH = 34H, SP = 2FFEH
        MVI B,00H
        MVI C,00H       ; B and C are gone...
        POP B           ; ...and back: B = 12H, C = 34H, SP = 3000H
        HLT
`,
    expect: [
      { kind: 'reg', reg: 'B', value: 0x12 },
      { kind: 'reg', reg: 'C', value: 0x34 },
    ],
  },
];

export const regExperimentById = (id: string): RegExperiment | undefined => REG_EXPERIMENTS.find((e) => e.id === id);
