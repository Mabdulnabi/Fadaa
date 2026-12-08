# ما يخص Nova في المشروع — جرد قبل التسمية

جرد لكل ما يحمل هوية Nova، مقسوم إلى: ما نمحوه الآن، وما نبنيه لنا بنفس الفكرة لاحقاً،
وما نغيّر وجهته فقط. الهدف ألا يبقى ذكر لـ Nova في شيء يراه المستخدم أو يتصل بالشبكة.

---

## ١. خدمات تتصل بسيرفرات NOVA-TECH-KIT

هذه أخطر ما في القائمة: التطبيق يتكلم مع ريبوهات ليست لنا كل فترة.

| الخدمة | العنوان الحالي | الملف | القرار |
|---|---|---|---|
| المحدِّث | `github.com/NOVA-TECH-KIT/nova-island/releases/latest/download/` | `nova-services/src/updater.rs:17` | يوجَّه لريبو فضاء |
| الأخبار | `raw.githubusercontent.com/NOVA-TECH-KIT/nova-island/main/news.json` | `nova-services/src/news.rs:11` | يوجَّه لريبو فضاء |
| متجر الإضافات | `raw.githubusercontent.com/NOVA-TECH-KIT/nova-island-plugins/main/plugins.json` | `nova-services/src/plugins.rs:17` | يوجَّه لريبو فضاء |
| مفتاح التوقيع | — | `nova-sign/src/lib.rs` | ✅ بقى مفتاحنا بالفعل |

كلها تحتاج عنوان الريبو الجديد، وتحتاج أن نرفع فيه `latest.yml` و`news.json`
و`plugins.json` موقَّعة بمفتاحنا، وإلا تفشل بصمت.

---

## ٢. مميزات اسمها Nova — نشيلها ونعمل مثلها لنا

**هذه هي القائمة التي طلبتها.** كل واحدة نبنيها بهويتنا بنفس الفكرة:

### أ. «News from Nova» → «أخبار فضاء»
- **ما تفعله:** جرس في البار، وقسم `#v-news`، يقرأ `news.json` كل فترة ويعرض
  إعلانات الفريق (إضافات جديدة، تحديثات، أخبار). كل عنصر موقَّع.
- **أين:** `index.html:220` و`:453`، `views/news.js`، `prefs/index.html:225`،
  مفتاح `news` في `features.rs:54`.
- **لنا:** نفس الآلية، `news.json` في ريبو فضاء، موقَّع بمفتاحنا.

### ب. «IDM Nova downloads» → مدير تنزيل خاص بنا، أو ندعم العام
- **ما تفعله:** تكامل مع برنامج تنزيل اسمه IDM Nova — يعرض التنزيلات الجارية
  بتقدمها وسرعتها حيّة على البار.
- **أين:** `views/downloads.js:191-196`، `prefs/index.html:264`،
  مفاتيح `downloads` و`dlToasts` و`folderDownloads`.
- **ملاحظة:** `folderDownloads` (مراقبة مجلد التنزيلات في المتصفح) ليست خاصة بـ Nova
  وتشتغل وحدها — تُبقى كما هي.
- **لنا:** إما بروتوكول تنزيل خاص بفضاء، أو نكتفي بمراقبة المجلد ونحذف تكامل IDM.

### ج. الشخصية: `novaEyes` / `novaPrayer` / `novaFocus` → نَجم
- **ما تفعله:** الشخصية التي تطل من حافة الشاشة (العيون)، وتلبس طاقية الصلاة عند
  الأذان، وعصابة الرأس في جلسات التركيز.
- **أين:** `features.rs:77-79`، `FIXED_ON` في `:159`، `core.rs:552`،
  `renderer.js:994` و`:1032`، `views/nova.js:14`، `build.rs:379-381`.
- **لنا:** هذه فعلياً شخصيتنا بالفعل (العيون الزرقاء ← نَجم). المطلوب تغيير أسماء
  المفاتيح إلى `najmEyes` / `najmPrayer` / `najmFocus` مع ترحيل القيم المخزنة.

### د. «Star on GitHub» → دعم فضاء
- **ما تفعله:** صف في الإعدادات يفتح صفحة Nova على GitHub.
- **أين:** `prefs/index.html:310`.
- **لنا:** رابط ريبو فضاء، أو نحذف الصف.

### هـ. «the Nova strip» على شريط المهام
- **ما تفعله:** شريط عرض على taskbar. مفتاح `taskbarStrip`، مطفأ افتراضياً.
- **أين:** `features.rs:48`، `taskbar.rs`.
- **لنا:** نفس الفكرة باسمنا، أو نحذفها لأنها مطفأة أصلاً.

### و. ثيم «Original Nova»
- **أين:** `prefs/prefs.js:24`.
- **لنا:** يُحذف من المعرض مع باقي ثيمات Nova.

---

## ٣. تسميات تتغير فقط (لا يقابلها عمل جديد)

| الموضع | الحالي | الملف |
|---|---|---|
| عنوان النافذة | `Nova Island` | `island.rs:28` |
| كلاس النافذة | `NovaIsland` | `island.rs:17` |
| كلاسات النوافذ الفرعية | `NovaIslandMini`, `NovaIslandSettings`, `NovaIslandRadio` | `mini.rs:229`, `prefs.rs:45-46` |
| مجلد البيانات | `%LOCALAPPDATA%\Nova Island` | `main.rs:842-843` |
| مجلد المحدِّث | `%LOCALAPPDATA%\nova-island-updater` | `main.rs:798` |
| بيانات الـ exe | `FileDescription`, `ProductName`, `OriginalFilename` | `nova-app/build.rs:31-36` |
| رسائل الخطأ | «Nova Island couldn't start» وغيرها | `main.rs:226-230`, `:726` |
| سطر «عن البرنامج» | `Nova Island {version}` | `main.rs:1141` |
| رسالة مكافح الفيروسات | «Allow Nova Island in your antivirus» | `prefs/prefs.js:265` |
| نطاق الصفحات | `nova.island` | عدة ملفات |
| أسماء الـ crates | `nova-app`, `nova-core`, `nova-render`… | `Cargo.toml` |
| اسم الخط | `"Nova Quran"` | `promo/`, `views/reminders.js:102` |

**مهم:** تغيير كلاس النافذة ومجلد البيانات يفقد الإعدادات المخزنة، فنضيف ترحيلاً
يقرأ المجلد القديم مرة واحدة وينقل منه.

---

## ٤. روابط خارجية في الموقع والدعاية

`site/index.html` و`promo/` فيهما روابط متجر مايكروسوفت وتليجرام `t.me/nova4apps`
وصور دعاية باسم Nova. هذه ليست في التطبيق نفسه، فتُترك لآخر خطوة.
