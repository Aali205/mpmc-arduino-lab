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

## 4. Teacher mode and the solutions

The 10 solution sketches are encrypted inside the app and open only with the
**teacher passcode**. Click **🔒 Teacher** in the top bar and enter it.

- The passcode of a freshly built installer is set when the installer is built
  (see *Building*, below). **Change it** on each lab PC the first time, in
  *Teacher mode → Change passcode*. The new passcode is stored, encrypted, only
  on that PC. To return to the build passcode, delete
  `%APPDATA%\MPMC Arduino Lab\solutions.enc`.
- After five wrong attempts the dialog locks for 30 seconds.
- While unlocked, the **Solution** button loads the solution sketch of the
  current experiment into the editor. Lock again (*Lock*) before leaving the
  PC; closing the app also locks it.

The passcode is never stored anywhere: without it the solutions cannot be
decrypted. Choose a long passcode and do not share it with students.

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
$env:MPMC_TEACHER_PASSCODE = "a-long-secret-passcode"
npm run encrypt:solutions
npm run pack
```

The first command encrypts `sketches/solutions/*.ino` into
`assets/solutions.enc`; the second writes `dist\MPMC Arduino Lab Setup <version>.exe`.
Without the variable the development passcode `mpmc2026` is used — never ship that.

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

## ٤. وضع المدرّس والحلول

حلول التجارب العشر مشفّرة داخل البرنامج ولا تُفتح إلا **بكلمة مرور المدرّس**.
اضغط **🔒 المدرّس** في الشريط العلوي وأدخلها.

- كلمة مرور المثبّت الجديد تُحدَّد عند بناء المثبّت (انظر *البناء* أدناه).
  **غيّرها** على كل جهاز في أول مرة من *وضع المدرّس → تغيير كلمة المرور*.
  تُحفظ الكلمة الجديدة مشفّرة على ذلك الجهاز فقط. للرجوع إلى كلمة مرور البناء
  احذف الملف `%APPDATA%\MPMC Arduino Lab\solutions.enc`.
- بعد خمس محاولات خاطئة يُقفل الحوار ٣٠ ثانية.
- أثناء الفتح يحمّل زر **الحل** حل التجربة الحالية في المحرر. اقفل (*قفل*)
  قبل ترك الجهاز؛ إغلاق البرنامج يقفله أيضاً.

كلمة المرور لا تُخزَّن في أي مكان: بدونها لا يمكن فك تشفير الحلول. اختر كلمة
مرور طويلة ولا تشاركها مع الطلاب.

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
$env:MPMC_TEACHER_PASSCODE = "a-long-secret-passcode"
npm run encrypt:solutions
npm run pack
```

الأمر الأول يشفّر `sketches/solutions/*.ino` إلى `assets/solutions.enc`؛ الثاني
يكتب `dist\MPMC Arduino Lab Setup <version>.exe`. بدون المتغير تُستعمل كلمة مرور
التطوير `mpmc2026` — لا تشحنها أبداً.
