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

`protocol.ts` içindeki bir mesajın biçimi değişirse `PROTOCOL` artırılır, sunucu yeniden kurulur. Eski sürümü açık olanlara güncelleme mesajı çıkar.

## Lig

`league.ts` tek bir Durable Object'tir: kullanıcı adları ve puanlar onun SQLite tablosunda durur. Kurallar (10, 6, 4, 2 puan; en az iki adlı oyuncu; ay Türkiye saatiyle değişir) `../src/online/league.ts` içindedir. Oyuncuyu telefonundaki 16 karakterlik kod tanıtır, sunucu yalnızca kodun özetini saklar. Uygunsuz bir adı silmek için Cloudflare panelinden `riders` ve `scores` tablolarındaki satırı silmek yeter.

## Ücretsiz planın taşıdığı yük

Cloudflare Workers Free, 27 Aralık 2026 tarihli [fiyat sayfası](https://developers.cloudflare.com/durable-objects/platform/pricing/): Durable Objects için günde 100.000 istek ve 13.000 GB-sn. Gelen 20 WebSocket mesajı 1 istek sayılır, giden mesaj sayılmaz. Sınır hesaptaki bütün Worker'lar için ortaktır, gece yarısı (UTC) sıfırlanır.

- Bir oyuncu 90 saniyelik yarışta yaklaşık 750 mesaj yollar (atları da yöneten telefon 1.100): 40 ile 55 istek.
- Bir oda yarış boyunca bellekte kalır: 128 MB ile 105 saniye, yaklaşık 13 GB-sn.
- Buna göre günde yaklaşık 900 yarış ya da 2.000 oyuncu katılımı sığar, hangisi önce dolarsa.

Sınır dolunca Cloudflare ücret kesmez, o gün online yarış açılmaz; oyunun geri kalanı çalışır.
