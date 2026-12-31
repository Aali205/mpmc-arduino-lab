# MPMC Lab Phone (Android)

The phone side of **MPMC Arduino Lab**. The PC opens its Bluetooth *incoming* serial
port (Bluetooth Classic SPP); this app connects to it, and the lab feeds what the
phone sends into the simulated **HC-05** module on the virtual Arduino. Anything
the sketch writes to the HC-05 comes back to the phone.

What the app offers. It opens on a chooser, *How is the Arduino connected to the
phone?*: **Bluetooth** (blue front: paired PC, HC-05 on the bench, proximity beacon)
or **WiFi** (green front: the PC's address or its QR code, ESP-01 on the bench). The
choice is remembered; *Change connection* at the top of the lab screen returns to it.

| Card | What it does |
|---|---|
| Connection (Bluetooth) | picks a paired device, connects, remembers the last one |
| Connection (WiFi) | connects to the PC's address (typed, or scanned from the QR code in the lab's 📱 panel), remembers the last one |
| Terminal | shows received text, sends a line, six editable quick buttons |
| Sensors | streams accelerometer / gyroscope / light / microphone level 10× per second, plus a distance slider for the HC-SR04 experiment |
| Proximity (Bluetooth front only) | advertises a Bluetooth LE beacon so the PC can estimate the phone's distance from signal strength (approximate) |

Minimum Android 8.0 (API 26). Bluetooth Classic is required for the Bluetooth link;
Bluetooth LE only for the proximity beacon; the WiFi front needs the phone and the PC
on the same network (and the camera for the QR code, optional).

## Build

Nothing is built on the developer PC. The workflow `.github/workflows/android.yml`
runs on GitHub (Ubuntu runner, Temurin JDK 17, Android SDK 35, Gradle 8.10.2) on:

- every push to `main` that touches `android/**` or the workflow itself,
- every tag `v*`,
- the *Run workflow* button.

It uploads `app-debug.apk` as the artifact **MPMC-Arduino-Lab-Phone-apk** and, for a
tag, attaches it to that tag's GitHub Release as `MPMC-Arduino-Lab-Phone-<tag>.apk`.
Only the debug build is produced: students install it by side-loading (allow
*Install unknown apps* for the browser or file manager).

To build locally you need Android Studio or the SDK + Gradle 8.10+; there is no
Gradle wrapper in the repo on purpose: `gradle -p android assembleDebug`.

## Pair and use

1. On the PC, add an **incoming** Bluetooth COM port once (Windows: Bluetooth
   settings → *More Bluetooth options* → *COM Ports* → *Add… → Incoming*). In the
   lab app choose that port in the phone-link panel.
2. Pair the phone with the PC in Android Bluetooth settings (either side can start).
3. In the app: **Paired devices…** → tap the PC. The status line turns to
   *Connected to <PC name>*. Next time, **Connect to last** is enough.
4. Type in the terminal or tap a quick button: the text plus a newline reaches the
   sketch through `Serial1`/SoftwareSerial of the HC-05. Long-press a quick button
   to change its text.
5. Switch on **Stream sensors** to feed the phone's motion, light and sound level
   into the sketch; drag **Distance** for the HC-SR04 experiment.
6. Switch on **Advertise for distance** when the experiment asks for the phone's
   proximity; the PC scans the beacon.

Over WiFi instead: in the lab's 📱 panel pick **WiFi · local network** and *Open
link*; the panel shows this PC's address (e.g. `192.168.1.5:7331`) and a QR code
holding `mpmc-lab://192.168.1.5:7331`. In the app choose **WiFi**, then **Scan QR
code** or type the address and **Connect**. The protocol below is the same; the bytes
reach the ESP-01 WiFi module on the bench (an HC-05 when no ESP-01 is placed).

## Protocol

Lines the app sends that start with `@` are control lines for the PC and never reach
the Arduino. Everything else is raw text for the Arduino. Every line ends with `\n`;
numbers have two decimals and `.` as the decimal separator; fields are
space-separated.

| Line | When | Meaning |
|---|---|---|
| `@hello <model> <version>` | right after connecting | `<model>` is `Build.MODEL` (may contain spaces; the version is the last field), `<version>` is the app version, e.g. `0.1.0` |
| `@hb` | every 2 s while connected | heartbeat |
| `@sens <ax> <ay> <az> <gx> <gy> <gz> <lux> <db>` | 10× per second while streaming | accelerometer in g, gyroscope in °/s, ambient light in lux (0 if no sensor), microphone level 0..100 (0 if permission denied) |
| `@dist <meters>` | on slider change, at most 5× per second, and once after connecting | simulated HC-SR04 distance, 0.10 .. 5.00 m |
| anything else | user text, quick buttons | raw bytes for the HC-05 RX, newline appended |

Received bytes are shown in the terminal as UTF-8 text as they arrive, except
control lines from the PC (a line starting with `@`), which the app handles itself:

| Line from the PC | When | Meaning |
|---|---|---|
| `@name <module name>` | answering `@hello`, and again when the student renames the module | the name given to the HC-05 / ESP-01 on the bench; shown as *Connected to "name" (the HC-05 on PC)* and remembered per PC, so the paired-devices picker lists the PC under that name |

Bluetooth details: SPP UUID `00001101-0000-1000-8000-00805F9B34FB`; the LE beacon
advertises the 128-bit service UUID `4d504d43-4c61-4b00-8000-000000000001`
(non-connectable, low-latency mode, high TX power, TX power level included; the
device name is in the scan response).

Permissions: `BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN`, `BLUETOOTH_ADVERTISE` on
Android 12+ (legacy `BLUETOOTH`/`BLUETOOTH_ADMIN` below), `RECORD_AUDIO` only for
the sound level. Nothing leaves the phone except over the Bluetooth link to the PC.

---

# هاتف مختبر MPMC (أندرويد)

هذا التطبيق هو الطرف الهاتفي لمحاكي **MPMC Arduino Lab**. يفتح الحاسوب منفذاً تسلسلياً
بلوتوث وارداً (Bluetooth Classic SPP)، ويتصل به التطبيق، فيغذّي المختبر ما يرسله الهاتف
إلى وحدة **HC-05** المحاكاة على الأردوينو الافتراضي، وكل ما يكتبه البرنامج إلى HC-05
يعود إلى الهاتف.

| البطاقة | الوظيفة |
|---|---|
| الاتصال | اختيار جهاز مقترن، الاتصال، تذكّر آخر جهاز |
| الطرفية | عرض النص المستلَم، إرسال سطر، ستة أزرار سريعة قابلة للتعديل (ضغطة مطوّلة) |
| الحساسات | بث التسارع والدوران والإضاءة ومستوى الصوت 10 مرات في الثانية، ومنزلق المسافة لتجربة HC-SR04 |
| القرب | بث إشارة بلوتوث منخفض الطاقة ليقدّر الحاسوب بُعد الهاتف من قوة الإشارة (تقدير تقريبي) |

## البناء

لا يُبنى شيء على حاسوب المطوّر. يبني GitHub التطبيق تلقائياً (`.github/workflows/android.yml`)
عند كل دفع إلى `main` يمسّ المجلد `android/`، وعند كل وسم `v*`، ومن زر *Run workflow*.
يُرفع ملف `app-debug.apk` كأثر (artifact) باسم **MPMC-Arduino-Lab-Phone-apk**، ومع الوسم
يُرفق بإصدار GitHub باسم `MPMC-Arduino-Lab-Phone-<الوسم>.apk`. يثبّته الطلاب مباشرة
(يلزم السماح بتثبيت التطبيقات من مصادر غير معروفة للمتصفح أو مدير الملفات).

## الاقتران والاستخدام

1. على الحاسوب أضف منفذ COM بلوتوث **وارداً** مرة واحدة (ويندوز: إعدادات البلوتوث ←
   *More Bluetooth options* ← *COM Ports* ← *Add… → Incoming*)، ثم اختر هذا المنفذ في لوحة
   ربط الهاتف داخل تطبيق المختبر.
2. اقرن الهاتف بالحاسوب من إعدادات البلوتوث في أندرويد.
3. في التطبيق: **الأجهزة المقترنة…** ← اضغط على اسم الحاسوب. يتحول سطر الحالة إلى
   *متصل بـ …*. في المرة التالية يكفي **الاتصال بآخر جهاز**.
4. اكتب في الطرفية أو اضغط زراً سريعاً: يصل النص مع سطر جديد إلى البرنامج عبر HC-05.
   اضغط مطوّلاً على زر سريع لتغيير نصه.
5. شغّل **بث الحساسات** لتغذية حركة الهاتف وإضاءته ومستوى صوته إلى البرنامج، واسحب
   **المسافة** لتجربة HC-SR04.
6. شغّل **البث لتقدير المسافة** عندما تطلب التجربة قرب الهاتف؛ يمسح الحاسوب الإشارة.

عبر الواي فاي بدلاً من ذلك: يفتح التطبيق على سؤال «كيف يتصل الأردوينو بالهاتف؟» ببطاقتين،
**بلوتوث** (واجهة زرقاء: الحاسوب المقترن، وحدة HC-05 على اللوح، منارة القرب) أو
**واي فاي** (واجهة خضراء). في لوحة 📱 بالمختبر اختر **واي فاي · الشبكة المحلية** ثم
*فتح الربط*؛ تعرض اللوحة عنوان الحاسوب (مثل `192.168.1.5:7331`) ورمز QR يحمل
`mpmc-lab://192.168.1.5:7331`. في التطبيق اختر **واي فاي** ثم **مسح رمز QR** أو اكتب
العنوان واضغط **اتصال**. البروتوكول نفسه؛ تصل البيانات إلى وحدة ESP-01 واي فاي على اللوح
(أو إلى HC-05 إن لم توضع ESP-01). يُحفظ الاختيار، وزر «تغيير طريقة الاتصال» يعيدك إلى السؤال.

## البروتوكول

كل سطر يرسله التطبيق ويبدأ بـ `@` هو سطر تحكم للحاسوب ولا يصل إلى الأردوينو، وما عداه
نص خام للأردوينو. ينتهي كل سطر بـ `\n`، والأرقام بخانتين عشريتين والفاصلة العشرية نقطة،
والحقول مفصولة بمسافات.

| السطر | متى | المعنى |
|---|---|---|
| `@hello <model> <version>` | بعد الاتصال مباشرة | طراز الهاتف (قد يحتوي مسافات؛ الإصدار هو الحقل الأخير) وإصدار التطبيق مثل `0.1.0` |
| `@hb` | كل ثانيتين أثناء الاتصال | نبضة حياة |
| `@sens <ax> <ay> <az> <gx> <gy> <gz> <lux> <db>` | 10 مرات في الثانية أثناء البث | التسارع بوحدة g، الدوران بالدرجة/ثانية، الإضاءة باللوكس (0 إن لم يوجد حساس)، مستوى الصوت 0..100 (0 إن رُفض الإذن) |
| `@dist <meters>` | عند تحريك المنزلق (5 مرات في الثانية كحد أقصى) ومرة بعد الاتصال | مسافة HC-SR04 المحاكاة من 0.10 إلى 5.00 م |
| أي شيء آخر | نص المستخدم والأزرار السريعة | بايتات خام إلى HC-05 مع سطر جديد |

ومن الكمبيوتر إلى الهاتف سطر تحكم واحد: `@name <اسم HC-05>` بعد `@hello` وعند كل تغيير
للاسم؛ يعرضه التطبيق في حالة الاتصال ويحفظه لكل كمبيوتر فتظهر الأجهزة المقترنة باسم الطالب.

معرّف SPP: `00001101-0000-1000-8000-00805F9B34FB`؛ معرّف خدمة إشارة BLE:
`4d504d43-4c61-4b00-8000-000000000001`. لا يغادر أي شيء الهاتف إلا عبر وصلة البلوتوث إلى الحاسوب.
