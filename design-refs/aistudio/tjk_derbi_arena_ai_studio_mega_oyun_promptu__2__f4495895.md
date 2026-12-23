# 🏇 TJK DERBİ ARENA 3D — EKSTRA MEGA PROMPT (v4 FINAL)
**Gerçek TJK Bülten Verili · Dikey (9:16) 3D At Yarışı Simülasyonu · Sen Jokeysin: Atı Yönlendir, Tempoyu Tut, Kazan, Lisansını Yükselt**

**Hedef Ortam:** Google AI Studio $\rightarrow$ Tek Dosya `index.html` (HTML5 + CSS3 + ES Modules, Three.js `r160+`, `GLTFLoader`, `SkeletonUtils`, Web Audio API, Web Speech API, Pointer Events, Vibration API)
**Ekran Formatı:** Yalnız Dikey `9:16` Portrait (mobil tam ekran; masaüstünde ortada `9:16` telefon çerçevesi, dışı bulanık).
**Kurallar:** Gerçek para / gerçek bahis yoktur; yalnızca sanal puan (`PTS`), deneyim (`XP`) ve jokey lisans ilerlemesi vardır.

---

## 🧭 0. AI STUDIO İÇİN KESİN ÜRETİM KURALLARI

1. Çıktı **tek, eksiksiz, doğrudan çalışır `index.html`** olmalıdır. `TODO`, yarım fonksiyon veya sahte yer tutucu kod kesinlikle üretilmez.
2. Kod mimarisi modüler bölümlere ayrılmalıdır: `CONFIG`, `TJK_API`, `ALGO_ENGINE`, `PROGRESSION`, `PICK_SYSTEM`, `RACE_SIM`, `INPUT_TOUCH`, `RENDER_3D`, `AUDIO_ENGINE`, `ANNOUNCER_TR`, `UI_MANAGER`, `GAME_FLOW`.
3. **Çift Katmanlı Veri ve Varlık Koruması:**
   - **Veri Katmanı:** Önce yerel Python sunucusu uç noktalarını (`/api/hips`, `/api/race`), başarısız olursa doğrudan TJK e-Bayi uç noktalarını (`https://ebayi.tjk.org/s/d/...`), o da CORS/ağ nedeniyle engellenirse zengin ve gerçekçi Türkçe bülten üreteci (`FallbackBulletinGenerator`) devreye girer. Oyun **internetsiz bile** ilk saniyede açılıp oynanmalıdır.
   - **3D Model & Ses Katmanı:** Harici `.glb` veya `.ogg` yüklenemezse yüksek detaylı prosedürel 3D iskelet/eklem sistemi ve Web Audio API ses sentezleyicisi otomatik çalışır.
4. **Sade ve Akıcı Menü Yapısı:** Ana Menü $\rightarrow$ Günün Hipodromları $\rightarrow$ Koşular $\rightarrow$ Binek Seçimi (3 Hak) $\rightarrow$ Start Kutusu $\rightarrow$ Yarış $\rightarrow$ Fotofiniş & Sonuç. Gereksiz "Atlarım / Jokeylerim" sekmeleri yoktur; oyuncu zaten jokeydir.
5. **Performans:** Mobilde 60 FPS hedeflenir; kare hızı 50 FPS altına düşerse otomatik kalite düşürme (`DynamicQualityScaler`) devreye girer.

---

## 🌐 1. GERÇEK TJK BÜLTEN VERİ ENTEGRASYONU (`TJK_API`)

Sistem, TJK e-Bayi JSON yapısını ve mevcut Python sunucusu API'sini birebir desteklemelidir.

### 1.1 Veri Uç Noktaları ve Çekim Sırası
Tarih formatı: `YYYY-MM-DD` (UI) $\rightarrow$ `YYYYMMDD` (TJK URL).
1. **Günlük Hipodrom Listesi:**
   - Yerel Sunucu: `GET /api/hips?date=YYYY-MM-DD`
   - Doğrudan TJK: `GET https://ebayi.tjk.org/s/d/program/{YYYYMMDD}/yarislar.json`
   - Ayrıştırılacak Alanlar: `KEY` (veya `KOD`), `AD` / `SEHIR` / `YER` (Hipodrom adı), `GECE` (gece yarışı bayrağı).
2. **Hipodrom Koşu Programı:**
   - Yerel Sunucu: `GET /api/race?date=YYYY-MM-DD&key={KEY}`
   - Doğrudan TJK: `GET https://ebayi.tjk.org/s/d/program/{YYYYMMDD}/full/{KEY}.json`
   - **Koşu (`KOSULAR`) Alanları:**
     - `KOSU_NO` / `NO`: Koşu numarası
     - `SAAT`: Koşu saati (`>= 18:00` veya `GECE` ise 3D sahnede projektörlü gece atmosferi aktif olur)
     - `MESAFE`: Metre cinsinden mesafe (örn. `1200`, `1400`, `1600`, `1900`, `2400`)
     - `PISTADI_TR` / `PIST`: `"Çim"`, `"Kum"`, `"Sentetik"` (3D zemin dokusu, partikül ve nal sesi buna göre değişir)
     - `CINSDETAY_TR` / `KOSU_ADI` / `TUR`: İçinde `"Arap"` geçiyorsa ırk **`ARAP`**, aksi halde **`INGILIZ`** olarak atanır (hız fiziğini doğrudan belirler)
     - `GRUP_TR` / `GRUPKISA`: Grup 1, Grup 2, Grup 3, Handikap, Şartlı, Maiden vb.
   - **Safkan (`ATLAR`) Alanları (`KOSMAZ` true olanlar elenir):**
     - `NO` / `START_NO`: Sırt/eyer numarası
     - `AD`: Atın adı
     - `YAS`: Yaş ve don/cinsiyet bilgisi (örn. `"4y d a"` $\rightarrow$ yaş `4`, don `"DORU"`; `"a"`=Al, `"k"`=Kır, `"y"`=Yağız, `"d"`=Doru, `"ku"`=Kula)
     - `START` / `KULVAR`: Start kutusu numarası
     - `JOKEYADI`: Gerçek jokey adı
     - `ANTRENORADI`: Gerçek antrenör adı
     - `KILO` / `KG`: Taşıdığı sıklet (kg)
     - `HANDIKAP` / `HP`: Handikap puanı
     - `KGS` / `ARA` / `GUN`: Koşmadığı gün sayısı
     - `SON6`: Son 6 yarış derecesi (örn. `"1 3 2 1 4 2"`)
     - `SON20`: Son 20 yarış puanı
     - `AGF1` ve `GANYAN`: Piyasa oranları
     - `FORMA`: Eküri forma metni (örn. `"Kırmızı, beyaz şeritli, mavi kollu, beyaz kasket"`)
3. **Canlı AGF ve Resmi Sonuçlar (Opsiyonel Zenginleştirme):**
   - AGF: `https://ebayi.tjk.org/s/d/program/{YYYYMMDD}/agf/{KEY}.json`
   - Resmi Sonuç: `https://ebayi.tjk.org/s/d/sonuclar/{YYYYMMDD}/full/{KEY}.json` (varsa yarış sonunda *"Gerçek TJK Sıralaması"* sütunu gösterilir).

### 1.2 Jokey `FORMA` Metni $\rightarrow$ 3D Kumaş & Kasket Ayrıştırıcısı
TJK verisindeki Türkçe `FORMA` açıklamasını okuyup her at için benzersiz forma üreten `parseSilk(formaStr, horseNo)` fonksiyonu yaz:
- **Renk Sözlüğü:** `kırmızı/al` $\rightarrow$ `#dc2626`, `mavi/lacivert` $\rightarrow$ `#1d4ed8` / `#1e3a8a`, `turkuaz` $\rightarrow$ `#06b6d4`, `yeşil` $\rightarrow$ `#16a34a`, `sarı` $\rightarrow$ `#eab308`, `turuncu` $\rightarrow$ `#f97316`, `beyaz` $\rightarrow$ `#f8fafc`, `siyah` $\rightarrow$ `#18181b`, `mor/eflatun` $\rightarrow$ `#7e22ce`, `pembe` $\rightarrow$ `#ec4899`, `bordo` $\rightarrow$ `#881337`, `kahverengi` $\rightarrow$ `#78350f`, `gri` $\rightarrow$ `#64748b`.
- **Desen Sözlüğü:** `çizgili/şeritli` $\rightarrow$ dikey/yatay şeritler, `kareli/damalı` $\rightarrow$ dama deseni, `çapraz/kuşaklı` $\rightarrow$ diyagonal kuşak, `yıldızlı` $\rightarrow$ yıldız baskısı, `benekli/puantiyeli` $\rightarrow$ benekler, `düz` $\rightarrow$ tek renk.
- Metin boşsa at numarasına göre deterministik ama yüksek kontrastlı bir forma üret.

---

## 🧮 2. 14 FAKTÖRLÜ GÜÇ ALGORİTMASI VE FİZİK DÖNÜŞÜMÜ (`ALGO_ENGINE`)

TJK verilerinden gelen her safkan için koşu içi **Z-Skor** normalizasyonu ve **Softmax + Plackett-Luce** olasılık motoru çalıştırılır:

1. **14 Özellik (`FEATS`) ve Ağırlıklar (`PRIOR_W`):**
   - `hp` (`+0.30`), `form` (son 6 ortalaması, `+0.45`), `win6` (son 6 birincilik oranı, `+0.20`), `top3_6` (son 6 tabela oranı, `+0.15`), `trend` (son 3 vs ilk 3 gelişim ivmesi, `+0.10`), `kilo` (`-0.10`), `kgs` (ideal 22 gün dinlenmeden sapma `|ln(1+kgs) - ln(22)|`, `-0.15`), `gate` (kulvar dezavantajı, `-0.05`), `age` (ideal 4 yaştan sapma, `-0.05`), `s20` (`+0.10`), `surf` (pist uyumu, `+0.10`), `rating` (`+0.40`), `jock` (jokey kalitesi, `+0.15`), `trn` (antrenör kalitesi, `+0.10`).
2. **Güç Puanı ve Olasılık Hesabı:**
   ```js
   z_i       = Σ (w_k * z_ik)                         // Koşu içi Z-Skor toplamı
   power_i   = Math.round(100 / (1 + Math.exp(-z_i))) // 0–100 Algoritma Güç Puanı
   pModel_i  = softmax(z / T)                         // Model olasılığı
   // AGF/Ganyan verisi varsa log-linear harmanlama (%70 Model + %30 Piyasa):
   pFinal_i  = softmax(0.7 * ln(pModel_i) + 0.3 * ln(pMarket_i))
   rankPct_i = percentile(power_i, raceHorses)        // Koşu içi güç yüzdeliği (0–100)
   ```
3. **Fizik Parametrelerine Dönüşüm:**
   - `baseSpeed`: `power_i` yükseldikçe ırk hız bandının üst sınırına yaklaşır.
   - `staminaMax`: `100 * clamp(1.0 - z_kilo * 0.08 - z_kgs * 0.05, 0.72, 1.28)`
   - `sprintBurst`: `clamp(1.0 + z_form * 0.09 + z_trend * 0.06, 0.78, 1.38)`
   - `style`: `KAÇAK` (erken hız yüksek), `ORTA` (dengeli), `BEKLEME` (sprint yüksek, erken tempo düşük).
   - **Günün Formu (`dayForm`):** Yarış başında her ata küçük bir rastgele form sapması ($\mathcal{N}(0, \sigma)$) eklenir; böylece favoriler %30–35 oranında kazanırken sürpriz atların da gerçekçi şansı olur.

---

## 🧱 3. EKRAN AKIŞI, MENÜLER VE JOKEY LİSANS İLERLEMESİ

**Görsel Kimlik:** Gece laciverti arka plan (`#050914`), altın vurgu (`#F5C451`), neon turkuaz (`#38BDF8`), buzlu cam paneller (`backdrop-filter: blur(16px)`). Başlıklar *Barlow Condensed* (kalın italik), arayüz metinleri *Inter*. Menü arkasında 30 FPS canlı 3D hipodrom sahnesi döner.

### Ekran 1 — Ana Menü
- Üst Bar: **Jokey Lisans Seviyesi + İlerleme Halkası**, **PTS**, **Galibiyet Sayısı**, **Seri (`x1.2`)**, **Ayarlar (`⚙`)**.
- Orta: **TJK DERBİ ARENA 3D** logosu, **Tarih Seçici (`‹ BUGÜN ›`)** ve altın **YARIŞA GİR** butonu.

### Ekran 2 — Günün Hipodromları
- Seçilen tarihte bülteni bulunan hipodromlar kaydırılabilir kartlarla açılır: **Şehir & Hipodrom Adı**, **Pist Türü (Çim/Kum/Sentetik)**, **Gündüz / Gece İkonu**, **Koşu Sayısı** ve **İlk Koşu Saati**.

### Ekran 3 — Koşular
- Seçilen hipodromun koşuları dikey kart listesi halinde açılır: `1. Koşu · 1400 m · Kum · İngiliz · Grup 2 · 12 At`.
- Kartta **sana açık binek sayısı** ve **zorluk ödül çarpanı** gösterilir.

### Ekran 4 — Binek Seçimi (3 Seçim Hakkı + Lisans Kilidi)
Oyuncu kariyerine **Çırak Jokey** olarak başlar ve başlangıçta yalnızca **ortalama atlara (%35–65 güç dilimi)** binebilir. Favori atlara binmek için yarış kazanıp lisans yükseltmek gerekir:

| Seviye | Ünvan | Açılış Şartı | Açık Binek Dilimi | Grup Kilidi |
|---|---|---|---|---|
| **1** | Çırak | Başlangıç | **%35 – %65** (Ortalama) | Handikap / Maiden / Şartlı |
| **2** | Stajyer | 3 Galibiyet + 600 XP | **%25 – %75** | + Açık Yarışlar |
| **3** | Jokey | 10 Galibiyet + 2.000 XP | **%15 – %85** | + Grup 3 Açılır |
| **4** | Usta | 25 Galibiyet + 6.000 XP | **%10 – %92** | + Grup 2 Açılır |
| **5** | Şampiyon | 50 Galibiyet + 15.000 XP | **%0 – %100 (Tüm Favoriler)** | + Grup 1 Açılır |

- **3 Seçim Hakkı (`●●●`):** Koşu seçilince seviyene açık havuzdan **3 aday at** sunulur. Birini seçersen hak harcanmaz. Beğenmezsen **YENİLE** (1 hak gider, yeni 3 aday gelir). 3 hak biterse algoritma seviyene uygun orta güçte bir atı otomatik atar.
- **RASTGELE AT:** Hak harcamadan açık havuzdan rastgele at verir ve yarış sonu **+%15 Risk Bonusu** kazandırır.
- **Kilitli Favoriler:** Listede görünür ama kilit simgesiyle *"Seviye 4 Gerekli"* yazar.

### Ekran 5 — Start Kutusu & İyi Çıkış Testi
- Yakın plan 3D start makinesi, atın burun buharı, jokey forması, `3 - 2 - 1` geri sayım ve start zili. Kapı açıldığı salisede **Tatlı Hızlandırma** tuşuna dokunulursa *"MÜKEMMEL ÇIKIŞ!"* ilk 200m ivme bonusu kazanılır.

### Ekran 6 — Yarış Ekranı (9:16 Dikey HUD)
### Ekran 7 — Fotofiniş & Sonuç Ekranı
- Ağır çekim fotofiniş çizgisi, sıralama, boy farkları, varsa **Resmi TJK Sonucu** karşılaştırması, kazanılan `XP` & `PTS` dökümü (Zayıf atla favorileri geçmeye **+%50 Sürpriz Bonusu**), seviye atlama kutlaması.

---

## 📱 4. DİKEY EKRAN (9:16) OYUN İÇİ KONTROL VE HUD DÜZENİ

Tüm butonlar başparmak erişimine uygun (`>= 72x72 px`, `Pointer Events` çoklu dokunma destekli) yerleştirilir:

* **ÜST HUD (Şeffaf Cam):**
  * Sol üst: Anlık Sıra (`1. / 12`) ve İlk 4 canlı sıralama (Forma rengi + At No + Boy farkı).
  * Sağ üst: Kalan Mesafe (`Kalan: 380m`) ve dikey mini pist ilerleme çubuğu.
* **ALT ORTA — STAMİNA ÇUBUĞU VE ÜZERİNDE CANLI HIZ (`km/s`):**
  * Yeşil $\rightarrow$ Sarı $\rightarrow$ Kırmızı renk değiştiren **Stamina Barı**.
  * Barın **tam üzerinde** büyük dijital takometre (**`55 km/s`**), **Tempo Etiketi** (*Tutarak / Normal / Tatlı Tempo / Maksimum Sprint*) ve **Yeşil Hedef Tempo Bandı** göstergesi.
* **SOL ALT — TATLI HIZLANDIRMA (Basılı Tut):**
  * Atı ürkütmeden, boyun uzatarak kademeli hızlandırır; bırakınca at kendi ritmine döner. Virajlarda yer tutmak ve staminayı idareli kullanmak içindir.
* **SAĞ ALT — KAMÇI (Dokun + Cooldown + Zamanlama Halkası):**
  * Sınırlı **5 hak** ve `1.6 sn` soğuma süreli ani hız patlaması sağlar. Son 400 metrede buton etrafında daralan **Zamanlama Halkası** çıkar; yeşil halkada dokunulursa *MÜKEMMEL KAMÇI* patlaması verir. Erken tüketilirse at son 100 metrede kesilir.
* **EKRAN KAYDIRMA (Swipe Sol / Sağ veya** $\leftarrow$ $\rightarrow$ **Tuşları):**
  * 3D pist üzerinde kulvar değiştirerek iç bariyer dibine sızma veya önü kapanınca (`Boxed-In`) boş dış kulvara açılma.

---

## 🐎 5. IRKA ÖZGÜR GERÇEKÇİ HIZ EĞRİLERİ (`km/s`) VE FİZİK MOTORU

Yarış fiziği **sabit 60 Hz** adımda (`dt = 1/60`) çalışır ve hızlar doğrudan **km/s** olarak hesaplanır:

| Koşu Aşaması | **ARAP ATLARI** | **İNGİLİZ ATLARI** |
|---|---|---|
| **Start Çıkışı (0 – 200 m)** | `42 – 46 km/s` | `48 – 52 km/s` (Patlayıcı) |
| **Son Düzlüğe Kadar (Orta Tempo)** | **Ortalama `48 km/s`** (`46.5 – 49.5` bandı) | **Ortalama `55 km/s`** (`52.5 – 57.0` bandı) |
| **Son Düzlük (Son 400 m Sprint)** | **`56 – 58 km/s`** (`54.0 – 58.5` bandı) | **`64 km/s`** (Elit safkanlarda anlık **`65 km/s`**) |

- **Algoritma Puanı Etkisi:** `score = power_i / 100` değeri, atın bu hız bantları içindeki konumunu belirler (`lerp(minBand, maxBand, score)`). Ortalama (`power ≈ 50`) bir Arap atı son düzlüğe kadar tam `48 km/s`, düzlükte `56–58 km/s`; İngiliz atı orta tempoda `55 km/s`, düzlükte `64 km/s` koşar.
- **Tempo & FLOW Mekaniği:** Takometredeki yeşil tempo bandında `3 saniye` kesintisiz kalınırsa **FLOW Modu** aktif olur (`+%0.6` ek hız, altın kenar parıltısı ve `x0.75` stamina tasarrufu).
- **Trafik & Kapanma (`Boxed-In`):** Önünde ve yanında rakip at olan safkan hız keser; oyuncu kulvar değiştirerek boş koridor bulmalıdır. Lastik bant (`rubber-band`) hilesi **yoktur**.

---

## 🎨 6. GÖRSEL KALİTE: 3D ANATOMİ, JOKEY, PİST VE KAMERA

1. **Gerçekçi 3D At Anatomisi & Animasyon:**
   - Önce `Horse.glb` (`SkeletonUtils.clone()`) yüklenir; ağ hatasında kaslı gövde, anatomik boyun/kafa, 3 eklemli 4 bacak ve rüzgarda dalgalanan yele/kuyruktan oluşan yüksek detaylı prosedürel 3D at modeli devreye girer.
   - Dörtnala animasyon hızı atın `km/s` hızına birebir bağlıdır (`timeScale = speedKmh / 45`).
   - Doru, Yağız, Kır, Al, Kula donları için PBR materyaller; stamina düştükçe artan **ter parlaması** (`roughness: 0.55 -> 0.28`, `clearcoat: 0.4`).
2. **Birebir Veri Uyumlu 3D Jokey:**
   - Eyere yatmış aerodinamik yarış pozisyonu, dizginler elde, parlak siyah binici çizmesi, beyaz pantolon ve gözlük.
   - `parseSilk()` çıktısına göre **forma gövdesi, kolları ve kasketi** dinamik `CanvasTexture` ile kaplanır; eyer örtüsünde atın gerçek numarası yazar.
   - Dörtnala salınımı ve kamçı basıldığında sağ kol ile gerçekçi kırbaç sallama animasyonu.
3. **3D Yüzey Dokuları & Partiküller:**
   - **Çim Pist:** Biçilmiş çim şeritleri (`CanvasTexture` + `bumpMap`), toynak darbeleriyle sıçrayan 3D çim parçacıkları (`InstancedMesh`).
   - **Kum / Sentetik Pist:** Granüllü yüzey dokusu ve öndeki atların arkasından yükselen hacimsel toz bulutları.
   - **Gece Yarışları:** Projektör direkleri (`SpotLight`), ışık hüzmeleri ve hafif gece sisi (`FogExp2`).
4. **Sinematik Kamera Yönetmeni (`CameraRig`):**
   - Startta geniş açı $\rightarrow$ yarış boyunca atın sağrısı arkasından dinamik takip (hız arttıkça FOV `60 -> 72` açılır) $\rightarrow$ **son 200 metrede alçak kahraman açısı** $\rightarrow$ **fotofinişte ağır çekim (`0.25x` bullet-time) çizgi kamerası**.

---

## 🔊 7. GERÇEKÇİ SES MOTORU VE CANLI TÜRKÇE SPİKER

1. **Çok Katmanlı Web Audio API Ses Sentezleyici (Harici Sample Destekli):**
   - **Start Zili & Demir Kapı Açılışı:** Metalik start makinesi sesi ve başlangıç zili.
   - **Dörtnala Nal Sesleri (4 Zamanlı Ritim):** Atın anlık `km/s` hızına göre temposu artan (`140 -> 185 BPM`), çim pistte tok, kum pistte hışırtılı 4 vuruşlu nal sesi.
   - **Kamçı Sesi:** Havayı yaran keskin kırbaç efekti + Mükemmel zamanlamada kristal onay tonu.
   - **Dinamik Tribün Uğultusu:** Yarış başında düşük uğultu, son 400 metrede yükselen tezahürat ve fotofinişte stadyum coşkusu.
   - **Nefes & Kalp Atışı:** Son 200 metrede ve düşük staminada dramatik kalp atışı ve at nefesi.
2. **Aksiyonla Tam Uyumlu Canlı Türkçe Spiker (`speechSynthesis` `tr-TR` + Dinamik Altyazı):**
   - Yarışın gerçek sıralamasına, mesafeye, kapanmalara ve sürprizlere göre konuşur ve aynı anda alt altyazı bandında görünür:
     - *Start:* `"Start verildi ve koşu başladı! İç kulvardan [At Adı] iyi çıkış yaptı!"`
     - *Orta Mesafe:* `"Son [Kalan] metreye girilirken liderlik [At Adı]'nda, hemen dışında [At Adı] takipte!"`
     - *Kapanma:* `"[Oyuncu Atı] iç kulvarda kapalı kaldı, [Jokey Adı] dışa çıkmak için boşluk arıyor!"`
     - *Son Düzlük:* `"Son viraj dönüldü ve son düzlüğe çıkıldı! Dış kulvardan [At Adı] müthiş bir sprintle geliyor!"`
     - *Finiş:* `"Son yüz metre! Nefes nefese bir mücadele! Çizgiye doğru [Kazanan At] yarışı kazanıyor!"`

---

## 💻 8. AI STUDIO'YA VERİLECEK SON KOMUT

> **Talimat:** Yukarıdaki tüm teknik spesifikasyona uygun olarak **tek dosyalık, hatasız, tam çalışır `index.html`** dosyasını oluştur. TJK e-Bayi veri çekme yapısını (`/api/hips`, `/api/race` ve doğrudan `ebayi.tjk.org` + offline gerçekçi Türkçe bülten yedeği), 14 faktörlü Z-Skor & Softmax puan algoritmasını, 3 seçim haklı lisans ilerlemesini, dikey `9:16` ekran düzenini (Sol: Tatlı Hızlandırma, Orta: Stamina + üzerinde `km/s` ve tempo bandı, Sağ: Kamçı), Arap (`48 -> 56-58 km/s`) ve İngiliz (`55 -> 64 km/s`) hız fiziğini, 3D anatomik at + formalı jokey modellerini, Web Audio ses efektlerini ve `tr-TR` canlı spikeri eksiksiz kodla.