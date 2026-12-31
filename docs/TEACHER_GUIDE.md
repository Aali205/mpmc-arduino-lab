# MPMC Arduino Lab — Teacher guide / دليل المدرّس

English first, Arabic below. · الإنجليزية أولاً ثم العربية أدناه.

---

## 1. Installing on the lab PCs

1. Copy `MPMC Arduino Lab Setup <version>.exe` to the PC (USB stick is fine; no
   internet is needed at any point).
2. Run it as the **student's Windows account**. It installs per user under
   `%LOCALAPPDATA%\Programs\MPMC Arduino Lab` and needs no administrator rights.
   Windows SmartScreen may show "unknown publisher": click *More info → Run anyway*.
3. A desktop and Start-menu shortcut **MPMC Arduino Lab** appear. The app works
   100 % offline: the Arduino compiler, the board core, the editor and all
   experiment texts are inside the installation.

Uninstall from *Settings → Apps*. Student work (circuits, sketches, exam results)
lives in `%APPDATA%\MPMC Arduino Lab` and is kept on uninstall.

## 2. First run and language

The app starts in Arabic (right-to-left). The **English / عربي** button in the
top bar switches the whole interface; the choice is remembered per PC.

## 3. What students do

For each of the 10 experiments the card shows the goal, the parts, the pins and
four steps: read the circuit diagram, wire the parts on the breadboard and
**Check wiring**, write the sketch, **Upload** and watch the bench.

- **Check wiring** explains every mistake in both languages (missing resistor,
  LED reversed, button on the wrong pin, floating input…) and highlights the
  parts involved. An LED wired without a resistor really burns (double-click to
  replace it).
- **Auto-wire** places the correct circuit; students may use it when they want
  to focus on the code.
- **Verify** compiles with the real Arduino compiler; errors are underlined in
  the editor. **Upload** runs the sketch on the ATmega2560 emulator in real
  time. The Serial Monitor shows `Serial.print` output at 9600 baud.
- Hold the **button** with the on-screen button or the Space key; drag a pot
  knob; use the *Room light* slider for the LDR experiment.
- A green ✓ in the sidebar marks an experiment whose wiring check passed and
  whose sketch ran.

## 3a. Boards, parts and the bench

The board button in the top bar switches between the Arduino Mega 2560, Uno,
Nano and Pro Mini. The bench holds a full-size breadboard: zoom with the mouse
wheel, pan by dragging the empty background, `0` fits everything again.

**Add a part** opens a full-screen gallery with a picture of every sensor,
display, motor driver and passive part, grouped by category with a search box.
Click a part, pick its options (resistor value, LED colour …) in the full-screen
chooser, then click a breadboard hole to place it. Every list in the app works
this way: pick an item or close with ✕.

When a module (sensor, display, driver) is selected, the inspector under the
bench shows its controls: temperature and humidity of the DHT22, distance of the
HC-SR04, motion for the PIR, weight on the HX711, acceleration of the MPU6050,
the card on the RFID reader, the phone terminal of the HC-05 Bluetooth module,
and so on. Keypads, switches, the encoder, the joystick and the IR remote are
operated directly on the drawing.

## 3b. The editor checks the code while typing

Common mistakes are underlined in red before any compile: a misspelt or
wrongly-capitalised name (`pinmode`, `dealy`), `ON` instead of `HIGH`, a
missing `;`, `=` instead of `==` in a condition, a missing `)` or `}`, a wrong
number of arguments, Arabic characters in the code. Hovering the underline
shows the problem and the correct form in Arabic or English, and a
**Fix it** button applies simple corrections. Amber underlines are warnings
(for example `digitalWrite` on a pin that never got `pinMode(..., OUTPUT)`).
The compiler still runs on Verify / Upload and is the final judge.

## 3c. The Registers tab (assembly, one step at a time)

The third tab is for the register-level part of the course. The student writes
a short assembly program (the 8-bit processor of the lectures, Intel 8085
syntax: `MVI A,00H`, `ADD B`, `DCR C`, `JNZ AGAIN`, `STA 2100H`, `HLT`),
presses **Assemble & load** and then drives it with the player under the
register board: ▶ runs one instruction per second, ▶| one step, ◀ one step
**back** (every register, flag, memory byte and port returns to its previous
value), ⏮ / ⏭ to the start or the end, and the slider jumps to any step.
Each step is explained in one line in the student's language, the register
that changed flashes, and an arrow shows where the byte came from and where it
went. The memory grid follows the program and bytes can be edited by clicking
them (input data); the I/O ports card shows what `OUT` wrote and lets the
student set what `IN` will read.

Twelve register experiments come with a description, preloaded data and an
expected result; **Check result** runs the student's program and reports each
expected value as correct or not. **Solution** loads the reference program.
Assembler errors show under the editor with the line number. Nothing here needs
the Arduino toolchain, so it also works in the browser demo.

Students (or you) can add register experiments of their own: the
**+ New register experiment** row at the end of the list asks for a title and
goal (Arabic / English), the bytes to preload in memory (`2000: 7F 85`, one
block per line, hex), the expected result at `HLT` (`A = 0CH, M[2100H] = 0CH,
PORT 01H = 03H`) and whether the program in the editor is its solution. It is
numbered after the twelve built-in ones, kept on that PC, judged by **Check
result** like any other, and can be edited or deleted.

## 3d. Drawing the diagram of a custom experiment

A custom experiment (made with **+ New experiment**) has no ready diagram, so its
**Circuit diagram** button opens a full-screen editor instead: standard symbols
on the side (Arduino box with editable pin names, module box, resistor, LED,
diode, capacitor, button, switch, potentiometer, LDR, buzzer, lamp, motor, NPN
transistor, battery, 5V, GND, junction, text) and a grid canvas. Click a symbol
to add it, drag it into place, `R` rotates, double-click edits its label (and
the pin names of an Arduino or module box), click a terminal (or press `W`) to
start a wire and click each corner, double-click or Enter to finish, `Delete`
removes, `Ctrl+Z` undoes. **Save diagram** keeps it with the experiment on that
PC; the button then shows the diagram with an **Edit diagram** button.

## 4. Solutions and the Teacher button

Every built-in experiment has a full solution. The **Solution (wiring + code)**
button on the experiment card places the reference wiring on the breadboard
and loads the solution sketch into the editor. It is available to everyone and
needs no passcode; it is hidden during an exam.

The **Teacher** button in the top bar opens the exam settings and the list of
exam results on this PC (sections 5 and 6). There is no passcode on it either,
so set up the exam right before it starts and keep students away from the
settings until then.

## 5. Exam mode

Set it up in *Teacher mode → Exam settings* (saved per PC):

| Setting | Meaning |
|---|---|
| Experiments allowed | tick the experiments the exam may draw from |
| Experiments per student | how many each student gets, chosen at random (0 = all ticked ones) |
| Duration | minutes; the exam is submitted automatically when the time is over |
| Allow the circuit diagram | off by default: the student must know the circuit |

The student clicks **Exam mode**, enters name and student ID and starts. During
the exam: only the assigned experiments are listed, Auto-wire and Solution are
off, a red bar shows the remaining time, and the student's practice work is not
touched. Closing or reloading the app does not stop the exam: it resumes with
the same deadline.

**Submit exam** (or the time-out) checks every assigned circuit and writes one
file to `%APPDATA%\MPMC Arduino Lab\exam-results\` named
`<time>_<student id>_<name>.json`. It contains, per experiment, the wiring
verdict with the issues found, whether the sketch compiled and ran, the sketch
text and the circuit. The automatic score is **1 point for correct wiring +
1 point for a sketch that compiled and ran** — it does not judge whether the
code is correct. Read the sketch in the file to grade the code.

In *Teacher mode → Exam results* you see every result on the PC and **Open
folder** opens the folder. Collect the files from the lab PCs (USB stick) right
after the exam: they sit on the student's machine and are not tamper-proof.

## 6. Building the installer (course staff)

On a PC with Node.js 22+ and the project folder:

```powershell
npm run pack
```

This writes `dist\MPMC Arduino Lab Setup <version>.exe`. The solution sketches
in `sketches/solutions/` are built into it; edit one and rebuild to change it.

---

# دليل المدرّس

## ١. التثبيت على أجهزة المختبر

١. انسخ ملف `MPMC Arduino Lab Setup <version>.exe` إلى الجهاز (من فلاش ميموري
   مثلاً؛ لا حاجة للإنترنت في أي خطوة).
٢. شغّله **بحساب الطالب في ويندوز**. يُثبَّت البرنامج لكل مستخدم في
   `%LOCALAPPDATA%\Programs\MPMC Arduino Lab` ولا يحتاج صلاحيات المسؤول.
   قد يُظهر Windows SmartScreen تحذير "ناشر غير معروف": اضغط *More info → Run anyway*.
٣. يظهر اختصار **MPMC Arduino Lab** على سطح المكتب وفي قائمة ابدأ. يعمل البرنامج
   بلا إنترنت بالكامل: مترجم الأردوينو ونواة اللوحة والمحرر ونصوص التجارب كلها داخل التثبيت.

لإزالة البرنامج: *Settings → Apps*. يبقى عمل الطلاب (الدوائر، الأكواد، نتائج الامتحانات)
في `%APPDATA%\MPMC Arduino Lab` بعد الإزالة.

## ٢. أول تشغيل واللغة

يبدأ البرنامج بالعربية (من اليمين إلى اليسار). زر **English / عربي** في الشريط العلوي
يبدّل الواجهة كاملة، ويُحفظ الاختيار على الجهاز.

## ٣. ماذا يفعل الطالب

لكل تجربة من التجارب العشر تعرض البطاقة الهدف والقطع والأرجل وأربع خطوات: قراءة
المخطط الكهربائي، توصيل القطع على لوحة التجارب ثم **فحص التوصيل**، كتابة الكود،
ثم **رفع** الكود ومراقبة اللوحة.

- **فحص التوصيل** يشرح كل خطأ باللغتين (مقاومة ناقصة، ليد معكوس، زر على رجل خاطئة،
  رجل معلّقة…) ويُظلّل القطع المعنية. الليد الموصول بلا مقاومة يحترق فعلاً
  (انقر مرتين لاستبداله).
- **التوصيل التلقائي** يضع الدائرة الصحيحة؛ يستعمله الطالب عندما يريد التركيز على الكود.
- **تحقق** يترجم الكود بمترجم الأردوينو الحقيقي، وتُسطَّر الأخطاء في المحرر.
  **رفع** يشغّل الكود على محاكي ATmega2560 بالزمن الحقيقي. تعرض شاشة Serial
  مخرجات `Serial.print` بسرعة 9600.
- اضغط **الزر** بزر الشاشة أو بمفتاح المسافة؛ اسحب مقبض المقاومة المتغيرة؛
  استعمل منزلق *إضاءة الغرفة* في تجربة المقاومة الضوئية.
- علامة ✓ الخضراء في القائمة الجانبية تعني أن فحص التوصيل نجح وأن الكود اشتغل.

## ٣أ. اللوحات والقطع ولوحة التجارب

زر اللوحة في الشريط العلوي يبدّل بين Arduino Mega 2560 وUno وNano وPro Mini.
لوحة التجارب بالحجم الكامل: التكبير بعجلة الفأرة، والتحريك بسحب الخلفية الفارغة،
والمفتاح `0` يعيد العرض كاملاً.

زر **إضافة قطعة** يفتح معرضاً بملء الشاشة فيه صورة لكل حساس وشاشة ومشغّل محرك
وقطعة أساسية، مصنّفة مع مربع بحث. انقر القطعة، اختر خياراتها (قيمة المقاومة، لون
الليد…) من النافذة الكاملة، ثم انقر ثقباً في لوحة التجارب لوضعها. كل القوائم في
التطبيق تعمل هكذا: اختر عنصراً أو أغلق بـ ✕.

عند اختيار وحدة (حساس أو شاشة أو مشغّل) تظهر تحت لوحة التجارب لوحة التحكم
الخاصة بها: حرارة ورطوبة DHT22، مسافة HC-SR04، الحركة لحساس PIR، الوزن على
HX711، تسارع MPU6050، البطاقة على قارئ RFID، طرفية الهاتف لوحدة البلوتوث HC-05،
وهكذا. لوحات المفاتيح والمفاتيح والمشفّر وعصا التحكم والريموت تُستعمل مباشرة
على الرسم.

## ٣ب. المحرر يفحص الكود أثناء الكتابة

الأخطاء الشائعة تُسطَّر بالأحمر قبل أي ترجمة: اسم مكتوب خطأ أو بأحرف كبيرة/صغيرة
خاطئة (`pinmode`، `dealy`)، `ON` بدل `HIGH`، نسيان `;`، `=` بدل `==` في الشرط،
نقص `)` أو `}`، عدد معاملات خاطئ، أحرف عربية داخل الكود. عند تمرير الفأرة فوق
السطر الأحمر تظهر المشكلة والصيغة الصحيحة بالعربية أو الإنجليزية، وزر **صحّح**
يطبّق التصحيحات البسيطة. التسطير الكهرماني تحذير (مثل `digitalWrite` على رجل لم
تُضبط بـ `pinMode(..., OUTPUT)`). المترجم يعمل عند التحقق/الرفع وهو الحكم الأخير.

## ٣ج. تبويب المسجلات (لغة التجميع خطوة خطوة)

التبويب الثالث لجزء المسجلات من المقرر. يكتب الطالب برنامجاً قصيراً بلغة التجميع
(المعالج ذو 8 بت في المحاضرات، صيغة Intel 8085: `MVI A,00H`، `ADD B`،
`DCR C`، `JNZ AGAIN`، `STA 2100H`، `HLT`)، يضغط **ترجمة وتحميل** ثم يقوده
بالمشغّل أسفل لوحة المسجلات: ▶ ينفّذ أمراً كل ثانية، ▶| خطوة واحدة، ◀ خطوة
**للخلف** (كل مسجل وعلم وبايت ذاكرة ومنفذ يعود إلى قيمته السابقة)، ⏮ / ⏭ إلى
البداية أو النهاية، والشريط يقفز إلى أي خطوة. كل خطوة تُشرح بسطر واحد بلغة
الطالب، والمسجل الذي تغيّر يومض، وسهم يبيّن من أين جاء البايت وإلى أين ذهب.
شبكة الذاكرة تتابع البرنامج ويمكن تعديل البايتات بالنقر عليها (بيانات الإدخال)؛
وبطاقة المنافذ تعرض ما كتبه `OUT` وتتيح للطالب ضبط ما سيقرؤه `IN`.

اثنتا عشرة تجربة مسجلات مع وصف وبيانات محمّلة مسبقاً ونتيجة متوقعة؛ **تحقق من
النتيجة** يشغّل برنامج الطالب ويبلّغ عن كل قيمة متوقعة إن كانت صحيحة أم لا.
**الحل** يحمّل البرنامج المرجعي. أخطاء المجمّع تظهر أسفل المحرر مع رقم السطر.
لا شيء هنا يحتاج أدوات الأردوينو، لذا يعمل أيضاً في النسخة المتصفحية.

يستطيع الطالب (أو المدرّس) إضافة تجارب مسجلات خاصة: سطر **+ تجربة مسجلات
جديدة** في آخر القائمة يطلب العنوان والهدف (عربي / إنجليزي)، والبايتات التي
تُحمَّل في الذاكرة قبل التشغيل (`2000: 7F 85`، كتلة في كل سطر بالست عشري)،
والنتيجة المتوقعة عند `HLT` (`A = 0CH, M[2100H] = 0CH, PORT 01H = 03H`)، وهل
البرنامج الموجود في المحرر هو حلّها. تُرقَّم بعد التجارب الاثنتي عشرة الجاهزة،
وتبقى على ذلك الجهاز، ويحكم عليها **تحقق من النتيجة** كغيرها، ويمكن تعديلها أو حذفها.

## ٣د. رسم المخطط الكهربائي لتجربة مخصصة

التجربة المخصصة (المضافة بزر **+ تجربة جديدة**) ليس لها مخطط جاهز، لذا يفتح
زر **المخطط الكهربائي** فيها محرّراً بملء الشاشة: رموز قياسية في الجانب
(أردوينو بأرجل قابلة للتعديل، وحدة، مقاومة، ليد، ديود، مكثف، زر، مفتاح، مقاومة
متغيرة، LDR، بازر، مصباح، محرك، ترانزستور NPN، بطارية، 5V، GND، نقطة وصل، نص)
ولوحة بشبكة. انقر الرمز لإضافته واسحبه إلى مكانه، R للتدوير، نقرة مزدوجة لتعديل
تسميته (وأسماء أرجل الأردوينو أو الوحدة)، انقر طرفاً (أو اضغط W) لبدء سلك ثم انقر
كل زاوية ونقرة مزدوجة أو Enter للإنهاء، Delete للحذف وCtrl+Z للتراجع. **حفظ
المخطط** يحفظه مع التجربة على هذا الجهاز، ويعرضه الزر بعدها مع زر **تعديل المخطط**.

## ٤. الحلول وزر المدرّس

لكل تجربة من التجارب الأساسية حل كامل. زر **الحل (التوصيل + الكود)** في بطاقة
التجربة يضع التوصيل المرجعي على لوحة التجارب ويحمّل كود الحل في المحرر. الزر
متاح للجميع بلا كلمة مرور، ويُخفى أثناء الامتحان.

زر **المدرّس** في الشريط العلوي يفتح إعدادات الامتحان وقائمة نتائج الامتحانات على
هذا الجهاز (القسمان ٥ و٦). لا كلمة مرور عليه أيضاً، فاضبط الامتحان قبل بدئه مباشرة
وأبعد الطلاب عن الإعدادات حتى ذلك الحين.

## ٥. وضع الامتحان

يُضبط من *وضع المدرّس → إعدادات الامتحان* (يُحفظ على كل جهاز):

| الإعداد | المعنى |
|---|---|
| التجارب المسموح بها | حدّد التجارب التي يُسحب منها الامتحان |
| عدد التجارب لكل طالب | كم تجربة يحصل عليها كل طالب عشوائياً (0 = كل المحدد) |
| المدة | بالدقائق؛ يُسلَّم الامتحان تلقائياً عند انتهاء الوقت |
| السماح بالمخطط الكهربائي | معطّل افتراضياً: على الطالب أن يعرف الدائرة |

يضغط الطالب **وضع الامتحان** ويدخل اسمه ورقمه الجامعي ويبدأ. أثناء الامتحان:
تُعرض التجارب المخصصة فقط، التوصيل التلقائي والحل معطّلان، شريط أحمر يعرض
الوقت المتبقي، ولا يُمسّ عمل الطالب التدريبي. إغلاق البرنامج أو إعادة تحميله
لا يوقف الامتحان: يستأنف بنفس الموعد النهائي.

**تسليم الامتحان** (أو انتهاء الوقت) يفحص كل دائرة مخصصة ويكتب ملفاً واحداً في
`%APPDATA%\MPMC Arduino Lab\exam-results\` باسم `<الوقت>_<الرقم الجامعي>_<الاسم>.json`.
يحوي لكل تجربة نتيجة التوصيل مع الأخطاء، وهل تُرجم الكود واشتغل، ونص الكود،
والدائرة. الدرجة التلقائية **درجة للتوصيل الصحيح + درجة للكود الذي تُرجم واشتغل**،
ولا تحكم على صحة الكود. اقرأ الكود في الملف لتقييمه.

في *وضع المدرّس → نتائج الامتحانات* ترى كل النتائج على الجهاز، و**فتح المجلد**
يفتح المجلد. اجمع الملفات من أجهزة المختبر (فلاش ميموري) مباشرة بعد الامتحان:
فهي على جهاز الطالب وليست محمية من التعديل.

## ٦. بناء المثبّت (لطاقم المقرر)

على جهاز فيه Node.js 22+ ومجلد المشروع:

```powershell
npm run pack
```

يكتب هذا الأمر `dist\MPMC Arduino Lab Setup <version>.exe`. حلول التجارب في
`sketches/solutions/` تُضمَّن فيه؛ عدّل أحدها وأعد البناء لتغييره.
