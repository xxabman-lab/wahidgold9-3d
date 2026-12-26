# wahidgold9 3D V2.0 — النظام العالمي الموحّد (102 ميزة + 20 جهازاً عالمياً)

منصة جيوفيزيائية ثلاثية ورباعية الأبعاد (3D/4D) تعمل **دون إنترنت (Offline-First PWA)** على **Windows و macOS و Android و iOS/iPadOS** وجميع المتصفحات الحديثة.
المسار: **`F:\wahidgold9 3D`**.

---

## التشغيل السريع (HTTP أو HTTPS لتثبيت PWA والكاميرا AR على الهاتف)
- **Windows (HTTP LAN):** اضغط مرتين على [start_wahidgold9.bat](./start_wahidgold9.bat) (`http://localhost:8090`).
- **Windows (HTTPS لـ Safari iOS / Android AR Camera):** اضغط مرتين على [setup_local_https.bat](./setup_local_https.bat) (`https://<LAN_IP>:8443`).
- **macOS / Linux:** `./start_wahidgold9.sh` أو `./setup_local_https.sh` (HTTPS).
- **خادم Python DSP المرافق (اختياري):** `python backend/python_dsp_server.py` (المنفذ `8091`).

## أبرز ترقيات V2.0 (إجمالي 102 ميزة فعّالة)
1. **12 خوارزمية فيزيائية وDSP جديدة:** Auto-Hyperbola Velocity Fitting، CMP/WARR Semblance، Static Terrain Correction، Auto Time-Zero Snap، Polarity Phase Analysis، Levinson-Durbin Predictive Deconvolution، 2D F-K Dip Filter، Adaptive Air-Wave Removal، Skin-Depth Attenuation Monitor، STFT Spectrogram، Joint ERT+GPR+Mag 3D Inversion، وخريطة تلامس أوتاد ERT الحرارية.
2. **10 ابتكارات 3D / AR / تقارير:** كاميرا الواقع المعزز (AR Ground Overlay)، 3D Iso-Volume Analyzer، محاكي 2D FDTD Yee-Grid Maxwell، Auto C-Scan Video Slicer (كل 10 سم)، إسقاط الخرائط الجوية المحلية فوق التضاريس، عرض مزدوج التردد `300/800 MHz`، تطبيع الرطوبة في 4D Diff، تقارير **HTML/PDF/Word `.doc`**، تصدير **DXF / KML / GeoJSON / Surfer GRD**، ووضع التباين العالي تحت الشمس (**Sunlight Mode**).
3. **8 فحوصات جودة ميدانية وتموضع سنتيمتري:** RFI Noise Floor Audit، معايرة Odometer، دمج 9-Axis IMU، شبكات GNSS الحرة، فاحص النبضات المفقودة، دبابيس الصور والملاحظات 3D، **ختم SHA-256 المشفر للبيانات الخام**، ومكتبة بصمات التربة (بما فيها التربة المغربية).
4. **منظومة 20 جهازاً عالمياً (دليل مقارنة تفاعلي دون إنترنت):**
   - **أقوى 4 رادارات GPR:** **pulseEKKO®/Noggin®** (`.DT1/.HD`)، **GSSI SIR 4000** (`.DZT/.DZX` 300/800 DF)، **MALÅ GX/ProEx + RTA** (`.RD7/.RAD`)، **ImpulseRadar PinPointR/CrossOver** (`.iprb/.iprh`) — مع مقارنة فنية صادقة مقابل **OKM Gepard GPR 3D**.
   - **16 جهازاً إضافياً:** IDS Opera Duo، Leica DS2000، Zond-12e، US Radar Quantum، ABEM Terrameter LS 2، IRIS Syscal Pro، AGI SuperSting R8، Lorenz Deepmax Z2، Bartington Grad601، Geometrics G-858، Sensys MXPDA، GF CMD/EM31 FDEM، Minelab GPZ 7000 GPX، Emlid Reach RS2+/RS3 RTK-GNSS، Geometrics Geode MASW.
5. **الجديد في `v6.2 PRO` — جسر Minelab GPX 4500 الصوتي الحي + سلسلة Minelab العشرة + مركز التحديثات (`Mise à Jour`):**
   - **Minelab GPX 4500 Live Audio-to-3D Bridge (`src/hardware/gpx4500AudioBridge.ts`):** Web Audio API خام دون فلاتر المتصفح التلقائية، معايرة طنين الخلفية `Threshold` (3 ثوانٍ)، حساب `Delta dB` و `Delta Hz` ومؤشر الشذوذ `0..100` مع `Peak Hold`، كشف التشبع الصوتي (`peak >= 0.98`)، راسم موجة حي (Oscilloscope + FFT Spectrum)، محاكي صوتي داخلي يعمل بدون جهاز، دمج فوق `ESP32 ERT Pro` عبر `Joint Inversion`، وتصدير `.wg9` و `.csv` مع ختم `SHA-256`.
   - **تنويه علمي صادق:** بيانات الجسر الصوتي تمثل **شدة وتغيّر الإشارة الصوتية (Audio Signal Anomaly Heatmap 2D/3D)** وليست عمق رادار مباشر أو منحنى `τ` بـ 6 قنوات مثل Lorenz Z2.
   - **سلسلة أجهزة Minelab القوية الكاملة (10 أجهزة في `src/hardware/minelabSuite.ts`):** GPX 4500، GPX 5000 (توقيتات التربة الـ 8)، GPX 6000، GPZ 7000 (`.gpx` XChange 2)، SDC 2300، MANTICORE (`FE/CO`)، CTX 3030، EQUINOX 900/800، X-TERRA PRO/ELITE، وGOLD MONSTER 1000.
   - **جسر ESP32 اللاسلكي لأجهزة Minelab (`firmware/minelab_wireless_audio_bridge/minelab_wireless_audio_bridge.ino`):** يبث قراءات سماعة 6.35mm عبر BLE GATT / Wi-Fi للعمل اللاسلكي مع iPhone وiPad وAndroid.
   - **مركز التحديثات أونلاين / أوفلاين (`Mise à Jour` — `src/components/UpdatesHubModal.tsx`):** يعمل دون إنترنت تلقائياً، ويجلب آخر الأجهزة والأكواد من `updates/registry.json` بختم `SHA-256` عند توفر الإنترنت، مع نموذج إضافة أي جهاز جديد وحفظه في IndexedDB وتصدير/استيراد `.wg9dev.json`.
   - **جاهزية الآيفون والأونلاين:** `setup_local_https.bat` لـ Safari iOS (Add to Home Screen + AR + Mic) + ملفا النشر السحابي `vercel.json` و `netlify.toml`.
6. **المزايا الأساسية المحفوظة:** الشعار الذهبي والأحمر الجديد، زر تغيير الخلفية، مجس الفحص بالماوس/اللمس، خانة **أنواع الزئبق** (بشفافية علمية حول الزنجفر `α-HgS` والزئبق الأحمر المزعوم)، خانة **الحجارة والصخور الكريمة**، دعم **العربية / English / Français**، والعمل دون إنترنت.

## ملفات التحقق والاختبار
```bash
python -m py_compile backend/python_dsp_server.py backend/https_server.py
npx tsc --noEmit
npx vitest run
npx vite build
```
