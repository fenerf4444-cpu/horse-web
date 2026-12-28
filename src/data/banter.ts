import { isDark, isRaining } from './weather';
import { HorseSimState, WeatherType } from '../types/game';

/** What a speaker can see of the race; jokes that claim something check it here first. */
export interface Talk {
  me: HorseSimState;
  /** The one beside, if there is one. */
  other: HorseSimState | null;
  /** Metres to go for the speaker. */
  left: number;
  runners: number;
  weather: WeatherType;
  /** The outer side, where the stands are, is further from the rail. */
  outside: boolean;
  /** Places the speaker has made up since the first furlong. */
  gained: number;
  /** Points of the speaker's horse over the other's. */
  better: number;
}

type Test = (t: Talk) => boolean;
/** A remark and the answer that belongs to it. `{rakip}` and `{at}` are the other rider and horse, `{kalan}` the metres left, `{sira}` the speaker's place. */
export type Exchange = [says: string, answer: string, when?: Test];
export type Remark = [says: string, when?: Test];

const rain: Test = (t) => isRaining(t.weather);
const night: Test = (t) => isDark(t.weather);
const snow: Test = (t) => t.weather === 'snow';
const sunny: Test = (t) => t.weather === 'sunny' || t.weather === 'partly_cloudy';
const windy: Test = (t) => t.weather === 'windy';
const bend: Test = (t) => Math.abs(t.me.curvature) > 0.003;
const straight: Test = (t) => !bend(t);
const early: Test = (t) => t.left > 700;
const late: Test = (t) => t.left < 500;
const leading: Test = (t) => t.me.rank === 1;
const last: Test = (t) => t.me.rank === t.runners;
const both = (...tests: Test[]): Test => (t) => tests.every((f) => f(t));
const spentOther: Test = (t) => !!t.other && t.other.stamina < 35;
const wetTurf: Test = rain;

/** The rider who has just gone past, or is in front, and the one beside. */
export const JOCKEY_AHEAD: Exchange[] = [
  ['Tribün benim adımı bağırıyor, duyuyor musun?', 'Duyuyorum, “çekil” diyorlar!', both(late, straight)],
  ['Finişte seni bekleyeyim mi?', 'Bekle, kupayı bana sen uzatırsın!'],
  ['Atın bana “al beni kurtar” dedi!', 'Yanlış anlamışsın, “geçerken eğilme” dedi!'],
  ['Kusura bakma {rakip}, sol şerit hızlı şerit!', 'Ceza sana, ben kurala uyuyorum!'],
  ['Arkamdan rüzgâr iyi mi?', 'Çok iyi, bedavaya geliyorum!'],
  ['Sırtımı ezberle, sınavda çıkacak!', 'Ezberledim, birazdan sileceğim!'],
  ['Senin at koşuyor mu, düşünüyor mu?', 'Düşünüyor: “Bunu nerede geçsem” diye.'],
  ['Bugün poster çektireceğim, sen de arkada çıkarsın!', 'Posterin alt yazısı “sondan önceki an” olacak!'],
  ['{at} çok kibar, bana yol veriyor!', 'Kibardır, geri de ister!'],
  ['Annem televizyonda izliyor, el salla!', 'Selam söyle, birazdan üzülecek!'],
  ['Ben sana sinyal verdim ama!', 'Gördüm, sola çakıp dörtlüleri yaktın!'],
  ['Hızım gözünü mü aldı {rakip}?', 'Yok, eyerin gıcırtısı kulağımı aldı!'],
  ['Atın yavaşlamıyor, sen geri gidiyorsun!', 'Fizik bilgin de binişin gibiymiş!'],
  ['Seni geçmek çok kolay oldu, bir daha yapayım mı?', 'Yaparsın, önce ben seni bir geçeyim!'],
  ['Dün gece rüyamda seni geçiyordum!', 'Benimkinde uyanıyordun!'],
  ['{kalan} metre kaldı, vedalaşalım mı?', '{kalan} metre uzun yol, acele etme!', late],
  ['Son düzlük geldi, kaskını sıkı tut!', 'Sen eyerini tut, ben geliyorum!', both(late, straight)],
  ['Kupayı görüyorum, senin için de selam söyleyeyim!', 'Bana kendi ağzımla söyleyeceğim!', late],
  ['Nefesin buradan duyuluyor {rakip}!', 'O benim değil, senin atın!', both(spentOther, late)],
  ['Senin atın kahve molasında galiba!', 'Mola bitti, hesabı sana yazdım!', spentOther],
  ['Daha çok yol var, ben şimdiden keyif yapıyorum!', 'Yap yap, keyfin son düzlükte biter!', early],
  ['Virajı bile benden güzel dönemiyorsun!', 'Dışarıdan dönüyorsun, o manzara turu!', both(bend, (t) => t.outside)],
  ['İç kulvar benim, burası ev gibi!', 'Kirayı ödemedin, tahliye geliyor!', (t) => t.me.lane < 1],
  ['Birinci olmak nasıl bir şey, anlatayım mı?', 'Anlatma, kendim bakacağım!', leading],
  ['{sira}. sıradan selamlar!', 'Çok alışma, orası benim yerim!', (t) => t.me.rank > 1 && t.me.rank < 5],
  ['Arkadan geldim, hepinizi tek tek sayıyorum!', 'Saymayı bilmen güzel, durmayı da öğren!', (t) => t.gained >= 2],
  ['Puanın benden yüksekmiş, kâğıt üstünde tabii!', 'Kâğıdı finişte beraber okuruz!', (t) => t.better <= -2],
  ['Herkes sana favori diyordu {rakip}, ne oldu?', 'Favori acele etmez, izle!', (t) => t.better <= -4],
  ['Beklenen oldu: güçlü olan önde!', 'Beklenen dediğin, tabelada belli olur!', (t) => t.better >= 3],
  ['Yağmurda gözlüğünü sil {rakip}, geçen bendim!', 'Gözlük temiz, çamuru sen attın!', rain],
  ['Çamur maskesi cilde iyi gelir, afiyet olsun!', 'Finişte aynısını sana süreceğim!', rain],
  ['Kar yağıyor, sen kardan adam gibi durdun!', 'Havucu benim at yedi, koşuyoruz işte!', snow],
  ['Projektörler beni takip ediyor, fark ettin mi?', 'Ediyorlar, kaçmayasın diye!', night],
  ['Güneş gözüne mi geldi, beni görmedin?', 'Gördüm, güneş gözlüğümle gülüyorum!', sunny],
  ['Rüzgâr mı esti? Yok yok, bendim!', 'Rüzgâr da öyle derdi, sonra dindi!', windy],
];

/** Between the horses, over the riders' heads. */
export const HORSE_PAIR: Exchange[] = [
  ['Üstümdeki hâlâ “deh” diyor.', 'Benimki dizginle gitar çalıyor!'],
  ['Ben buraya kilo vermeye geldim.', 'Belli, eyer bile terledi!'],
  ['Sen o meşhur at mısın?', 'İmza vermem, nal baskısı veririm!'],
  ['Beni mi takip ediyorsun?', 'Sen önümde duruyorsun kardeşim!', (t) => !!t.other && t.me.distance > t.other.distance],
  ['Dedem de burada koşmuş.', 'Hâlâ bitirememiş mi?'],
  ['Senin jokey horluyor mu?', 'Hayır, o benim karnım!'],
  ['Kaç beygir gücündesin?', 'Bir. Ama tam bir!'],
  ['Kaçıncıyız?', 'Saymayı bilmem, ben atım!'],
  ['Selfie çekelim mi?', 'Fotofiniş zaten bedava!'],
  ['Yelen dökülüyor galiba.', 'O dökülme değil, aerodinamik!'],
  ['Dört nala mı gidiyoruz?', 'Ben beşinciyi arıyorum!'],
  ['Dilimi çıkarınca hızlanıyorum!', 'Ağırlık atıyorsun demek!'],
  ['Kuyruğunu yüzümden çeker misin?', 'O kuyruk değil, bayrak. Selam dur!', (t) => !!t.other && t.other.distance > t.me.distance],
  ['Finişte bir kova elma varmış.', 'Ben kovasını da yerim, çekil!', late],
  ['Şu direkte kaç yazıyor?', '{kalan} diyor, yani “biraz daha terle”!', late],
  ['Bu virajı da mı döneceğiz?', 'Yok, düz gidip tribünde çay içelim!', bend],
  ['Neden hep aynı yöne dönüyoruz?', 'Ters dönen eve gitmiş, gelmemiş!', bend],
  ['Bu tempoya devam edersek akşama yetişiriz.', 'Hangi akşama? Belirt!', early],
  ['Benimki sabah iki porsiyon menemen yedi.', 'Hissettim, yanımda pist çöktü!', early],
  ['Fönüm bozuldu bu yağmurda.', 'Ben ıslak görünüm seviyorum, moda bu!', rain],
  ['Çamur kulağıma girdi, duymuyorum!', 'Güzel, sana yavaşla diyecektim!', wetTurf],
  ['Kar yiyebilir miyiz?', 'Sarısını yeme, gerisi serbest!', snow],
  ['Bu saatte uyuyor olmam lazımdı.', 'Uyuyorsun zaten, kenara çekil!', night],
  ['Senin gölgen benden hızlı!', 'Gölgemi geç, sonra konuşuruz!', sunny],
  ['Yoruldun mu?', 'Hayır, dilim serinliyor!', (t) => !!t.other && t.other.stamina < 40],
  ['Tribündeki bana el salladı!', 'Sana değil, simitçiye!', both(late, straight)],
];

export const HORSE_GATE: Remark[] = [
  ['Kapı açılınca ilk ben çıkarım. Sen sıkı tutun, düşersen beklemem!'],
  ['Heyecandan nalım titriyor. Belki de acıktım.'],
  ['Kapı dar geldi, göbeğimi içeri çektim. Çabuk aç!'],
  ['Yandakine dil çıkardım, konsantrasyonu bitti.'],
  ['Hepsi bana bakıyor. Haklılar, ben de bakardım.'],
  ['Yağmur mu bu? Yeleme fön parası verdim ben!', rain],
  ['Kar var! Kızak mı çekeceğiz, koşacak mıyız?', snow],
  ['Projektörler açık, sahne benim.', night],
];

/** What the player's own horse says to its rider, by situation. */
export const SOLO = {
  flow: [['İşte bu tempo! Nefesim de keyfim de yerinde.'], ['Ritmi bulduk, bozanı ısırırım!'], ['Böyle gidersek son düzlüğe cebim dolu girerim.'], ['Sen otur, manzarayı izle, bende bu iş.'], ['Rüzgâr yeleme fön çekiyor, sakın bozma!'], ['Kalbim saat gibi. Hem de İsviçre malı.']],
  lead: [['Önümde kimse yok. Manzara çok güzelmiş!'], ['Liderlik bana yakıştı, değil mi?'], ['Tozu onlar yutsun, ben değil!', (t) => !rain(t)], ['Çamuru onlar yesin, ben temizim!', rain], ['Arkadan nal sesi geliyor. Bakma, moral veririz.'], ['Böyle gelirse kırmızı halı isterim.', late]],
  spent: [['Pilim bitti patron. Dizgini çek, nefes alayım!'], ['Yıldızlar görüyorum, hem de gündüz!', (t) => !night(t)], ['Bacaklarım “mesai bitti” diyor!']],
  sulk: [['Yeter ama! Davul muyum ben?'], ['Küstüm, koşmuyorum. Üç saniye!'], ['O kırbacı bir de sen tatsana!']],
  boxed: [['Önüm duvar gibi! Beni dışarı çıkar.'], ['Kuyruk seyretmeye gelmedim ben!'], ['Öndekinin kuyruğu burnuma giriyor, hapşıracağım!'], ['Trafik kilit, bir boşluk bul patron!']],
  tired: [['Baldırlarım yanıyor, biraz dizgin lütfen.'], ['Dört ayağım var, dördü de yoruldu.'], ['Nefesim önden gitti, ben yetişeceğim.'], ['Direği biri yaklaştırsa olmaz mı?', late]],
  back: [['Acele etme, onları son düzlükte yerim.', (t) => !late(t)], ['Buradan hepsinin planı görünüyor.'], ['Sondan sayarsak birinciyiz!', last], ['Bırak kaçsınlar, nefeslerini sayıyorum.', (t) => t.left > 500]],
  fast: [['Yavaş patron, bu gazla finişi göremem!'], ['Daha {kalan} metre var, hepsini şimdi yakma!', (t) => t.left > 500], ['Gaz pedalı değil o, benim!']],
  final: [['{kalan} metre! Şimdi değilse ne zaman?'], ['Elma kovasını görüyorum, bas!'], ['Tribün ayakta, beni bekletme!'], ['Öndekinin nefesi kesildi, duyuyorum. Bas!', (t) => t.me.rank > 1], ['Kimse gelmesin, bu düzlük bizim!', leading]],
  calm: [['Bir at bara girmiş. Sonunu unuttum, ben de atım.'], ['Kilo mu aldın sen? Eyer öyle diyor.'], ['Sana bir sır vereyim: pist yuvarlak, aynı yere geliyoruz.', bend], ['Eve dönünce kuyruğumu ördüreceğim.'], ['Dün rüyamda sen beni taşıyordun. Çok yavaştın.'], ['Bu çimen çok taze, bir ısırık alsam mı?', (t) => t.left > 900]],
  rain: [['Fönüm bozuldu ya!'], ['Bir şemsiye tutsan bana, hayır demem.'], ['Su birikintisinde kendimi gördüm, yakışıklı!']],
  night: [['Bu saatte ahırda uyuyor olmam lazımdı.'], ['Projektör iyi tarafımı aldı mı?'], ['Gece vardiyası zammını konuşalım mı?']],
} satisfies Record<string, Remark[]>;
export type Mood = keyof typeof SOLO;

/** After the line; `better` holds the lengths won or lost by. */
export const WINNER: Remark[] = [
  ['Burnunu uzattı, kupayı aldı! Bu akşam çift porsiyon yulaf!', (t) => t.better < 0.2],
  ['Kalbim durdu, atım durmadı!', (t) => t.better < 0.6],
  ['Arkama baktım, kimse yok. Doğru pistte miyiz?', (t) => t.better > 3],
  ['Bu fark için iki fotoğraf çekmeleri lazım!', (t) => t.better > 3],
  ['En arkadan geldik, en önde bitirdik!', (t) => t.gained >= 5],
  ['Kupa benim, saman atımın!'],
  ['Anne, televizyondayım!'],
  ['Kupayı parlatın, geliyoruz!'],
  ['Çamurdan tanınmıyorum ama birinci benim!', rain],
];
export const LOSER: Remark[] = [
  ['Bir burun! Atımın burnu bugün küçük kaldı!', (t) => t.me.rank === 2 && t.better < 0.2],
  ['İki adım daha olsa alıyorduk!', (t) => t.better < 1],
  ['Kürsü de kürsüdür, fotoğrafta çıkacağız!', (t) => t.me.rank <= 3],
  ['Nefesi erken yaktık, ders oldu.', (t) => t.me.stamina < 5],
  ['Bugün onların günüydü, haftaya bizim!', (t) => t.better > 4],
  ['Sondan başladık, sona vefalı çıktık!', last],
  ['Atım “bu ısınmaydı” diyor!'],
  ['Kazanmadık ama en çok biz güldük!'],
];

export function fill(text: string, t: Talk): string {
  const left = t.left > 150 ? Math.round(t.left / 50) * 50 : Math.max(10, Math.round(t.left / 10) * 10);
  return text
    .replaceAll('{rakip}', t.other?.jockey.name ?? '')
    .replaceAll('{at}', t.other?.profile.name ?? '')
    .replaceAll('{kalan}', String(left))
    .replaceAll('{sira}', String(t.me.rank));
}
