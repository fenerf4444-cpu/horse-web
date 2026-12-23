# 🏇 TJK DERBİ ARENA 3D — MEGA PROMPT v3
**Dikey (9:16) Gerçekçi 3D At Yarışı Oyunu · Sen Jokeysin: Atı Yönlendir, Tempoyu Tut, Kazan, Daha İyi Atlara Bin**

**Hedef:** Google AI Studio → tek dosya `index.html` (HTML5 + CSS + ES Modules, Three.js `r160+`, GLTFLoader, SkeletonUtils, Web Audio API, Web Speech API, Pointer Events, Vibration API)
**Ekran:** Yalnız dikey 9:16 (mobil tam ekran; masaüstünde ortada 9:16 çerçeve, dışı bulanık).
**Not:** Oyunda **gerçek para / gerçek bahis yok**. Yalnız sanal puan (XP/PTS) vardır.

---

## 🧭 0. AI STUDIO İÇİN ÇALIŞMA KURALLARI (ÖNCE OKU)

1. Çıktı **tek, eksiksiz, çalışmaya hazır `index.html`** olsun. "TODO", yarım fonksiyon, sahte placeholder yok.
2. Kod bölümlere ayrılsın: `CONFIG`, `DATA`, `ALGO`, `PROGRESSION`, `SIM`, `INPUT`, `RENDER3D`, `AUDIO`, `ANNOUNCER`, `UI`, `GAME FLOW`.
3. **Her dış kaynağın yedeği olsun** (model, ses, veri). İnternet olmasa bile oyun açılıp oynanmalı.
4. Menüler **sade ve hızlı** olsun: Ana Menü → Hipodromlar → Koşular → Binek Seçimi → Yarış → Sonuç. **"Atlar" ve "Jokeyler" gibi ayrı sekmeler/menüler YOK.** Oyuncu zaten jokeydir; at, koşu için seçilir.
5. Görsel hedef: **mobil oyun kalitesinde sinematik 3D** (bkz. Bölüm 10). Düz renkli kutu, basit "çubuk bacaklı at" ve düz menü kabul edilmez.
6. Mobilde 60 FPS hedefi; düşük cihazda otomatik kalite düşürme (Bölüm 10.6).

---

## 🎮 1. OYUNUN FİKRİ (ÖZET)

Gerçek TJK bülteninden gelen verilerle çalışan bir **jokey kariyer oyunu**:

1. Ana menüden **tarih** seçilir.
2. O günün **hipodromları** açılır (İstanbul, Ankara, İzmir, Adana, Bursa, Kocaeli…).
3. Seçilen hipodromun **koşuları** listelenir; her koşunun **mesafesi, pist türü (çim/kum/sentetik), şehri, at ırkı (Arap/İngiliz), grubu** gösterilir.
4. Oyuncu bir **koşu** seçer. O koşuda yarışan **gerçek atlar** vardır; her atın **algoritma puanı** (veriden hesaplanır) bellidir.
5. Oyuncu **binek (at) seçer** veya **rastgele** bir ata biner. Seçim özgürlüğü **ilerlemeye** bağlıdır (Bölüm 4–5).
6. Oyuncu yarış boyunca atı **jokey gibi yönlendirir**: tempoyu tutar, staminayı yönetir, doğru anda kamçılar, kulvar değiştirir.
7. Kazanılan **puanlar** oyuncunun **lisans seviyesini** yükseltir; seviye arttıkça **daha güçlü ve favori atlara binme özgürlüğü** açılır.

> **Çekirdek his:** Zayıf bir atla kazanmak = büyük puan ve sürpriz. Favori ata binmek = kazanma beklentisi yüksek ama onu hak etmek için çok yarış kazanmak gerekir.

---

## 🧱 2. EKRAN AKIŞI VE MENÜLER

**Genel stil:** Koyu lacivert zemin, altın vurgu (`#F5C451`), cam efektli yarı saydam paneller, neon mavi (`#38BDF8`) vurgu. Başlık fontu: *Barlow Condensed* (kalın italik), gövde: *Inter* (Google Fonts, yedek `system-ui`). Menü arka planında **canlı 3D sahne** (gün batımı/projektör altında yavaş çekimde koşan at, toz ve çim partikülleri; menüde 30 FPS).

### Ekran 1 — Ana Menü
- Logo **TJK DERBİ ARENA 3D**, tarih seçici (‹ BUGÜN ›), **YARIŞA GİR** (büyük altın buton).
- Üstte: **Lisans seviyesi + ilerleme halkası**, **PTS**, **Galibiyet sayısı**, **Seri**, ayarlar (⚙).
- Alt: yalnız **Ayarlar** (ses, spiker, titreşim, kalite, zorluk). Sekme çubuğu yok.

### Ekran 2 — Günün Hipodromları
- Seçilen tarihte program olan hipodromlar **kartlarla** listelenir: şehir, **pist tipi (Çim/Kum/Sentetik)**, **Gündüz/Gece**, koşu sayısı, ilk koşu saati.
- Kartta o hipodromun **görsel kimliği** (basit 3D/CSS sahne küçük resmi: tribün silüeti, pist rengi).

### Ekran 3 — Koşular
- Seçilen hipodromun koşuları dikey liste: `1. Koşu · 1400 m · Kum · İngiliz · Grup 2 · 12 at`.
- Her koşu kartında: mesafe, pist, ırk, grup, **at sayısı**, **sana açık binek sayısı** (kilitli/açık), **ödül çarpanı** (zorluk).

### Ekran 4 — Binek Seçimi (Bölüm 5'teki 3 haklı sistem)
- Üstte koşu özeti. Ortada **sana açık atların kartları** (kaydırmalı): at adı, numara, forma rengi, yaş, kilo, son 6, **Güç Puanı (0–100) barı**, **kazanma ihtimali %**, **risk etiketi** (`FAVORİ`/`DENGELİ`/`SÜRPRİZ`), **tahmini koşu stili** (`KAÇAK`/`ORTA`/`BEKLEME`).
- **Kilitli atlar** (seviye yetmiyor) gri + kilit simgesi + "Açmak için: Seviye 4" yazısı. Oyuncu hedefi görür, motive olur.
- Alt: **SEÇİM HAKKI ●●●**, **YENİLE**, **RASTGELE AT**, **BİN / START AL**.

### Ekran 5 — Start Kutusu
- Seçilen atın **yakın çekim 3D** görünümü (jokey forması, at nefesi, start kutusu, gece ışıkları), **3-2-1** geri sayım, **start zili**, kapı açılışı + kamera sarsıntısı.
- İlk 3 yarışta **mini eğitim kartı**: sol tuş = tatlı hızlanma, sağ tuş = kamçı, alt çubuk = stamina + tempo.
- **"İyi Çıkış" mini testi:** Kapı açılırken doğru anda sol tuşa dokunma → ilk 200 m bonusu.

### Ekran 6 — Yarış (HUD: Bölüm 6)

### Ekran 7 — Foto-Finiş ve Sonuç
- Fotofiniş **ağır çekim**, karar bekleme (1.2 sn), sıralama listesi (oyuncunun atı vurgulu), **kazanılan XP/PTS** dökümü (derece, zorluk çarpanı, tempo bonusu, sürpriz bonusu), **seviye atlama animasyonu**, **yeni açılan atlar** bildirimi. Butonlar: `TEKRAR OYNA` / `KOŞULARA DÖN`.

---

## 🧮 3. VERİ VE ALGORİTMA PUANI (TJK VERİSİNDEN)

### 3.1 Veri Modeli
```js
Horse = { no, ad, yas, irk:"ARAP"|"INGILIZ", don:"DORU"|"YAGIZ"|"KIR"|"AL"|"KULA",
          jokey, antrenor, kilo, kgs, hp, start, son6:"1 3 2 5 1 4",
          ekuri:{ ana:"#ef4444", ikinci:"#3b82f6", desen:"cizgili"|"kareli"|"duz"|"haclı"|"yildizli" } }
Race  = { no, mesafe, pist:"CIM"|"KUM"|"SENTETIK", cins, grup, ikramiye, atlar:[Horse] }
Track = { ad, sehir, gece:boolean, kosular:[Race] }
```
- Veri: `fetch('/api/program?date=YYYY-MM-DD')` (mevcut Python sunucu). **Başarısızsa** gerçekçi Türkçe at/jokey isimli **mock veri** (3 hipodrom × 6 koşu × 8–14 at) üret. Tek adaptör: `DATA.load()`.
- **Her atın forması (ekürisi) veriden gelir** ve 3D jokey üzerinde birebir kaplanır (Bölüm 10.3).

### 3.2 14 Faktörlü Güç Puanı
Faktörler: `hp`, son6 ortalaması, son6 trendi, kilo farkı, kgs (dinlenme günü), kulvar avantajı (mesafeye göre), jokey başarısı, antrenör başarısı, mesafe uygunluğu, pist uygunluğu, yaş eğrisi, ırk/don katsayısı, koşu stili uyumu, form volatilitesi.

```js
score_i = Σ w_k * z_ik                     // Z-skor, koşu içi normalize
power_i = round(100 * sigmoid(score_i))    // 0–100 güç puanı (UI'da bar)
p_i     = softmax(score_i / T)             // kazanma olasılığı, T = 0.8–1.4
rank_i  = percentile(power_i, tüm_atlar)   // koşu içi yüzdelik dilim (0–100)
```
Her at için türet: `baseSpeed`, `stamina(0–100)`, `sprintBurst`, `ritim` (tempo toleransı), `stil` (`KAÇAK`/`ORTA`/`BEKLEME`), `volatilite`.

### 3.3 "Günün Formu" (gizli sürpriz terimi)
Yarış başında her ata `dayForm ~ N(0, σ_i)` (σ = volatilite) atanır → **favori her zaman kazanmaz**. Kalibrasyon: favoriler ≈ %30–35, ikinci favoriler ≈ %20, outsiderler ≈ %2–6. `?sim=1000` ile konsola `console.table` olarak 1000 yarışlık dağılım yazdır.

---

## 🏅 4. İLERLEME VE BİNEK KİLİT SİSTEMİ (OYUNUN MOTORU)

Oyuncunun **lisans seviyesi** hangi atlara binebileceğini belirler. Seviye; **galibiyet sayısı** ve **XP** ile yükselir. **Başlangıçta yalnız ortalama atlara binilir.**

| Seviye | Ad | Açılış şartı | Binebileceğin atlar (koşu içi güç yüzdeliği) | Zorluk |
|---|---|---|---|---|
| 1 | Çırak | Başlangıç | **%35–65** (ortalama) | Geniş tempo bandı |
| 2 | Stajyer | 3 galibiyet **ve** 600 XP | %25–75 | Normal |
| 3 | Jokey | 10 galibiyet **ve** 2.000 XP | %15–85 | Normal+ |
| 4 | Usta | 25 galibiyet **ve** 6.000 XP | %10–92 | Dar bant |
| 5 | Şampiyon | 50 galibiyet **ve** 15.000 XP | **%5–100 (favoriler dahil)** | Dar bant + hızlı bant kayması |

- **Çok favori atlara (üst %8) binmek için gerçekten çok yarış kazanmak gerekir.** Kilitli favoriler seçim ekranında **görünür ama kilitli** olur.
- **Grup yarışları** (Grup 1/2/3) ek kilit: Grup 3 → Seviye 3, Grup 2 → Seviye 4, Grup 1 → Seviye 5.
- **Seviye düşmez**; ancak **Seri** (üst üste kazanma) bonus çarpan verir (`x1.1 → x1.5`).
- **Sezon sıfırlama yok;** kayıt `localStorage` (`SaveManager`).

### 4.1 Puan (XP) Formülü
```
dereceXP   = {1:100, 2:60, 3:40, 4:25, 5:15, diğer:5}
zorluk     = clamp( ortalamaRakipGuc / seninAtinGucu , 0.7, 2.2 )   // zayıf atla kazanırsan ↑
tempoBonus = 0..+25%   // Tempo Skoru'na göre
surpriz    = +%50      // kazanılan atın kazanma ihtimali < %8 ise
rastgeleAt = +%15      // "Rastgele At" seçeneğiyle binildiyse (risk bonusu)
seri       = 1.0..1.5
XP = dereceXP * zorluk * (1 + tempoBonus + surpriz + rastgeleAt) * seri
```
PTS = XP'nin kozmetik/başarım para birimi (rozet, tema); seviye XP + galibiyetle ilerler.

### 4.2 Rozetler / Başarımlar
"Ağır Top" (kazanma ihtimali <%5 atla kazan), "Metronom" (yarışın %90'ını tempo bandında geç), "Fotofiniş Ustası", "Kapalı Koridor" (boxed-in'den çıkıp kazan), "Hat-trick" (3 üst üste), "Hipodrom Turu" (6 farklı hipodromda kazan).

---

## 🎲 5. BİNEK SEÇİMİ: 3 SEÇİM HAKKI SİSTEMİ

Amaç: oyuncuya seçim özgürlüğü ver ama sınırlı ve heyecanlı tut.

1. Koşu seçilince oyuncunun seviyesine **uygun atlardan** (Bölüm 4 yüzdelik aralığı) algoritma **3 aday at** sunar.
2. Oyuncu adaylardan **birini seçip biner** → "SEÇİM HAKKI" harcanmaz.
3. Beğenmezse **YENİLE** der: yeni 3 aday gelir, **1 hak harcanır** (toplam **3 hak**: ●●●).
4. **Haklar bitince** (3. yenilemeden sonra) **algoritma** koşunun **ortalama** (oyuncu seviyesinin orta yüzdeliği) bir atını **otomatik atar**.
5. **RASTGELE AT** butonu: koşudaki **seviyene açık** havuzdan rastgele bir at (hak harcamaz) + **XP bonusu** (+%15).
6. `CONFIG.PICK_RIGHTS = 3` ve `CONFIG.CANDIDATES = 3` değiştirilebilir parametreler olsun.
7. Seçim ekranında her adayın **güç barı, kazanma %, stil, risk etiketi** ve **"ipucu" satırı** ("Son düzlükte güçlü, tempoyu erken yakma") görünür.

---

## 📱 6. YARIŞ EKRANI (DİKEY 9:16) — KONTROL VE HUD

**Kontroller başparmak erişimine göredir:**

| Konum | Öğe | Davranış |
|---|---|---|
| **SOL ALT** | **TATLI HIZLANDIRMA** (basılı tut) | Atı **ürkütmeden**, boyun uzatarak **kademeli** hızlandırır. Bırakınca at tempo hızına yavaşça döner. Virajda yer tutmak ve staminayı idareli kullanmak içindir. |
| **SAĞ ALT** | **KAMÇI** (dokun) | Ani hız patlaması. **5 hak**, **cooldown 1.6 sn**. Son 400 m'de maksimum etki. Erken tüketirsen at **son 100 m'de kesilir**. |
| **ALT ORTA** | **STAMİNA ÇUBUĞU** + üstünde **anlık hız (km/s)** | Yeşil→sarı→kırmızı stamina barı; barın hemen üstünde dijital takometre `55 km/s` ve **tempo etiketi** (`Tutarak / Normal / Tatlı Tempo / Maksimum Sprint`). Takometrenin yanında **hedef tempo bandı** göstergesi (yeşil aralık). |
| **Ekranın her yeri** | **Sağa/sola kaydırma** (swipe) | Kulvar değiştirme (iç bariyer dibine sızma / boş koridora açılma). |

**Üst HUD (şeffaf cam):** sıra `3. / 12`, kalan mesafe `Kalan: 380 m`, ilk 4 sıralama (forma rengi + no + fark), dikey mini pist ilerleme çubuğu, **"SON 200 M"** mesafe tabelası.
**Alt altyazı:** canlı spiker metni.

---

## 🐎 7. YARIŞ FİZİĞİ, HIZ DİNAMİKLERİ VE TEMPO

> Hız birimi **km/s** (kilometre/saat). Gösterge, fizik ve spiker bu birimle çalışır.

### 7.1 Irka Göre Hız Aralıkları (SABİT, değiştirme)
| Faz | **ARAP** | **İNGİLİZ** |
|---|---|---|
| Start çıkışı (0–200 m) | **42–46** | **48–52** (patlayıcı) |
| **Son düzlüğe kadar (orta tempo)** | **ortalama 48** (47–49 bandı) | **ortalama 55** (54–56 bandı) |
| **Son düzlük (son 400 m)** | **56–58** | **64** (elit atlarda anlık **65**) |

**Atın algoritma puanı bu bantlar içindeki yerini belirler:**
```js
// score = power/100
orta   = lerp(ortaMin, ortaMax, score)     // Arap: 46.5→49.5  | İngiliz: 52.5→57
duzluk = lerp(duzMin,  duzMax,  score)     // Arap: 54→58.5    | İngiliz: 61→65
```
Ortalama (power≈50) at, **tam 48 / 55 km/s** ve **56–58 / 64 km/s** civarında koşar. Zayıf at bandın altında kalır, favori üstüne çıkar.

### 7.2 Koşu Senaryosu (Fazlar)
Yarış mesafeye göre 6–8 faza bölünür: **Start → İlk Viraj → Düzlük → İkinci Viraj → Son Viraj → Son Düzlük (400 m) → Bitiş (100 m)**. Her fazda **hedef tempo bandı** vardır (yeşil bant).

### 7.3 Tempo ve Stamina (Oynanış Çekirdeği)
- **Tatlı Hızlandırma** basılıyken `targetSpeed += ramp*dt`, bırakınca `targetSpeed -= decay*dt` (tek tık sıçraması yok).
- **Tempo bandında** (yeşil) kalmak: **ekonomik adım** → stamina tüketimi `×0.75`, **Tempo Skoru ↑**.
- Bandın **üstü** (kırmızı): stamina `×1.8`, at terler, nefes efekti. Bandın **altı**: pozisyon kaybı.
- **3 sn kesintisiz yeşil = FLOW:** +%0.6 hız, altın kenar parıltısı, ses perdesi ↑.
```js
drain = baseDrain * (v/vTarget)^2.2 * zoneMul * fatigueCurve(distRatio)
stamina -= drain*dt
if (stamina < 15) speedCap *= 0.92
if (stamina <= 0) speedCap *= 0.82     // son 100 m çöküşü
```

### 7.4 Kamçı
- Son 400 m'de kamçı butonunun etrafında **daralan halka**; halka dolarken dokunma: **MÜKEMMEL** (+%2.2 hız, 1.1 sn), **İYİ** (+%1.2), **ZAYIF** (+%0.4).
- 400 m'den **önce** kamçı: at ürker, Tempo Skoru düşer, stamina −8.
- Stamina < 15 iken kamçı etkisi zayıf (buton soluk).
- Kamçıda jokey sağ kol animasyonu + `whip` sesi + titreşim.

### 7.5 Oyuncu Etkisi (sınırlı ve adil)
Mükemmel tempo + doğru kamçı toplamda **en fazla +%3.5 hız**, kötü oynama **en fazla −%4**. Böylece **algoritma baskındır; beceri fark yaratır**. **Lastik bant (rubber-band) YOK.**

### 7.6 Yapay Zeka Rakipler
```js
v_i = clamp( baseSpeed_i * phaseMul[stil][faz] * max(0.78, stamina_i/staminaMax_i)
             * (1 + dayForm_i) * trafficPenalty_i + perlin(t)*volatilite_i*0.012, vMin, vMax_irk )
```
- **KAÇAK:** startla liderliği alır, tempoyu dikte eder; stamina yüksekse korur, düşükse son 300 m'de yakalanır.
- **BEKLEME:** geride gider, son viraj çıkışında **dış kulvardan** sprinte kalkar.
- **Trafik / Boxed-in:** önü ve yanı kapalı at hız keser; oyuncu **kulvar değiştirerek** boşluk bulmalı.
- Yapay zeka atlar da kulvar değiştirir; üst üste binme yok (min yanal mesafe 0.9 birim).

---

## 🎨 8. SENARYO VE HEYECAN TASARIMI

- **Kamera dramaturjisi:** start → geniş açı; yarış → atın sağrısı arkasından hafif çapraz takip; **son 200 m** → alçak kahraman açısı, FOV 60→72, kenarlarda hız çizgileri; **fotofiniş** → bullet-time (zaman ölçeği 0.25), çizgi hizası kamera.
- Tempo yeşildeyken kamera akıcı, kırmızıdayken hafif titreme.
- **Anlık olaylar** (altyazı + spiker + titreşim): "Boxed-in!", "Dış kulvardan atak!", "Lider yoruluyor!", "Sürpriz geliyor!".
- **Koşu tipleri:** *Kaçak liderli*, *Kapışmalı düzlük*, *Sürpriz bekleme atı*, *Kalabalık yarış (14 at)*.
- **Zayıf atla kazanma = büyük ekran kutlaması** ("SÜRPRİZ!" rozeti, konfeti, tribün tezahüratı), favoriyle kaybetmek = "Favori yenildi" spiker cümlesi.
- **Günlük hedefler:** "Bir sürpriz yap", "Tempo Skoru 80+", "3 farklı hipodromda yarış".

---

## 🖼️ 9. VARLIK KAYNAKLARI (GITHUB / AÇIK KAYNAK) VE YEDEKLER

> **Dürüst not:** three.js'in `Horse.glb` dosyası **düşük poligonlu, vertex-morph animasyonlu bir demo modelidir**; sadece **yedek** olarak kullanılır. **Gerçekçi at/jokey kalitesi için lisansı uygun, iskeletli (rigged) bir `.glb` modeli oyuncu/geliştirici indirip `assets/models/` altına koymalıdır** (aşağıda). Kod **her iki durumu** da destekler.

### 9.1 Model Yükleme Sırası (at)
1. **Yerel gerçekçi model:** `assets/models/horse_race.glb` (iskeletli, koşu klibi içeren; **lisansı CC0/CC-BY olan** bir model — Sketchfab, CGTrader ücretsiz bölümü veya itch.io varlık paketlerinden indirilebilir; **lisansı mutlaka kontrol et ve kredisini Ayarlar → Hakkında'ya yaz**).
2. **Yedek 1 (internet):** three.js resmi `Horse.glb` (MIT):
   - `https://threejs.org/examples/models/gltf/Horse.glb`
   - `https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/Horse.glb`
   - `https://cdn.jsdelivr.net/gh/mrdoob/three.js@master/examples/models/gltf/Horse.glb`
3. **Yedek 2:** Yüksek detaylı **prosedürel at** (kasları belirgin gövde, `LatheGeometry`/`ExtrudeGeometry` boyun-kafa, 4 bacak × 3 eklem, yele/kuyruk şerit mesh'leri, sinüs dörtnala döngüsü).

### 9.2 Model Entegrasyon Kuralları
- Animasyonlu (skinned) modelleri çoğaltmak için **`SkeletonUtils.clone()`** kullan (düz `clone()` iskeleti bozar). Her at için **ayrı `AnimationMixer`**.
- **Klip eşleştirme tablosu:** `Gallop|Run|Canter|Trot|Walk|Idle` isimlerini bulup kullan; bulunamazsa ilk klip. `mixer.timeScale = speedKmh / 45` (hıza göre dörtnala sıklığı).
- Morph-target (Horse.glb) ve iskelet (skinned) için ayrı kod yolu.
- Model ölçeği ve yönü ilk yüklemede `Box3` ile normalize edilir (at boyu ≈ 2.4 birim, +Z ileri).
- Uzaktaki atlar için LOD: 25 m ötede mixer güncellemesi yarı frekans, gölge yok.
- **Jokey:** modelde yoksa **yüksek detaylı prosedürel jokey** (Bölüm 10.3).

### 9.3 Referans Açık Kaynak Projeler (yalnız fikir/mimari; kod kopyalama yok, lisansları kontrol et)
- `mrdoob/three.js` → `examples/webgl_morphtargets_horse`, `GLTFLoader`, `AnimationMixer`, `SkeletonUtils`.
- `rrutt/HorseRaceGame` → parametrik at fizyolojisi (çıkış, erken hız, geç hız, kapanış) fikri.
- `fkitsantas/Horse-Racing-Game-JavaScript` (GPL-3.0: **kod alma**) → at öznitelikleri/öngörülemez yarış konsepti.
- `Alperenkarslix/horseRace` (MIT) → canlı sıralama arayüz akışı.
Hiçbir repo bağımlılığı **zorunlu** değildir; tüm mantık kendi kodunla yazılır.

---

## 🎨 10. GÖRSEL KALİTE: ANATOMİ, DOKU, JOKEY, PİST, IŞIK

### 10.1 Gerçekçi At Anatomisi ve Animasyon
- Oranlar: **bacak/gövde oranı, geniş göğüs, belirgin omuz ve sağrı kasları, ince bilekler, kuru ve belirgin damarlı kafa**.
- Dörtnala döngüsü **3 vuruşlu + havada kalma (suspension)** evresi; **boyun salınımı** (hızda öne uzanma), **burun delikleri ve kulaklar** hareketi, **kuyruk ve yele** rüzgârda dalgalanır (verlet/sinüs şerit).
- Hız ↔ animasyon eşleşmesi: `timeScale = speed/45`. Kamçıda **boyun uzatma**, yorgunlukta **baş sallama**.
- **Don renkleri:** Doru, Yağız, Kır, Al, Kula — PBR (`MeshStandardMaterial`), **normal/roughness haritaları** (modelde yoksa prosedürel `CanvasTexture` ile kıl dokusu).
- **Ter parlaması:** `roughness 0.55 → 0.30`, stamina düştükçe artan parlaklık ve kas/damar vurgusu (hafif `clearcoat`).

### 10.2 Gerçekçi Yüzey Dokuları
- **Çim pist:** şerit biçilmiş desen (`CanvasTexture` + `bumpMap`), mesafeye göre mipmap/anisotropy, toynak izi **decal**, her toynak darbesinde 3D **çim parçacıkları** (`InstancedMesh`).
- **Kum/Sentetik pist:** granüllü kum albedo + normal; öndeki atların arkasından **hacimsel toz bulutu** (sprite + yumuşak alfa), rüzgâra göre sürüklenme.
- **Bariyer (railing):** beyaz PVC, metal bağlantı detayı, yansıma.

### 10.3 Birebir Veri Uyumlu Jokey
- **Yarış pozisyonu:** eyere eğilmiş aerodinamik duruş (kalçalar yukarı, dizler kısa üzengide, sırt yatay), **dizginler elde**.
- **Üst (forma) ve kask:** veriden gelen `ekuri` renk/desenleriyle `CanvasTexture`: *çizgili, kareli, haç, yıldız, halka kollu*. Kask rengi `ekuri.ikinci`. **Sırt/göğüs numarası** ve **eyer örtüsünde at numarası** (kulvar/at numarası, örtü rengi standart numara rengi).
- Detaylar: gözlük (kasket üstünde), eldiven, **çizme (siyah, parlak)**, **beyaz pantolon**, **kamçı** (sağ elde).
- **Animasyon:** dörtnalayla senkron **hafif yukarı-aşağı ve öne-arkaya** salınım (jokey atın ritmine uyar), **kamçı sallama** (sağ kol açılı hareket), tempo FLOW'da **daha sakin/stabil**, yorgunlukta daha ağır.
- Jokeyin **kimliği** (isim) sonuç ekranı ve spiker cümlelerinde veriden gelir.

### 10.4 Pist ve Ortam
- Oval/düzlük geçişli hipodrom; **iç/dış bariyer**, **tribün kompleksi** (instanced seyirci, dalga animasyonu), **mesafe levhaları** (1000/800/600/400/200 m), **damalı foto-finiş hattı** ve foto-finiş kulesi.
- **Gündüz/gün batımı/gece**: gradient gökyüzü shader, **gece yarışında** `SpotLight` projektör direkleri + hafif `FogExp2`, projektör ışık hüzmeleri (additive stożek mesh).
- **Gölgeler:** atın ve jokeyin pist üzerine yumuşak gölgesi (mobilde tek `DirectionalLight` + küçük shadow map).
- **Post-işlem (hafif):** ACES tone mapping, vignette, hız çizgileri, hafif bloom (mobilde kapalı), kamera **derinlik bulanıklığı yalnızca fotofinişte**.

### 10.5 Kamera
Start geniş → atın sağrısı arkasından takip (FOV hızla artar) → son 200 m alçak kahraman açısı → fotofiniş bullet-time. Kamera **spring-damper** ile yumuşatılır; ani sıçrama yok.

### 10.6 Mobil Performans
- `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`, düşük cihazda 1.25.
- **Dinamik kalite:** son 60 karenin ortalaması 50 FPS altına inerse `quality--` (gölge kapat → partikül yarıya → seyirci azalt → piksel oranı düşür); toparlanınca yavaşça yükselt.
- Nesne havuzu (partikül, ses düğümleri), render döngüsünde yeni nesne yok. `visibilitychange` ile yarışı duraklat ve sesi sustur.
- Yüklemede ilerleme çubuğu + "Model yüklenemedi, yedek moda geçildi" bilgisi.

---

## 🔊 11. SES TASARIMI (GERÇEK SES + SENTEZ YEDEĞİ)

**Gerçek örneklenmiş (sample) sesler** `assets/audio/` klasöründen yüklenir; **dosya yoksa** otomatik **Web Audio sentezi** devreye girer. Her ses bağımsız yüklenir (biri başarısız olursa diğerleri çalışır).

| Ses | Önerilen CC0/serbest kaynak | Dosya adı |
|---|---|---|
| Menü tık/onay/geri | Kenney **Interface Sounds** / **UI Audio** (kenney.nl, CC0) | `ui_click.ogg`, `ui_confirm.ogg`, `ui_back.ogg` |
| Seviye atlama / ödül jingle | Kenney **Music Jingles**, **Casino Audio** (CC0) | `levelup.ogg`, `win_jingle.ogg`, `coin.ogg` |
| Start kapısı, metal çarpma | Kenney **RPG Audio** (CC0, opengameart.org) | `gate_clank.ogg`, `thud.ogg` |
| **Dörtnala nal sesi** (çim/kum), **kamçı**, **tribün uğultusu ve tezahürat**, **start zili** | OpenGameArt.org / Freesound.org / Pixabay Sound Effects — **yalnız CC0 veya atıfsız (no attribution) lisanslı** olanı seç | `hoof_turf_loop.ogg`, `hoof_sand_loop.ogg`, `whip.ogg`, `crowd_loop.ogg`, `crowd_cheer.ogg`, `bell.ogg` |

> Bu kaynaklar tarayıcıdan doğrudan hotlink için güvenilir değildir (indirme sayfası/CORS). Dosyaları **indirip `assets/audio/` altına koy**; Kenney, OpenGameArt ve Freesound'dan indirdiklerinin **lisansını kontrol et** ve **Ayarlar → Hakkında**'da kredi ver.

**Davranış:**
- **Nal sesi:** 4 zamanlı ritim, **BPM = f(km/s)** (45 km/s ≈ 140 BPM → 64 km/s ≈ 185 BPM); çim pistte tok, kumda hışırtılı; **at sayısına göre katmanlanır** (yakın atlar yüksek, uzaktakiler alçak; 3D konumlu `PannerNode`).
- **Tribün:** yarış başında düşük, son 400 m'de ↑, fotofinişte tezahürat patlaması (`crowd_cheer`), sürpriz/final anında **kalabalık nidası**.
- **Kamçı:** keskin kırbaç + hafif nefes; Mükemmel zamanlamada ek "tık".
- **Tempo bandına giriş/çıkış:** yumuşak yükselen/düşen ton.
- **Kalp atışı:** son 200 m'de düşük frekanslı vuruş, stamina kırmızıdayken hızlanır.
- **Nefes:** at hızlandıkça nefes sesi artar.
- Ana ses / Efekt / Spiker / Titreşim ayrı kaydırıcılar (`localStorage`).
- **Autoplay kilidi:** ilk dokunuşta `AudioContext.resume()`; iOS için "Dokun ve başla" ekranı.

**Sentez yedekleri:** nal = gürültü patlaması + low-pass (çim 250 Hz, kum 1.2 kHz) + 70→40 Hz sinüs vuruşu; kamçı = 40 ms high-pass gürültü + 3 kHz→400 Hz süpürme; zil = 880/1320 Hz sinüs 0.6 sn; tribün = pembe gürültü + bandpass 600–1200 Hz.

---

## 🎙️ 12. CANLI TÜRKÇE SPİKER (Web Speech + ALTYAZI)

- `speechSynthesis` ile **`tr-TR`** sesi (`getVoices()` yüklenince; yedek: `tr` içeren ilk ses; yoksa yalnız altyazı). Cümleler **kuyruğa alınır**, öncelikli olaylar (son düzlük, finiş) kuyruğu keser; aynı anda tek cümle. `rate` 1.0→1.35 ve `pitch` 1.0→1.15 yarış heyecanına göre artar.
- Spiker **yarışın gerçek durumundan** beslenir (sıralama, fark, mesafe, kamçı, tempo, sürpriz): her şablon 3–5 varyasyonlu.
  - *Start:* "Start verildi ve koşu başladı! İç kulvardan [At] iyi çıkış yaptı!"
  - *Orta:* "[Mesafe] metre kala liderlik [At]'ta, hemen dışında [At] takipte!"
  - *Oyuncu atı:* "[Oyuncu Atı], [Jokey] yönetiminde müthiş bir ritimle gidiyor!"
  - *Kapanma:* "[Oyuncu Atı] kapanmış durumda, bir boşluk arıyor!"
  - *Son düzlük:* "Son viraj dönüldü! Dış kulvardan [At] müthiş bir sprintle geliyor!"
  - *Finiş:* "Son yüz metre! Nefes nefese bir mücadele! Çizgiye doğru [Kazanan] yarışı kazanıyor!"
  - *Sürpriz:* "İnanılmaz! Ağır top [At] favorileri geride bırakıyor!"
- Her cümle aynı anda **alt altyazı kutusunda** görünür (3–4 sn).

---

## 📲 13. KUSURSUZ DOKUNMATİK (ZORUNLU)

1. Yalnız **Pointer Events**; `touch-action:none`, `user-select:none`. **Çoklu dokunma** tam destek: sol başparmak tatlı hızlanma + sağ başparmak kamçı + kaydırma aynı anda.
2. **Hit area ≥ 72×72 px**; `safe-area-inset-bottom` ile korunur.
3. `setPointerCapture`; `pointercancel` ve `visibilitychange` olayında tüm giriş sıfırlanır (takılı tuş olmaz).
4. **<16 ms** görsel geri bildirim (ölçek 0.94, parıltı, ses). Girişler `requestAnimationFrame` içinde işlenir.
5. **Giriş tamponu:** Kamçı dokunuşu cooldown bitmeden 150 ms içindeyse sıraya alınır.
6. **Swipe:** eşik 28 px veya 0.5 px/ms; dikey bileşen yatayın %60'ını geçerse sayılmaz; arka arkaya swipe'lar tamponlanır.
7. **Kademeli basma:** süre + (varsa) `pressure`; tek tık sıçraması yok.
8. **Haptics:** tempo yeşile girince 8 ms, kamçı 18 ms, mükemmel kamçı 25 ms, finiş 60 ms (ayarlardan kapatılır).
9. Pull-to-refresh, çift dokunma zoom, bağlam menüsü, iOS elastik kaydırma kapalı (`overscroll-behavior:none`, `user-scalable=no`).
10. `?debug=1`: dokunma noktaları ve giriş gecikmesi (ms) overlay'i.

---

## 🧱 14. KOD MİMARİSİ VE KABUL KRİTERLERİ

**Modüller:** `Game` (state machine: `MENU → TRACKS → RACES → PICK → GATE → RACING → PHOTO_FINISH → RESULTS`), `DataService`, `AlgoEngine`, `Progression` (lisans, XP, kilitler), `PickSystem` (3 hak), `RaceSim` (sabit adım 60 Hz fizik, render ayrık), `InputManager`, `StaminaModel`, `HorseFactory` (GLB + prosedürel yedek), `JockeyFactory`, `TrackBuilder`, `CameraRig`, `ParticleSystem`, `SoundManager`, `Announcer`, `UIManager`, `SaveManager`.

**Kabul kriterleri (hepsi çalışmalı):**
- [ ] İnternet yokken menü → hipodrom → koşu → binek seçimi → yarış → sonuç akışı oynanır.
- [ ] Hipodrom, mesafe, pist, ırk ve şehir bilgisi koşuyu gerçekten etkiler (pist dokusu, ses, hız eğrisi).
- [ ] Başlangıçta yalnız **ortalama (yüzdelik %35–65)** atlara binilir; kilitli atlar görünür ama seçilemez.
- [ ] **3 seçim hakkı** çalışır; haklar bitince algoritma otomatik at atar; `RASTGELE AT` bonus verir.
- [ ] Galibiyet/XP seviyeyi yükseltir ve **yeni atları açar** (Bölüm 4 tablosu).
- [ ] Arap: orta **48**, düzlük **56–58**; İngiliz: orta **55**, düzlük **64 (65)** km/s doğrulanır (konsolda yarış özeti).
- [ ] Sol tuş kademeli hızlandırır, sağ tuş zamanlı kamçı verir (5 hak, cooldown, halka); alt ortada stamina + km/s + tempo etiketi.
- [ ] Jokey forması **veriden** (renk/desen/numara) kaplanır; her atın forması farklıdır.
- [ ] Gerçek örnek ses dosyaları varsa çalar, yoksa sentez çalışır; spiker `tr-TR` konuşur veya yalnız altyazı gösterir.
- [ ] 360×640 telefonda taşma yok; FPS düşünce otomatik kalite düşer.
- [ ] Konsolda hata yok; her `fetch`/`load` `try/catch` içinde.

---

## 💻 15. AI STUDIO'YA VERİLECEK KESİN TALİMAT (SON)

> Yukarıdaki spesifikasyona göre **tek dosyalık, tam çalışır, üretim kalitesinde** `index.html` üret.
> 1. **Akış:** Ana Menü → Günün Hipodromları → Koşular → Binek Seçimi (3 seçim hakkı) → Start → Yarış → Sonuç. Ayrı "Atlar/Jokeyler" menüsü **yok**.
> 2. **İlerleme:** Lisans seviyesi + galibiyet/XP ile atların kilidi açılır; başlangıçta yalnız ortalama atlar; favoriler en yüksek seviyede.
> 3. **Yarış:** Sol *Tatlı Hızlandırma* (basılı tut), sağ *Kamçı*, alt orta *Stamina + km/s + tempo bandı*, kaydırma ile kulvar. Arap orta 48 / düzlük 56–58; İngiliz orta 55 / düzlük 64 km/s; hızlar atın algoritma puanına göre şekillenir.
> 4. **Görsel:** Gerçekçi at anatomisi ve dörtnala, PBR don renkleri, ter parlaması, veriden gelen formalı gerçekçi jokey, gerçekçi çim/kum dokuları ve partiküller, sinematik kamera.
> 5. **Ses:** Gerçek sample sesler (nal, kamçı, tribün, start zili, UI) + Web Audio yedekleri; `tr-TR` canlı spiker ve altyazı.
> 6. **Dokunmatik:** Pointer Events, çoklu dokunma, giriş tamponu, haptics, takılı tuş yok.
> 7. Her dış kaynak için yedek; kod bölümlere ayrılmış ve eksiksiz olsun.

---

### 📝 Entegrasyon Notu
Python sunucundaki `HTML_APP = r"""..."""` içine üretilen HTML'i yapıştır; `DATA.load()` endpoint adresini sunucunun gerçek bülten uç noktasına göre güncelle. Model ve ses dosyalarını `assets/` altına koyup sunucudan statik servis et.

### ⚖️ Lisans / Kredi
three.js ve `Horse.glb`: MIT. Kenney.nl ses paketleri: CC0. İndirdiğin her model/ses için lisansı kontrol et; **Ayarlar → Hakkında**'da kaynak ve lisansı listele.
