# Play Store'a yükleme

Oyunun Android paketi `android/` klasöründedir. Paketi her seferinde GitHub Actions üretir (`.github/workflows/android.yml`):

- `app-debug.apk`: telefona doğrudan kurup denemek için.
- `app-release.aab`: Google Play'e yüklenen dosya. İmza anahtarı tanımlı değilse imzasız çıkar ve Play onu kabul etmez.

Uygulama kimliği `com.horsefun.game`. İlk yüklemeden sonra değiştirilemez. Değiştirmek istersen önce `capacitor.config.json`, `android/app/build.gradle` ve `MainActivity.java` içindeki adı değiştir.

## 1. İmza anahtarı (bir kez)

Bilgisayarda Java kuruluysa:

```
keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 upload.jks > upload.txt
```

`upload.jks` dosyasını ve şifresini güvenli bir yerde sakla, depoya koyma. GitHub'da **Settings > Secrets and variables > Actions** altına şunları ekle:

| Ad | Değer |
| --- | --- |
| `UPLOAD_KEYSTORE_BASE64` | `upload.txt` dosyasının içeriği |
| `UPLOAD_KEYSTORE_PASSWORD` | anahtar deposunun şifresi |
| `UPLOAD_KEY_ALIAS` | `upload` |
| `UPLOAD_KEY_PASSWORD` | anahtarın şifresi |

Sonra **Actions > Android > Run workflow** ile imzalı `.aab` dosyasını al. Sürüm numarası (`versionCode`) her çalıştırmada kendiliğinden artar.

## 2. Play Console

1. Geliştirici hesabında kimlik doğrulamasının tamamlandığını kontrol et.
2. Yeni uygulama oluştur: dil Türkçe, tür oyun, ücretsiz.
3. **Testing > Closed testing** altında `.aab` dosyasını yükle. 13 Kasım 2023'ten sonra açılmış kişisel hesaplarda yayından önce en az 12 kişinin 14 gün boyunca kesintisiz test etmesi gerekir. Kuruluş hesaplarında ve daha eski kişisel hesaplarda bu adım yoktur, doğrudan **Production** altına yüklenir.
4. Mağaza sayfasını, içerik derecelendirmesini ve veri güvenliği formunu aşağıdaki bilgilerle doldur.
5. Test süresi bitince üretim erişimini iste.

### Otomatik güncelleme

Bir kez kurulur. Sonra `main` dalına giren her oyun değişikliği imzalanıp kendiliğinden Google Play'e gider; Google'ın incelemesi bitince oyuncuların telefonunda güncellenir.

1. Play hesabının sahibi (kişi ya da şirket) uygulamayı `com.horsefun.game` kimliğiyle oluşturur ve **ilk imzalı `.aab` dosyasını elle yükler**. Google ilk sürümü otomatik kabul etmez. Uygulama ilk kez yayına girene kadar sonraki sürümler Play Console'a taslak olarak düşer, oradan incelemeye gönderilir.
2. Hesap sahibi [Google Cloud](https://console.cloud.google.com/) içinde bir proje açar, **Google Play Android Developer API**'yi etkinleştirir, bir hizmet hesabı oluşturup JSON anahtarını indirir.
3. Play Console'da **Users and permissions** altından o hizmet hesabının e-postasını davet eder. Yalnızca bu uygulama için sürüm yayınlama izni yeter.
4. JSON dosyasının içeriği GitHub'da **Settings > Secrets and variables > Actions** altına `PLAY_SERVICE_ACCOUNT_JSON` adıyla eklenir. Bu anahtar sohbetten ya da mesajla gönderilmez.
5. Aynı sayfanın **Variables** bölümünde `PLAY_TRACK` değeri `internal` (yalnızca denemeciler) ya da `production` (herkes) yapılır. Değer yoksa `internal` kullanılır.

### Mağaza metni

- Ad: `horsefun: 3D At Yarışı`
- Kısa açıklama: `Yarış ciddi, keyfi bol: atını seç, laf at, son düzlükte tozu dumana kat!`
- Uzun açıklama:

> horsefun, hem yarışın heyecanını hem de atların muzipliğini seven herkes için 3D bir at yarışı oyunu. Dedenden kalan küçük ahırı ayağa kaldır, dilini çıkaran atınla dünyanın en ciddi rakiplerini geç.
>
> - Hikâyeli kariyer: 12 bölüm, sadık dostlar ve Kara Eküri'nin oyunları. Verdiğin kararlar pisti değiştirir.
> - Laf atan atlar ve jokeyler: geçerken takıl, geçilince cevabını duy.
> - Omuz omuza mücadele: atlar yer bulmak için birbirini iter, iten de hız kaybeder.
> - Akıllı nefes: ritmi tut, nefesini son düzlüğe sakla, fotofinişte kazan.
> - Çim, kum ve ıslak pist, kızıl gökyüzünden yıldızlı geceye.
> - Jokey gözü, takip ve yayın kameraları.
>
> Oyunda gerçek para ve bahis yoktur. İsteğe bağlı ödüllü videolar ve yarış aralarında seyrek reklam vardır.

### Formlar

- Gizlilik politikası: `https://playhorsefun.pages.dev/gizlilik.html` (site güncellendikten sonra açılır)
- Veri güvenliği: veri toplanıyor ve üçüncü tarafla (Google AdMob) paylaşılıyor. Türler: yaklaşık konum (IP adresinden), uygulama etkileşimleri, kilitlenme günlükleri ve teşhis, cihaz ya da diğer kimlikler. Amaçlar: reklam, analiz, sahtekârlığı önleme. Online yarış için ayrıca "kullanıcı kimlikleri" (kullanıcı adı) ve "uygulama etkileşimleri" (lig puanı, dereceler, arkadaşlar), sohbet için "uygulama içi mesajlar" ve "kullanıcı tarafından oluşturulan diğer içerik" (oda adı), bildirimler açıksa "cihaz ya da diğer kimlikler" işaretlenir: isteğe bağlı, uygulama işlevi için. Silme yolu: Online yarış, Kariyerim, "Adımı ve bütün kayıtlarımı sil". Formun istediği hesap silme adresi: `https://playhorsefun.pages.dev/gizlilik.html#hesap-silme`. Aktarım sırasında şifreli. Formdan önce Google'ın güncel listesi okunur: https://developers.google.com/admob/android/privacy/play-data-disclosure Oyunun kendi sayımları (açılış, ilk yarış, Günün Koşusu, geri dönüş, çıkılan ekran) "uygulama etkileşimleri"ne girer: toplanır, paylaşılmaz, amaç analiz, kimliğe bağlı değil.
- Reklam: var. Uygulama içi satın alma: yok.
- Reklam kimliği beyanı: kullanılıyor, amaç reklam.
- İçerik derecelendirmesi: at yarışı sporu; gerçek para ile kumar yok, oyunda bahis oynanmıyor. Canlı program ekranı resmî yüzdeleri (AGF) bilgi olarak gösterir; form sorarsa böyle yaz.
- Hedef kitle: 13 yaş ve üstü seçilmesi önerilir. Herkese açık sohbet olduğu için çocuklara yönelik seçilmez.
- İçerik derecelendirmesinde "kullanıcılar birbiriyle iletişim kurabilir" sorusuna evet denir.

### Sohbet kuralları

Google'ın [kullanıcı içeriği politikası](https://support.google.com/googleplay/android-developer/answer/9876937) için oyunda olanlar:

- Yazmadan önce kurallar kabul edilir (`public/kurallar.html`).
- Mesaja dokununca "Mesajı bildir" ve "Engelle", kariyer sayfasında "Kişiyi bildir" vardır.
- Küfür, bağlantı ve telefon numarası sunucuda geri çevrilir. Üç farklı kayıtlı oyuncunun bildirdiği mesaj silinir, yazan 24 saat susar.
- Düzeni sağlayan kişilerin adları Cloudflare'de horsetjk-online sunucusunun `MODERATORS` değişkenine virgülle yazılır. Sohbet sekmesinde "Şikâyetlere bak" düğmesi yalnızca onlarda çıkar. **En az bir kişi eklenmeli ve şikâyetlere düzenli bakmalıdır.** Kişi bildirimleri kendiliğinden ceza getirmez, yalnızca bu listeye düşer.

### Yarış çağrısı bildirimleri

Kurulana kadar uygulama bildirim izni istemez, çağrılar yalnızca oyun açıkken görünür. Açmak için:

1. [Firebase](https://console.firebase.google.com/) içinde bir proje aç, `com.horsefun.game` kimliğiyle Android uygulaması ekle ve `google-services.json` dosyasını indir.
2. Dosyanın içeriğini GitHub'da **Settings > Secrets and variables > Actions** altına `GOOGLE_SERVICES_JSON` adıyla ekle.
3. Firebase'de **Project settings > Service accounts > Generate new private key** ile inen dosyanın içeriğini Cloudflare'de horsetjk-online, **Settings > Variables and Secrets** altına `FCM_SERVICE_ACCOUNT` adıyla gizli olarak ekle. Bu dosya sohbetten ya da mesajla gönderilmez.
4. Android iş akışını yeniden çalıştır. Çıkan pakette Odalar sekmesinde "Bildirimleri aç" görünür.

## 3. Reklamlar

Reklamlar yalnızca Android uygulamasında çıkar, sitede çıkmaz. Yarış sırasında, açılışta ve bir yarışa girerken reklam yoktur.

- **Ödüllü video (isteğe bağlı):** yarış sonucunda "Reklam izle" düğmesi o yarışın jetonunu ikiye katlar, mağazadaki düğme 40 jeton verir. Günde en çok 6 video.
- **Geçiş reklamı:** yalnızca sonuç ekranından menüye dönerken. İlk 3 yarışta hiç çıkmaz, sonra en az 3 yarış ve 4 dakika arayla çıkar. Ödüllü video izleyen oyuncu için sayaç baştan başlar.

Bu sayılar `src/utils/ads.ts` dosyasının başındadır.

Kimlikler `ads.json` içindedir ve gizli değildir:

- `appId`: horsefun'ın AdMob uygulama kimliği.
- `rewardedInterstitial`: **Ödüllü geçiş** türündeki birim. Başka türde bir birimin kimliği buraya yazılmaz, reklam yüklenmez.
- `interstitial`: **Geçiş** türündeki birim.

İçinde `3940256099942544` geçen kimlik Google'ın deneme reklamıdır ve para kazandırmaz. Birimler "iş ortağı teklif verme" kutusu işaretlenmeden açılmalıdır. İşaretli birim yalnızca başka bir reklam platformu üzerinden çalışır ve ayar sonradan değiştirilemez.

Herkese açık yayından önce:

1. AdMob'da **Gizlilik ve mesajlaşma** altında Avrupa (GDPR) mesajı horsefun için yayınlanır. Mesaj yoksa izin penceresi çıkmaz.
2. `public/app-ads.txt` hazırdır. AdMob'daki satırla aynı olduğu kontrol edilir. Mağaza sayfasındaki geliştirici sitesi `https://playhorsefun.pages.dev` olmalıdır.
3. Oyun yayına girince AdMob'da uygulama mağaza sayfasına bağlanır. Google incelemeyi bitirene kadar reklam gösterimi sınırlı kalır.

`app-debug.apk` her zaman deneme reklamı gösterir. Play'den kurulan sürüm gerçek kimlikleri kullanır, bu yüzden deneyen telefonlar AdMob'da **Ayarlar > Test cihazları** altına eklenmelidir. Kendi gerçek reklamına tıklamak hesabı kapattırabilir.

## Yayından önce çözülmesi gerekenler

Bunlar mağaza incelemesinde reddedilme ya da şikâyet sebebi olabilir ve kodla çözülemez:

- **Resmî formalar ve canlı program.** Türkiye Jokey Kulübü'nden izin gerekir. Formalara kırmızı nokta eklendi, ama çizimler hâlâ resmî formalara dayanıyor.
- **Jokey ve at adları.** Oyunda kısaltılmış görünür (`src/data/names.ts`), yine de gerçek kişilerden ve atlardan gelir. Ticari üründe izin gerekebilir.
- **Ses kayıtları.** Dörtnal ve kişneme kayıtlarının lisansını sakla; Mixkit ve Pixabay kayıtları oyunda kullanılabilir, dörtnal kaydının kaynağını kontrol et.

## Sosyal medya linkleri

`playhorsefun.pages.dev/ig`, `/x`, `/laf`, `/kim`, `/pist` ve `/kosu` paylaşılan yerde kendi resmini gösterir ve oyunu açar (`functions/_paylasim/link.ts`). Oyun Play'de herkese açılınca o dosyadaki `ON_GOOGLE_PLAY` değerini `true` yap: Android telefonlar mağazaya gider ve Play Console kurulumları kaynak ve kampanya adıyla ayrı ayrı gösterir.
