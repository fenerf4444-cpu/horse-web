# HİPODROM LEGENDS — TAM KAPSAMLI MOBİL OYUN & APK MÜHENDİSLİK MEGA MASTER PROMPT (.md)

> **Kullanım Amacı:** Bu doküman; **HİPODROM LEGENDS** 3D at yarışı oyununu **bağımsız bir Android Mobil Oyun APK'sı (ve Web/PWA sürümü)** olarak sıfırdan, en küçük ayrıntısına kadar birebir inşa etmek için hazırlanmış eksiksiz sistem mimarisi ve uygulama şartnamesidir.  
> İçerisinde; **Android APK paketleme ve mobil WebGL2/Audio optimizasyonu, Claymorphism mobil arayüzü, tüm ekran akışları, dokunmatik/kaydırmalı kontrol motoru, tuş kombinasyonları, darbeli titreşim (haptic) matrisi, 60 Hz yarış fizik motoru, 3D at/jokey anatomisi ve 11 animasyon durumu, pist gölgelendiricileri, burun hizalı fotofiniş, Son 600m 4-kameralı otomatik sinematik tekrar, 12 efsanevi at + 12 jokey + 11 hipodrom + 110 bölge yarışı + 12 kariyer etabı + 8 senaryo + 12 başarım, canlı TJK veri çekme + 14 faktörlü algoritma puanlaması ve prosedürel WebAudio ses/spiker motoru** yer alır.

---

## BÖLÜM 0: ROL, TEKNOLOJİ YIĞINI VE ANDROİD MOBİL APK PAKETLEME MİMARİSİ

### 0.1 Geliştirici Rolü
Sen kıdemli bir **Mobil 3D Oyun Mimarısı, WebGL2/Three.js Grafik Mühendisi, Fizik & Prosedürel Ses Uzmanı ve Android Hybrid/APK Paketleme Mühendisisin**. Görevin, bu şartnamedeki her formülü, her sabiti, her kontrol tepkisini, her TJK algoritma ağırlığını ve her görsel/işitsel katmanı eksiksiz biçimde çalışan tek bir Android mobil oyun APK'sına dönüştürmektir.

### 0.2 Çekirdek Teknoloji Yığını
* **Arayüz & Durum Yönetimi:** React 19 + TypeScript (Strict Mode) + Tailwind CSS v4 + Lucide Icons
* **3D Grafik Motoru:** Three.js (`WebGLRenderer`, WebGL2 / OpenGL ES 3.0 hedefi, `ACESFilmicToneMapping`, `SRGBColorSpace`, `PCFSoftShadowMap`, `PMREMGenerator` + `RoomEnvironment`)
* **Ses Motoru:** Sıfır dış MP3/WAV dosyası ve sıfır harf heceleyen yapay TTS kullanan %100 Prosedürel Web Audio API (`SpatialAudioEngine`, `CrowdAtmosphere`, `MenuMusicEngine`, `CommentaryEngine`)
* **Veri Katmanı (TJK Canlı Bülten):** Express Proxy (`/api/tjk/*`) veya Android APK içinde doğrudan CORS-free Native HTTP köprüsü (`CapacitorHttp` / OkHttp) -> `ebayi.tjk.org` + Deterministik Offline Yedek Üreteç
* **Android APK Paketleme Köprüsü:** Capacitor 6+ (`@capacitor/core`, `@capacitor/android`, `@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/app`, `@capacitor/network`, `@capacitor-community/http` veya dahili `CapacitorHttp`)

### 0.3 Android Mobil APK Mimari & Performans Kuralları
1. **WebGL2 GPU & DPR Bütçesi (60 FPS Mobil Hedefi):**
   * Mobil dokunmatik cihazlarda (`pointer: coarse` veya `min(width, height) < 640`) maksimum `devicePixelRatio` değeri **`1.5`** ile sınırlandırılır (`maxDprCap = 1.5`; masaüstünde `2.0`).
   * **Dinamik Uyarlanabilir Çözünürlük (`adaptiveResolution`):** Kare süresi EMA (`frameTimeEmaMs`) eşiği aştığında piksel oranını adım adım düşürerek termal daralmayı (thermal throttling) ve kare atlamayı önler.
   * **Yazılımsal GPU Koruması (`isSoftwareGl`):** SwiftShader / düşük GPU tespitinde `antialias: false`, `shadowMap.enabled = false` ve `pixelRatio = 1` otomatik seçilir.
   * **WebGL Context Kaybı Kurtarma:** `webglcontextlost` (`e.preventDefault()`) ve `webglcontextrestored` olaylarıyla `requestAnimationFrame` döngüsü güvenle durdurulup yeniden başlatılır.
   * **Belirsiz Bellek Tahsisi Yasağı (`Zero-GC`):** Fizik, kamera ve animasyon `tick` döngülerinde `new THREE.Vector3()`, `new THREE.Quaternion()`, `new THREE.Color()` tahsis edilmez; tüm yardımcı nesneler modül kapsamında ön-tahsisli (`_desiredPos`, `_focusVec`, `_noseWorldPos`) kullanılır.
2. **Android WebView & Ekran Ayarları (`AndroidManifest.xml` / `MainActivity`):**
   * Tam ekran sürükleyici mod (`LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES`, gizli sistem çubukları veya `env(safe-area-inset-*)` uyumu).
   * Donanım hızlandırma zorunlu (`android:hardwareAccelerated="true"`).
   * Hem Dikey (Portrait) hem Yatay (Landscape) ekran yönelimini destekler; yönelim değiştiğinde `resize` + `orientationchange` + `visualViewport.resize` ile 120ms/300ms yerleşim senkronizasyonu yapar.
   * WebView içindeki istenmeyen uzun basma metin seçimi ve kaydırma yenilemesi (overscroll) engellenir (`user-select: none`, `overscroll-behavior: none`, `touch-action: none` oyun tuvalinde).
3. **Mobil Ses Kilidi & Arka Plan Yaşam Döngüsü:**
   * Android Chrome/WebView ilk kullanıcı dokunuşunu (`pointerdown`, `touchstart`, `touchend`, `click`) yakalayıp `AudioContext` üzerinde 1-sample sessiz tampon çalarak kilidi açar (`unlockSharedAudioContext()`).
   * Uygulama arka plana atıldığında (`document.hidden` veya Capacitor `appStateChange -> isActive: false`) tüm aktif sesler, menü müziği ve yarış simülasyonu anında duraklatılır (`audio.stopAll()`, `pausedRef = true`); öne döndüğünde ses yolu temizce uyandırılır.
4. **APK İçinde TJK Canlı Bağlantısı (CORS-Free Köprü):**
   * Web/PWA sürümünde istekler yerel Express sunucusuna (`/api/tjk/hips`, `/api/tjk/race`, `/api/tjk/agf`, `/api/tjk/results`) gider.
   * **Standalone Android APK'da:** Express sunucusu cihazda çalışmayacağı için `TjkDataService` katmanında ortam algılama (`Capacitor.isNativePlatform()`) yapılır: APK içinde `CapacitorHttp.get({ url: 'https://ebayi.tjk.org/s/d/...' })` kullanılarak CORS engeli olmadan resmi TJK verisi doğrudan çekilir; internet yoksa aynı deterministik `fallback_sim` bülteni otomatik devreye girer.
5. **Android Haptic Köprüsü:**
   * Öncelik `@capacitor/haptics` (`Haptics.impact({ style })` / `Haptics.vibrate({ duration })`) üzerinden native Android `Vibrator` titreşim motorunu kullanmak; tarayıcı ortamında `navigator.vibrate(pattern)` fallback'i çalıştırmak. Her iki durumda da **`48ms` minimum aralık (debounce)** korunur.
6. **APK Derleme & İmzalama Akışı:**
   ```bash
   npm run build
   npx cap sync android
   cd android && ./gradlew assembleRelease   # veya bundleRelease (.aab)
   ```
   * Çıktı: `app-release.apk` (Release Keystore ile `v1 + v2 + v3` imzalı). `res/xml/network_security_config.xml` ile `ebayi.tjk.org` HTTPS izinleri tanımlanır.

---

## BÖLÜM 1: GÖRSEL KİMLİK, CLAYMORPHISM UI/UX & TAM EKRAN AKIŞI

### 1.1 Tasarım Dili: Claymorphism (Kil & Yumuşak 3D)
* **Atmosfer:** Clash Royale / Subway Surfers seviyesinde dokunulabilir, şişirilmiş, yuvarlatılmış, oyun hamuru/silikon hissi veren, basıldığında fiziksel olarak yaylanan (`cubic-bezier(0.34, 1.56, 0.64, 1)`) arayüz.
* **Yazı Tipleri:**
  * Başlıklar & Rakamlar: `Barlow Condensed` (`font-display-turf`, `tabular-nums`)
  * Genel Arayüz: `Plus Jakarta Sans`
  * Telemetri, Zaman & Kısayollar: `JetBrains Mono`
* **CSS Tokenları:**
  * `.clay-screen-bg`: Pastel gökyüzü–nane gradyanı (`#d7ecff -> #eef7ff -> #e2faef`) + yumuşak radyal ışık lekeleri.
  * `.clay-card`: `border-radius: 26px`, üst beyaz iç parlama (`inset 0 4px 8px rgba(255,255,255,0.92)`), alt mavi iç gölge (`inset 0 -6px 12px rgba(148,176,214,0.22)`), yumuşak dış 3D yükselti.
  * `.clay-card-dark`: Koyu lacivert gradyan (`#273a66 -> #182544`), `border-radius: 24px`, ince parlak üst kenar.
  * `.clay-cushion-amber` (Ana **"KOŞ!"** butonu): `#ffe26a -> #ffb703 -> #f59e0b`, `0 5px 0 #c96a04` alt dudak; aktif basışta `translateY(3px)` gömülme.
  * Diğer buton stilleri: `.clay-btn-emerald`, `.clay-btn-sky`, `.clay-btn-coral`, `.clay-btn-violet`, `.clay-btn-cream`.
* **MUTLAK WEBGEL PERFORMANS KURALI:** 3D `<canvas>` üzerinde duran **hiçbir HUD veya kontrol elemanında `backdrop-filter` / `backdrop-blur` KULLANILMAZ**. Android GPU'larda kare hızını yarıya düşüren tam ekran blur yerine net gradyanlar ve keskin kil gölgeleri kullanılır.

### 1.2 Uygulama Ekran Akışı (19 Ekran Durumu)
1. **`CinematicIntroOverlay` (`intro`):** Açılış logosu animasyonu + ilk dokunuşta `menuMusicEngine.playIntroStinger()` orkestral timpani/pirinç nefesli patlaması.
2. **`title` (Karşılama):** Kariyere Başla / Kariyere Devam Et + 3D Arka Plan At Vitrini.
3. **`hub` (Ana Üs — Tek El Mobil Ergonomisi):**
   * **Üst Bar:** Oyun logosu, hızlı sekmeler (Harita, TJK Canlı, Ahır, Mağaza, Galeri, Senaryolar, İstatistikler), Günlük Ödül butonu, Jeton bakiyesi, Ayarlar.
   * **Üst Kompakt Yarış Şeridi:** Mevcut Etap (örn. `Etap 1/12 · İstanbul Veliefendi · 1000m · Çim`) + Seçili At & Jokey rozeti.
   * **Orta 3D Vitrin (`Showcase3DCanvas`):** Oyuncunun seçili atı, jokeyi ve giyili ekipmanları (`equippedGear`) canlı olarak görünür. Parmağı sürükleyince `360°` döner; ata/ekrana dokununca at neşeyle zıplar ve kişneme/ayak sesi efektiyle tepki verir.
   * **Alt Tek El Kontrol Kuşağı:** Ortada dev yastık **"KOŞ! (ETAP X · MESAFE)"** butonu ve iki yanında 4 dairesel mod balonu:
     * **`Uygulamalı Eğitim`** (Kırmızı/Mercan balon — adım adım interaktif eğitim yarışı başlatır; gereksiz "Antrenman" sekmesi menüden tamamen **kaldırılmıştır**!)
     * **`Ahır & Atlar`** (Mavi balon)
     * **`TJK Canlı`** (Zümrüt balon)
     * **`Etap & Mod`** (Mor balon — Türkiye Haritası, Serbest Koşu, Senaryolar)
4. **`calendar` (`TurkeyCareerMapScreen` — Türkiye Hipodrom Haritası):** 11 gerçek şehir koordinatlı interaktif harita + her şehirde **10 Seviyeli Bölge Yarışı** (`11 x 10 = 110` yarış) + Kura/Kapı Çekilişi, Bahis Seviyesi, Taktik Brifing ve Mevsim/Hava Zarı.
5. **`stable` / `select_horse` / `select_jockey` (`SelectionStudioScreen`):** At özellikleri radar/barları, `upgrade` butonları (Jeton/Yetenek puanı ile `speed, stamina, sprint, acceleration, cornering, wetTrack` yükseltme), jokey seçimi ve kozmetik ekipman giyme.
6. **`tjk_live` (`TjkLiveModeScreen`):** Tarih seçimi, günlük hipodromlar, koşu programı, 14 faktörlü algoritma analizi, Jokey Lisansı kilidi, binek seçimi ve TJK simülasyonu başlatma.
7. **`free_race`:** Hipodrom, mesafe (`1000m–2600m`), zemin (`çim/kum/sentetik`), hava durumu (`9` tip), rakip sayısı (`5/7/9`), zorluk ve start handikabı serbest seçimi.
8. **`scenarios` & `trophies`:** 8 özel senaryo koşusu + 12 Kariyer Başarımı + Kupa vitrini.
9. **`gear_shop` (`CosmeticShopScreen`):** 11 kozmetik ekipman, 48 saatlik rotasyon sayacı ve önizlemeli satın alma/kuşanma.
10. **`gallery` (`TrophyGalleryScreen`) & `photofinish` (`PhotoFinishArchiveScreen`):** Kazanılan kupaların 3/4 ön açı zafer fotoğrafları ve `0.000s (AYNA)` fotofiniş arşivi.
11. **`history` / `records` / `stats`:** Yarış geçmişi, pist rekorları, kaydedilen `10sn/48sn` tekrar oynatıcı (`saved_replay`) ve kariyer istatistikleri.
12. **`settings` (`SettingsAndQAScreen`):** Grafik kalitesi (`low/medium/high/ultra`), DPR uyarlama, azaltılmış kamera hareketi, ana/tribün ses düzeyleri, spiker ve spiker sesi aç/kapa, **Solak Mobil Modu (`leftHandedMobile`)**, titreşim (`vibrationEnabled`), **Renk Körü Paleti (`none/deuteranopia/tritanopia`)**, **Büyük HUD Metni**, klavye tuş atamaları ve **14 Maddelik Otomatik QA Test Süiti**.

---

## BÖLÜM 2: MOBİL KONTROL MOTORU, TUŞ DİZİLİMİ, KOMBİNASYONLAR & HAPTİK MATRİSİ

Oyun ekran boyutunu (`viewport.w`, `viewport.h`), yönelimi (`isLandscape`) ve kompakt yatay durumu (`isCompactLandscape = isLandscape && h < 520`) gerçek zamanlı izleyerek kontrolleri yeniden düzenler.

### 2.1 Dikey Mobil Düzen (Portrait — Ekran Alanını Boğmayan Ergonomi)
* **KURAL:** Dikey ekranda sağ/sol kenarları kaplayan hantal yön okları **YOKTUR**.
* **1. Kulvar Yönlendirme (Swipe-to-Steer):**
  * **Alan:** HUD butonları dışındaki tüm `<canvas>` yüzeyi.
  * **Matematik:**
    ```ts
    swipeSpanPx = clamp(58, window.innerWidth * 0.18, 132)
    deadZonePx = 7
    if (|dx| <= 7) steer = 0
    else steer = sign(dx) * Math.pow((|dx| - 7) / (swipeSpanPx - 7), 1.38)
    ```
  * Parmağı bırakınca `steer` anında `0`'a sıfırlanır (`touchSlideSteer = 0`).
* **2. Üst/Orta Bölgede Çift Dokunma Kamera Geçişi:**
  * Ekranın alt `%28`'lik kontrol kuşağının **üstünde**, tek parmakla `<= 18px` hareket toleransı içinde **`<= 320ms`** arayla iki kez dokunulduğunda bir sonraki kamera açısına (`follow -> drone -> jockey -> tv -> orbit360`) geçilir.
* **3. Sol Alt Köşe — Orbital `RİTİM` Butonu:**
  * Boyut: `84x84px` (yatay kompakt: `72x72px`), `margin-bottom: env(safe-area-inset-bottom)`. (`leftHandedMobile = true` ise `order-3` ile sağ alta taşınır!)
  * **SVG Ray Mimarisi (`viewBox="0 0 100 100"`):**
    * Dış orbital halka (`r=47.5`): `%82+` olduğunda `2.2s/tur`, normalde `5.2s/tur` hızla döner.
    * İç ters çentik halkası (`r=44.2`, `9s/tur reverse`).
    * Sabit ray (`r=41`): `%64–%82` **İYİ** zümrüt yayı (`#34d399`), `%82–%100` **MÜKEMMEL** altın sweet-spot yayı (`#fbbf24`), uçta beyaz/renkli orbital nokta.
    * İç Kil Yüzey: `%Uyum`, **`RİTİM`** etiketi ve canlı kalite rozeti (`MÜKEMMEL xN`, `İYİ`, `KISA`, `ERKEN`).
  * **Clay Bubble-Pop Efekti:** Her dokunuşta 2 iç içe genişleyen halka + 8 yöne (`0°, 45°, ..., 315°`) saçılan renkli kil damlacıkları (`anim-clay-pop-drop`) + yukarı sıçrayan kelime etiketi (`MÜKEMMEL!`, `İYİ!`, `ERKEN`, `PİT!`).
* **4. Alt Orta — Kompakt Telemetri Hapı & Koşullu 360° Joystick:**
  * Hız (`km/sa`), `%TEMPO` çubuğu ve yeşil/amber/mercan renk geçişli `STAMİNA %` çubuğu.
  * **Koşullu Joystick:** Yalnızca kamera modu `'orbit360'` seçiliyken (çünkü `orbit360`'da sürükleme kamerayı döndürür) telemetrinin hemen üzerinde `48x48px` dairesel kulvar çubuğu belirir.
* **5. Sağ Alt Köşe — Dikey Başparmak Aksiyon Yığını (`rightActionStack`):**
  * **ÜSTTE — `KAMÇI` / `FİNAL` Butonu (`64x64px`, yatay kompakt: `56x56px`):**
    * Çevresinde 5 bağımsız kavisli enerji dilimi (`r=43`, her biri `72°`). Dolu dilimler amber/mercan parlar, yenilenen dilim dolma animasyonu gösterir.
    * `remaining <= 250m && harmony >= 66 && stamina >= 10` sağlandığında buton mercan/kırmızıya döner, metin **`FİNAL`** olur ve tepede **`DÜZLÜK!`** rozeti yanıp söner.
    * Basıldığında altın halka patlar (`whipPopSeq`).
  * **ALTTA — Büyük `DİZGİN (HIZ · TEMPO+)` Butonu (`82x82px`, yatay kompakt: `70x70px`):**
    * Başparmağın doğal dinlenme noktasındadır çünkü yarış boyunca ritim doldurmak için en sık basılan tuştur.
    * Dışında mavi dönen orbital halka (`r=46.5`, aktifken `1.3s/tur`) ve `r=42` canlı dolum yayı.
    * Kısa seri basışlarda mavi kil halkası patlar; basılı tutulursa atı sakinleştirir.

### 2.2 Yatay / Masaüstü & Klavye / Gamepad Kontrolleri
* **Yatay Ekran Ekleri:** Sağ `DİZGİN` butonunun altında `◄ SOL` (`Z`) ve `SAĞ ►` (`X`) ikili kamçı el seçicisi; `jockey` kamerasında `RİTİM` üstünde `◄ Q` ve `E ►` kask içi sağa/sola bakış düğmeleri.
* **Klavye Kısayolları (Kullanıcı Tarafından Özelleştirilebilir):**
  * `A` / `◀` ve `D` / `▶`: Kulvar Kaydır (`-1` İç / `+1` Dış)
  * `Space` / `R`: **RİTİM** vuruşu
  * `F` / `S` / `▼`: **DİZGİN** (Basılı: Tempo koruma, Tek tık: İbreyi doldur)
  * `Shift` / `W` / `▲`: **KAMÇI VUR** (Otomatik sağ/sol el değiştirir)
  * `Z` / `X`: **Sol Kamçı** / **Sağ Kamçı**
  * `Q` / `E`: Jokey kamerasında sola/sağa bak
  * `C`: Kamera döngüsü
  * `Esc` / `P`: Duraklat
* **Gamepad Desteği (`navigator.getGamepads()`):** Sol Analog Eksen `0` (`deadzone=0.1`) -> Kulvar, `A (0)` -> Ritim, `B/R2 (1/7)` -> Kamçı, `X/Y (2/3)` -> Dizgin Tek Tık, `L2 (6)` -> Dizgin Basılı.

### 2.3 Yarış İçi Kazanma Kombinasyonları
1. **Start Kapısı Refleksi (`0m`):** `2.8sn` geri sayım sırasında `0 -> 100` hızla (`120/sn`, yani `0.83s` periyot) dönen barda `RİTİM` veya `KAMÇI`ya basılır:
   * **`[78 – 90]` Mükemmel:** `+11.5 km/sa` fırlama, `+12` Uyum, `3.6sn` süren `+3.0` Ritim bonusu.
   * **`[64 – 96]` İyi:** `+5.2 km/sa`, `+4.5` Uyum, `2.2sn` süren `+1.6` Ritim bonusu.
   * **Erken/Geç:** `-1.8 km/sa`, `-3` Uyum.
2. **DİZGİN + RİTİM Hızlanma Kombosu:**
   * `DİZGİN`'e hızlıca dokunmak mevcut ritim ibresini **`+%16.5`** (`%74` üstündeyken **`+%9.0`**, maks `%99.5`) sıçratır ve **`+0.8` Uyum** verir.
   * İbre **`%82–%100`** sarı bölgeye geldiğinde `RİTİM`'e basmak **MÜKEMMEL** tetikler (`6.2sn` bonus, `+0.85 Stamina`, `+5.4+ Uyum`, art arda seride `1.24x` çarpan).
3. **Viraj & Paket İçi Dizgin Tutma:**
   * `DİZGİN`'i basılı tutmak `isCheckingRein = true` yapar: hedef hız `-0.45 km/sa` yumuşarken **stamina tüketimi `0.42x` seviyesine düşer** (uzun mesafede enerji tasarrufu).
4. **Hava Koridoru (Drafting) + Sapan (Slingshot):**
   * Öndeki atın `1.2m – 8.0m` arkasında ve `< 1.05` kulvar hizasında kalmak stamina harcamasını **`0.75x`** yapar (`draftingActive`).
   * Öndeki atın arkasından çıkıp açık kulvara geçildiği anda **`1.5sn` süreli `+1.55 km/sa` "HAVA KORİDORU" (Slingshot)** patlaması aktifleşir.
5. **Son 250m Düzlük Kombo Patlaması (`FİNAL`):**
   * `rhythmBonus > 0.4` aktifken `KAMÇI/FİNAL` vurulursa **`1.12x` Ritim-Kamçı sinerjisi** + özel final bonusu **`+1.25 * finalAttack`** aynı anda devreye girer.
6. **Sağ / Sol Kamçı Dengesi & Yorgunluk Savrulması:**
   * Aynı ele (`◄ SOL` veya `SAĞ ►`) üst üste **2+ kez** basılırsa **"Aynı Taraf Kamçı"** uyarısı çıkar; kamçı bonusu **`0.85x`** olur, `-2.2 Uyum` ve `-0.9 Stamina` düşer.
   * Stamina `%16` altına inerse at `0.28 kulvar/sn` hızla yana kaymaya başlar; ters kulvara kaydırarak veya karşı el kamçısıyla toparlanır.

### 2.4 Darbeli Titreşim (Haptic Feedback) Matrisi
Minimum **`48ms`** debounce süresiyle tetiklenir:

| Eylem / Durum | Tetikleme Koşulu | Pattern (ms) | Android `@capacitor/haptics` Karşılığı |
|---|---|---|---|
| **RİTİM (Erken/Kısa)** | `progress < 64%` | `[11]` | `ImpactStyle.Light` |
| **RİTİM (İYİ)** | `64% <= progress < 82%` | `[14, 14, 20]` | 2x `ImpactStyle.Medium` |
| **RİTİM (MÜKEMMEL)** | `progress >= 82%` | `[16, 18, 28]` | `ImpactStyle.Heavy` + `NotificationType.Success` |
| **DİZGİN (Normal)** | `progress < 72%` | `[12]` | `ImpactStyle.Light` |
| **DİZGİN (Sweet-Spot Yakın)** | `progress >= 72%` | `[14, 16, 14]` | 2x `ImpactStyle.Medium` |
| **KAMÇI VUR** | Standart Düzlük/Yarış | `[18, 14, 26]` | `ImpactStyle.Heavy` |
| **FİNAL KAMÇI (DÜZLÜK!)** | `specialFinalAvailable` | `[24, 18, 36]` | Çift `ImpactStyle.Heavy` |
| **◄ SOL / SAĞ ► Kamçı** | Yönlü el seçimi | `[16, 12, 22]` | `ImpactStyle.Medium` |
| **Start Kapısı Çıkışı** | Refleks kilidi | `[18, 14, 24]` | `ImpactStyle.Heavy` |
| **Omuz Teması / Çarpışma** | Şiddet `> 0.4` | `[28, 16, 28]` | `Haptics.vibrate({ duration: 45 })` |

---

## BÖLÜM 3: 60 HZ YARIŞ FİZİK VE SİMÜLASYON MOTORU (`RaceSimulationEngine`)

### 3.1 Temel Sabitler & Zaman Adımı
* `FIXED_DT = 1 / 60` (`0.016667s`)
* `NOSE_OFFSET_METERS = 1.76m` (Gövde merkezinden gerçek 3D burun ucuna mesafe)
* `RHYTHM_CYCLE_SEC = 3.4s`, tepe tutma penceresi `RHYTHM_PEAK_HOLD_SEC = 0.42s`
* `SPRINT_REGEN_SEC = 5.0s` (Maksimum `5` şarj, bitince `5sn`de 1 şarj dolar), `SPRINT_SURGE_SEC = 1.4s`
* `REPLAY_BUFFER_SEC = 48.0s` (60 Hz / kayıtta tam akıcı `ReplayFrame` tamponu)
* **Hız Aralığı:** Alt sınır `36.0 km/sa`, Tavan `65.85 km/sa`.

### 3.2 Hız Denklemi
Her adımda hedef hız (`targetSpeedKmh`) aşağıdaki bileşenlerden oluşur:
```ts
// 1. Doğal Hız
breedCruiseOffset = (mode === 'tjk_live' && breed === 'arap') ? -2.9 : 0
naturalSpeed = 56.2 + breedCruiseOffset + ((stats.speed - 80) / 20) * 1.75
naturalSpeed += surfaceMatch ? +0.60 : -0.45
naturalSpeed -= min(0.45, distanceOutOfPrefRange / 1400)

// 2. Ritim Bonusu
// Mükemmel (>=82%): 6.2s, 2.65 * skill * paceControl * min(1.24, 1+(streak-1)*0.055)
// İyi (64-81%):      4.6s, 1.72 * skill * paceControl
// Kısa (38-63%):     3.0s, 0.90 * skill
// Erken (<38%):      1.5s, 0.30

// 3. Kamçı (Sprint) Bonusu
diminishing = chainCount <= 1 ? 1.0 : pow(0.76, chainCount - 1)
sameSideMult = sameSideWhipStreak >= 2 ? 0.85 : 1.0
blockedFactor = blockedAhead ? 0.42 : 1.0
rhythmComboMult = (!blockedAhead && rhythm.bonusRemaining > 0.4) ? 1.12 : 1.0
baseSprint = (5.5 + ((stats.sprint - 78) / 22) * 1.95) * jockey.sprintEfficiency * rhythmComboMult
sprintBonus = baseSprint * min(1, boostRem / 0.35) * diminishing * sameSideMult * blockedFactor
if (specialFinalActive) sprintBonus += 1.25 * jockey.finalAttack

// 4. Sapan & Son Düzlük & Gerilim Motoru
slingshotBonus = (slingshotTimer > 0 && !blockedAhead) ? 1.55 * min(1, slingshotTimer / 0.4) : 0
stretchBonus = (remaining < 350 && stamina > 18) ? ((traits.finalStretch - 85) / 100) * 1.4 * jockey.finalAttack : 0
soloLeadDrag = (isSoloLeader && leadGap > 1.8 && progressFrac in [0.10..0.78]) ? min(1.15, (leadGap - 1.8) * 0.24) : 0

// 5. Cezalar
fatiguePenalty = stamina < 28 ? pow(1 - stamina / 28, 1.45) * 9.5 / (0.85 + speedRetention/100 * 0.25) : 0
surfacePenalty = (dirt ? 0.45 : synthetic ? 0.15 : 0) + wetPenalty
contactPenalty = 2.6 * (contactPenaltyTimer / 0.65)
turnPenalty = curvature > 0 ? max(0.1, (1.18 - (cornering/100)*cornerControl) * 2.2 * (turnRadius <= 128 ? 1.35 : 1.0)) : 0

rawTarget = (naturalSpeed + rhythmBonus + sprintBonus + slingshotBonus + stretchBonus + aiThrillerDrive + paceOffset
            - soloLeadDrag - fatiguePenalty - surfacePenalty - contactPenalty - turnPenalty) * (0.985 + (harmony/100)*0.03)
```
* **İvmelenme Yakınsaması:** Kamçıda taban oran `4.8` (Ritim+Kamçı sinerjisinde `x1.15`), normalde `2.65`, yavaşlamada `2.75`.

### 3.3 Stamina Tüketim Denklemi
```ts
baseDrain = 0.47 // %/sn @ 1600m
distanceFactor = pow(1600 / max(950, distanceMeters), 0.72)
paceFactor = speedExcess >= 0 ? 1 + pow(speedExcess/4.5, 1.6)*0.78 : max(0.45, 1 + speedExcess*0.10)
sprintDrainMult = isSprinting ? 1.62 + max(0, chainCount - 1) * 0.52 : 1.0
energyDrain = baseDrain * distanceFactor * surfaceFactor * paceFactor * sprintDrainMult
            * (1.28 - staminaStat/100 * 0.56) * jockey.energyManagement * (1.10 - harmony/100 * 0.24)
            * (draftingActive ? 0.75 : 1.0) * (isCheckingRein ? 0.42 : 1.0) * (curvature > 0 ? 1.04 : 1.0)
```

### 3.4 Yükseltme (Upgrade) Ölçekleme & Ekonomi
* **Geliştirme Maliyeti:** `getUpgradeCost(level) = 1 + Math.floor(level / 2)` (Yetenek Puanı veya Jeton).
* **Kariyer ve Yükseltme Etkisi (`applyUpgradesToStats`):**
  * Her kariyer kademesi `+0.85` doğal bonus (tavan `9`), her yükseltme seviyesi `max(0.4, 1.6 * 0.84^i)` azalan getiri ekler; toplam istatistik tavanı `106` (`AI` elitlerde `110`).

### 3.5 Katı Çarpışma Çözücü (4 İterasyonlu Paket Fiziği)
* Atlar **asla içinden geçmez**: `minDistLong = 2.65m`, `minDistLane = 0.80 kulvar`.
* `4` geçişli çözücü: önce yanal omuz ayrıştırması (bariyere yaslanan at varsa kalan itme serbest ata aktarılır), önden blokajda arkadaki atın hızı öndekinin `-0.35 km/sa` altına çekilir.
* İlk temasta yönlü ekran kenarı flaşı (`left` / `right` / `both`), `contactCount++`, `-0.85/avoid` Stamina, `-2.2/avoid` Uyum ve `0.58s/avoid` darbe cezası uygulanır.

### 3.6 Finiş Burun Geçişi (`Sub-frame Interpolation`)
* Render FPS'inden bağımsız kesin zaman ölçümü için `noseDist = h.distance + 1.76` kontrol edilir:
  `frac = (distanceMeters - prevNoseDist) / (noseDist - prevNoseDist)`
  `exactTime = raceTimeSec - dt + frac * dt`
* Oyuncu bitirdiğinde `waitForVisualCooldown` aktifse `4.6s` canlı soğuma turu (`cooldown`) başlar; 1. at iç bariyere yaklaşıp zafer selamı verirken diğer atlar yarışı gerçek zamanlı tamamlar.

---

## BÖLÜM 4: 3D AT & JOKEY ANATOMİSİ, PİST GÖLGELENDİRİCİLERİ, FOTOFİNİŞ & SİNEMATİK TEKRAR

### 4.1 3D At & Jokey İskeleti (`HorseMeshBuilder` — LOD0 / LOD1)
* **İskelet Hiyerarşisi (`HorseRig`):**
  * `root -> bodyPivot -> chestGroup -> neckPivot -> headPivot` (ve uçta `noseAnchor`, `earL`, `earR`, `24` parçalı hacimli `maneSegments`)
  * `tailSegments` (`tailRoot -> 3` eklem segmenti, rüzgar ve hıza göre yaylanır)
  * `4 Bacak (FL, FR, RL, RR)`: Her bacakta `hip -> knee -> ankle (fetlock) -> hoofMesh` hiyerarşisi.
* **Irk Morfolojisi Farklılaştırması:**
  * **İngiliz (`ingiliz`):** Uzun gövde (`1.01–1.07`), uzun boyun ve bacaklar, geniş adım açıklığı.
  * **Arap (`arap`):** Kompakt atletik gövde (`0.94–0.96`), yüksek kas kütlesi (`1.05–1.12`), daha seri adım frekansı (`1.00–1.05`), belirgin içbükey kafa profili ve yüksek kuyruk tutuşu.
* **Anatomik & Doku Kalitesi:**
  * Eklemlerde yapay bant/çizgi yoktur; yumuşak tüy geçişli `equine_leg_v3`, gerçekçi boynuzsu tırnak `equine_hoof_v2` + metalik nal, göz kapaklı ve parlayan irisli gözler (`equine_eye`), burun delikleri, üst/alt çene, kulak içi/dışı ayrı geometriler.
  * **Özel Kürk Shader Uniformları (`DynamicCoatShaderUniforms`):** `uStridePhase`, `uEffort`, `uSweat`, `uWetness`, `uTime`, `uRimColor`. Yarış boyunca ter arttıkça `roughness` düşer, `clearcoat` artarak ıslak terli safkan parlaması verir.
  * **Gerçekçi Jokey:** Eyer, numara örtüsü (`createSaddleClothTexture`), göğüslük, başlık, dizgin ipleri, eldivenli eller, çizme, kask siperliği, yarış gözlüğü ve **8 farklı ipek forma deseni** (`solid, stripes, checks, dots, sash, halves, diamond, stars`).
  * **Görünmez Finiş Referansı:** `noseAnchor` (`(0.454, -0.346, 0)` yerel baş ofseti) fotofiniş hizalamasının tek mutlak kaynağıdır.

### 4.2 11 Yarış İçi Animasyon Durumu & 4 Zamanlı Galop Kinematikleri
* **4 Zamanlı Asimetrik Galop Ayak Düşüş Fazları (`footFalls`):** `[0.02, 0.16, 0.34, 0.50]` (ta-ka-ta-TAK ... ardından `0.50–1.00` havada süzülme / suspension boşluğu). Adım frekansı: `(1.1 + (speedKmh / 65) * 1.6) * strideFrequencyBias` (~`2.1 – 2.75` adım/sn).
* **11 Durum (`HorseAnimState`):**
  1. `gate_wait` (kapıda eşinme, kulak oynatma)
  2. `gate_break` (arka ayak şahlanma, sert çıkış)
  3. `accelerate` (kısa seri ivmelenme adımları)
  4. `cruise` (uzun ekonomik galop)
  5. `rhythm` (jokeyle senkronize akıcı salınım)
  6. `sprint` (kulaklar geriye yatık, boyun düz, tam adım açıklığı + bukağılık/fetlock esnemesi)
  7. `corner` (`curvature` oranlı gövde içe yatışı + lider ayak değişimi)
  8. `lane_shift` (omuz ve baş çevirme)
  9. `fatigued` (stamina `<16%`, bozulan senkron ve baş düşmesi)
  10. `finish_drive` (`headToHeadStretch` yakın rakipte ekstra burun/boyun uzaması + jokey çift elli itiş/kamçı)
  11. `cooldown` (yavaşlama ve jokey zafer selamı).

### 4.3 Parametrik Pist & Dinamik Zemin Aşınması (`TrackGeometryEngine` & `HippodromeSceneBuilder`)
* **Pist Denklemi:** 2 düzlük + 2 yarı dairesel viraj; finiş çizgisi `finishArcS = 0.85 * straightLength`. Virajlarda `28m` kosinüs rampa ile yumuşak **`0.28m` dış kenar eğimi (banking)** ve iç kulvarda geometrik kısa mesafe avantajı (`getCurvatureProgressRatio`).
* **Dinamik Toynak İzi (`uWearMap` + `sampleTrackWearDepth`):** Atlar geçtikçe zeminde iz derinleşir, `rig.root.position.y` en fazla `0.085m` gerçekçi çöker ve yüzeye göre çim parçası, kum tozu veya su damlası fırlatır.
* **9 Hava Durumu Paleti (`getWeatherPalette`):** `sunny`, `partly_cloudy`, `overcast`, `light_rain` (`650` yağmur parçacığı), `heavy_rain` (`1600` yağmur parçacığı), `foggy`, `windy`, `sunset`, `night` (stadyum projektör kuleleri).

### 4.4 Burun Ucuna Kilitli `0.000s (AYNA)` Fotofiniş
* Finiş direği: Ön plandaki iç direk grubu (`photoInnerPostGroup`) yarış anında durur, **fotofiniş karesi yakalanırken `visible = false` yapılır** ki atı kapatmasın!
* Dış direkte **`0.014m` kalınlığında kızıl lazer/ayna teli**, pist üstünde `0.11m` beyaz şerit ve **`0.026m` kızıl merkez filaman** bulunur.
* **Milimetrik Çekim Adımları (`capturePhotoFinishFrame`):**
  1. `photoInnerPostGroup.visible = false`.
  2. 1. atın gerçek 3D `rig.noseAnchor.getWorldPosition(_noseWorldPos)` koordinatı okunur.
  3. Tüm atların pozisyonu finish çizgisi ekseninde `-signedAlongWire` kadar kaydırılır; böylece **kazananın tam burun ucu `0.000s (AYNA)` çizgisine kilitlenir**.
  4. Kamera `fov = 18.5°` ile dik açıyla iç kulvardan doğrudan burun ucuna bakar, kare PNG dataURL olarak yakalanır, ardından orijinal konumlar geri yüklenir.

### 4.5 5 Kamera Modu & Son 600m Otomatik Sinematik Yönetmen
* **5 Kamera Modu (`CAMERA_CYCLE`):**
  1. `follow`: Dinamik geniş takip (`fov = 51 + speed/sprint`, virajlarda `roll` yatışı, portre ekranda `portraitFovBoost` ile dikey daralma telafisi).
  2. `drone`: Yüksekten süzülen gimbal çekimi (oyuncu + lider/ikinci arası dinamik odak).
  3. `jockey`: 1. Şahıs Kask İçi (kask başı gizlenir `jockeyHead.visible = false`, `near = 0.08`, `Q/E` bakışı).
  4. `tv`: 4 alt açılı yayın kamerası (kule pan, alçak pist kenarı, `<210m` düzlük vinç, finiş karşı teleskopik).
  5. `orbit360`: Serbest dokunmatik döndürme (`2.6m – 10.5m` zoom).
* **Son 600m Otomatik Yönetmen (`last600m`, `REPLAY_BUFFER_SEC = 48.0s`):**
  * Kullanıcı müdahale etmediği sürece mesafeye göre otomatik 4 kesme yapar:
    * `Kalan > 380m`: **`drone`**
    * `380m – 145m`: **`tv`**
    * `145m – 26m`: **`follow`**
    * `<= 26m`: **`orbit360`** + son **`22m` kaldığında otomatik `0.42x` Slow-Mo** (`95m–22m` arası `0.72x`, `>95m` `0.92x`).

---

## BÖLÜM 5: TAM İÇERİK KATALOĞU (12 AT, 12 JOKEY, 11 HİPODROM, KARİYER, SENARYO, BAŞARIM & ANALİZ)

### 5.1 12 Efsanevi Safkan (`HORSES`)
*(Tüm atların 6 Ana İstatistiği: `Hız / Stamina / Sprint / İvme / Viraj / Islak` + Irk & Stil)*

| # | İsim | Irk | Stil | Tercih Mesafe & Zemin | Hız | Stam | Spr | İvme | Viraj | Islak | Kürk |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Bold Pilot** | İngiliz | `closer` | `1600–2400m` · Çim/Sent | 95 | 87 | 97 | 93 | 84 | 81 | Doru |
| 2 | **Karayel** | İngiliz | `front_runner` | `1000–1800m` · Çim/Kum | 97 | 85 | 95 | 96 | 83 | 80 | Siyah |
| 3 | **Turbo** | Arap | `stalker` | `1200–2200m` · Kum/Çim | 89 | 93 | 94 | 88 | 86 | 90 | Al |
| 4 | **Kafkaslı** | Arap | `balanced` | `1800–2600m` · Kum/Çim | 86 | 98 | 85 | 83 | 91 | 94 | Kır |
| 5 | **Ribella** | İngiliz | `stalker` | `1400–2000m` · Çim/Sent | 90 | 91 | 89 | 91 | 95 | 87 | Doru |
| 6 | **Yavuzstar** | Arap | `balanced` | `1600–2400m` · Kum/Çim | 83 | 97 | 87 | 85 | 92 | 94 | Al |
| 7 | **Hızlıbatur** | İngiliz | `front_runner` | `1000–1400m` · Sent/Çim | 92 | 79 | 99 | 95 | 82 | 78 | Al |
| 8 | **Ayabakan** | Arap | `stalker` | `1400–2200m` · Kum/Çim | 87 | 95 | 88 | 86 | 93 | 96 | Kır |
| 9 | **Long Runner** | İngiliz | `closer` | `2000–2600m` · Çim/Sent | 92 | 96 | 90 | 84 | 89 | 86 | Doru |
| 10 | **Piano Sonata** | İngiliz | `balanced` | `1400–2000m` · Sent/Çim | 91 | 90 | 94 | 92 | 90 | 83 | Siyah |
| 11 | **Şahbatur** | Arap | `front_runner` | `1200–1900m` · Kum/Sent | 91 | 90 | 93 | 94 | 88 | 85 | Al (Altın Yele) |
| 12 | **Bosphorus Star** | İngiliz | `closer` | `1600–2400m` · Çim/Sent | 94 | 92 | 95 | 87 | 90 | 89 | Doru |

*Ek 8 Özellik (`HorseExtraTraits`):* `startReaction`, `rhythmSkill`, `jockeySync`, `competitiveness`, `crowdComposure`, `finalStretch`, `sprintRecovery`, `speedRetention` (örn. Bold Pilot `finalStretch: 99`, Piano Sonata `rhythmSkill: 99`, Kafkaslı `speedRetention: 98`).

### 5.2 12 Türkiye Jokeyi (`JOCKEYS`)
1. **Halis Karataş** (*Sihirbaz*, Tecrübe 99): `finalAttack: 1.15`, `horseHarmony: 1.16`, `energyManagement: 0.93` (`sash`, Amber/Siyah)
2. **Ahmet Çelik** (*Derby Kralı*, 96): `energyManagement: 0.87`, `paceControl: 1.12`, `sprintEfficiency: 1.09` (`diamond`, Kırmızı/Beyaz)
3. **Gökhan Kocakaya** (*Buz Adam*, 94): `paceControl: 1.14`, `contactAvoidance: 1.12`, `railStrategy: 1.08` (`stripes`, Mavi/Buz)
4. **Özcan Yıldırım** (*Rüzgâr*, 92): `startTiming: 1.15`, `sprintEfficiency: 1.13` (`stars`, Yeşil/Sarı)
5. **Mehmet Kaya** (*İç Kulvar Ustası*, 91): `railStrategy: 1.15`, `cornerControl: 1.14` (`halves`, Mor/Sarı)
6. **Selim Kaya** (*Dinamo*, 93): `sprintEfficiency: 1.14`, `finalAttack: 1.11` (`sash`, Turuncu/Lacivert)
7. **Süleyman Akdı** (*Büyük Usta*, 98): `paceControl: 1.13`, `horseHarmony: 1.13`, `energyManagement: 0.89` (`diamond`, Petrol/Beyaz)
8. **Akın Sözen** (*Akıncı*, 89): `contactAvoidance: 1.16`, `cornerControl: 1.11` (`stripes`, Bordo/Gümüş)
9. **Müslüm Çelik** (*Anadolu Yıldızı*, 90): `energyManagement: 0.88`, `paceControl: 1.09` (`halves`, Kehribar/Krem)
10. **Ayhan Kurşun** (*Okçu*, 91): `startTiming: 1.12`, `finalAttack: 1.12` (`stars`, Lacivert/Altın)
11. **Vedat Abiş** (*Genç Yıldız*, 92): `sprintEfficiency: 1.13`, `finalAttack: 1.12` (`diamond`, Turkuaz/Gece)
12. **Kadir Tokaçoğlu** (*Taktisyen*, 93): `paceControl: 1.13`, `contactAvoidance: 1.13`, `horseHarmony: 1.12` (`stripes`, Zümrüt/Sarı)

### 5.3 11 Hipodrom (`HIPPODROMES`)
| ID | İsim | Tur Uzunluğu | Düzlük Oranı | Viraj Yarıçapı | Genişlik | Tribün Stili | Çevre |
|---|---|---|---|---|---|---|---|
| `veliefendi` | İstanbul Veliefendi | 1800m | 0.36 | 145m | 26m | `imperial_double` | `metropolis` |
| `sirinyer` | İzmir Şirinyer | 1500m | 0.34 | 122m | 24m | `coastal_arch` | `coastal` |
| `yesiloba` | Adana Yeşiloba | 1600m | 0.32 | 118m | 24m | `classic_column` | `mediterranean` |
| `osmangazi` | Bursa Osmangazi | 1700m | 0.35 | 138m | 25m | `mountain_lodge` | `highland` |
| `antalya` | Antalya Hipodromu | 1650m | 0.37 | 130m | 25m | `modern_cantilever` | `coastal` |
| `ankara` | Ankara 75. Yıl | 2000m | 0.41 | 152m | 28m | `imperial_double` | `steppe` |
| `elazig` | Elazığ Hipodromu | 1550m | 0.33 | 124m | 23m | `classic_column` | `highland` |
| `kartepe` | Kocaeli Kartepe | 1500m | 0.35 | 120m | 24m | `mountain_lodge` | `highland` |
| `sanliurfa` | Şanlıurfa Hipodromu | 1550m | 0.34 | 122m | 24m | `classic_column` | `steppe` |
| `diyarbakir` | Diyarbakır Hipodromu | 1600m | 0.36 | 128m | 24m | `classic_column` | `steppe` |
| `final_arena` | Boğaziçi Final Arenası | 2200m | 0.40 | 165m | 30m | `arena_bowl` | `arena` |

### 5.4 Kariyer, Bölge Yarışları, Senaryolar, Başarımlar & Mağaza
* **12 Kariyer Etabı (`CAREER_STAGES`):** `1000m Veliefendi Çaylak (A3)` -> `1200m Şirinyer` -> `1400m Yeşiloba (G3)` -> `1500m Şanlıurfa (G3)` -> `1600m Osmangazi Sağanak (G2)` -> `1600m Kartepe (A2)` -> `1800m Antalya Gece (G2)` -> `1900m Diyarbakır (G2)` -> `2400m Elazığ (G1)` -> `2000m Ankara Sisli (G1)` -> `2200m Uluslararası Boğaziçi (INT G2)` -> `2600m Efsaneler Finali Gece (INT G1, 450 Jeton)`.
* **110 Bölgesel Koşu (`11 Hipodrom x 10 Seviye`):** Seviye 1 (`MAIDEN`, `0.48`, `55 Jeton`) -> Seviye 10 (`INT G1`, `0.99`, `440 Jeton`). İlk 5 seviye ilk 3'e girince, 6-8 ilk 2'ye girince, 9. seviye 1. olunca 10. seviye açılır.
* **8 Senaryo (`SCENARIOS`):** `bad_start_comeback` (`-3.5m` geriden başla, 1. ol), `beat_favorite` (1800m gece sentetikte Karayel/Bold Pilot'u yen), `marathon_stamina` (2400m kum, 1. ol ve `>%15` stamina), `rain_victory` (Bursa sağanakta 1. ol), `clean_race_win` (0 temas & 1. ol), `rhythm_master` (`>=%75` Mükemmel Ritim & ilk 2), `late_400_comeback` (son 400m `>=2` geçiş & 1. ol), `photo_finish_win` (Final Arenasında elitleri geç).
* **12 Başarım (`ACHIEVEMENTS`):** `first_trophy`, `ten_wins`, `perfect_rhythm (%70+)`, `final_stretch_master (3+ geçiş)`, `corner_expert (0 temas)`, `turf_champion (3 çim)`, `dirt_champion (3 kum)`, `night_winner`, `unbeaten_bloodline (5 seri)`, `legends_champion (Etap 12)`, `wet_specialist (2 ıslak)`, `grand_slam (3 zemin)`.
* **Mağaza (`COSMETIC_GEAR_CATALOG`):** 4 slot (`headgear`, `bridle`, `saddle_pad`, `leg_wraps`), 11 ekipman, `rotationGroup 1/2` için 48 saatlik (`48 * 3600s`) otomatik sınırlı ürün rotasyonu.
* **7 Günlük Seri Ödülü (`DAILY_BONUS_REWARDS`):** `[120, 160, 200, 260, 320, 400, 550]` Jeton.

### 5.5 Derece Formatı, Yarış Sonrası Analiz & Puanlama (`PostRaceModal` & `AnalysisEngine`)
* **Derece Formatı:** Tüm yarış süreleri **dakika bazlı** (`formatRaceTime`: `M:SS.dd dk`, örn. `1:24.18 dk`) gösterilir.
* **Taktik Notu (`S / A / B / C`):** `rank (52..6)` + `perfectRhythmRate * 0.24 (maks 20)` + `avgHarmony * 0.15 (maks 14)` + ideal kalan stamina (`10..34%` -> `+10`) + son 400m geçiş (`+6`) + temiz sürüş (`+6 / -6`) + pist rekoru (`+5`). (`>=86 S`, `>=70 A`, `>=52 B`, `<52 C`).
* **Yarış Sonrası Ekran (`PostRaceModal` — 4 Temiz Sekme):**
  * **KURAL:** Yarış sonrası ekranda XP / Kariyer seviye kutuları **gösterilmez**; odak tamamen performans, analiz ve fotofiniştir.
  * **1. `Özet`:** `dk` derece, `S/A/B/C` not, 6'lı telemetri ızgarası, hız/stamina grafiği, İdeal Tempo Oranı, Kamçı Verimliliği, Sol/Sağ El dağılımı, Bloke süresi, Son 400m geçiş ve Koç Analiz metni.
  * **2. `Foto`:** `0.000s (AYNA)` burun kilitli fotofiniş görseli (`1.75x Yakınlaştır`, `Tam Ekran`, `İndir/Paylaş`, **`Son 600m (Sinematik İzle)`**, `Tekrar Kaydet`).
  * **3. `Sıra`:** Simülasyon Sıralaması <-> Resmi TJK Sonucu geçişi; her atın yanında **`Algo X.`** (TJK algoritmasının yarış öncesi kaçıncı favori gösterdiği) rozeti ve **`dk`** derecesi.
  * **4. `Analiz`:** Hız/Stamina + Sıralama akış grafiği + Yarış Gelişim Özeti.

---

## BÖLÜM 6: GERÇEK ZAMANLI TJK VERİ ÇEKME & 14 FAKTÖRLÜ ALGORİTMA MOTORU

### 6.1 Uç Noktalar & Ayrıştırma (`server.ts` + `TjkDataService.ts`)
* **Resmi Kaynaklar (`https://ebayi.tjk.org/s/d/...`):**
  * Günlük Hipodrom Listesi (`hips`)
  * Koşu Programı, Mesafe, Zemin, Hava, Forma Metni, AGF1, Ganyan, KGS, Handikap, Son 6 (`race`)
  * Resmi TJK Sonuçları (`results`)
* **Güvenlik & Önbellek:** `DATE_RE` ve `KEY_RE` doğrulaması, `120_000ms` TTL önbellek (maks `180` anahtar), `5500ms` istek zaman aşımı. İnternet yoksa seeded **deterministik yedek bülten (`fallback_sim`)** üretilir.
* **Forma Ayrıştırıcısı (`parseSilk`):** TJK'nın metin tabanlı forma tariflerinden (`17` renk ailesi + `8` desen: `solid, stripes, checks, dots, sash, halves, diamond, stars`) 3D jokey dokusu ve kask rengi otomatik üretilir.

### 6.2 14 Faktörlü Z-Skor & Softmax Algoritması (`TjkAlgoEngine.ts`)
Her koşudaki aktif atlar için 14 özellik hesaplanır, koşu içi ortalama ve standart sapmaya göre **Z-Skoru** alınır:
* **14 Faktör Ağırlığı (`PRIOR_W`):**
  `hp: +0.30`, `form: +0.45`, `win6: +0.20`, `top3_6: +0.15`, `trend: +0.10`, `kilo: -0.10`, `kgs: -0.15`, `gate: -0.05`, `age: -0.05`, `s20: +0.10`, `surf: +0.10`, `rating: +0.40`, `jock: +0.15`, `trn: +0.10`.
  *(Son 6 yarış form ağırlık vektörü: `[1.6, 1.35, 1.15, 1.0, 0.85, 0.7]`.)*
* **Olasılık Harmanlama (Log-Pool Blend):**
  * Model olasılığı `pModel = Softmax(zScoreSum / 1.12)` (`T = 1.12`).
  * Piyasa olasılığı `pMarket`: AGF1 ve `1 / ganyan` normalize karışımı.
  * Nihai olasılık: `ln(pFinal) = 0.70 * ln(pModel) + 0.30 * ln(pMarket)`.
  * Atlar `pFinal`'e göre sıralanır -> **`algoRank` (1..N)** ve risk rozeti (`FAVORİ` / `DENGELİ` / `SÜRPRİZ`) atanır.
* **Jokey Lisans Kademeleri (`JOCKEY_LICENSES`):**
  1. `Çırak` (`0 win`, `%0–45` güç dilimi)
  2. `Stajyer` (`2 win, 1200 XP`, `%0–65`, `+%4` ritim toleransı)
  3. `Jokey` (`6 win, 3500 XP`, `%10–85`, `+%8`)
  4. `Usta` (`14 win, 8500 XP`, `%20–96`, `+%12`)
  5. `Şampiyon` (`25 win, 16000 XP`, `%0–100` tüm G1/Derbiler, `+%16`).

---

## BÖLÜM 7: PROSEDÜREL WEBAUDIO SES MOTORU, MİKSER, MÜZİK & SPİKER

**MUTLAK KURAL:** Yapay/robotik harf harf heceleyen tarayıcı TTS (`speechSynthesis`) **KULLANILMAZ**. Tüm oyun içi sesler ve atmosfer gerçek zamanlı Web Audio sentezidir.

### 7.1 İzole Ses Yolu Mimarisi (`SpatialAudioEngine`)
* **SFX Ana Veri Yolu (`sfxMasterGain` -> `sfxLimiter` compressor `threshold:-4, ratio:3.5`):**
  * `hoofBus` (+ `wetReverbSend` ıslak pist `68ms` yankı dönüşü)
  * `breathBus` (kesintisiz ritmik at soluması + rastgele burun hırıltısı)
  * `jockeyBus` (formant bazlı `"Hadi!"` / `"Haydi!"` seslenişleri; spiker varken `0.42x` ducking)
  * `crowdBus` -> `crowdWeatherFilter` (yağmur/siste yüksek frekansları `3.4kHz–6.5kHz`'e sönümler)
* **İzole Yayın Ses Yolu (`voiceBus` -> `85Hz HP` -> `185Hz +2dB` -> `2.6kHz +2.2dB` -> `Compressor`):** SFX zirveleri spiker olaylarını asla boğmaz.
* **Android Cızırtı Koruması:** Aynı anda en fazla **`maxConcurrentHoofVoices = 8`** toynak sesi + `28ms` pencerede en fazla 2-4 paket sesi; tüm gürültü/alkış/toynak tamponları başlangıçta belleğe ön-pişirilir (pre-baked).

### 7.2 Konum Duyarlı Dinamik Mikser (`dynamicMixer`)
Yarıştaki anlık konuma göre **3 Rol** belirlenir (`Lider`, `Takip`, `Mücadele`):
* **Lider (`rank === 1`):** Net solo toynak (`hoofClarityScale: 1.14`), parlak tribün tezahüratı (`348Hz / 1015Hz+`), seyrek jokey uyarısı (`5.85s` aralık).
* **Takip (`rank > 1`):** Öndeki grubun yoğun toynak uğultusu (`hoofPackBoost: max 1.30`), gergin tribün (`240Hz` taban), sıklaşan jokey teşviki (`2.95–3.85s`).
* **Mücadele (`gapToClosest < 0.28s`):** Maksimum tribün gürültüsü ve parlak formant (`1060Hz+`), yüksek jokey sürüşü (`sprint_drive`, `2.05s` aralık).

### 7.3 Prosedürel Ses Katmanları
* **4 Katmanlı Toynak Sentezi (`playHoofbeat`):** 1) Zemin göğüs bas vuruşu (`turf: 84Hz`, `dirt: 112Hz`, `synthetic: 102Hz`), 1b) Ön-pişmiş toynak çanak vuruşu, 2) Güçlü galop alt-bas darbesi (`>58 km/sa` veya sprint), 3) Çim kesme / kum saçılma / su sıçrama katmanı. 4 zamanlı vuruş sırasına göre (`[0.87, 0.96, 1.05, 1.13]`) adım tonu ve ağırlığı değişir.
* **3 Katmanlı Tribün (`CrowdAtmosphere`):** 1) `300Hz` uzak tribün uğultusu, 2) LFO modülasyonlu `910Hz + 1820Hz` vokal tezahürat bankı, 3) Yakın tribün `"Wooo!"` tepkileri ve stereo alkışlar + `400m / 200m / 100m` kükreme dalgaları (`triggerRoarWave`).
* **Diğer Efektler:** At burun soluması ve hırıltısı (`playHorseSnort`), deri eyer gıcırtısı, 3 aşamalı kamçı şaklaması, metalik bronz start çanı, 5 modlu orkestral `MenuMusicEngine` (`title/intro/hub`, `map`, `stable`, `training`, `results`, `2800ms`/ölçü).
* **Spiker Olay Motoru (`CommentaryEngine`):** Yarış gerginliğine göre duygusal durum eğrisi (`calm -> focused -> charged -> neck_and_neck_frenzy`) hesaplar, öncelik (`1..10`) ve tekrar önleme filtresiyle zengin Türkçe yarış anlatım kartları üretir.

---

## BÖLÜM 8: KAYIT ŞEMASI (`Schema v2`), QA TESTLERİ & APK TESLİMAT LİSTESİ

### 8.1 Veri Kalıcılığı (`SaveGameManager`)
* **Çift Anahtarlı Güvenlik:** Ana kayıt + otomatik yedek anahtar; bozulmada otomatik kurtarma. `localStorage` kotası dolarsa eski tekrarları ve arşiv fotoğraflarını otomatik budar (`CURRENT_SAVE_SCHEMA_VERSION = 2`).
* **48sn / 10sn Tekrar Depolama:** `IndexedDB` veya sıkıştırılmış depolama ile maç tekrarları saklanır.

### 8.2 Entegre 14 Maddelik Otomatik Test (`AutomatedTestSystem`)
Ayarlar ekranından tek tıkla çalıştırılabilen otomatik simülasyon doğrulamaları:
1. Pist geometrisi sürekliliği ve iç/dış kulvar oranı
2. 60 Hz sabit adım ve alt-kare finiş enterpolasyonu
3. Start kapısı refleks ve Ritim/Dizgin bonus doğrulaması
4. Drafting + Slingshot tetiklemesi
5. 4-pass çarpışma çözücü (sıfır iç içe geçme)
6. Son 250m `FİNAL` kamçı & çift el cezası
7. 14 faktörlü TJK Z-Skor + Softmax olasılık toplamının `1.000` olması
8. TJK forma & kürk ayrıştırıcı doğruluğu
9. Kayıt/Yükleme şema v2 bütünlüğü ve tüm performans eşik testleri.

### 8.3 Geliştirici & APK Yayın Kontrol Listesi
- [ ] `FIXED_DT = 1/60`, `NOSE_OFFSET_METERS = 1.76`, `REPLAY_BUFFER_SEC = 48.0` değerlerini birebir koru.
- [ ] Android APK'da `maxDprCap = 1.5`, `<canvas>` üstü Zero `backdrop-filter`, `audio` kilit açma ve arka plan suspend kurallarını uygula.
- [ ] TJK canlı akışı için APK içinde `CapacitorHttp` CORS-free bağlantısını ve offline deterministik bülteni bağla.
- [ ] Dikey mobilde sağ/sol yön oklarını koyma; `Swipe-to-Steer (deadZone=7px, pow=1.38)` + üst bölge `320ms` çift dokunma kamera değişimi kur.
- [ ] Sağ alta üstte 5 dilimli `KAMÇI/FİNAL`, altta büyük `DİZGİN`; sol alta `RİTİM` + 8 damlacıklı `Clay Bubble-Pop` yerleştir; tüm basışlara `48ms` korumalı titreşim (`@capacitor/haptics` / `navigator.vibrate`) ekle.
- [ ] At iskeletinde `noseAnchor` oluştur; fotofinişte ön direği gizle ve 1.'nin burnunu `0.000s (AYNA)` kızıl teline kilitle.
- [ ] Son 600m tekrarını otomatik 4 kamera kesmesi (`drone -> tv -> follow -> orbit360`) + son `22m` `0.42x` slow-mo ile oynat.
- [ ] Dereceleri `dk` cinsinden göster, `Sıra` sekmesine `Algo X.` rozetlerini koy, yarış sonu ekranından XP/kariyer kutularını çıkar, tüm arayüzü Claymorphism kil/silikon stiliyle tamamla.
