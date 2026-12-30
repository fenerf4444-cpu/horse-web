# Online yarış sunucusu

`worker.ts` bir Cloudflare Worker'dır; her oda ayrı bir Durable Object'tir. Oyunla konuştuğu dil `../src/online/protocol.ts` içindedir. Oyuncu tarafı `../src/online/` klasöründedir.

```bash
cd online
bun install
bun run dev      # ws://localhost:8788
bun run deploy   # wss://horsetjk-online.sinyal.workers.dev (wrangler girişi ister)
```

Oyunu yerel sunucuya bağlamak için: `VITE_ONLINE_SERVER=ws://localhost:8788 npm run dev`.

Deneme: sunucu açıkken depo kökünde `npx tsx tools/qa/online.ts`. Dört oyuncu, gecikmeli bağlantı, geç yüklenen, donan, kopan ve ayrılan telefonlarla bir yarışı baştan sona koşar. `ONLINE_SERVER=wss://...` ile yayındaki sunucu denenir.

`protocol.ts` içindeki bir mesajın biçimi değişirse `PROTOCOL` artırılır ve önce sunucu yenilenir, sonra yeni uygulama dağıtılır. `OLDEST_PROTOCOL` altındaki sürümlere güncelleme mesajı çıkar.

Kullanıcı adı olan biri arkadaş odasına girince oda kalıcı olur: adı, üyeleri, puanları ve pist dereceleri son girişten sonra bir yıl saklanır (`Book`, en çok 60 üye). Yalnızca misafirlerin girdiği oda boşalınca 15, açık oda 3 dakika bekler. Yarışta 20 saniye ses vermeyen telefonun atını bilgisayar sürer, dönen oyuncu atını geri alır.

Oyuncular kendi yetiştirdikleri atla da gelebilir. Telefonun gönderdiği ad, görünüş ve antrenman düzeyi `../src/data/ownHorse.ts` içindeki `readDress` ile sunucuda denetlenir.

## Salon: açık yarış, sohbet, arkadaşlar

`hall.ts` herkesin bağlandığı tek bir Durable Object'tir, dili `../src/online/social.ts` içindedir.

- **Açık yarış:** ilk giren 30 saniyelik geri sayımı başlatır, sonra gelenler aynı yarışa oturur. 10 kişi olunca beklemeden kalkar. Yarış bitince "Bu ekiple tekrar yarış" aynı kişilere ortak bir oda açar.
- **Sohbet:** genel sohbet salonda, oda sohbeti odanın kendisinde (`Talk`) durur. Misafirler genel sohbeti okur, yazamaz. Üç kayıtlı oyuncunun ya da tek bir düzen görevlisinin bildirdiği mesaj silinir, yazan 24 saat susar.
- **Arkadaşlar:** istek ve kabul. Engellenen kişi çağıramaz, isteği görünmez.
- **Çağrı:** oyunu açık olana ekranda, kapalı olana Android bildirimi (`push.ts`) gider. Odayı listesinden kaldıran üyeye gitmez.

Ayarlar (Cloudflare, Settings, Variables and Secrets): `MODERATORS` düzen görevlilerinin kullanıcı adları, virgülle. `FCM_SERVICE_ACCOUNT` Firebase hizmet hesabının JSON anahtarı, gizli. Kurulumu `../docs/play-store.md` anlatır.

Yayın sırası: önce sunucu, sonra oyun. Eski oyun sürümleri yeni sunucuda açık yarışa girebilir, sohbeti görmez.

## Lig

`league.ts` tek bir Durable Object'tir: kullanıcı adları ve puanlar onun SQLite tablosunda durur. Kurallar (10, 6, 4, 2 puan; en az iki adlı oyuncu; ay Türkiye saatiyle değişir) `../src/online/league.ts` içindedir. Oyuncuyu telefonundaki 16 karakterlik kod tanıtır, sunucu yalnızca kodun özetini saklar. Uygunsuz bir adı silmek için Cloudflare panelinden `riders` ve `scores` tablolarındaki satırı silmek yeter.

Aynı nesne kariyerleri (`careers`, son 30 yarış `runs`), pist derecelerini (`bests`) ve kimin hangi odaya kayıtlı olduğunu (`members`) da tutar. Kariyer ve rekor için tek başına koşulan online yarış da sayılır, lig puanı için sayılmaz. Bitirmeden ayrılanın ya da yerine bilgisayarın bitirdiği atın derecesi yazılmaz. "Adımı ve bütün kayıtlarımı sil" hepsini, odalardaki kayıtlar dâhil, siler.

Rekorlar telefonların bildirdiği süredir. Sunucu yalnızca olanaksız hızları reddeder, uydurulmuş ama olası bir süreyi ayırt edemez.

## Google ile giriş

`google.ts`. Anahtarlar girilene kadar düğme oyunda görünmez. Açmak için:

1. [Google Cloud Console](https://console.cloud.google.com/auth/clients) içinde bir proje aç, izin ekranını doldur ve yayımla (yalnızca `openid` istenir).
2. "Web application" türünde bir OAuth istemcisi oluştur. Authorized redirect URI: `https://horsetjk-online.sinyal.workers.dev/google/back`
3. İki değeri sunucuya gizli olarak ekle: `bunx wrangler secret put GOOGLE_CLIENT_ID` ve `bunx wrangler secret put GOOGLE_CLIENT_SECRET` (ya da Cloudflare panelinde horsetjk-online, Settings, Variables and Secrets).

Google'dan ad ya da e-posta istenmez. Hesap numarasının yalnızca özeti saklanır. Android uygulaması aynı istemciyi telefonun tarayıcısında açar ve `horsefun://google` bağlantısıyla geri döner.

## Ücretsiz planın taşıdığı yük

Cloudflare Workers Free, 27 Aralık 2026 tarihli [fiyat sayfası](https://developers.cloudflare.com/durable-objects/platform/pricing/): Durable Objects için günde 100.000 istek ve 13.000 GB-sn. Gelen 20 WebSocket mesajı 1 istek sayılır, giden mesaj sayılmaz. Sınır hesaptaki bütün Worker'lar için ortaktır, gece yarısı (UTC) sıfırlanır.

- Bir oyuncu 90 saniyelik yarışta yaklaşık 750 mesaj yollar (atları da yöneten telefon 1.100): 40 ile 55 istek.
- Bir oda yarış boyunca bellekte kalır: 128 MB ile 105 saniye, yaklaşık 13 GB-sn.
- Buna göre günde yaklaşık 900 yarış ya da 2.000 oyuncu katılımı sığar, hangisi önce dolarsa.

Sınır dolunca Cloudflare ücret kesmez, o gün online yarış açılmaz; oyunun geri kalanı çalışır.
