# horsefun

Tarayıcıda gerçek zamanlı çalışan, 3D Three.js/WebGL destekli, taktiksel ritim, dizgin çekme, 5 haklı sprint ve 12 etaplık Türkiye Pist Şampiyonası kariyerine sahip at yarışı simülasyonu.

## Kurulum ve Çalıştırma

### Gereksinimler
- Node.js 20+
- npm

### Komutlar
```bash
npm install        # Bağımlılıkları yükle
npm run dev        # Express + Vite tam yığın geliştirme sunucusunu port 3000 üzerinde başlat
npm run lint       # TypeScript tip kontrolü (tsc --noEmit)
npm run build      # Üretim derlemesi (vite build)
npm run start      # Üretim sunucusu (server.ts)
```

### Başsız QA Doğrulama Paketi
```bash
npx tsx tools/qa/checks.ts
```
Ayrıca oyun içinde **Ayarlar & Simülasyon Doğrulama** ekranından aynı 11 fizik/determinizm/kariyer testini tek tuşla çalıştırabilirsiniz.

## Ortam Değişkenleri (`.env`)

Örnek dosya için `.env.example` şablonuna bakın:

- `GEMINI_API_KEY`: Sunucu tarafı `/api/tts/commentary` uç noktası üzerinden canlı Türkçe spiker ses sentezi için Gemini API anahtarı (istemci koduna asla gömülmez).
- `GEMINI_TTS_MODEL`: Türkçe spiker TTS modeli (varsayılan: `gemini-3.8-flash-tts`, kota/uygunluk durumunda `gemini-2.5-flash-preview-tts` yedek zinciri devreye girer).
- `APP_URL`: Uygulamanın yayınlandığı URL.
- `PORT`: Sunucu portu (varsayılan: `3000`).

## Mimari Özeti

- **İstemci & Arayüz (`src/App.tsx`, `src/components/*`)**: React 19, TypeScript (strict), Tailwind CSS v4 ve Lucide React. Yarış döngüsü React render ağacından izole olarak mutable referanslar ve sabit 60 Hz simülasyon adımı (`FIXED_DT = 1/60`) üzerinde çalışır; HUD yalnızca düşük frekansta güncellenir.
- **Yarış Fiziği (`src/engine/RaceSimulationEngine.ts`)**:
  - 10 kulvarlı oval hipodrom kinematiği, kulvar yarıçapı avantajı, viraj merkezkaç yatışı ve fiziksel olarak ayrı kalma (katı çarpışma ayrımı).
  - Rüzgâr kesme (drafting), pist yüzeyi ve hava durumu katsayıları, ritim senkronu, dizgin çekme (tempo kontrolü), 5 haklı sprint ve 5 sn şarj yenilenmesi.
  - Binicilik (`riding.ts`): adım ritminde sürme, dizginle nefes toplama, tükenme, huysuzlanma, kamçı sınırı, rüzgâr siperi ve at karakterine ters tempo. Kamçı sınırı bu oyunun kuralıdır, gerçek bir yarış otoritesinden alınmamıştır.
  - Beceri: seçili tempo tuşunun halkası kapanırken dokunmak nefesi azar azar artırır; üst üste üç doğru dokunuş tuşun çevresindeki halkayı doldurur, at derin nefes alır ve 5 saniye hızlanır (sahanın zayıf atında daha çok); son atağın anı (nefes kalan metreye yettiğinde) ve siperden çıkış zamanı hız kazandırır. Yarış sonunda yer, tempo, hamle ve nefes puanlanır (`drivingReport.skills`). Dengesi `npx tsx tools/qa/ride.ts` ile ölçülür.
  - İsim etiketleri (`NameTags.ts`): online yarışta gerçek oyuncuların, diğer yarışlarda yakındaki jokeylerin adı.
  - 4 farklı yapay zekâ yarış arketipi (`front_runner`, `stalker`, `late_closer`, `explosive_sprinter`) ve tohumlu PRNG determinizmi.
  - Duygusal spiker yorumlama katmanı (yakın finiș, farkla liderlik, engellenme, yeni pist rekoru).
- **3D Sahne & Anatomik Modeller (`src/engine/HorseMeshBuilder.ts`, `src/engine/HippodromeMenuIcon.ts`, `src/components/RaceCanvas3D.tsx`)**:
  - Kemikli at ve jokey modeli (`src/assets/thoroughbred.bin`), kendi FK/IK dörtnal animasyonu, üç ayrıntı seviyesi. Üretim hattı: `tools/models/`.
  - Pist, tribün, seyirci, ağaçlar, gökyüzü, toz, toynak izi ve yağmur: `src/engine/RaceEnvironment.ts`, `src/engine/environment/*`.
  - Film ışığı: her koşu havasına göre kendi göğünü alır (altın, kızıl, gri bulutlu, fırtınadan güneşe, yıldızlı gece; `skyFor`) ve gök yarış boyunca değişebilir (`SkyMood`), son görüntüye güneş ışığı, camdaki damlalar ve hız bulanıklığı `RacePicture.ts` ile eklenir. Ayarlardaki "Yarış Işığı" ile kapatılır; yalnızca görüntüyü değiştirir, simülasyonu etkilemez.
  - Zemin ayrıntısı: kameranın baktığı yerde gerçek 3B ot ve kum taneleri (`turfBlades.ts`; düşük kalitede kapalı), nal biçimli izler, her toynağın kendi temas gölgesi (`contactShade.ts`). Fırtına, altın, kızıl, gri ve yıldızlı gökler Poly Haven "Citrus Orchard (Pure Sky)" kaynağından üretilir (CC0).
  - Kamera yönetmeni (`CameraDirector.ts`): takip, jokey, TV, dron ve 360° kameralar; sollama, start ve finiş için sinematik çekimler.
  - Laf atma (`BanterDirector.ts`, `BanterBubbles.ts`): yalnızca sunumdur, simülasyona yazmaz; tohumlu determinizm korunur.
  - Adaptif çözünürlük ölçekleme ve tekrar modu. Geliştirici görüntüleyicileri: `npm run dev` ile `/tools/qa/race.html`, `track.html`, `rig.html`.
- **Yeni oyuncu (`src/engine/firstRace.ts`, `src/utils/metrics.ts`)**: ilk açılışta son düzlükte tek düğmelik yarış. Sayımlar kimliksizdir ve oda sunucusunda `/olcum` adresinde günlük toplam olarak durur.
- **Online yarış (`src/online/`, `online/`)**: en çok 10 kişi aynı yarışta koşar, boş atları bilgisayar sürer. Her atı tek bir telefon yönetir ve saniyede birkaç kez bildirir; oda sunucusu (Cloudflare Durable Objects, ücretsiz plan) bildirimleri dağıtır, saati tutar, resmî sonucu yazar. Kurulum ve sınırlar: [online/README.md](online/README.md).
- **Android uygulaması (`android/`, `src/utils/platform.ts`)**: Capacitor paketi. Google Play adımları [docs/play-store.md](docs/play-store.md) dosyasındadır.
- **Kariyer hikâyesi (`src/data/story.ts`, `src/engine/careerStory.ts`)**: 12 bölüm, seçimler, itibar ve Kara Eküri. Portreler `tools/models/people.py`, yarış sesleri `tools/audio/recorded.py` ile üretilir.
- **Kariyer ekonomisi (`src/engine/careerStable.ts`, `src/data/yard.ts`, `src/components/CareerYard.tsx`)**: her koşu ya da dinlenme bir hafta sürer; idman, yorgunluk, sakatlık, veteriner, jokey ve seyis payı, banka ve Rıza’ya borç, at ve kupa satışı. Tutarlar bölümün birincilik ödülünün payıdır. Kuralların ve dengenin denetimi: `npx tsx tools/qa/career.ts`.
- **Ses Motoru & Sunucu (`src/engine/AudioEngine.ts`, `server.ts`)**:
  - Prosedürel Web Audio 4-nal koşu sesi, yarış konumuna duyarlı 3 kanallı çevresel ses mikseri (nal, son düzlük tribün coşkusu, rüzgâr/jokey uyarısı) ve menü sinematik müziği.
  - Express `/api/tts/commentary` uç noktası (IP başına hız sınırı ve 8.5 sn zaman aşımı koruması ile).
- **Kalıcı Kayıt & Arşiv (`src/engine/SaveGameManager.ts`, `src/utils/replayStorage.ts`)**:
  - Şema sürümü kontrollü (`schemaVersion: 2`) `localStorage` kaydı, bozuk kayıt kurtarma yedeği, günlük bonus, kozmetik mağaza ve 11 hipodrom / 12 etaplı Türkiye haritası.
  - IndexedDB üzerinde son 10 saniyelik 30 Hz tekrar kaydı ve favori/silme yönetimi.

## Bilinen Sınırlar

- Canlı sesli spiker TTS sentezi geçerli bir `GEMINI_API_KEY` gerektirir; anahtar tanımlı değilse veya ağ erişimi yoksa oyun metin tabanlı spiker ve Web Audio efektleriyle kesintisiz çalışmaya devam eder.
- Tarayıcı otomatik ses oynatma politikaları nedeniyle menü sinematik müziği ilk kullanıcı etkileşiminden (tıklama/dokunma) sonra başlar.
- Masaüstü donanım hızlandırması kapalı (software WebGL) ortamlarda ultra gölge profili yerine orta/yüksek profil ve açık adaptif çözünürlük önerilir.

## Kaynaklar

- Gökyüzü, zemin ve ağaç kaynak dosyaları: [Poly Haven](https://polyhaven.com), CC0.
- Yarış spikerinin sesi: [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2) (Apache-2.0) ve Kürtçe için [Anadil Kurmanji TTS](https://huggingface.co/Anadilorg/Anadil_Kurmanji_TTS) (MIT). Nasıl üretildiği: [tools/spiker](tools/spiker/README.md).
- On hipodromun pist biçimleri: değiştirilmiş Copernicus Sentinel-2 verileri (2025 ve 2026); Veliefendi, Ankara ve Şirinyer için ayrıca © OpenStreetMap katkıcıları (ODbL, Overture Maps üzerinden). Tur uzunlukları ve pist genişlikleri: TJK.
