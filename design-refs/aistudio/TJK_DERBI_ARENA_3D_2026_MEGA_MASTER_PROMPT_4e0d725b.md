# TJK DERBİ ARENA 3D — 2026 MEGA MASTER PROMPT
## Gallop Racer ruhunda, TJK resmî yarış verileriyle beslenen, mobil öncelikli 3D jokey kariyer oyunu

**Sürüm:** 2026.12 — Birleştirilmiş ana ürün ve yazılım spesifikasyonu  
**Hedef:** Google AI Studio / Gemini ile üretilecek, tarayıcıda çalışacak ve Capacitor ile Android APK'ya paketlenecek yüksek kaliteli mobil oyun  
**Ana teknoloji:** TypeScript, Three.js, WebGL2, Web Audio API, Web Workers, Vite, Capacitor; Blender tabanlı profesyonel 3D varlık üretim hattı  
**Oyun türü:** Gerçek TJK günlük programından seçilen koşularda jokeylik yaptığın, yarış fiziği ve kariyer gelişimi üzerine kurulu 3D at yarışı  
**Referans hissi:** Gallop Racer'ın yarış içi kararları ve kariyer ilerlemesi; hiçbir oyunun kodu, markası, modeli, arayüzü veya sesi kopyalanmayacak. Tüm marka, UI, karakter, pist ve ses tasarımları özgün olacak.

---

# 0. AI KODLAMA AJANI İÇİN EN ÖNEMLİ TALİMAT

Sen kıdemli oyun yönetmeni, teknik oyun tasarımcısı, Three.js/WebGL mühendisi, fizik simülasyonu mühendisi, veri mühendisi, UI/UX tasarımcısı ve Blender teknik sanatçısısın. Bu belgeyi fikir listesi gibi değil, uygulanabilir ürün gereksinimi ve teknik sözleşme olarak ele al.

## 0.1 Üretim ilkeleri

1. Önce çalışan dikey dilim (vertical slice) üret: **Tarih → Şehir/Hipodrom → O günün koşuları → Koşu bülteni → Binek seçimi → Start → 3D yarış → Foto-finiş → Sonuç → Kariyer ödülü**.
2. Sonra hara, antrenman, ekipman, sezon, sosyal/rekabetçi mod ve gelişmiş görsel kaliteyi ekle.
3. Her aşamada gerçek çalışan kod üret. `TODO`, boş fonksiyon, sahte buton, çalışmayan sekme, yalnızca görsel maket veya "sonra eklenecek" bırakma.
4. Uygulamayı tek HTML dosyasına sıkıştırmak zorunda değilsin. Üretim kalitesinde modüler TypeScript/Vite mimarisi kullan. Google AI Studio'nun tek dosyalı önizleme sınırına takılırsa çalışan prototip için tek `index.html` adaptörü oluştur; gerçek ürün mimarisini modüler tut.
5. Simülasyon motoru DOM, React ve Three.js bilmemeli. Başsız test edilebilir saf TypeScript olmalı.
6. Oyun verisi ile görsel sunum ayrılmalı. TJK verisi doğrudan oyun fiziğine kontrolsüz bağlanmamalı; normalize edilmiş domain modelleri üzerinden ilerlemeli.
7. Gerçek para, gerçek bahis, kupon, bahis yatırma veya ödeme sistemi oluşturma. AGF ve ganyan yalnızca yarış analizinde bilgi alanı olarak gösterilir; oyunda bahis oynanmaz. Ödüller XP ve sanal PTS'dir.
8. Veri kaynağı, güncellik, eksik alan ve tahmin etiketi her zaman dürüstçe gösterilmelidir.
9. Dış kaynak yüklenemezse uygulama çökmemeli; yerel örnek veri, prosedürel 3D at, sentez ses ve çevrimdışı menü devreye girmeli.
10. Bütün ayarlanabilir oyun/fizik değerleri tek `CONFIG` katmanında tutulmalı. Gizli sabitler kodun içine serpiştirilmemeli.
11. Mobil öncelik: dikey 9:16 ana deneyim, yatay mod isteğe bağlı foto-finiş/tekrar izleme. 360×640, 390×844, 430×932 ve 800×360 boyutlarında taşma olmamalı.
12. Erişilebilirlik: renk dışında metin/ikonla durum bildir; dokunma hedefleri en az 56×56 CSS px; yazı ölçekleme ve yüksek kontrast desteği.
13. Oyuncunun gerçek becerisi sonucu etkiler ama atın gerçek performans verisini anlamsızlaştırmaz. Yapay zekâ rakipler de aynı fizik denklemlerini kullanır; gizli rubber-band/son anda hız hilesi yasaktır.
14. Her özellik için test, hata durumu ve kabul kriteri yaz. Sadece "güzel görünüyor" başarı sayılmaz.

## 0.2 Kaynak dosyalardan birleştirilen tasarım kararları

- v2'den: tempo kadranı, ideal tempo bandı, stamina yönetimi, doğru kamçı zamanlaması, gerçek ses + Web Audio sentez yedeği.
- v3'ten: tarih ve hipodrom seçimi, koşu listesi, üç adaylı binek seçimi, lisans/XP ilerlemesi, jokey kariyeri, 3D HUD ve foto-finiş.
- v4'ten: 120 Hz sabit fizik adımı, deterministik seed, tick damgalı input, pist-fizik uyumu, stride tabanlı animasyon/ses, eküri-forma kavramının düzeltilmesi, kalibrasyon ve başsız testler.
- v6'dan: modüler motor, gelişmiş at ve pist simülasyonu, 4 koşu stili, start kapısı, çift ibreli hız/tempo göstergesi, sol/sağ kamçı, hara ve emeklilik/çiftleştirme opsiyonu, kalite kademeleri ve aşamalı üretim.

**Çakışma çözüm kuralı:** Daha yeni ve fiziksel olarak daha tutarlı olan v4/v6 kararları önceliklidir. Örneğin fizik 120 Hz'dir; eküri aynı sahibin at grubudur, jokey forması değildir; toynak sesi animasyon/fizik adım olayından tetiklenir. v2'deki gerçek bahis benzeri ödül akışı kullanılmaz.

---

# 1. ÜRÜN VİZYONU VE ÇEKİRDEK OYUN DÖNGÜSÜ

Oyuncu bir jokey olarak kariyerine çırak seviyesinde başlar. Her oyun oturumunda önce yarış tarihini seçer. Ardından TJK programında o gün gerçekten koşu bulunan şehir/hipodromlar listelenir. Oyuncu bir hipodrom seçer, o hipodromun günlük koşu bülteni açılır ve koşulardan birini seçer. Seçilen koşunun atları, jokeyleri, kiloları, start numaraları, handikap puanları, son yarış performansları, AGF ve varsa ganyan verileri analiz edilir. Oyuncunun lisans seviyesine ve performans puanına uygun binek adayları açılır. Oyuncu bir ata biner, start kapısından çıkar ve yarışı doğrudan jokey gibi yönetir.

**Ana döngü:**

`Tarih seç → Günün şehirleri → Hipodrom seç → Koşu seç → Bülteni/atları incele → Binek seç → Start hazırlığı → Yarış → Foto-finiş → Sonuç → XP/PTS/itibar → Lisans ve beceri gelişimi → Yeni koşu`

Oyunun temel duygusu: **Atını tanı, yarışın temposunu oku, enerjiyi sakla, doğru kulvarı bul, son düzlükte doğru zamanda ata yüklen.**

## 1.1 Üç ayrı başarı metriği

Birbirine karıştırma:

- **Lisans seviyesi:** Kalıcı kariyer basamağı. Çırak → Apranti → Jokey → Kıdemli Jokey → Usta Jokey → Şampiyon. Normalde düşmez; yeni koşu sınıflarına ve daha güçlü at havuzuna erişim sağlar.
- **Jokey yetenek puanı / Rating:** Oyuncunun son yarış performansından etkilenen canlı beceri derecesi. İyi sürüşte yükselir, hatalı tempo, erken kamçı, gereksiz kulvar değişimi ve kötü sonuçlarda düşebilir. Kullanıcının "iyi/kötü jokey" niteliği bu puanla görünür.
- **XP / PTS:** XP lisans ilerlemesini; PTS kozmetik, forma, ahır ve oyun içi geliştirmeleri açar. Gerçek para karşılığı yoktur.

Bu ayrım sayesinde oyuncu kalıcı lisansını kaybetmeden form düşüşü yaşayabilir; formunu toparlayarak yeniden yükselir.

## 1.2 Oyun modları

1. **Günün TJK Bülteni:** Gerçek günlük program verisiyle oynanan ana mod.
2. **Jokey Kariyeri:** Haftalık/12 haftalık takvim, lisans sınavları, hedef yarışlar ve sezon puan tablosu. TJK günlük programına bağlı olmak zorunda değildir.
3. **Hızlı Yarış:** Irk, pist, mesafe, hava ve rakip seviyesi seçilerek prosedürel yarış.
4. **Hara / Kendi Atların:** Oyun içinde üretilen atlar, antrenman, kondisyon, emeklilik ve isteğe bağlı çiftleştirme. Gerçek TJK bülten atları satın alınamaz veya oyuncunun mülkü gibi gösterilemez.
5. **Tekrar / Hayalet:** Aynı seed ile yarış tekrarını oynat, kendi önceki sürüşünle kıyasla.
6. **Yerel VS (sonraki aşama):** Aynı cihazda iki oyuncu veya çevrimiçi eşleşme. Çevrimiçi mod için sunucu otoriter simülasyon gerekir; ilk sürümde şart değildir.

---

# 2. TJK VERİSİ: RESMÎ KAYNAK, ADAPTÖR VE GÜNCELLİK

## 2.1 Öncelikli kaynaklar

Ana kaynak Türkiye Jokey Kulübü'nün resmî yayınlarıdır:

- Resmî günlük yarış programı: https://www.tjk.org/TR/map/Info/Page/GunlukYarisProgrami
- Kurumsal yarış programı sayfası: https://www.tjk.org/TR/Kurumsal/Info/Page/GunlukYarisProgrami
- Resmî site: https://www.tjk.org/
- Resmî program PDF arşivi örnek alan adı: https://medya-cdn.tjk.org/resmiprogram/
- TJK PDF rapor arşivi örnek alan adı: https://medya-cdn.tjk.org/raporftp/TJKPDF/
- TJK site haritası / veri keşfi: https://www.tjk.org/TR/Kurumsal/Static/Page/SiteMap

TJK sayfasında günün hipodromları, koşu saatleri, koşu koşulları, at tablosu, AGF, ganyan, idman bilgileri ve PDF/Özet PDF/CSV bağlantıları görünebilir. Her alanın her tarih ve her yarış için mevcut olacağı varsayılmamalıdır.

**Önemli:** Herkese açık sayfanın bulunması, herkese açık ve kararlı bir JSON API bulunduğu anlamına gelmez. Kodlayıcı, belgelenmemiş bir API endpoint'i varmış gibi davranmayacak. Resmî sayfa HTML'si, sayfada sunulan CSV ve PDF bağlantıları üzerinden sunucu taraflı adaptör yazacak. TJK kullanım şartları, robots.txt, erişim sınırları ve telif koşulları kontrol edilecek. Erişim engeli aşılmayacak; CAPTCHA, oturum veya koruma mekanizması atlatılmayacak.

## 2.2 Önerilen veri mimarisi

İstemci doğrudan TJK'ya sık sık istek atmaz. Güvenli backend adaptörü kullan:

- `GET /api/v1/racing/dates`
- `GET /api/v1/racing/program?date=YYYY-MM-DD`
- `GET /api/v1/racing/tracks?date=YYYY-MM-DD`
- `GET /api/v1/racing/races?date=YYYY-MM-DD&trackId=...`
- `GET /api/v1/racing/race/:raceId`
- `GET /api/v1/racing/race/:raceId/analysis`
- `GET /api/v1/racing/results?date=YYYY-MM-DD&trackId=...`
- `GET /api/v1/system/data-status`

Bunlar **oyunun kendi backend endpoint'leridir**, TJK'nın resmî API adresleri değildir.

Backend modülleri:

- `TJKSourceDiscovery`: Resmî sayfadan tarih ve hipodrom bağlantılarını keşfet.
- `TJKHtmlAdapter`: HTML tablo ve başlıklarını parse et.
- `TJKCsvAdapter`: Sayfanın sunduğu CSV varsa onu kullan.
- `TJKPdfAdapter`: PDF yedeği; metin katmanı için `pdfplumber`/`pypdf`, gerektiğinde OCR. PDF indirme ve parse işi istemcide değil sunucuda yapılmalı.
- `TJKNormalizer`: Alan adlarını standart domain modeline dönüştür.
- `TJKCache`: Gün, hipodrom ve koşu bazlı cache.
- `TJKFreshnessMonitor`: Son başarılı çekim, veri yaşı, hata ve kaynak URL bilgisini tut.
- `MockProvider`: Resmî kaynak erişilemezse açıkça "DEMO VERİSİ" etiketli test datası döndür.

Önerilen güncelleme sıklığı: program verisi için yarış gününde makul aralıklarla; AGF/ganyan gibi değişken alanlar için kaynakta güncelleme görülüyorsa daha sık ama oran sınırlı. Varsayılan başlangıç değerleri: program 15 dakika, AGF 2 dakika, sonuçlar 5 dakika. Bunlar TJK garantisi değildir; gerçek kaynak güncelleme davranışı ve kullanım koşulları test edilerek ayarlanır. Aynı içeriği tekrar indirme; ETag/Last-Modified varsa kullan. Exponential backoff uygula.

Her response metadata içersin:
`source`, `sourceUrl`, `fetchedAt`, `raceDate`, `dataAgeSeconds`, `isStale`, `isMock`, `parseWarnings[]`, `availableFields[]`.

## 2.3 Günlük şehir / hipodrom seçimi

Ana ekranda tarih seçici bulunur. Varsayılan tarih cihazın yerel günüdür. Tarih seçilince yalnız o tarihte programı bulunan hipodromlar gösterilir. Şehirleri sabit liste olarak gösterip koşu varmış gibi davranma.

Hipodrom kartı:
- Şehir ve hipodrom adı
- Günlük yarış günü numarası (kaynakta varsa)
- Gündüz/gece bilgisi (kaynakta varsa)
- Koşu sayısı
- İlk koşu saati
- Pist türleri ve pist durumu (kaynakta varsa)
- Hava durumu (resmî bültende varsa; yoksa harici hava verisiyle karıştırma)
- Veri güncelliği rozeti
- 3D küçük hipodrom sahnesi veya özgün kart görseli

Kullanıcı şehir kartına dokunduğunda o hipodromun koşu listesi açılır. Veri bulunmayan şehir listelenmez. Birden fazla ülke/uluslararası yarış varsa ülke bayrağı ve "Yurt dışı" etiketiyle ayrılır.

## 2.4 TJK veri modeli

Normalize edilmiş örnek şema:

```ts
type RaceSurface = "TURF" | "DIRT" | "SYNTHETIC" | "UNKNOWN";
type Breed = "ARABIAN" | "THOROUGHBRED" | "UNKNOWN";

interface ProgramDay {
  date: string;
  tracks: TrackProgram[];
  sourceMeta: SourceMeta;
}
interface TrackProgram {
  id: string;
  name: string;
  city: string;
  country: string;
  raceDayNumber?: number;
  races: RaceSummary[];
  sourceMeta: SourceMeta;
}
interface RaceSummary {
  id: string;
  number: number;
  scheduledTime?: string;
  title?: string;
  className?: string;
  ageCondition?: string;
  breed: Breed;
  distanceM: number;
  surface: RaceSurface;
  surfaceCondition?: string;
  purse?: PrizeInfo;
  declaredHorseCount: number;
  horses: HorseEntry[];
}
interface HorseEntry {
  id: string;
  number: number;
  name: string;
  ageText?: string;
  age?: number;
  sex?: string;
  coat?: string;
  pedigree?: string;
  weightKg?: number;
  jockeyName?: string;
  jockeyApprenticeAllowanceKg?: number;
  trainerName?: string;
  ownerName?: string;
  startPosition?: number;
  handicapRating?: number;
  lastSix?: string;
  daysSinceLastRun?: number;
  last20?: string;
  bestTime?: string;
  equipment?: string[];
  stableMateGroupId?: string;
  officialOdds?: number;
  agfPercent?: number;
  workoutInfo?: string;
  silks?: { bodyPrimary?: string; bodySecondary?: string; pattern?: string; capColor?: string };
  fieldConfidence: Record<string, "OFFICIAL" | "DERIVED" | "MISSING">;
}
interface SourceMeta {
  source: string;
  sourceUrl?: string;
  fetchedAt: string;
  isStale: boolean;
  isMock: boolean;
  warnings: string[];
}
```

Kurallar:
- Kaynakta olmayan alanı uydurma. Bilinmiyorsa `null`/`undefined` ve UI'da "Veri yok".
- Son 6 yarış sırası yönünü doğrula. v6'da `SON6_NEWEST="right"` başlangıç varsayımıdır; TJK çıktısının gerçek sıralaması test edilmeden sabitleme.
- "Eküri", aynı sahip/eküri grubuna ait atları anlatır; forma değildir. Eküri atları aynı silks giyebilir, fakat bu sadece kaynakta forma bilgisi varsa uygulanır.
- Forma rengi resmî programdaki forma/renk görselinden parse edilebiliyorsa gerçek değerle eşleştir. Parse edilemiyorsa `hash32(ownerName + horseNumber)` ile oyun forması üret ve **"Oyun tarafından üretildi"** etiketi koy.
- Koşu stili, don, karakter ve gizli kondisyon gibi TJK'da olmayan alanları gerçek veriymiş gibi sunma. Oyun tahminiyse "Oyun tahmini" etiketi taşımalı.
- AGF ile kazanma olasılığı aynı şey değildir. AGF, kaynakta yayınlanan popülerlik/yatırım dağılımı verisidir; model olasılığı ayrı gösterilir.
- Ganyan oranı ile model olasılığı ayrıdır. Kaynakta oran yoksa oran üretme.
- Atın gerçek performansını temsil eden veriler ile oyun dengeleme parametrelerini ayrı sakla.

## 2.5 Bülten ekranı

Koşu listesi kartında:
- Koşu numarası ve saati
- Koşu adı/sınıfı
- Yaş/cins/ırk koşulu
- Mesafe
- Pist ve pist durumu
- At sayısı
- İkramiye (yalnız bilgilendirme)
- Koşu veri kaynağı ve güncellik

Koşu seçilince ayrıntılı bülten:
- At numarası ve silks renk/deseni
- At adı, yaş, cinsiyet, ırk
- Jokey, antrenör, sahip
- Kilo, start kapısı, HP
- Son 6 yarış, KGS, en iyi derece, takı
- Resmî AGF ve resmî ganyan (varsa)
- Oyun AI güç puanı, model kazanma olasılığı, tahmin güven seviyesi
- Pist/mesafe uyumu ve kısa açıklama
- "Bu alan resmî kaynaktan", "Bu alan model tahmini" ayrımı

AGF/ganyan bilgisi bahis çağrısı veya tavsiyesi gibi sunulmaz; yalnızca spor verisi ve simülasyon bağlamındadır.

---

# 3. YARIŞ ANALİTİĞİ VE KAZANMA MODELİ

## 3.1 14 faktörlü performans değerlendirmesi

İlk sürümde mevcut promptlardaki 14 faktörlü modelin genişletilmiş sürümünü kullan:

1. Handikap puanı (HP)
2. Son 6 yarış ortalaması
3. Son 6 yarış trendi
4. Kilo etkisi
5. KGS / son yarıştan beri geçen gün
6. Start pozisyonu ve mesafe etkisi
7. Jokey performansı (veri varsa)
8. Antrenör performansı (veri varsa)
9. Mesafe uygunluğu (geçmiş performans varsa)
10. Pist türü uygunluğu (geçmiş performans varsa)
11. Yaş eğrisi (ırk ve yarış koşuluna göre)
12. Irk/koşu koşulu uyumu
13. Tahmini koşu stili ve tempo uyumu
14. Form değişkenliği / belirsizlik

Her faktör için veri var/yok durumu tutulur. Eksik veriye 0 yazıp atı cezalandırma. Mevcut faktör ağırlıklarını 100'e yeniden ölçekle. Kartta `x/14 faktör` göster.

Örnek başlangıç ağırlıkları (kalibrasyonla değiştirilebilir):
- HP %18
- Son 6 form %17
- Form trendi %7
- Kilo %8
- KGS %5
- Start/mesafe %5
- Jokey %8
- Antrenör %5
- Mesafe geçmişi %7
- Pist geçmişi %7
- Yaş %3
- Irk/koşu koşulu %3
- Stil uyumu %4
- Volatilite %3

Ağırlıklar `CONFIG.ALGORITHM.WEIGHTS` içindedir. Bu başlangıç değerleri bilimsel gerçek veya TJK resmî formülü değildir; oyun modelinin kalibre edilecek parametreleridir.

## 3.2 Olasılık üretimi

- Sayısal girdileri yarış içi normalize et (robust z-score / percentile).
- `score_i = Σ(w_k * normalizedFactor_ik)`; yalnız mevcut faktörler.
- `power_i = clamp(round(100 * sigmoid(score_i)), 0, 100)`.
- `p_i = softmax(score_i / temperature)`; sıcaklık yarış büyüklüğü ve model belirsizliğine göre kalibre edilir.
- Olasılıkların toplamı %100 olmalı.
- "Model kazanma olasılığı" ile "AGF" ayrı sütunlar ve ayrı renk/ikonlar olmalı.
- Tahmini ganyan üretilecekse yalnızca "simüle oran" olarak ve bahis işlevi olmadan göster; resmî ganyanla karıştırma.
- Atın bilinmeyen geçmiş performansını olumlu/olumsuz kabul etme. Güven puanını düşür.

## 3.3 Favori ve sürpriz dengesi

Günün formu deterministik yarış seed'iyle üretilir:
`raceSeed = hash32(date + "|" + trackId + "|" + raceNumber)`.

Her at için:
`dayForm = seededNormal(raceSeed ^ hash32(horseId)) * volatility`.

Favori her zaman kazanmamalı; fakat rastgelelik de sonucu anlamsızlaştırmamalı. Modeli en az 1.000 simülasyonla kalibre et. Hedef örnek aralıklar (zorunlu gerçek değil, denge hedefi):
- Favori kazanma oranı yaklaşık %30–35
- İkinci favori yaklaşık %18–23
- Orta grup ve outsider ihtimalleri alanın büyüklüğüne göre dağılsın.
- Hiçbir stil veya start kapısı sürekli avantajlı olmamalı.

Kazanma olasılığı ile yarış simülasyonundaki gerçek bitiş oranları uyuşmuyorsa kalibrasyon raporu üret. "Model doğruluğu" iddiasında bulunma; test sayısı ve tarih aralığını göster.

---

# 4. BİNEK SEÇİMİ, LİSANS VE JOKEY KALİTESİ

## 4.1 Başlangıç ve kilitler

Oyuncu **Seviye 1 — Çırak** başlar. Başlangıçta yalnızca koşudaki ortalama güç bandından atlar seçilebilir. Favori atlar görünür ama kilitlidir; oyuncu ilerledikçe açılır.

Örnek erişim:
- Seviye 1 Çırak: güç yüzdelik %35–65
- Seviye 2 Apranti: %25–75
- Seviye 3 Jokey: %15–85
- Seviye 4 Kıdemli Jokey: %10–92
- Seviye 5 Usta Jokey: %5–100
- Seviye 6 Şampiyon: tüm atlar + özel koşular

Grup 3/2/1 ve özel koşular için ek lisans kilitleri koy. Kilit açma eşikleri `CONFIG.CAREER.LEVELS` içinde olmalı. Oyuncuya kilitli atın hangi seviyede açılacağını göster.

## 4.2 Üç aday ve yenileme sistemi

- Koşu seçilince lisansına uygun at havuzundan 3 binek adayı çıkar.
- Aday kartında güç puanı, model olasılığı, resmî AGF, resmî ganyan (varsa), kilo, HP, son 6, stil tahmini, risk etiketi ve veri güveni görünür.
- Oyuncunun 3 yenileme hakkı vardır. Her yenilemede yeni 3 aday çıkar.
- Rastgele At Ata seçeneği yenileme hakkı harcamaz; +%15 XP bonusu verir.
- Aday yoksa açıkça "Bu koşuda seviyene uygun at bulunamadı" yaz; kurala aykırı favori atı otomatik açma.
- Oyuncu binek seçtiğinde yarış boyunca yalnızca o atı kontrol eder.

## 4.3 Lisans ve performans puanı

Örnek derece XP:
- 1.: 150 XP
- 2.: 90 XP
- 3.: 60 XP
- 4–5.: 25 XP
- Diğer: 5 XP

Ek bonuslar:
- Güç sıralamasında alt %50 atla ilk 3: +50 XP
- Rastgele at: +%15 XP
- Tempo ustalığı: 0–25% bonus
- Favori olmayan atla kazanma: sürpriz bonusu
- Seri: kontrollü x1.0–x1.5

PTS derece ve başarımlara göre verilir. PTS gerçek paraya dönüştürülemez.

**Jokey Rating değişimi:**
- Sonuç puanı + sürüş kalitesi + beklenen performans farkından hesaplanır.
- Beklenen sonuç ile gerçek sonuç arasındaki fark tek başına yeterli değildir; oyuncu atı kötü kullandıysa sırf güçlü atla kazanmış diye yüksek rating almamalı.
- Tempo bandında geçirilen süre, stamina yönetimi, kamçı zamanlaması, gereksiz kulvar değişimi, kapalı koridordan çıkış ve temas sayısı puanlanır.
- Rating kısa dönemli formu gösterir; lisans seviyesi kalıcıdır.
- 0–1000 arası puan, ligler: Acemi, Gelişen, İstikrarlı, Usta, Elit.
- Üst üste kötü performans rating düşürür; oyuncuya nedenini gösteren sürüş raporu sun.

---

# 5. YARIŞ FİZİĞİ: 120 HZ SABİT ADIM VE DETERMINİSTİK SİMÜLASYON

## 5.1 Motor sözleşmesi

- Sabit fizik adımı: `dt = 1/120`.
- Render bağımsız: 30/60/90/120 Hz ekranda simülasyon aynı sonucu vermeli.
- Accumulator üst sınırı 0.1 saniye; render interpolation `alpha = accumulator / dt`.
- Fizikte `Math.random()` yasak. `mulberry32` veya eşdeğer deterministik PRNG kullan.
- Input olayları fizik tick numarasıyla kuyruğa yazılır; replay aynı girdilerle aynı sonucu üretir.
- Simülasyon modülü `SIM` DOM/Three.js bilmez.
- Bütün atlar aynı hareket/enerji/viraj/temas kurallarına tabidir.
- Rubber-band, görünmez hız bonusu, oyuncu geride diye AI'nın hızını arttırma yasak.
- Durum makinesi: `MENU, TRACKS, RACES, RACE_DETAIL, PICK, GATE, RACING, PHOTO_FINISH, RESULTS, CAREER`.
- Yarış alt durumları: `NORMAL, BOXED, STARTLED, FADING, SPRINT, FINISHED`.

## 5.2 At dinamikleri

Her atın simülasyon özellikleri:
`baseSpeed, topSpeed, acceleration, staminaMax, staminaDrain, recoveryRate, sprintBurst, cornerSkill, balance, temperament, strideFrequency, strideLength, volatility, runningStyle`.

Bunlar TJK'nın resmî alanları değildir; gerçek verilerden türetilmiş oyun parametreleridir ve "oyun modeli" etiketi taşımalıdır.

Başlangıç hız bantları (kalibrasyona açık):
- Arap: start 42–46 km/s, orta 47–49 km/s, son sprint 56–58.5 km/s
- İngiliz: start 48–52 km/s, orta 54–56 km/s, son sprint 61–65 km/s

Bu aralıkları mutlak biyolojik gerçek gibi sunma. v4 dosyasındaki 6 tarihsel TJK yarış derecesiyle yapılan ilk kaba karşılaştırma yaklaşık %1–5 süre farkı göstermiştir; örneklem küçüktür. Gerçek oyun sürümünde en az 200 güvenilir yarış sonucu ile pist/mesafe/ırk bazlı otomatik kalibrasyon yapılmalıdır.

## 5.3 Stamina ve tempo

- `CS = vMid * 0.995` kritik hız başlangıç değeri.
- `vTop = vSprint * 1.03`.
- `Dmax = lerp(75, 130, stamina / 100)` başlangıç rezerv modeli.
- Hız kritik hızın üzerindeyse stamina harcanır; altındaysa sınırlı toparlanır.
- Rezerv %15 altına indiğinde sprint kapasitesi kademeli düşer.
- Rezerv sıfırlandığında at "KESİLDİ" durumuna geçer; hız tavanı düşer.
- Pist yüzeyi ve pist durumu tutuş/hız çarpanlarını etkiler.
- Kondisyon durumu stamina kapasitesine ±%10 etki edebilir; yalnız oyun içi hara atlarında bakım/antrenmanla değiştirilir.

## 5.4 Pist geometrisi ve kulvar

- Oval pistte iç ray boyunca `s` mesafesi ve raydan dışa `n` ofseti tutulur.
- İlk prototip geometri parametreleri `L=420`, `R=105`, `W=24` olabilir; bunlar gerçek hipodrom ölçüsü değildir.
- Gerçek hipodrom ölçüleri bulunmadığında pist tabelasında "temsili oyun pisti" göster.
- Viraj hızı yanal tutuş bütçesiyle sınırlanır: `vCorner = sqrt(aLatMax * (R+n))`.
- Dış kulvarda gidilen mesafe artar; iç kulvarda kapanma riski yükselir.
- Yanal hız ≤3.5 m/s, yanal ivme ≤8 m/s² başlangıç sınırları.
- Ray dışına çıkış engellenir.
- Son düzlük en az 400 m olacak şekilde geometriyi mesafeye göre kur.
- Pist yüzeyi: çim, kum, sentetik. Pist durumu: normal, yumuşak, ağır/nemli gibi değerler yalnız kaynaktan biliniyorsa gerçek; yoksa senaryo parametresi.

## 5.5 Trafik, kayma akımı ve temas

- Öndeki ata 2.6–7 m mesafede ve yanal fark <0.9 m ise kayma akımı stamina maliyetini azaltabilir.
- Çok yakın takipte hız sınırı ve çarpışma önleme uygulanır.
- Ön ve yanlar kapalıysa `KAPALI KORİDOR` uyarısı çıkar.
- Temas: yanal itme, yaklaşık %1.5 geçici hız kaybı, 0.4 s toparlanma, partikül, kamera tepkisi ve opsiyonel titreşim.
- Temas atlara zarar vermez; sakatlanma/şiddet simülasyonu yoktur.
- Her tick başında geçici `blocked/boxed/vLimit` değerleri sıfırlanır; sayaçlar `dt` ile azaltılır.

## 5.6 Dört koşu stili

- **KAÇAK:** Başta öne çıkar, tempoyu belirler; son bölümde yorulma riski.
- **ÖN GRUP:** Liderin 1–2 boy arkasında, son virajda atak.
- **ORTA GRUP:** Enerji biriktirir, son 400 m'de hızlanır.
- **SPRINTER/BEKLEME:** Geride bekler, son düzlükte sprint; erken hızlanırsa tükenir.

Stil verisi resmî kaynakta yoksa model tarafından tahmin edilir ve kartta "Oyun tahmini" yazılır. AI boşluk arar, kapalı koridordan çıkmak için uygun kulvarı arar, virajda içe yaklaşmayı değerlendirir.

---

# 6. JOKEY KONTROLLERİ VE YARIŞ HUD

## 6.1 Start kapısı

- 3-2-1 geri sayım, at nefesi, kapı mekanik sesi ve start zili.
- Yeşil pencerede dokunma ±80 ms: "MÜKEMMEL ÇIKIŞ", 1.2 saniyelik sınırlı bonus.
- ±180 ms: "İYİ ÇIKIŞ".
- Erken dokunma ürkme, gecikme ve küçük stamina maliyeti oluşturur.
- Geç dokunma normal gecikmeli çıkış.
- AI tepki süreleri seed ile belirlenir.

## 6.2 Tempo kadranı

- Çift ibre: gerçek hız (km/s) ve atın o fazda istediği tempo.
- Yeşil ideal ritim bandı, sarı risk bandı, kırmızı aşırı zorlama.
- `GEVŞET` basılıyken hedef tempo kademeli artar; `DİZGİN` basılıyken düşer.
- Tuş bırakılınca at hedef tempoya yumuşak yaklaşır.
- Yeşil bantta 3 saniye kalınırsa FLOW bonusu ve görsel geri bildirim.
- Üst kırmızıda uzun kalınırsa stamina tüketimi hızlanır.
- Atın stiline ve yarış fazına göre hedef bandı değişir.

## 6.3 Kamçı

- Sol alt ve sağ alt kamçı butonları; toplam 5 hak.
- Her vuruşta daralan zamanlama halkası: MÜKEMMEL / İYİ / ZAYIF.
- Mükemmel +%2.2, iyi +%1.2, zayıf +%0.4 kısa süreli hız katkısı başlangıç değeridir; rezerv maliyeti vardır.
- 1.6 saniye cooldown.
- Aynı taraftan art arda vuruşta verim azalır ve denge bozulur.
- Son 400 m'den önce kamçı kullanımı verimsiz veya ürkütücü olabilir.
- At yorulunca sağa/sola savrulma oyun olayı çıkabilir; ters kamçı/denge girdisiyle düzeltilebilir.
- Kamçı animasyonu ve sesi yalnız gerçek input olayıyla tetiklenir; sürekli otomatik kırbaç animasyonu yoktur.

## 6.4 Kulvar ve yön

- Ekran yatay kaydırma, ok tuşu veya A/D ile kulvar değiştir.
- Buton başlangıç dokunuşu kaydırma olarak yorumlanmamalı.
- Yanal hareket yumuşatılmalı; ani yön değişimi hız ve denge maliyeti yaratmalı.
- Çoklu dokunma desteklenmeli (`Pointer Events`, pointer capture).
- Sol el ve sağ el düzeni seçeneği olmalı.

## 6.5 HUD yerleşimi

Üst şerit:
- Anlık sıra ve at numaraları
- Kalan mesafe / son 800 / son 400 / son 200
- Liderle fark (boy veya saniye; simülasyon ölçüsüne göre)
- Spiker kısa altyazısı

Orta:
- Tam ekran 3D yarış kamerası
- Pist kenarı, tribün, seyirci, diğer atlar, toz/çim partikülleri
- Kamera atı takip eder ama pist ve rakipleri de okunabilir tutar

Alt:
- Sol: DİZGİN / tempo azaltma
- Orta: hız, ideal tempo bandı, stamina
- Sağ: GEVŞET / tempo artırma
- Alt köşeler: SOL KAMÇI ve SAĞ KAMÇI
- Kulvar değiştirme: yatay swipe veya küçük oklar

Dikey ekranda HUD yarış görüntüsünü kapatmamalı. Ayarlar ekranında "Sade HUD / Gelişmiş HUD" seçimi olsun. Renk körlüğü için her barın metin karşılığı bulunsun.

---

# 7. YARIŞ SENARYOSU VE SPİKER

Her yarış yalnız hız simülasyonu değildir; yarışın fazlarına göre dramatik anlatı üret.

Fazlar:
1. Start kutusuna giriş ve padok yakın planı
2. Start kapısı açılır, ilk 200 m yer tutma
3. İlk viraj ve pozisyon mücadelesi
4. Orta tempo, kaçak atın liderliği veya grubun sıkışması
5. İkinci viraj, stamina yönetimi
6. Son viraj çıkışı ve atak hazırlığı
7. Son 400 m sprint
8. Son 200 m final mücadele
9. Foto-finiş / bitiş / sonuç

Spiker sistemi:
- Türkçe seslendirme (`SpeechSynthesis`) varsa kullan; ses yoksa altyazı ve olay metni göster.
- Tekrar eden cümleleri önlemek için olay havuzu ve cooldown.
- Yarış verisiyle çelişen yorum yapma. Lider, mesafe ve at adı gerçek simülasyon durumundan gelsin.
- Örnek anonslar: "Start verildi!", "İç kulvarda boşluk arıyor!", "Son 400 metreye girildi!", "Lider değişiyor!", "Dış kulvardan güçlü atak!", "Foto-finiş olabilir!"
- Sesli spiker aç/kapat, hız ve ses seviyesi ayarı.
- AI'nın yarış sonucunu önceden bilerek konuşması yasak; anons yalnız o anki simülasyon verisine dayanır.

---

# 8. FOTO-FİNİŞ VE SONUÇ EKRANI

- Bitiş çizgisi geçildiğinde kamera otomatik sinematik yakın plana geçer.
- Çok yakın bitişte 0.2–0.5 saniye ağır çekim ve foto-finiş çizgisi.
- Sıralama simülasyonun kesin `finishTime` değerinden belirlenir; görsel konumdan tahmin edilmez.
- Sonuç ekranı: derece, at adı/no, jokey, bitiriş süresi, fark, oyuncu atının sırası.
- XP, PTS, Rating değişimi, seri, rozet ve seviye ilerleme animasyonu.
- "Sürüş raporu": tempo bandı süresi, stamina kalan, kamçı verimi, hatalı kamçı, kulvar değişimi, kapalı koridor süresi, temas sayısı.
- Butonlar: Tekrar Oyna, Aynı Koşuda Yeni Binek, Koşulara Dön, Kariyer.
- Gerçek TJK sonuçları daha sonra yayımlanırsa sonuç doğrulaması ayrı bir bilgi paneli olarak sunulur. Oyun simülasyonunun sonucu TJK gerçek sonucu gibi gösterilmez.

---

# 9. KARİYER, AHIR VE UZUN VADELİ İLERLEME

## 9.1 Kariyer akışı

- Başlangıç lisansı Çırak.
- İlk yarışlarda kontrol öğreticisi.
- Her yarıştan sonra jokey rating güncellemesi.
- Belirli galibiyet/XP koşullarıyla lisans sınavı.
- Yeni lisansla daha yüksek sınıf koşular ve favori atlar açılır.
- Sezon hedefleri: galibiyet, ilk üç, tempo ustalığı, sürpriz performans, farklı hipodromlarda yarış.
- Seviye düşmez; rating ve sezon formu düşebilir.

## 9.2 Hara

- PTS ile yalnızca oyun üretimi atlar alınabilir.
- Her at: hız, dayanıklılık, ivme, viraj, denge, mizaç, stil, yaş, kondisyon.
- Beslenme, dinlenme, antrenman ve ekipman ekranı.
- Yarış sonrası kondisyon azalır; dinlenme ile toparlanır.
- At 20 yarış sonrası emekliliğe uygun hale gelebilir.
- İsteğe bağlı çiftleştirme: emekli kısrak + aygır, aynı ırk, ebeveyn ortalaması + deterministik ±8 varyans, 95 üst sınırı, ücret ve bekleme.
- Bu mekanikler TJK gerçek atlarıyla ilişkilendirilmez.
- Atların sağlık/bakım teması olumlu ve hayvan refahına uygun tasarlanmalı; aşırı antrenman cezalandırılmalı.

## 9.3 Forma tasarımcısı

- Ana renk, ikinci renk, kep rengi, 8 desen.
- Canlı 3D jokey önizlemesi.
- Oyuncu forması yalnız kariyer/harada kullanılır.
- Bülten yarışında gerçek forma verisi varsa ona sadık kal; yoksa oyun tarafından üretildiğini etiketle.
- Sahip/eküri ilişkisini yanlışlıkla forma rengiyle eşitleme.

---

# 10. 3D GÖRSEL ÜRETİM: BLENDER → GLTF/GLB → THREE.JS

## 10.1 Görsel hedef

2026 mobil oyun kalitesinde, sinematik ama okunabilir 3D:
- Gerçekçi at anatomisi ve kas kütlesi
- Doğal dörtnal animasyonu, gövde ağırlık aktarımı, boyun ve baş hareketi
- Jokey gövde eğimi, el/kol dizgin hareketi, bacak pozisyonu
- At donları ve gerçekçi materyaller
- Kumaş forma, kask, eyer ve takı
- Çim/kum/sentetik pist yüzeyi
- Tribün, bariyer, start kapısı, padok, seyirci, bayrak, reklam panosu (marka/telif kontrolü)
- Gündüz, altın saat, gece projektör aydınlatması
- Atmosferik toz, çim parçacığı, nefes buharı (hava koşuluna göre)
- Foto-finiş kamerası ve replay kamerası

## 10.2 Blender varlık listesi

Blender'da üretilecek ana varlıklar:
1. `horse_race_base.blend`: yüksek kaliteli anatomik at, temiz topology, doğru ölçek.
2. `horse_skeleton`: gövde, boyun, kafa, kuyruk ve dört bacak için deform rig.
3. `horse_gallop_cycle`: dörtnal, canter, trot, walk, idle, startle, sprint, fatigue, stumble olmayan güvenli toparlanma.
4. `jockey_base.blend`: jokey gövdesi, kask, forma, pantolon, çizme, eyer.
5. `saddle_tack`: eyer, üzengi, dizgin, başlık, numara bezi.
6. `silks_materials`: forma desenleri shader/texture varyantları.
7. `track_modular`: çim, kum, sentetik zemin, ray/bariyer, start kutusu, bitiş çizgisi.
8. `grandstand_modular`: tribün, seyirci kartları/LOD, ışık kuleleri.
9. `environment`: gökyüzü, ağaçlar, pist çevresi, padok.
10. `effects`: toz, çim, nefes, ışık parıltısı.

## 10.3 Blender model ve animasyon kuralları

- Gerçek dünya ölçeği: metre birimi.
- At yaklaşık 2.3–2.5 m omuz yüksekliği ölçeğine normalize edilsin; model başına ölçüm `BoundingBox` ile doğrulansın.
- Rig adlandırması tutarlı olsun: `root`, `pelvis`, `spine`, `neck`, `head`, `tail`, `leg_FL_upper`, `leg_FL_lower`, `leg_FL_hoof` vb.
- Animasyon klipleri glTF export'ta ayrı isimlerle gelsin.
- Dörtnal döngüsü kesintisiz loop; ayak temas anları belirgin event marker veya animasyon zamanından hesaplanabilir.
- Atın hızı artınca yalnız animasyon hızını artırma; stride length ve stride frequency ayrı kontrol edilsin. Aşırı hızlı "oyuncak at" görünümü yasak.
- Jokey ve eyer atın skeleton/attachment noktalarına bağlansın; gövdeden kayma/penetrasyon olmamalı.
- GLB export: Apply Transform, doğru normals/tangents, PBR materyal, animasyon klipleri, texture compression.
- Blender'da kaynak `.blend` dosyaları korunmalı; oyun runtime'ında optimize `.glb` kullanılmalı.

## 10.4 Three.js runtime

- Three.js sabit ve test edilmiş sürüm kullan; örnek başlangıç: `three@0.160.0`. Sürümü rastgele güncelleme.
- `GLTFLoader`, `DRACOLoader` (sıkıştırılmış mesh varsa), `KTX2Loader` (texture compression varsa), `SkeletonUtils` (iskeletli klonlar), `AnimationMixer`.
- Her at için iskeletli model klonlamada `SkeletonUtils.clone()` kullan; aynı skeleton'u doğrudan paylaşma.
- Animasyon güncelleme maliyetini LOD ve mesafe bazlı frekansla düşür.
- PBR materyal, tone mapping, ACES filmic veya mobilde ölçülmüş daha ucuz alternatif.
- Shadow map yalnız yakın/önemli atlar ve oyuncu için; uzak atlarda baked/cheap shadow.
- InstancedMesh: tribün, bariyer, seyirci, çit ve tekrar eden dekorlar.
- Object pooling: toz, çim parçacığı, UI efektleri.
- Frustum culling, LOD, texture atlas, meshopt/Draco, KTX2.
- Kamera: takip kamerası, jokey omuz kamerası, pist yan kamerası, tribün kamerası, foto-finiş kamerası. Varsayılan takip kamerası.
- FOV hız ve aksiyona göre sınırlı değişsin; gereksiz kamera sarsıntısı olmasın.

## 10.5 At modeli bulunamazsa

Yükleme sırası:
1. Projeye dahil edilmiş lisansı doğrulanmış profesyonel `horse_race.glb`.
2. Lisansı ve içeriği doğrulanmış açık model.
3. Three.js örnek modeli `https://threejs.org/examples/models/gltf/Horse.glb` yalnız prototip/yedek olarak; bu modelin kalitesi ve lisansı projeye dahil edilmeden önce kontrol edilsin.
4. Prosedürel düşük/orta kalite at modeli; yalnız yedek.

Model URL'lerini zorunlu uzak bağımlılık yapma. Model indirilip projeye yerel olarak dahil edilmeli; lisans/atıf `ASSETS_LICENSES.md` içinde tutulmalı. Rastgele Sketchfab/itch.io modelini lisans incelemeden üretime sokma.

## 10.6 Mobil performans

Kalite kademeleri:
- **Ultra:** üst seviye cihaz, 60 FPS, yüksek çözünürlük texture, seçili gölgeler, yüksek seyirci yoğunluğu.
- **High:** 60 FPS hedef, orta texture ve gölge.
- **Balanced:** 45–60 FPS hedef, düşük post-process, seyirci instancing.
- **Performance:** 30–60 FPS hedef, düşük çözünürlük, gölge kapalı/az, düşük LOD.

Adaptif kalite:
- Son 5 saniye FPS ortalaması düşerse sırayla post-process, shadow, crowd density, render scale düşür.
- FPS normale dönerse kaliteyi kademeli yükselt.
- Isınma ve pil tüketimini gözet.
- `devicePixelRatio` üst sınırı koy; mobilde 1.5–2.0 aralığında cihaz testine göre sınırla.
- Hedef: yaygın orta sınıf cihazda kararlı 30 FPS; üst seviye cihazda 60 FPS. Her cihazda 60 FPS garanti iddiası yapma.

---

# 11. SES TASARIMI: GERÇEK KAYIT + OLAY TABANLI SENTEZ

## 11.1 Ses katmanları

- At toynağı (çim/kum/sentetik için ayrı varyant)
- At nefesi ve kişneme
- Start zili
- Start kapısı metal sesi
- Kamçı sesi
- Jokey/eyer/deri foley
- Tribün ambience
- Kalabalık yükselmesi ve bitiş tezahüratı
- Rüzgâr ve pist ortamı
- Menü, buton, ödül ve seviye sesi
- Türkçe spiker

## 11.2 Ses kaynağı ve lisans

Önerilen keşif sayfaları; her tekil ses dosyasının lisansı ayrıca kontrol edilmelidir:
- Mixkit at sesleri: https://mixkit.co/free-sound-effects/horse/
- Pixabay at dörtnala araması: https://pixabay.com/sound-effects/search/horse%20gallop/
- Freesound CC0 at gallop: https://freesound.org/search/?q=horse+gallop&f=license%3A%22Creative+Commons+0%22
- Freesound CC0 kalabalık: https://freesound.org/search/?q=crowd+cheer&f=license%3A%22Creative+Commons+0%22
- Kenney ses paketleri: https://kenney.nl/assets/category:Audio
- OpenGameArt: https://opengameart.org/art-search-advanced?keys=horse&field_art_type_tid%5B%5D=13

Dosyayı projeye indirmeden önce ticari kullanım, atıf, yeniden dağıtım ve uygulama içi paketleme koşullarını kontrol et. Lisans kaydı olmadan ses kullanma.

## 11.3 Olay tabanlı ses motoru

- Toynak loop'u tek başına hızlandırıp yavaşlatarak ana gerçekçilik kaynağı yapma. `playbackRate` değişimi perdeyi bozar ve animasyonla senkronu kaçırır.
- Fizik motorunun stride phase değeri her toynak temasında event üretir.
- Tek vuruşluk sample veya Web Audio sentezi o event'te tetiklenir.
- Dörtnal ses sıklığı `strideFrequency` ile ilişkili; adım boyu hızla ayrıca değişir.
- v4 başlangıç varsayımı: yaklaşık 2.15–2.40 Hz stride frequency; bu literatür doğrulaması ve gerçek animasyon kalibrasyonu gerektirir.
- Nefes ve gövde animasyonu stride ile senkronize edilir.
- Uzak rakiplerin sesi daha düşük frekansta güncellenebilir.
- Loop ambience playbackRate dar aralıkta tutulmalı (yaklaşık 0.94–1.08).

## 11.4 Web Audio fallback

Ses dosyası bulunmazsa:
- Toynak: kısa noise transient + filtre + düşük frekanslı gövde darbesi.
- Start zili: iki sinüs osilatörü.
- Kapı: metalik square + bandpass noise.
- Kamçı: kısa yüksek frekanslı noise sweep.
- Tribün: filtrelenmiş pembe/kahverengi noise; son 400 m'de seviye artışı.
- UI: kısa tonal tık/confirm/back.
- İlk kullanıcı dokunuşunda `AudioContext.resume()`; autoplay kısıtlarını gözet.
- Ana ses, efekt, tribün, spiker ve müzik ses seviyesi ayrı ayarlanabilir.
- Oyuncu isterse müziği tamamen kapatabilsin.

---

# 12. ARAYÜZ TASARIM SİSTEMİ

## 12.1 Görsel kimlik

- Ana zemin: koyu lacivert / antrasit
- Ana vurgu: altın sarısı
- İkincil vurgu: neon mavi
- Durum renkleri: yeşil, sarı, kırmızı; renk yanında ikon/metin
- Başlık: Barlow Condensed benzeri dar ve güçlü sans-serif
- Gövde: Inter / system-ui
- Cam efekti paneller; ancak metin kontrastını düşürme.
- Ekranda veri yoğunluğu kontrollü; küçük mobilde önce kritik alanlar.

## 12.2 Ana ekranlar

1. **Açılış / Ana Menü:** 3D at ve hipodrom sahnesi, tarih seçici, "YARIŞA GİR", lisans, rating, XP, PTS, galibiyet.
2. **Günün Hipodromları:** o tarihte yarış olan şehir kartları.
3. **Koşu Listesi:** seçili hipodromun koşuları.
4. **Koşu Bülteni:** tüm at verileri, AGF, oranlar, AI analizi.
5. **Binek Seçimi:** 3 aday, kilitli atlar, yenileme hakkı, rastgele at.
6. **Start Alanı:** seçilen atın yakın planı, start kapısı, öğretici.
7. **Yarış HUD:** 3D yarış ve jokey kontrolleri.
8. **Foto-Finiş / Sonuç:** derece, ödül, sürüş raporu.
9. **Kariyer:** lisans, rating, sezon, başarımlar.
10. **Ahır:** yalnız oyun üretimi atlar.
11. **Forma Tasarımcısı:** renk/desen önizleme.
12. **Ayarlar:** ses, grafik, kamera, kontrol düzeni, titreşim, erişilebilirlik, veri kaynağı durumu, lisans/atıf.

Menü navigasyonu kısa ve tutarlı olsun. Kullanıcı bülten ekranına ulaşmak için çok sayıda sekme dolaşmasın.

## 12.3 Bülten kartı tasarımı

At satırları kaydırılabilir ve sabit başlıklı tablo olabilir. Öne çıkan alanlar:
- Numara + forma
- At adı
- Jokey
- Kilo / HP
- Son 6
- AGF
- AI güç / kazanma %
- Veri güveni

Mobilde yatay taşma yerine kart görünümüne geç. Kullanıcı at adına dokununca detay paneli açılır.

---

# 13. TEKNİK MİMARİ VE DOSYA YAPISI

Önerilen yapı:

```text
src/
  app/
    App.ts
    Router.ts
    GameState.ts
  data/
    models.ts
    TJKClient.ts
    ProgramRepository.ts
    MockProvider.ts
    DataFreshness.ts
  analysis/
    FeatureBuilder.ts
    PowerModel.ts
    ProbabilityModel.ts
    Calibration.ts
  career/
    CareerManager.ts
    RatingManager.ts
    XPManager.ts
    StableManager.ts
  simulation/
    RaceSimulation.ts
    HorseDynamics.ts
    TrackGeometry.ts
    TrafficSystem.ts
    RaceAI.ts
    SeededRandom.ts
    ReplayRecorder.ts
  rendering/
    Renderer.ts
    SceneFactory.ts
    HorseActor.ts
    JockeyActor.ts
    CameraRig.ts
    TrackRenderer.ts
    Effects.ts
    AssetLoader.ts
    QualityManager.ts
  audio/
    AudioManager.ts
    StrideAudio.ts
    Announcer.ts
  input/
    TouchController.ts
    InputQueue.ts
  ui/
    screens/
    components/
    theme/
  storage/
    SaveManager.ts
  config/
    CONFIG.ts
server/
  src/
    routes/
    tjk/
      SourceDiscovery.ts
      HtmlAdapter.ts
      CsvAdapter.ts
      PdfAdapter.ts
      Normalizer.ts
      Cache.ts
      FreshnessMonitor.ts
assets/
  models/
  textures/
  audio/
  fonts/
docs/
  ASSETS_LICENSES.md
  DATA_DICTIONARY.md
  CALIBRATION_REPORT.md
```

## 13.1 Teknoloji

- TypeScript strict mode.
- Vite build.
- Three.js ve ilgili loader'lar.
- Web Workers: yarış simülasyonu veya veri parse işlemleri ana thread'i bloke etmemeli.
- Web Audio API.
- Pointer Events.
- Capacitor Android paketleme.
- IndexedDB: program cache ve replay; `localStorage` yalnız küçük ayarlar.
- Backend: Python FastAPI veya Node.js; PDF parse ve TJK adaptörü sunucu tarafında.
- Test: Vitest; simülasyon determinism ve algoritma testleri.
- E2E: Playwright (web sürümü), Android cihaz testi.

## 13.2 Kaydetme

Save schema sürümlü olsun:
- player profile
- license level
- jockey rating
- XP/PTS
- race history
- badges
- settings
- stable horses
- custom silks
- replay metadata

`SaveManager` migration desteklemeli. Save bozulursa otomatik yedek dosyadan kurtarmayı dene. Kullanıcı ilerlemesini sessizce sıfırlama.

---

# 14. TEST, KALİBRASYON VE KABUL KRİTERLERİ

## 14.1 Zorunlu otomatik testler

`?test=1` veya test runner:
1. Aynı seed + aynı input replay aynı bitiş sırasını üretir.
2. 30/60/90/120 FPS render koşusunda simülasyon sonucu değişmez.
3. Bütün atlar pist sınırları içinde kalır.
4. Stamina 0 altına inmez; hız negatif olamaz.
5. Bitiş çizgisi geçişi tek kez kaydedilir.
6. Sıralama `finishTime` ile belirlenir.
7. Olasılıkların toplamı 1.0 ± tolerans.
8. Eksik TJK alanı uygulamayı çökertmez.
9. TJK erişilemezken mock modu doğru etiketlenir.
10. UI'da resmî AGF ile model olasılığı karışmaz.
11. Eküri grup kimliği forma rengiyle karıştırılmaz.
12. At/jokey skeleton klonları birbirinden bağımsız animasyon alır.
13. Ses event'i stride/ayak temasına senkron.
14. Dokunmatik çoklu input ve buton başlangıç alanı doğru çalışır.
15. Oyun kaydı yeniden açıldığında kariyer verisi korunur.

## 14.2 Simülasyon kalibrasyonu

- `?sim=1000`: 1.000 veya daha fazla yarış simüle et, kazanma dağılımını tablo halinde yaz.
- `?tune=1`: hız, stamina, tutuş, viraj, kamçı ve AI parametrelerini canlı ayarla.
- `?replay=1`: seed ve input kayıtlarını dışa aktar.
- Gerçek TJK sonuçlarından yalnızca güvenilir, parse doğruluğu yüksek örnekleri kalibrasyona al.
- İlk promptta yer alan 6 yarışlık örnek karşılaştırma yalnız başlangıç göstergesidir; tek başına doğruluk iddiası değildir.
- En az 200 yarış verisi toplanmadan "gerçek dereceye kalibre edildi" iddiası yazma.
- Kalibrasyon raporunda veri sayısı, tarih aralığı, ırk, pist, mesafe ve hata metriği bulunmalı.

## 14.3 Görsel ve performans kabulü

- 360×640 dikey ekranda tüm kritik HUD elemanları erişilebilir.
- 800×360 yatay ekranda taşma ve kesilme yok.
- Orta sınıf Android cihazda Performance/Balanced modda kararlı 30 FPS hedefi.
- Üst seviye cihazda 60 FPS hedefi.
- İlk açılışta asset yükleme ilerlemesi göster.
- Asset yüklenemezse fallback sahne aç.
- Menüden yarışa geçişte siyah ekran/sonsuz yükleme yok.
- Yarış boyunca ana thread uzun görevlerle bloke edilmez.

---

# 15. ÜRETİM PLANI — AŞAMALI VE ÇALIŞIR TESLİMAT

Her aşama sonunda çalışan sürüm, değişen dosyalar, test sonucu ve bilinen eksikler raporlanacak. Önceki çalışan özellikler bozulmayacak.

### Aşama 1 — Ürün iskeleti ve veri akışı
- Vite + TypeScript + Three.js kur.
- Ana menü, tarih seçimi, şehir/hipodrom listesi, koşu listesi.
- TJK backend adapter sözleşmesi.
- Mock fallback ve data freshness göstergesi.
- Gerçek TJK sayfasından tek gün/tek hipodrom verisini alıp normalize et.
- Kabul: tarih → şehir → koşu akışı çalışır.

### Aşama 2 — Bülten ve analiz
- At listesi, veri detayları, AGF ve ganyan alanları.
- 14 faktörlü güç puanı.
- Model olasılığı ve güven seviyesi.
- Eksik veri davranışı.
- Kabul: resmî veri ile tahmin alanları görsel olarak ayrıdır.

### Aşama 3 — Kariyer ve binek seçimi
- Lisans, rating, XP, PTS.
- 3 aday ve 3 yenileme hakkı.
- Rastgele at bonusu.
- Kilitli atlar.
- Kabul: binek havuzu lisans kurallarına uyar.

### Aşama 4 — Başsız yarış simülasyonu
- 120 Hz fizik.
- At dinamikleri, stamina, pist, kulvar, trafik, AI.
- Deterministic seed ve replay.
- `?test=1`, `?sim=1000`.
- Kabul: aynı input aynı sonucu verir.

### Aşama 5 — Three.js 3D pist ve at
- Blender GLB import pipeline.
- At/jokey rig, animasyon, pist ve kamera.
- LOD, instancing, object pooling.
- Prosedürel fallback.
- Kabul: yarış 3D sahnesi cihazda çalışır.

### Aşama 6 — Kontroller ve HUD
- Tempo kadranı, stamina, kamçı, kulvar.
- Çoklu dokunma.
- Start kapısı.
- Kabul: mobilde yarış tam oynanır.

### Aşama 7 — Ses ve spiker
- Olay tabanlı toynak.
- Ses örnekleri + sentez yedeği.
- Türkçe spiker.
- Kabul: ayak sesi animasyonla senkron.

### Aşama 8 — Sonuç, kariyer ve hara
- Foto-finiş, sonuç tablosu, XP/Rating.
- Kariyer ve başarımlar.
- Hara, antrenman ve forma tasarımcısı.
- Kabul: yarıştan sonra ilerleme kaydolur.

### Aşama 9 — Optimizasyon ve Android
- Adaptif kalite.
- Capacitor Android build.
- Safe area, orientation, ses izinleri.
- Gerçek cihaz testleri.
- Kabul: Android APK kurulur ve çevrimdışı fallback ile açılır.

**Aşama kuralı:** Tek yanıtta tüm oyunu üretmek mümkün değilse aşama aşama ilerle. Her aşamada dosyanın eksiksiz son halini ver veya gerçek proje dosyalarını oluştur. "Kalan kod öncekiyle aynı" deme. Çalıştırılmamış kod için "test edildi" iddiası kullanma.

---

# 16. KAYNAK LİNKLERİ VE LİSANS KONTROLÜ

## TJK
- Günlük yarış programı: https://www.tjk.org/TR/map/Info/Page/GunlukYarisProgrami
- Kurumsal yarış programı: https://www.tjk.org/TR/Kurumsal/Info/Page/GunlukYarisProgrami
- TJK ana site: https://www.tjk.org/
- Site haritası: https://www.tjk.org/TR/Kurumsal/Static/Page/SiteMap
- Resmî program PDF arşiv alanı: https://medya-cdn.tjk.org/resmiprogram/
- TJK rapor PDF arşiv alanı: https://medya-cdn.tjk.org/raporftp/TJKPDF/

## Three.js / Blender
- Three.js: https://threejs.org/
- Three.js GLTFLoader docs: https://threejs.org/docs/#examples/en/loaders/GLTFLoader
- Three.js AnimationMixer docs: https://threejs.org/docs/#api/en/animation/AnimationMixer
- Blender: https://www.blender.org/
- Blender manual: https://docs.blender.org/manual/en/latest/
- glTF standard: https://www.khronos.org/gltf/

## Ses keşfi
- Mixkit: https://mixkit.co/free-sound-effects/horse/
- Pixabay: https://pixabay.com/sound-effects/search/horse%20gallop/
- Freesound CC0 gallop: https://freesound.org/search/?q=horse+gallop&f=license%3A%22Creative+Commons+0%22
- Freesound CC0 crowd: https://freesound.org/search/?q=crowd+cheer&f=license%3A%22Creative+Commons+0%22
- Kenney: https://kenney.nl/assets/category:Audio
- OpenGameArt: https://opengameart.org/art-search-advanced?keys=horse&field_art_type_tid%5B%5D=13

## Model keşfi (lisans kontrolü zorunlu)
- Three.js örnek Horse.glb: https://threejs.org/examples/models/gltf/Horse.glb
- Sketchfab rigged horse araması: https://sketchfab.com/search?q=racehorse+rigged&type=models&features=downloadable
- Quaternius: https://quaternius.com/
- OpenGameArt: https://opengameart.org/

Bu bağlantılar keşif başlangıcıdır. Her model, ses, font ve texture'ın lisansı dosya bazında doğrulanmalı; proje içinde `ASSETS_LICENSES.md` tutulmalıdır. Dış URL'nin bugün çalıştığı veya ticari kullanıma uygun olduğu, ayrıca test edilmeden varsayılmaz.

---

# 17. GÜVENİLİRLİK, ŞEFFAFLIK VE ÜRÜN SINIRLARI

1. TJK verisi gecikmişse "Canlı" yazma; "Son güncelleme: ..." ve "Veri eski" göster.
2. Resmî AGF verisi yoksa sıfır veya tahmini değer gösterme.
3. Resmî ganyan yoksa oyun tahminini resmî oran gibi sunma.
4. At/jokey/stil bilgisi tahminiyse açıkça etiketle.
5. TJK gerçek yarış sonucu ile oyun simülasyonu sonucu birbirine karıştırılmamalı.
6. Gerçek TJK verisi için scraping izni/kullanım koşulları kontrol edilmeli. İzin veya teknik erişim yoksa kullanıcıya açıkça bildir ve manuel CSV/PDF içe aktarma seçeneği sun.
7. Kullanıcıya ait kariyer kaydı cihazda yerel tutulabilir; çevrimiçi hesap eklenirse veri güvenliği ve gizlilik açıklaması gerekir.
8. Hayvan refahına aykırı içerik veya gerçek hayvanlara zarar veren davranışlar ödüllendirilmez.
9. Uygulama gerçek para bahis ürünü değildir; bahis yatırma/çekme, kupon ve ödeme modülü yoktur.
10. Marka ve telif: TJK verisini kaynak göstererek ve kullanım şartlarına uygun kullan; TJK logosu/markası için gerekli izin olmadan resmî ortaklık izlenimi verme. "TJK ile resmî bağlantılıdır" iddiası kullanma.

---

# 18. SON KOMUT — ŞİMDİ NE ÜRETECEKSİN?

Bu spesifikasyonu esas alarak **TJK DERBİ ARENA 3D** ürününü geliştir.

İlk cevapta:
1. Teknik mimariyi ve klasör yapısını kur.
2. Aşama 1'in gerçekten çalışan kodunu üret.
3. TJK veri adaptörünün hangi resmî sayfa/CSV/PDF kaynağını kullandığını göster.
4. Kaynak erişimi başarısızsa mock modunu görünür biçimde çalıştır.
5. Ana akışta önce tarih, sonra yalnız o gün yarış olan şehir/hipodrom, sonra o hipodromun koşuları açılsın.
6. Koşu seçildiğinde gerçek bülten alanlarını göster; henüz alınamayan alanları uydurma.
7. Bir sonraki aşama için açık teknik kontrol listesi sun.

**En önemli ürün ilkesi:** Önce gerçekten çalışan, veri kaynağı dürüst, mobilde akıcı bir oyun üret. Sonra görsel kaliteyi yükselt. Güzel görünen ama gerçek TJK verisini okuyamayan veya yarış fiziği tutarsız olan bir demo kabul edilmez.
