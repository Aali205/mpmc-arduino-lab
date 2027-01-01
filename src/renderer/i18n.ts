/**
 * Bilingual UI strings (Arabic default, RTL) and the language toggle.
 * Elements carry data-i18n="key" (text) or data-i18n-title="key" (tooltip).
 */
export type Lang = 'en' | 'ar';

export interface Msg {
  en: string;
  ar: string;
}

const LANG_KEY = 'mpmc.lang';

export const S = {
  appTitle: { en: 'MPMC Lab Simulator', ar: 'MPMC Lab Simulator' },
  appSubtitle: { en: 'Arduino practice bench · محاكي تجارب الأردوينو', ar: 'محاكي تجارب الأردوينو · Arduino practice bench' },
  board: { en: 'Board', ar: 'اللوحة' },
  sound: { en: 'Sound', ar: 'الصوت' },
  examMode: { en: 'Exam mode', ar: 'وضع الامتحان' },
  langToggle: { en: 'عربي', ar: 'English' },
  experiments: { en: 'Experiments', ar: 'التجارب' },
  viewBoard: { en: 'Board & experiments', ar: 'اللوحة والتجارب' },
  viewCode: { en: 'Code', ar: 'الكود' },
  viewRegisters: { en: 'Registers', ar: 'المسجلات' },
  // ---- the Registers tab
  regProgram: { en: 'Program (assembly)', ar: 'البرنامج (لغة التجميع)' },
  regLoad: { en: 'Assemble & load', ar: 'ترجمة وتحميل' },
  regNew: { en: 'New', ar: 'جديد' },
  regSolution: { en: 'Solution', ar: 'الحل' },
  regListing: { en: 'Machine code', ar: 'الكود الآلي' },
  regListingHint: { en: 'address · bytes · label · instruction', ar: 'العنوان · البايتات · العنوان الرمزي · الأمر' },
  regRegisters: { en: 'Registers & flags', ar: 'المسجلات والأعلام' },
  regExplain: { en: 'What happened in this step', ar: 'ماذا حدث في هذه الخطوة' },
  regExperiments: { en: 'Register experiments', ar: 'تجارب المسجلات' },
  regCheck: { en: 'Check result', ar: 'تحقق من النتيجة' },
  regMemory: { en: 'Memory', ar: 'الذاكرة' },
  regGoto: { en: 'Go to', ar: 'اذهب إلى' },
  regPorts: { en: 'I/O ports', ar: 'منافذ الإدخال/الإخراج' },
  regNoPorts: { en: 'No IN / OUT in this program.', ar: 'لا يوجد IN / OUT في هذا البرنامج.' },
  regPortHint: { en: 'Click to set the value IN will read', ar: 'انقر لضبط القيمة التي سيقرؤها IN' },
  regPort: { en: 'port', ar: 'المنفذ' },
  regStep: { en: 'Step {n} of {total}', ar: 'الخطوة {n} من {total}' },
  regSpeed: { en: 'Speed', ar: 'السرعة' },
  regTstates: { en: 'T-states', ar: 'دورات T' },
  regFirst: { en: 'Back to the start', ar: 'العودة إلى البداية' },
  regBack: { en: 'One step back (←)', ar: 'خطوة للخلف (←)' },
  regPlay: { en: 'Play, one step a second (space)', ar: 'تشغيل، خطوة كل ثانية (مسافة)' },
  regPause: { en: 'Pause (space)', ar: 'إيقاف مؤقت (مسافة)' },
  regForward: { en: 'One step forward (→)', ar: 'خطوة للأمام (→)' },
  regLast: { en: 'Run to the end', ar: 'تشغيل حتى النهاية' },
  regKeys: { en: 'Keys: → step, ← back, space play/pause. Drag the slider to any step.', ar: 'المفاتيح: → خطوة، ← رجوع، مسافة تشغيل/إيقاف. اسحب الشريط إلى أي خطوة.' },
  regNext: { en: 'Next', ar: 'التالي' },
  regStart: { en: 'Ready at the first instruction. Press ▶ or → to run it.', ar: 'جاهز عند الأمر الأول. اضغط ▶ أو → لتنفيذه.' },
  regHalted: { en: 'HLT: the program is finished. Step back to review it, or ▶ to replay.', ar: 'HLT: انتهى البرنامج. ارجع خطوة لمراجعته، أو ▶ لإعادة التشغيل.' },
  regNotLoaded: { en: 'Write a program and press "Assemble & load".', ar: 'اكتب برنامجاً ثم اضغط "ترجمة وتحميل".' },
  regHasErrors: { en: 'Fix the errors under the program, then press "Assemble & load".', ar: 'صحّح الأخطاء أسفل البرنامج ثم اضغط "ترجمة وتحميل".' },
  regOverflow: { en: 'Stopped after {n} steps: the program never reaches HLT (an endless loop?).', ar: 'توقف بعد {n} خطوة: البرنامج لا يصل إلى HLT (حلقة لا نهائية؟).' },
  regAssembled: { en: 'Assembled: {bytes} bytes, starts at {entry}', ar: 'تمت الترجمة: {bytes} بايت، يبدأ عند {entry}' },
  regLine: { en: 'line {n}:', ar: 'السطر {n}:' },
  regExpected: { en: 'Expected', ar: 'المتوقع' },
  regGot: { en: 'got {v}', ar: 'الناتج {v}' },
  regFixErrors: { en: 'The program has {n} error(s).', ar: 'في البرنامج {n} خطأ/أخطاء.' },
  regNoHalt: { en: 'The program must end with HLT.', ar: 'يجب أن ينتهي البرنامج بـ HLT.' },
  regNewExperiment: { en: 'New register experiment', ar: 'تجربة مسجلات جديدة' },
  regCustomIntro: {
    en: 'Describe your own register experiment. It is added after the built-in ones with its own program, saved on this computer, and "Check result" judges it by the expected values you give.',
    ar: 'صف تجربة المسجلات الخاصة بك. تُضاف بعد التجارب الجاهزة ببرنامجها الخاص وتُحفظ على هذا الجهاز، ويحكم عليها زر «تحقق من النتيجة» بالقيم المتوقعة التي تكتبها.',
  },
  regCustomMemory: { en: 'Data in memory before the program runs (optional)', ar: 'بيانات في الذاكرة قبل تشغيل البرنامج (اختياري)' },
  regCustomMemoryHint: { en: 'One block per line: address, then the bytes, all in hex. Example: 2000: 7F 85', ar: 'كتلة في كل سطر: العنوان ثم البايتات، كلها بالنظام الست عشري. مثال: 2000: 7F 85' },
  regCustomExpect: { en: 'Expected result at HLT', ar: 'النتيجة المتوقعة عند HLT' },
  regCustomExpectHint: {
    en: 'Separate with commas: a register (A = 0CH), a memory byte (M[2100H] = 0CH or 2100H = 0CH), a port (PORT 01H = 03H). Leave it empty to check only that the program halts.',
    ar: 'افصل بفواصل: مسجل (A = 0CH)، بايت ذاكرة (M[2100H] = 0CH أو 2100H = 0CH)، منفذ (PORT 01H = 03H). اتركها فارغة للتحقق فقط من وصول البرنامج إلى HLT.',
  },
  regCustomUseProgram: { en: 'Save the program in the editor as the solution of this experiment', ar: 'احفظ البرنامج الموجود في المحرر حلاً لهذه التجربة' },
  regCustomBadMemory: { en: 'The memory data cannot be read. Write each block as address: bytes, e.g. 2000: 7F 85', ar: 'تعذّر قراءة بيانات الذاكرة. اكتب كل كتلة بصيغة العنوان: البايتات، مثل 2000: 7F 85' },
  regCustomBadExpect: { en: 'The expected result cannot be read. Write items like A = 0CH, M[2100H] = 0CH, PORT 01H = 03H', ar: 'تعذّر قراءة النتيجة المتوقعة. اكتب البنود مثل A = 0CH, M[2100H] = 0CH, PORT 01H = 03H' },
  regCustomNoSolution: { en: 'This experiment has no saved solution. Edit it with your program in the editor and tick "save as solution".', ar: 'لا يوجد حل محفوظ لهذه التجربة. عدّلها وبرنامجك في المحرر وفعّل «احفظ البرنامج حلاً».' },
  regCustomOnlyHalt: { en: 'the program reaches HLT', ar: 'يصل البرنامج إلى HLT' },
  regConfirmDelete: { en: 'Delete this register experiment and its program?', ar: 'حذف تجربة المسجلات هذه وبرنامجها؟' },
  regCustomSaved: { en: 'Experiment saved.', ar: 'تم حفظ التجربة.' },
  webDemoNotice: { en: 'Browser demo — wiring, checks, diagrams and the exam flow work here; Verify / Upload need the installed Windows app.', ar: 'نسخة عرض في المتصفح — التوصيل والفحص والمخططات ووضع الامتحان تعمل هنا؛ التحقق والرفع يحتاجان التطبيق المثبّت على ويندوز.' },
  webDemoDownload: { en: 'Download for Windows', ar: 'تحميل لويندوز' },
  webDemoNoCompiler: { en: 'Browser demo: no compiler here. Verify / Upload and running the experiments work in the installed Windows app (download link above).', ar: 'نسخة المتصفح لا تحتوي على مترجم: التحقق والرفع وتشغيل التجارب تعمل في التطبيق المثبّت على ويندوز (رابط التحميل في الأعلى).' },
  experiment: { en: 'Experiment', ar: 'التجربة' },
  newExperiment: { en: 'New experiment', ar: 'تجربة جديدة' },
  editExperimentTitle: { en: 'Edit experiment', ar: 'تعديل التجربة' },
  customIntro: { en: 'Describe your own experiment. It is added to the list with its own code and breadboard, saved on this computer.', ar: 'صف تجربتك الخاصة. تُضاف إلى قائمة التجارب بكود ولوحة توصيل خاصين بها، وتُحفظ على هذا الجهاز.' },
  customTitleAr: { en: 'Title (Arabic)', ar: 'العنوان (عربي)' },
  customTitleEn: { en: 'Title (English)', ar: 'العنوان (إنجليزي)' },
  customDescAr: { en: 'Goal (Arabic)', ar: 'الهدف (عربي)' },
  customDescEn: { en: 'Goal (English)', ar: 'الهدف (إنجليزي)' },
  customParts: { en: 'Parts list', ar: 'قائمة القطع' },
  customPins: { en: 'Pins used', ar: 'الأرجل المستخدمة' },
  customPinsHint: { en: 'Pin number then its role, comma separated. A0–A15 for analog pins. These pins appear in the pin cards and the plot.', ar: 'رقم الرجل ثم دورها، مفصولة بفواصل. A0–A15 للأرجل التناظرية. تظهر هذه الأرجل في بطاقات الأرجل والمخطط.' },
  customWiring: { en: 'Wiring notes (step 2 on the card)', ar: 'ملاحظات التوصيل (الخطوة 2 في البطاقة)' },
  customUseBench: { en: 'Save the current breadboard as the reference wiring (Auto-wire loads it)', ar: 'احفظ لوحة التجارب الحالية كتوصيل مرجعي (يضعه زر التوصيل التلقائي)' },
  customUseSketch: { en: 'Save the current code as the solution', ar: 'احفظ الكود الحالي كحل للتجربة' },
  customTitleRequired: { en: 'Give the experiment a title.', ar: 'اكتب عنواناً للتجربة.' },
  editExperiment: { en: 'Edit', ar: 'تعديل' },
  deleteExperiment: { en: 'Delete experiment', ar: 'حذف التجربة' },
  confirmDeleteExperiment: { en: 'Delete this experiment, its code and its wiring?', ar: 'حذف هذه التجربة وكودها وتوصيلها؟' },
  customBadge: { en: 'custom', ar: 'مخصصة' },
  customNoCheck: { en: 'No automatic wiring check for a custom experiment.', ar: 'لا يوجد فحص توصيل تلقائي للتجربة المخصصة.' },
  customNoDiagram: { en: 'No diagram for a custom experiment.', ar: 'لا يوجد مخطط للتجربة المخصصة.' },
  customDrawDiagram: { en: 'Draw the circuit diagram of this experiment', ar: 'ارسم المخطط الكهربائي لهذه التجربة' },
  schEditorTitle: { en: 'Circuit diagram: {title}', ar: 'المخطط الكهربائي: {title}' },
  schPalette: { en: 'Symbols — click to add', ar: 'الرموز — انقر للإضافة' },
  schSelect: { en: 'Select / move', ar: 'تحديد / تحريك' },
  schWire: { en: 'Wire (W)', ar: 'سلك (W)' },
  schRotate: { en: 'Rotate (R)', ar: 'تدوير (R)' },
  schLabel: { en: 'Label…', ar: 'التسمية…' },
  schDelete: { en: 'Delete', ar: 'حذف' },
  schUndo: { en: 'Undo', ar: 'تراجع' },
  schRedo: { en: 'Redo', ar: 'إعادة' },
  schClear: { en: 'Clear all', ar: 'مسح الكل' },
  schSave: { en: 'Save diagram', ar: 'حفظ المخطط' },
  schHint: {
    en: 'Click a symbol on the side to add it, drag it into place, R rotates, double-click edits its label (and the pin names of an Arduino or module). Wires: click a terminal (or press W), click each corner, double-click or Enter to finish. Delete removes, Ctrl+Z undoes.',
    ar: 'انقر رمزاً في الجانب لإضافته واسحبه إلى مكانه، R للتدوير، نقرة مزدوجة لتعديل تسميته (وأسماء أرجل الأردوينو أو الوحدة). الأسلاك: انقر طرفاً (أو اضغط W)، ثم انقر كل زاوية، ونقرة مزدوجة أو Enter للإنهاء. Delete للحذف وCtrl+Z للتراجع.',
  },
  schLabelPrompt: { en: 'Label / value', ar: 'التسمية / القيمة' },
  schPinsPrompt: { en: 'Pin names, separated by commas', ar: 'أسماء الأرجل مفصولة بفواصل' },
  schPinsHint: { en: 'e.g. D13, D8, A0, 5V, GND', ar: 'مثال: D13, D8, A0, 5V, GND' },
  schColorPrompt: { en: 'LED colour', ar: 'لون الليد' },
  schEdit: { en: 'Edit diagram', ar: 'تعديل المخطط' },
  schSaved: { en: 'Diagram saved for this experiment.', ar: 'حُفظ المخطط لهذه التجربة.' },
  customNoReference: { en: 'No reference wiring saved for this experiment.', ar: 'لا يوجد توصيل مرجعي محفوظ لهذه التجربة.' },
  customNoSolution: { en: 'No solution saved for this experiment.', ar: 'لا يوجد حل محفوظ لهذه التجربة.' },
  customReferencePlaced: { en: 'Reference wiring placed.', ar: 'تم وضع التوصيل المرجعي.' },
  customSaved: { en: 'Experiment saved.', ar: 'تم حفظ التجربة.' },
  parts: { en: 'Parts', ar: 'القطع' },
  pins: { en: 'Pins', ar: 'الأرجل' },
  steps: { en: 'Steps', ar: 'الخطوات' },
  step1: { en: 'Open the circuit diagram and read it.', ar: 'افتح المخطط الكهربائي واقرأه.' },
  step2: { en: 'Wire the parts on the breadboard, then check the wiring.', ar: 'وصّل القطع على لوحة التجارب ثم افحص التوصيل.' },
  step3: { en: 'Write the sketch in the editor.', ar: 'اكتب الكود في المحرر.' },
  step4: { en: 'Upload and watch the bench; use the Serial Monitor when needed.', ar: 'ارفع الكود وراقب اللوحة؛ استعمل شاشة Serial عند الحاجة.' },
  circuitDiagram: { en: 'Circuit diagram', ar: 'المخطط الكهربائي' },
  checkWiring: { en: 'Check wiring', ar: 'فحص التوصيل' },
  autoWire: { en: 'Auto-wire', ar: 'توصيل تلقائي' },
  unplugAll: { en: 'Unplug all', ar: 'فك الكل' },
  bench: { en: 'Bench', ar: 'لوحة التجارب' },
  notRunning: { en: 'Not running', ar: 'متوقف' },
  running: { en: 'Running', ar: 'يعمل' },
  binResistor: { en: 'Resistor', ar: 'مقاومة' },
  binLed: { en: 'LED', ar: 'ليد' },
  binButton: { en: 'Button', ar: 'زر' },
  binPot: { en: 'Pot 10k', ar: 'مقاومة متغيرة' },
  binBuzzer: { en: 'Buzzer', ar: 'بازر' },
  binLdr: { en: 'LDR', ar: 'مقاومة ضوئية' },
  undo: { en: 'Undo', ar: 'تراجع' },
  zoomFit: { en: 'Fit', ar: 'ملاءمة' },
  zoomBoard: { en: 'Breadboard', ar: 'لوحة التجارب' },
  searchParts: { en: 'Search parts…', ar: 'ابحث عن قطعة…' },
  addPart: { en: 'Add a part', ar: 'إضافة قطعة' },
  recentParts: { en: 'Recent:', ar: 'الأخيرة:' },
  noMatches: { en: 'Nothing matches.', ar: 'لا توجد نتائج.' },
  chooseBoard: { en: 'Choose the Arduino board', ar: 'اختر لوحة الأردوينو' },
  allParts: { en: 'All', ar: 'الكل' },
  phoneTerminal: { en: 'Phone Bluetooth terminal', ar: 'طرفية بلوتوث الهاتف' },
  phoneLink: { en: '📱 Real phone over Bluetooth', ar: '📱 هاتف حقيقي عبر البلوتوث' },
  phoneBin: { en: '📱 Phone', ar: '📱 الهاتف' },
  phoneQrBtn: { en: 'Phone app', ar: 'تطبيق الهاتف' },
  phoneQrTitle: { en: 'Install the phone app (MPMC Lab Phone)', ar: 'تثبيت تطبيق الهاتف (MPMC Lab Phone)' },
  phoneQrHint: { en: 'Scan with the phone camera: it downloads the Android app (APK). Open the file, allow installing from this source, then open "MPMC Lab Phone" and connect it to this PC over Bluetooth.', ar: 'امسح الرمز بكاميرا الهاتف: ينزّل تطبيق أندرويد (ملف APK). افتح الملف، اسمح بالتثبيت من هذا المصدر، ثم افتح «MPMC Lab Phone» وصِله بهذا الكمبيوتر عبر البلوتوث.' },
  phoneQrLink: { en: 'Or type the link in the phone browser:', ar: 'أو اكتب الرابط في متصفح الهاتف:' },
  phoneQrAlt: { en: 'The same file on the GitHub release page (needs github.com to be reachable):', ar: 'الملف نفسه على صفحة الإصدار في GitHub (يحتاج الوصول إلى github.com):' },
  phonePort: { en: 'PC port', ar: 'منفذ الكمبيوتر' },
  phonePortIncoming: { en: 'Bluetooth incoming', ar: 'بلوتوث وارد' },
  phoneNoPorts: { en: 'no Bluetooth COM port yet', ar: 'لا يوجد منفذ COM بلوتوث بعد' },
  phoneRefresh: { en: 'Refresh', ar: 'تحديث' },
  phoneLinkBtn: { en: 'Open link', ar: 'فتح الربط' },
  phoneUnlink: { en: 'Close link', ar: 'إغلاق الربط' },
  phoneBtSettings: { en: 'Windows Bluetooth COM ports…', ar: 'منافذ COM البلوتوث في ويندوز…' },
  phoneTarget: { en: 'Phone bytes go to', ar: 'بيانات الهاتف تذهب إلى' },
  phoneWifiPort: { en: 'WiFi · local network', ar: 'واي فاي · الشبكة المحلية' },
  phoneWifiAddress: { en: 'In the phone app (WiFi front) connect to', ar: 'في تطبيق الهاتف (واجهة الواي فاي) اتصل بـ' },
  phoneWifiNoNetwork: { en: 'This PC is on no network: connect it to the same WiFi as the phone.', ar: 'هذا الكمبيوتر غير متصل بأي شبكة: صِله بنفس شبكة الواي فاي التي عليها الهاتف.' },
  phoneWifiClient: { en: 'Phone connected from', ar: 'الهاتف متصل من' },
  phoneWifiHint: { en: 'Scan the QR code with the phone app, or type the address. Phone and PC must be on the same WiFi.', ar: 'امسح رمز QR بتطبيق الهاتف أو اكتب العنوان. يجب أن يكون الهاتف والكمبيوتر على نفس شبكة الواي فاي.' },
  phoneNoHc05: { en: 'Put an HC-05 (Bluetooth) or ESP-01 (WiFi) module on the bench: the phone talks to it.', ar: 'ضع وحدة HC-05 (بلوتوث) أو ESP-01 (واي فاي) على اللوح: الهاتف يتحدث معها.' },
  phoneSensors: { en: 'Phone sensors drive the bench (motion → MPU6050, microphone → sound sensor, light → LDRs)', ar: 'حساسات الهاتف تحرّك اللوح (الحركة ← MPU6050، المايكروفون ← حساس الصوت، الضوء ← المقاومات الضوئية)' },
  phoneDistance: { en: 'HC-SR04 distance', ar: 'مسافة HC-SR04' },
  phoneDistOff: { en: 'bench slider', ar: 'مسطرة اللوح' },
  phoneDistSlider: { en: 'phone slider', ar: 'مسطرة الهاتف' },
  phoneDistSignal: { en: 'phone signal strength (approx.)', ar: 'قوة إشارة الهاتف (تقريبي)' },
  phoneSignalStart: { en: 'Find phone', ar: 'ابحث عن الهاتف' },
  phoneSignalStop: { en: 'Stop', ar: 'إيقاف' },
  phoneSignalPicking: { en: 'Searching…', ar: 'جارٍ البحث…' },
  phoneCalibrate: { en: 'Phone is 1 m away now', ar: 'الهاتف الآن على بعد متر' },
  phoneCalibrated: { en: 'Calibrated: this signal strength now means 1 m.', ar: 'تمت المعايرة: قوة الإشارة هذه تعني الآن متراً واحداً.' },
  phoneNoWebBluetooth: { en: 'Bluetooth LE is not available in this window.', ar: 'بلوتوث LE غير متاح في هذه النافذة.' },
  phoneSignalAuto: { en: 'This experiment measures the real phone distance from its Bluetooth signal strength. In the phone app switch on "Advertise for distance" and keep the app on the screen; the PC listens by itself. Choose "phone slider" above to set the distance by hand instead.', ar: 'هذه التجربة تقيس مسافة الهاتف الحقيقية من قوة إشارة البلوتوث. فعّل "الإعلان للمسافة" في تطبيق الهاتف وأبقِ التطبيق على الشاشة؛ الحاسوب يستمع بنفسه. اختر "مسطرة الهاتف" أعلاه لتحديد المسافة يدوياً بدلاً من ذلك.' },
  phoneScanStarting: { en: 'Starting the beacon scanner…', ar: 'جارٍ تشغيل ماسح الإشارة…' },
  phoneListening: { en: 'Listening for the phone beacon…', ar: 'بانتظار إشارة الهاتف…' },
  phoneBeaconLost: { en: 'Beacon lost: keep the phone app open with "Advertise for distance" on', ar: 'ضاعت إشارة الهاتف: أبقِ تطبيق الهاتف مفتوحاً مع تفعيل "الإعلان للمسافة"' },
  phoneScanFailed: { en: 'Beacon scanner stopped', ar: 'توقف ماسح الإشارة' },
  phoneSignalFailed: { en: 'Phone not found. In the phone app switch on "Advertise for distance" and try again', ar: 'لم يُعثر على الهاتف. فعّل "الإعلان للمسافة" في تطبيق الهاتف وحاول مجدداً' },
  phoneIdle: { en: 'not linked', ar: 'غير مربوط' },
  phoneWaiting: { en: 'waiting for the phone…', ar: 'بانتظار الهاتف…' },
  phoneConnectedTo: { en: 'connected:', ar: 'متصل:' },
  phonePhone: { en: 'phone', ar: 'الهاتف' },
  phoneError: { en: 'Error', ar: 'خطأ' },
  phoneWebDemo: { en: 'installed app only', ar: 'في التطبيق المثبّت فقط' },
  phoneHelp: { en: 'Pair the phone with this PC once (Windows Bluetooth settings) and add an incoming COM port (More Bluetooth settings → COM Ports → Add → Incoming). Install the MPMC Lab Phone app (APK on the GitHub release page), connect it to this PC, open the link here. Lines from the phone reach the HC-05; the sketch\'s answers reach the phone. Distance from signal strength is a rough estimate (±1 m). Over WiFi: pick "WiFi · local network" here, open the link, and in the phone app choose the WiFi front and scan the QR code; the bytes then go to an ESP-01 module on the bench.', ar: 'اقرن الهاتف بهذا الكمبيوتر مرة واحدة (إعدادات بلوتوث ويندوز) وأضف منفذ COM وارداً (More Bluetooth settings ← COM Ports ← Add ← Incoming). ثبّت تطبيق MPMC Lab Phone (ملف APK في صفحة الإصدار على GitHub)، صِله بهذا الكمبيوتر، ثم افتح الربط هنا. ما يرسله الهاتف يصل إلى HC-05، وردّ الكود يصل إلى الهاتف. المسافة من قوة الإشارة تقدير تقريبي (±1 م). عبر الواي فاي: اختر «واي فاي · الشبكة المحلية» هنا، افتح الربط، وفي تطبيق الهاتف اختر واجهة الواي فاي وامسح رمز QR؛ تذهب البيانات عندها إلى وحدة ESP-01 على اللوح.' },
  phoneSend: { en: 'Type a message for the Arduino…', ar: 'اكتب رسالة إلى الأردوينو…' },
  phoneConnected: { en: 'Phone connected', ar: 'الهاتف متصل' },
  send: { en: 'Send', ar: 'إرسال' },
  warnUnpowered: { en: '⚡ {part} has no power: wire its VCC to 5V and GND to GND.', ar: '⚡ {part} بلا تغذية: وصّل VCC بـ 5V وGND بـ GND.' },
  boardChanged: { en: 'Board changed to {b}. Upload the sketch again.', ar: 'تغيّرت اللوحة إلى {b}. ارفع الكود من جديد.' },
  hintIdleZoom: { en: 'Wheel = zoom, drag the background = pan, +/−/0 keys.', ar: 'العجلة = تكبير، سحب الخلفية = تحريك، مفاتيح +/−/0.' },
  redo: { en: 'Redo', ar: 'إعادة' },
  rotate: { en: 'Rotate', ar: 'تدوير' },
  delete: { en: 'Delete', ar: 'حذف' },
  hintIdle: {
    en: 'Click a part in the bin, then click the breadboard. Click a hole or a header pin to start a wire. R rotates, Del deletes, Esc cancels.',
    ar: 'انقر قطعة من الصندوق ثم انقر على اللوحة. انقر ثقباً أو رجل اللوحة لبدء سلك. R للتدوير، Del للحذف، Esc للإلغاء.',
  },
  hintPlace: { en: 'Move over the breadboard and click to place (R to rotate, Esc to cancel).', ar: 'حرّك فوق اللوحة وانقر للتثبيت (R للتدوير، Esc للإلغاء).' },
  hintWire: { en: 'Click the other hole or header pin to finish the wire (Esc to cancel).', ar: 'انقر الثقب أو الرجل الأخرى لإنهاء السلك (Esc للإلغاء).' },
  holdButton: { en: 'Hold button (or Space)', ar: 'اضغط الزر (أو مسطرة المسافة)' },
  roomLight: { en: 'Room light', ar: 'إضاءة الغرفة' },
  potHint: { en: 'Drag a pot knob up/down to turn it.', ar: 'اسحب مقبض المقاومة المتغيرة لأعلى/أسفل لتدويره.' },
  wiring: { en: 'Wiring', ar: 'التوصيل' },
  notChecked: { en: 'Not checked yet.', ar: 'لم يُفحص بعد.' },
  idealPlaced: { en: 'Ideal wiring placed.', ar: 'تم وضع التوصيل النموذجي.' },
  plotter: { en: 'Pin plotter (last 6 s, 0–255)', ar: 'راسم الأرجل (آخر 6 ثوانٍ، 0–255)' },
  pinCards: { en: 'Pins (level · duty · frequency)', ar: 'الأرجل (المستوى · نسبة التشغيل · التردد)' },
  simTime: { en: 'Sim time', ar: 'زمن المحاكاة' },
  speed: { en: 'Speed', ar: 'السرعة' },
  verify: { en: 'Verify', ar: 'تحقق' },
  upload: { en: 'Upload', ar: 'رفع' },
  stop: { en: 'Stop', ar: 'إيقاف' },
  newSketch: { en: 'New sketch', ar: 'كود جديد' },
  quickFix: { en: 'Fix it', ar: 'صحّح' },
  solution: { en: 'Solution (wiring + code)', ar: 'الحل (التوصيل + الكود)' },
  solutionNote: { en: 'Places the reference wiring on the breadboard and loads the solution code.', ar: 'يضع التوصيل المرجعي على لوحة التجارب ويحمّل كود الحل.' },
  solutionPlaced: { en: 'Solution placed: reference wiring and code.', ar: 'تم وضع الحل: التوصيل المرجعي والكود.' },
  compilerOutput: { en: 'Compiler output', ar: 'مخرجات المترجم' },
  serialMonitor: { en: 'Serial Monitor (9600 baud)', ar: 'شاشة Serial (9600 baud)' },
  autoscroll: { en: 'Autoscroll', ar: 'تمرير تلقائي' },
  clear: { en: 'Clear', ar: 'مسح' },
  ready: { en: 'Ready', ar: 'جاهز' },
  compiling: { en: 'Compiling for arduino:avr:mega…', ar: 'جارٍ الترجمة لـ arduino:avr:mega…' },
  compiledIn: { en: 'Compiled in {s} s', ar: 'تمت الترجمة في {s} ث' },
  compileFailed: { en: 'Compilation failed: {n} error(s)', ar: 'فشلت الترجمة: {n} خطأ' },
  compilerError: { en: 'Compiler error: {m}', ar: 'خطأ في المترجم: {m}' },
  loadedRunning: { en: 'Program loaded, running…', ar: 'تم تحميل البرنامج، يعمل…' },
  stopped: { en: 'Stopped', ar: 'متوقف' },
  emulatorError: { en: 'Emulator error: {m}', ar: 'خطأ في المحاكي: {m}' },
  doneCompiling: { en: 'Done compiling in {s} s', ar: 'انتهت الترجمة في {s} ث' },
  realTime: { en: '{x}× real time', ar: '{x}× الزمن الحقيقي' },
  done: { en: 'Done', ar: 'منجز' },
  burnedLed: { en: 'burned LED(s) on the board — double-click to replace.', ar: 'ليد محترق على اللوحة — انقر مرتين لاستبداله.' },
  warnShort: { en: '⚠ 5V is shorted to GND!', ar: '⚠ قصر بين 5V والأرضي!' },
  warnPinOver: { en: '⚠ Pin {p} is overloaded ({mA} mA) — it would be damaged.', ar: '⚠ الرجل {p} محمّلة فوق طاقتها ({mA} mA) — ستتلف.' },
  warnLedOver: { en: '⚠ An LED has no series resistor ({mA} mA) — it burned out. Double-click it to replace.', ar: '⚠ ليد بدون مقاومة توالي ({mA} mA) — احترق. انقر عليه مرتين لاستبداله.' },
  warnFloating: { en: '⚠ Pin {p} is floating: no pull-down/pull-up resistor, it reads random values.', ar: '⚠ الرجل {p} معلّقة: بدون مقاومة سحب تقرأ قيماً عشوائية.' },
  floating: { en: 'FLOATING ⚠', ar: 'معلّقة ⚠' },
  notDriven: { en: 'not driven', ar: 'غير مُقادة' },
  input: { en: 'input', ar: 'إدخال' },
  closeDiagram: { en: 'Close', ar: 'إغلاق' },
  // --- teacher mode
  teacher: { en: 'Teacher', ar: 'المدرّس' },
  teacherMode: { en: 'Teacher: exam settings and results', ar: 'المدرّس: إعدادات الامتحان ونتائجه' },
  // --- exam settings (teacher)
  examSettings: { en: 'Exam settings', ar: 'إعدادات الامتحان' },
  examExperiments: { en: 'Experiments allowed in the exam', ar: 'التجارب المسموح بها في الامتحان' },
  examPick: { en: 'Experiments per student (0 = all selected)', ar: 'عدد التجارب لكل طالب (0 = كل المحدد)' },
  examMinutes: { en: 'Duration (minutes)', ar: 'المدة (دقائق)' },
  examAllowDiagram: { en: 'Allow the circuit diagram during the exam', ar: 'السماح بالمخطط الكهربائي أثناء الامتحان' },
  save: { en: 'Save', ar: 'حفظ' },
  saved: { en: 'Saved.', ar: 'تم الحفظ.' },
  examResults: { en: 'Exam results on this PC', ar: 'نتائج الامتحانات على هذا الجهاز' },
  openFolder: { en: 'Open folder', ar: 'فتح المجلد' },
  refresh: { en: 'Refresh', ar: 'تحديث' },
  noResults: { en: 'No results yet.', ar: 'لا توجد نتائج بعد.' },
  student: { en: 'Student', ar: 'الطالب' },
  studentId: { en: 'Student ID', ar: 'الرقم الجامعي' },
  date: { en: 'Date', ar: 'التاريخ' },
  score: { en: 'Score', ar: 'الدرجة' },
  // --- exam (student)
  startExam: { en: 'Start exam', ar: 'بدء الامتحان' },
  examIntro: { en: 'You will get {n} experiment(s) and {m} minutes. Auto-wire and solutions are off. The exam is submitted automatically when time runs out.', ar: 'ستحصل على {n} تجربة/تجارب و{m} دقيقة. التوصيل التلقائي والحلول معطّلة. يُسلَّم الامتحان تلقائياً عند انتهاء الوقت.' },
  studentName: { en: 'Full name', ar: 'الاسم الكامل' },
  fillStudent: { en: 'Enter your name and student ID.', ar: 'أدخل اسمك ورقمك الجامعي.' },
  submitExam: { en: 'Submit exam', ar: 'تسليم الامتحان' },
  examBanner: { en: 'EXAM', ar: 'امتحان' },
  timeLeft: { en: 'left', ar: 'متبقٍ' },
  confirmSubmit: { en: 'Submit the exam now? You cannot change anything afterwards.', ar: 'تسليم الامتحان الآن؟ لن تتمكن من التعديل بعد ذلك.' },
  examSubmitted: { en: 'Exam submitted', ar: 'تم تسليم الامتحان' },
  examTimeout: { en: 'Time is up: the exam was submitted automatically.', ar: 'انتهى الوقت: تم تسليم الامتحان تلقائياً.' },
  scoreLine: { en: 'Wiring {w}/{n} · Sketch ran {r}/{n} · Total {t}/{max}', ar: 'التوصيل {w}/{n} · تشغيل الكود {r}/{n} · المجموع {t}/{max}' },
  savedTo: { en: 'Saved to: {p}', ar: 'حُفظ في: {p}' },
  saveFailed: { en: 'Could not save the result file: {m}', ar: 'تعذّر حفظ ملف النتيجة: {m}' },
  cancel: { en: 'Cancel', ar: 'إلغاء' },
  ok: { en: 'OK', ar: 'موافق' },
  close: { en: 'Close', ar: 'إغلاق' },
  examAutoWireOff: { en: 'Auto-wire is disabled during the exam.', ar: 'التوصيل التلقائي معطّل أثناء الامتحان.' },
  examDiagramOff: { en: 'The circuit diagram is not available during the exam.', ar: 'المخطط الكهربائي غير متاح أثناء الامتحان.' },
  examExpOf: { en: 'Exam experiment {i} of {n}', ar: 'تجربة الامتحان {i} من {n}' },
} satisfies Record<string, Msg>;

export type StringKey = keyof typeof S;

let lang: Lang = (localStorage.getItem(LANG_KEY) as Lang | null) ?? 'ar';

export function getLang(): Lang {
  return lang;
}

export function otherLang(): Lang {
  return lang === 'ar' ? 'en' : 'ar';
}

export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  return fill(S[key][lang], vars);
}

export function tm(m: Msg): string {
  return m[lang];
}

export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}

const listeners = new Set<(l: Lang) => void>();

export function onLangChange(fn: (l: Lang) => void): void {
  listeners.add(fn);
}

export function setLang(l: Lang): void {
  lang = l;
  localStorage.setItem(LANG_KEY, l);
  applyI18n();
  for (const fn of listeners) fn(l);
}

/** Apply the current language to the static DOM. */
export function applyI18n(root: ParentNode = document): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset['i18n'] as StringKey;
    if (S[key]) el.textContent = S[key][lang];
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
    const key = el.dataset['i18nTitle'] as StringKey;
    if (S[key]) el.title = S[key][lang];
  }
}
