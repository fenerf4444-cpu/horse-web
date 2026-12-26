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
> Oyunda gerçek para, bahis ve reklam yoktur.

### Formlar

- Gizlilik politikası: `https://playhorsefun.pages.dev/gizlilik.html` (site güncellendikten sonra açılır)
- Veri güvenliği: veri toplanmıyor, paylaşılmıyor. Bağlantılar HTTPS ile şifreli.
- Reklam: yok. Uygulama içi satın alma: yok.
- İçerik derecelendirmesi: at yarışı sporu; gerçek para ile kumar yok, oyunda bahis oynanmıyor. Canlı program ekranı resmî yüzdeleri (AGF) bilgi olarak gösterir; form sorarsa böyle yaz.
- Hedef kitle: 13 yaş ve üstü seçilmesi önerilir.

## Yayından önce çözülmesi gerekenler

Bunlar mağaza incelemesinde reddedilme ya da şikâyet sebebi olabilir ve kodla çözülemez:

- **Resmî formalar ve canlı program.** Türkiye Jokey Kulübü'nden izin gerekir. Formalara kırmızı nokta eklendi, ama çizimler hâlâ resmî formalara dayanıyor.
- **Jokey ve at adları.** Oyunda kısaltılmış görünür (`src/data/names.ts`), yine de gerçek kişilerden ve atlardan gelir. Ticari üründe izin gerekebilir.
- **Ses kayıtları.** Dörtnal ve kişneme kayıtlarının lisansını sakla; Mixkit ve Pixabay kayıtları oyunda kullanılabilir, dörtnal kaydının kaynağını kontrol et.
