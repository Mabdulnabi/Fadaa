# سطح الخيارات الكامل — مواصفة التكافؤ

الهدف: **تكافؤ كامل في الخيارات والسلوك** مع Gili، بشكل فضاء ونَجم.

مستخرج من الحزمة المفكوكة. ده **كشف حساب**، مش تصميم: بيقول إيه الموجود وبكام قيمة. التنفيذ والشكل بتوعنا.

**الإجمالي:** ٣٣ مفتاح أعلى + ~٤٥ تحت شريط المهام + إعدادات الويدجتس ≈ **١٢٠ خيار**.

---

## ١. البار الخامل

### أنماط البار — ٧

| النمط | وصفه | مقابلنا |
|---|---|---|
| `duotone` | أيقونات ثنائية اللون بأسلوب SF | — |
| `swiss` | هندسي سويسري | — |
| `jewels` | جواهر متوهّجة | — |
| `split_wing` | جناح منقسم | — |
| `pixel` | ٨-بت | — |
| `dot_matrix` | مصفوفة نقطية | **عندنا** (Doto LED) |
| `inside_icon` | الأيقونة جوّه الخانة | — |

> عندنا واحد من السبعة. الستة الباقية تتعمل **من عالمنا** (السماء والآلة النحاسية)، مش تقليد لأسمائه.

### الخانات — ٣ مواضع × ١٤ محتوى

المواضع: يسار · وسط · يمين (مع تبديل يمين/يسار وإعادة ضبط)

المحتويات: `clock` · `date` · `battery` · `cpu` · `ram` · `netspeed` · `ping` · `fps` · `prayer` · `weather` · `shelf` · `todo` · `smart` · `none`

عندنا منهم: الساعة، التاريخ، البطارية، المعالج، الذاكرة، الشبكة، الصلاة.
ناقصنا: `ping` · `fps` · `weather` · `todo` · `smart` (خانة ذكية تقرر لوحدها).

### مفاتيح البار

`opt_idle_style` · `opt_idle_layout` · `opt_idle_size` · `opt_idle_color` + `_enabled` · `opt_idle_text_color` + `_enabled` · `notch_shape` (نوتش / حبّة عائمة) · `opt_position` · `opt_ears` · `opt_opacity` · `opt_blur` · `opt_accent` · `opt_theme` · `opt_auto_compact` + `_mode` · `opt_close_delay` · `opt_target_monitor`

---

## ٢. اللوحات الموسّعة — ١٣

`media_expanded` · `quick_control` · `ai_chat` · `todo` · `mini_note` · `drop_shelf` · `pomodoro` · `water_reminder` · `prayer_reminder` · `sys_monitor` · `clipboard` · `volume_mixer` · `notif_center`

**عندنا:** الميديا · الصلاة · المؤقّت · النظام · الرفّ · التطبيقات · المية · نَجم (مقابل `ai_chat`)
**ناقصنا:** `quick_control` · `mini_note` · `volume_mixer` · `notif_center`

**`opt_tabs_preferences`** — ترتيب التبويبات، تفعيل/تعطيل كل واحدة، سلوك الفتح (`remember_last` / تبويبة أولى)، نقاط الصفحات، ومنع الفتح التلقائي للميديا أثناء التشغيل.

---

## ٣. شريط المهام — ٤٠ موديول

### الشكل
`shape`: عائم / مثبّت / عرض كامل · `position` · `fullWidthAlign` (يسار/وسط/يمين) · **٣ مجموعات** في وضع العرض الكامل

### المظهر — ١٤ ثيم أيقونات
`fluent` · `clay` · `colorful` · `aesthetic_minimal` · `black` · `bookmark` · `builtin` · `win` … وغيرها

وأرقامه: `iconSize` · `iconSpacing` · `moduleGap` · `moduleAppsGap` · `cornerRadius` · `taskbarHeight` · `distanceFromEdge` · `blur` · `opacity` · `background` · `moduleStyle` · `accent` · `customColor` · `magnify`

### السلوك
`autoHide` + `autoHideMode` · `hideWindowsTaskbar` · `windowPreviews` · `windowAnimation` (genie) · `clock24h` · `appLabels` · `monitorId` · حجز مساحة AppBar

### استبدال أجزاء ويندوز — ٦
`useGiliStart` · `useGiliSearch` · `useGiliTray` · `useGiliQuickSettings` · `useGiliNotificationsCalendar` · `useGiliVolumeOutput`

### الموديولات
`startSearch` · `pinnedApps` · `runningApps` · `hiddenTray` · `systemIcons` · `notifications` · `clockDate` · `mediaControl` · `mixer` · `volume` · `net` · `battery` · `cpu/ram` · `gpu_temp` · `pomodoro` · `todo` · `countdown` · `worldClock` · `nextEvent` · `miniCalendar` · `quickNote` · `clipboard` · `dropZone` · `screenshot` · `focusMode` · `eyeBreak` · `dailyQuote` · `habitStreak` · `dayProgress` · `water` · `prayerTimes` · `weather` · `airQuality` · `calculator` · `quickLauncher` · `classSchedule` · `moodCheckIn` · `virtualDesktops` · `deviceBattery` · `privacyIndicator` · `audioOutput` · `ambientSound` · `textSnippet`

> **عندنا الشريط مرسوم بـDirect2D (٨٢٧ سطر) — عرض فقط ومطفي.** التحويل لتفاعلي + الموديولات هو أكبر بند في الخطة.

---

## ٤. ويدجتس سطح المكتب — ٣٥ تصميم × ١٨ ثيم

### الكتالوج

**ساعات:** `analog_classic` · `analog_skeleton` · `styled_clock` · `minimal_digital` · `world_clock` · `retro_flip`
**تقويم:** `calendar_agenda` · `ical_calendar` (Google/Outlook/iCloud) · `hijri_holidays` · `class_schedule` · `countdown` · `countdown_moment`
**مهام:** `todo_groups` · `mini_kanban` · `kanban` · `sticky_notes` · `paper_sticky_note` · `quick_snippets`
**طقس ومال:** `weather_forecast` · `air_quality` · `currency_gold` · `wallet` · `quick_expense`
**نظام:** `system_performance` · `top_processes` · `storage` · `storage_treemap` · `uptime` · `screen_time` · `time_tracker`
**ميديا:** `audio_visualizer` (WASAPI) · `now_playing`
**صور وملفات:** `photo_frame` · `photo_folder` · `recent_files` · `folders` · `drop_zone`
**اختصارات:** `shortcuts` · `shortcuts_grid` · `quick_controls` · `ai_quick_ask`
**متنوع:** `prayer_times` · `habit_heatmap` · `github_status` · `site_status` · `football_scores` · `quote_poster` · **`live_mascot`**

> `live_mascot` = **مكان نَجم على سطح المكتب.** أهم بند في الكتالوج ده بالنسبة لنا.

### الثيمات — ١٨
`modern_glass` · `cartoon_pop` · `comic` · `pixel` · `crt` · `chalkboard` · `paper` · `newspaper` · `editorial_thin` · `origami` · `woodcraft` · `craft` · `synthwave` · `retro_tech` · `stained_glass` · `blueprint` · `sketch` · `cassette`

مع **خلط ثيم مستقل لكل ويدجت**، و`auto_contrast` حسب الخلفية، و`wallpaper_dominant` للّون، و`desktop_attached`، وأحجام (صغير/متوسط/كبير).

> **عندنا `nova-render/widget.rs` (٧١٧ سطر) ويدجت Direct2D تشتغل.** المحرك موجود — الناقص الكتالوج والثيمات.

---

## ٥. StandBy

وضع ملء الشاشة للشاشة الخاملة: ساعة · ميديا وكلمات · طقس وصلاة · لوحة ويدجتس بعمودين.
مع إزاحة بكسل (منع الحرق) · وضع ليلي تلقائي · كلمات بطاقة منخفضة · تعتيم Deep Eco.

**عندنا:** لا شيء. نافذة جديدة كاملة.

---

## ٦. اختصارات عامة — ١٢

`toggle_notch` · `toggle_standby` · `toggle_miniplayer` · `toggle_widget_board` · `toggle_focus_mode` · `toggle_media_playback` · `toggle_hide` · `open_ai_chat` · `open_media` · `quick_note` · `quick_task` · `switch_monitor`

**عندنا:** `keyboard.js` موجود. يتوسّع للقايمة دي.

---

## ٧. عام

`opt_language` · `opt_anim_speed` · `opt_font_size` · `opt_tab_size` · `opt_sound_fx` · `opt_notif_sound` · `opt_notif_time` · `opt_autostart` · `opt_media` · `opt_clipboard` · `opt_ocr` · `opt_volume`

`opt_ocr` ملفت: استخراج نص من صورة. مش عندنا، ويستاهل.

---

## ٨. ما لا ننقله

**استبدال أجزاء ويندوز داخل.** الستة (`useGiliStart` · `useGiliSearch` · `useGiliTray` · `useGiliQuickSettings` · `useGiliNotificationsCalendar` · `useGiliVolumeOutput`) بنعملهم، ولما يتكسروا مع تحديث ويندوز بنصلّحهم. الشرط الوحيد: كل واحد فيهم ورا راية ليها **سقوط آمن** — لو الاستبدال فشل، ويندوز الأصلي يرجع لوحده من غير ما المستخدم يعلق.

| | السبب |
|---|---|
| تقسيم Free / Pro | قرار تجاري، يتاخد لوحده |
| `kata_indonesia` وما شابه | محتوى محلّي عنده. عندنا آية وذكر وحكمة |
| أسماء الثيمات والموديولات | تسميات من عالمنا |

---

## ٩. الحجم — القيد الحاكم

| | |
|---|---|
| **فضاء الآن** | **٣.٩ ميجا** |
| Gili | ٢٤.٢ ميجا |

تكافؤ كامل معناه خطوط وصور وتلاوات وفنون ويدجتس. الرقم ده **هيزحف**.

فالقرار: **البلجنز تبقى قناة المحتوى.** `plugins.rs` عندنا محتوى موقّع فقط (مفيش كود غريب بيشتغل)، فينفع يحمل التلاوات والمحطات وحزم الثيمات والويدجتس **عند الطلب**. الأساس يفضل خفيف، والمستخدم ينزّل اللي عايزه.

كده ناخد التكافؤ الكامل **من غير ما نخسر أقوى ميزة عندنا**.

## الجرد الحقيقي لتابات Gili المفتوحة (من البرنامج نفسه، ٩ ديسمبر ٢٠٢٦)

اتفرّجت على النوتش وهو مفتوح وعدّيت على كل صفحة. الجرد ده يحل محل تخمين "١٣ لوحة"
اللي كان مكتوب فوق: **١٢ صفحة بالظبط**، بالترتيب ده:

| # | الصفحة | المقابل عندنا |
|---|--------|----------------|
| 1 | Now Playing | `v-media` ✅ |
| 2 | Control Center | `v-control` ✅ (اتبنى دلوقتي) |
| 3 | AI Chat → شاشة Connect AI | ناقص (نجم) |
| 4 | To-Do List | `v-tasks` ✅ |
| 5 | Mini Note | ناقص |
| 6 | File Shelf | `v-shelf` ✅ |
| 7 | Pomodoro | `v-timer` ✅ |
| 8 | Water | ناقص كتاب مستقل |
| 9 | Prayer | `v-prayer` ✅ |
| 10 | System Monitor | `v-system` ✅ |
| 11 | Clipboard | عندنا كارت جوه System، مش تاب |
| 12 | Settings | نافذة التفضيلات ✅ |

**مفيش تاب Notification Center.** الجرس في الهيدر ومعاه نقطة زرقا — بوب-أوفر مش صفحة.
و`volume_mixer` مش تاب كمان: زرار صغير في آخر شريط الصوت جوه Control Center.

### تفاصيل تخطيطية مفيدة

- **التنقل**: الصفحات شريط أفقي. وهو ساكن بيبان **نِقَط**، وعند الهوفر النِقَط بتتحول
  **أيقونات** بتولتيب لكل واحدة. وفيه سهمين `‹ ›` في الهيدر للصفحة السابقة/التالية.
- **الهيدر** ثابت فوق كل صفحة: بطارية شمال، التاريخ والساعة في النص، الطقس يمين؛
  وتحتيهم سطر العنوان: `‹` + جرس، اسم الصفحة في النص، ترس + `›`.
- **Control Center**: بلاطات عريضة (أيقونة + اسم + حالة + `›`) في شبكة عمودين، وجنبها
  بلوك أزرار مربعة صغيرة، و**الباور شريحة واحدة بقائمة منسدلة** مش صف أزرار.
  تحتيهم سطرين سلايدر مدمجين: أيقونة + مسار + النسبة في نفس السطر.
- **Connect AI**: قايمة مزودين على الشمال (Claude, OpenAI, Gemini, OpenRouter, DeepSeek)،
  وعلى اليمين حقل المفتاح (عين + Paste + حفظ)، و Base URL اختياري للبروكسي،
  و"أسلوب الرد الافتراضي": Compact / Normal / Detailed. دي بالظبط فكرة BYOK لنجم.

### اللي اتاخد من ده في لوحة التحكم عندنا

اللوحة كان محتواها ٢٣٩px في مساحة ١٦٢px. الحل جه من تخطيط Gili نفسه:
الباور بقى شريحة واحدة بقائمة بدل خمس أزرار، والسلايدرز بقت سطر واحد لكل واحد.
المحتوى دلوقتي ١٦٢px بالظبط.
