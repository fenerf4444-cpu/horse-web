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
  /** The horse next in front, the one next behind and the leader, for lines that name them. */
  front?: HorseSimState | null;
  chaser?: HorseSimState | null;
  leader?: HorseSimState | null;
}

type Test = (t: Talk) => boolean;
/** A remark and the answer that belongs to it. `{rakip}` and `{at}` are the other rider and horse, `{kalan}` the metres left, `{sira}` the speaker's place, `{on}`, `{arka}` and `{lider}` the horses in front, behind and leading. */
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
  ['Yanından geçerken selam verdim, almadın!', 'Aldım, dönüşte iade edeceğim!'],
  ['{at} bana bakıp duruyor, âşık mı oldu?', 'Hayır, nereden geçeceğini seçiyor!'],
  ['Kırbacını düşürdün galiba?', 'Düşürmedim, sana gerek duymadım!'],
  ['Antrenörün “sabret” demedi mi sana?', 'Dedi. Senin için de “yorulur” dedi!'],
  ['Hadi {rakip}, beraber girelim çizgiye!', 'Olur, ben bir boy önden gireyim!', late],
  ['Bu ganyan bana yazar!', 'Yazar, silgisi bende!', late],
  ['Seni aynadan görüyorum, küçülüyorsun!', 'Aynadaki cisimler göründüğünden yakındır!'],
  ['Senin atın ayağı mı ağrıyor?', 'Hayır, seni geçmemek için kendini zor tutuyor!'],
  ['Yolu ben açtım, teşekkür yok mu?', 'Teşekkürü finişte ederim, önünden!'],
  ['Nabzım seksen, seninki kaç?', 'Saymadım, tribün çok bağırıyor!', late],
  ['Viraj çıkışında görüşürüz {rakip}!', 'Görürsün: sırtımı!', bend],
  ['Dışarıdan geldim, kimse görmedi!', 'Gördük, çok yer dolaştın!', (t) => t.outside],
  ['İçeriden geçmek sanat işi!', 'Sergin kısa sürecek!', (t) => !t.outside],
  ['Ben daha vitesi büyütmedim!', 'O ses şanzımandan geldi o zaman!', early],
  ['Birinci tur ısınmaydı, şimdi başlıyoruz!', 'Ben çoktan başladım, yetiş!', early],
  ['Lider olunca manzara değişiyor!', 'Bak bak, az kaldı seyretmeye!', leading],
  ['En arkadan buraya kadar geldim!', 'Yorulmuşsundur, biraz dinlen!', (t) => t.gained >= 4],  ['Bugün yol tarifi bende {rakip}, beni takip et!', 'Takip ediyorum, ceza keseceğim!'],
  ['Atına söyle, fotoğrafta gülümsesin!', 'Gülümsüyor zaten, senin halini gördü!'],
  ['Sabah ne yedin de bu kadar yavaşsın?', 'Sabır yedim, birazdan hazmedeceğim!', early],
  ['Ahırda kapıyı açık mı unuttun?', 'Açık bıraktım, sen dönünce girersin!'],
  ['Senin dizgin mi uzun, yol mu?', 'Yol kısa, seninki uzun gelecek!'],
  ['Bu tempoyla bayrama yetişirsin!', 'Bayramlığım hazır, çizgide giyeceğim!'],
  ['Kulağına bir sır vereyim: ben daha yorulmadım!', 'Ben de sana vereyim: atın yoruldu!', late],
  ['Geçiyorum {rakip}, camları kapat!', 'Kapattım, tozun içeri girmesin!'],
  ['Seninle aynı karede olmak güzel!', 'Tadını çıkar, kare birazdan tek kişilik!'],
  ['Cemal Usta selam söyledi!', 'Aleyküm selam, taktiğini de söyleseydi!'],
  ['Eyerin ters mi senin?', 'Ters olan sıralama, birazdan düzelteceğim!', (t) => t.me.rank === 1],
  ['Bahsine var mısın, önce ben!', 'Kaybeden yulaf çuvalı taşır!', early],
  ['Viraj dar, dikkat et taze boya!', 'Boyan sende kalsın, ben geçtim!', bend],
  ['Düzlükte konuşuruz demiştin, buyur!', 'Konuşmuyorum, koşuyorum!', both(late, straight)],
  ['Yağmurda kayarsan tutarım, merak etme!', 'Sen kendini tut, ben çizmeyle geldim!', rain],
  ['Üşüdüysen atkımı vereyim!', 'Atkı kalsın, arkamdan el salla!', snow],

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
  ['Senin nal kaç numara?', 'Kırk iki, dar kalıp!'],
  ['Akşam yemekte ne var?', 'Yulaf. Dün de yulaftı, yarın da yulaf!'],
  ['Kulakların niye arkaya yatık?', 'Seni dinlememek için!'],
  ['Sen hangi haradansın?', 'Söylesem kıskanırsın!'],
  ['Ben aslında dizi atı olacaktım.', 'Belli, yavaş çekim koşuyorsun!'],
  ['Omuz atma, gıdıklanıyorum!', 'Omuz değil o, sevgi!'],
  ['Bana neden dişini gösteriyorsun?', 'Gülümsüyorum, fotofiniş var!', late],
  ['Senin jokey ağır mı?', 'Elli altı kilo, yarısı kask!'],
  ['Acele etme, beraber gidelim.', 'Olur, sen arkadan beraber gel!'],
  ['Havuç mu, elma mı?', 'Önce kupa, sonra ikisi de!'],
  ['Bir sinek var burnumda!', 'Hızlan, tutunamaz!', sunny],
  ['Rüzgâr kulaklarımı ıslık gibi çalıyor!', 'Parça güzelmiş, nakaratta geçeceğim!', windy],
  ['Buz pateni mi yapıyoruz?', 'Sen düşünce üç puan alırım!', snow],
  ['Burnumdan duman çıkıyor!', 'Tren misin kardeşim? İstasyonda in!', snow],
  ['Bu yağmurda balık tutulur!', 'Tut, ben o arada geçeyim!', rain],
  ['Dışarıdan dolaşmaktan başım döndü.', 'İç kulvar bende, kiralık değil!', bend],
  ['Ayakkabım çözüldü galiba.', 'Nalın bağcığı mı olurmuş, koş!', early],  ['Seyisin seni çok şımartıyor.', 'Kıskanma, sana da bir havuç ayırtırım!'],
  ['Koşarken şarkı söylüyor musun?', 'Söylüyorum, dört nal usulü!'],
  ['Dün seni rüyamda gördüm.', 'Arkandan mı bakıyordum? Olmaz öyle rüya!'],
  ['Emekli olunca ne yapacaksın?', 'Çayırda yatıp bu yarışı anlatacağım!'],
  ['Battaniyen ne renkti senin?', 'Şampiyon rengi. Birazdan görürsün!'],
  ['Nalbantın kim?', 'Sırrımı vermem, sıraya girersin!'],
  ['Bu pistte yem satılıyor mu?', 'Satılsa burada ne işin olurdu?'],
  ['Jokeyim sana bakma dedi.', 'Benimki de. Demek ikimiz de yakışıklıyız!'],
  ['Kaç saat uyudun?', 'Ayakta uyudum, sayamadım!', early],
  ['Son virajda ne yapacaksın?', 'Döneceğim. Planım bu kadar!', bend],
  ['Ciğerin ne durumda?', 'Körük gibi. Seninkini de şişireyim mi?', (t) => !!t.other && t.other.stamina < 45],
  ['Çizgide kim bekliyor?', 'Annem. Geç kalma dedi!', late],
  ['Güneş gözlüğü takmayı unutmuşum.', 'Gözünü kapat, ben haber veririm. Vermem!', sunny],
  ['Çamurda yüzmek serbest mi?', 'Serbest, kulvar kiralamak paralı!', rain],
  ['Kardan iz bırakıyorum, takip et!', 'O izden geçip önüne çıkacağım!', snow],
  ['Projektöre bakma, kör olursun!', 'Ben yıldız gibi parlamaya alışığım!', night],
  ['Adın çok uzun, kısaltayım mı?', 'Kısalt: “birinci” de geç!'],
  ['Bu yarıştan sonra tatil var mı?', 'Sana var, ben kupayla poz vereceğim!'],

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
  ['Kapı arkamdan kapandı. Demek ki tek yol ileri!'],
  ['Sabah tartıldım, formdayım. Sen de az yeseydin!'],
  ['Kulaklarım kapıda, bacaklarım yayda. Hazırım.'],
  ['Yandaki çok konuşuyor. Pistte susturacağım.'],
  ['Derin nefes al patron, elin titriyor. Yoksa ben miyim?'],
  ['Kaçıncı kapıdayız? Fark etmez, birinci çıkacağız.'],
  ['Planı unuttum. Sen hatırlat, ben koşarım.'],
  ['Burnumdan duman çıktı. Motor ısındı, gidebiliriz!', snow],
  ['Çamur banyosu bedava bugün. Gözlüğünü indir!', rain],
  ['Güneş tam tepede. Terlemeden bitirelim şu işi.', sunny],
  ['Rüzgâr var, yeleni topla patron. Pardon, benimkini.', windy],  ['Kapıda beklemek sıra beklemek gibi. Numaratör yok mu?'],
  ['Sağımdaki esniyor. Kolay lokma.'],
  ['Bu sabah aynaya baktım, kazanan gördüm.'],
  ['Kalbim davul oldu, düğün var sanki.'],
  ['Elif yelemi ördü, bozan ödesin!'],
  ['Toprağı kokladım: bugün benim günüm.'],
  ['Gözlerimi kapattım, finişi prova ediyorum.'],
  ['Kapı gıcırdıyor, yağlamayı unutmuşlar. Kulağım hassas!'],
  ['Cebinde şeker varsa yarıştan sonra konuşuruz patron.'],
  ['Kum mu çim mi fark etmez, yol benim.'],
  ['Bu gece tribün beni bekliyor, saçım nasıl?', night],
  ['Islak kapı, ıslak yele. Keyfim kuru kalsın yeter.', rain],

];

/** What the player's own horse says to its rider, by situation. */
export const SOLO = {
  flow: [['Bu ritim bana türkü gibi geliyor!'], ['Adımlarım yağ gibi akıyor, dokunma sakın!'], ['Kendimi taydım sanıyorum yine!'], 
    ['İşte bu tempo! Nefesim de keyfim de yerinde.'], ['Ritmi bulduk, bozanı ısırırım!'], ['Böyle gidersek son düzlüğe cebim dolu girerim.'], ['Sen otur, manzarayı izle, bende bu iş.'],
    ['Rüzgâr yeleme fön çekiyor, sakın bozma!'], ['Kalbim saat gibi. Hem de İsviçre malı.'], ['Ellerin bugün yumuşak. Beğendim.'], ['Nallarım kendi kendine sayıyor: bir, iki, üç, dört.'],
    ['Hiç zorlanmıyorum. Şüphelenmeye başladım.'], ['Bu kıvamı şişele, her hafta içelim!'], ['Sanki pist bizim altımızdan kayıyor.'], ['Böyle binersen sana kızamıyorum bile.'],
  ],
  lead: [['Öndeki hava başka, herkes denemeli. Ama sırayla!'], ['Arkaya bakma patron, onlar bize bakıyor.'], 
    ['Önümde kimse yok. Manzara çok güzelmiş!'], ['Liderlik bana yakıştı, değil mi?'], ['Tozu onlar yutsun, ben değil!', (t) => !rain(t) && !snow(t)], ['Çamuru onlar yesin, ben temizim!', rain], ['Arkadan nal sesi geliyor. Bakma, moral veririz.'],
    ['Böyle gelirse kırmızı halı isterim.', late], ['Yolu ben seçiyorum, onlar kopyalıyor.'], ['Kamera bizi çekiyor. Dik otur!'], ['Tempoyu ben veriyorum, herkes dans etsin!'], ['Önde gitmek yalnızlık işi. Alıştım.'],
    ['{arka} arkadan bakıyor. Kuyruğumu tarattım ya!'], ['Kartopu bile yetişemez bana!', snow], ['Kimseye siper olmak istemiyorum, biraz uzaklaşalım.'], ['Rüzgârı ben kesiyorum, parsayı onlar topluyor!'],
  ],
  spent: [['Bacaklarım dilekçe yazıyor: izin istiyorum!'], ['Nefesim kayboldu, gören haber versin!'], ['Pilim bitti patron. Dizgini çek, nefes alayım!'], ['Yıldızlar görüyorum, hem de gündüz!', (t) => !night(t)], ['Bacaklarım “mesai bitti” diyor!'], ['Ciğerim eyere yapıştı! Bırak bir soluklanayım.'], ['Depo boş, yedekte de yok!'], ['Bir dakika, burnum nefes almayı unuttu!'], ['Çeksene dizgini, dilim yere değecek!']],
  sulk: [['Yeter ama! Davul muyum ben?'], ['Küstüm, koşmuyorum. Üç saniye!'], ['O kırbacı bir de sen tatsana!'], ['Vurma, konuşarak da anlaşırız!'], ['Bunu yazdım bir kenara. Nalla yazdım!'], ['Bir daha yaparsan seni ilk su birikintisine bırakırım!', rain], ['Ben at oldum olalı böyle muamele görmedim!']],
  boxed: [['Dolmuş gibi sıkıştık, müsait bir yerde dışarı al!'], ['Dört yanım at dolu, biri bir adım çekilsin!'], 
    ['Önüm duvar gibi! Beni dışarı çıkar.'], ['Kuyruk seyretmeye gelmedim ben!'], ['Öndekinin kuyruğu burnuma giriyor, hapşıracağım!'], ['Trafik kilit, bir boşluk bul patron!'],
    ['{on} yolu parselledi! Tapusu mu var?'], ['Önde kapı kapalı, zil de çalışmıyor.'], ['Sola mı sağa mı? Söyle, buradan çıkalım!'], ['Bacaklarım gitmek istiyor, önüm bırakmıyor!'], ['Korna olsa çalardım!'], ['Sıkıştık! Sabret, biri mutlaka açılır.'],
  ],
  tired: [
    ['Baldırlarım yanıyor, biraz dizgin lütfen.'], ['Dört ayağım var, dördü de yoruldu.'], ['Nefesim önden gitti, ben yetişeceğim.'], ['Direği biri yaklaştırsa olmaz mı?', late], ['Bu pist bu sabah daha kısaydı!'],
    ['Ter gözüme kaçtı, ağlamıyorum!'], ['Biraz sus da nefes alayım. Ha, susan benim.'], ['Göğsüm körük gibi, ama hâlâ çalışıyor.'], ['Yarın izinliyim, değil mi?'], ['Son damlayı saklıyorum, yerini söyle!', (t) => t.left > 250],
  ],
  back: [['Geriden gelen masalı güzel biter.'], ['Onlar kavga ederken ben nefes biriktiriyorum.'], 
    ['Acele etme, onları son düzlükte yerim.', (t) => !late(t)], ['Buradan hepsinin planı görünüyor.'], ['Sondan sayarsak birinciyiz!', last], ['Bırak kaçsınlar, nefeslerini sayıyorum.', (t) => t.left > 500],
    ['Arkada olmanın iyi yanı: herkes önümde. Kötü yanı da bu.'], ['Avcı arkadan gelir patron. Bekle.', (t) => t.left > 450], ['Hepsini tek tek geçeceğim, liste tuttum.'], ['Öndekiler hızlı gidiyor. Güzel, yansınlar!', early],
    ['{sira}. sıra. Şimdilik diyelim.'], ['Çorba soğumadan önlere bir uğrasak mı?', (t) => t.left < 700],
  ],
  fast: [
    ['Yavaş patron, bu gazla finişi göremem!'], ['Daha {kalan} metre var, hepsini şimdi yakma!', (t) => t.left > 500], ['Gaz pedalı değil o, benim!'], ['Bu hızla giderim ama kimseye söyleme, dönemem!'],
    ['Nefesim para gibi, saça saça gidiyorsun!'], ['Biraz ağırdan al, fatura son düzlükte gelir.', (t) => t.left > 450], ['Alarm çalıyor! Yok, o benim kalbimmiş.'], ['Koşuyoruz da, kimden kaçıyoruz?', leading],
  ],
  final: [['Kalbimde kalanı da veriyorum!'], ['Şimdi ya da yulafsız bir ömür!'], 
    ['{kalan} metre! Şimdi değilse ne zaman?'], ['Elma kovasını görüyorum, bas!'], ['Tribün ayakta, beni bekletme!'], ['Öndekinin nefesi kesildi, duyuyorum. Bas!', (t) => t.me.rank > 1], ['Kimse gelmesin, bu düzlük bizim!', leading],
    ['Bütün yulafların hatırına, haydi!'], ['Ne varsa şimdi! Yarına saklamak yok!'], ['Boynumu uzatıyorum, sen de eğil!'], ['{on} orada! Gözüme kestirdim!', (t) => t.me.rank > 1], ['Direk bize geliyor, biz direğe!'],
    ['Aynaya güzel çıkacağım, bas!'], ['Uyan patron, düğün evi burası!'], ['Arkandan gelen {arka}! Bakma, sür!', leading], ['Son {kalan} metre, bacaklarım kanat oldu!'],
  ],
  calm: [
    ['Bir at bara girmiş. Sonunu unuttum, ben de atım.'], ['Kilo mu aldın sen? Eyer öyle diyor.'], ['Sana bir sır vereyim: pist yuvarlak, aynı yere geliyoruz.', bend], ['Eve dönünce kuyruğumu ördüreceğim.'], ['Dün rüyamda sen beni taşıyordun. Çok yavaştın.'],
    ['Bu çimen çok taze, bir ısırık alsam mı?', (t) => t.left > 900], ['Seyis bana “aslanım” diyor. Kimlik bunalımındayım.'], ['Nalbant “bunlar kışlık” dedi. Yine kandırdı.'], ['Şu bulut anneme benziyor.', (t) => !night(t)],
    ['Bana bir türkü söyle, dört nala uysun.'], ['Kulağımın arkası kaşınıyor. Yarıştan sonra unutma.'], ['Eyerim yeni, gıcırdıyor. Hava atıyorum.'], ['Sen kaç yarış kazandın? Ben saymayı bırakmadım, hiç başlamadım.'],
    ['Yanımızdan geçen direkler hep aynı. Şüpheli.'], ['Bugün göz göze geldiğim bütün atlar kaçıyor.'], ['Dizginleri sıkma, el ele tutuşuyor gibiyiz.'],
  ],
  rain: [['Bulutlar bana özel çalışıyor bugün.'], ['Her adımda şap şap, kendi alkışımı yapıyorum.'], ['Fönüm bozuldu ya!'], ['Bir şemsiye tutsan bana, hayır demem.'], ['Su birikintisinde kendimi gördüm, yakışıklı!'], ['Damlalar gözüme gözüme! Sileceğim yok ki benim.'], ['Dört nal, dört çizme isterdi bu hava.'], ['Yağmur yağsın, benim göbeğim yüzer!'], ['Islak at kokusu nasılmış patron? Alışırsın.']],
  mud: [['Ağzıma çamur geldi. Tuzu az.'], ['Gözlüğünü sil, ben de seni göreyim!'], ['Öndeki bize pist servisi yapıyor!'], ['Çamur maskesi yaptırdım, on yaş gençleştim.'], ['Bu çamurla saksıya çiçek dikilir!'], ['Biraz yana kayalım, hedef tahtası olduk!']],
  sand: [['Öndekinin attığı kumlar dişimde gıcırdıyor!'], ['Kum fırtınası mı bu? Yok, {on} geçiyor.'], ['Gözüme kum kaçtı, duygulandım sanma.'], ['Plajı severim ama yüzüme değil!'], ['Bir tık yana çık, kum banyosu bitti!'], ['Kumdan kale yapacak kadar malzeme topladım.']],
  snow: [['Burnumdan duman çıkıyor, motor ısındı!'], ['Kar tanesi dilime kondu. Vanilyalı!'], ['Battaniyem ahırda kaldı, hızlı koş da ısınalım!'], ['Bıyıklarım buz tuttu, gülme!'], ['Nallarımın altı kartopu oldu.'], ['Kızak yok, geyik yok, ben varım!'], ['Üşümüyorum, titreyen eyer.']],
  wind: [['Rüzgâr karşıdan geliyor, birinin arkasına girelim!'], ['Yelem gözüme giriyor, toka var mı?'], ['Bu rüzgâr beni itiyorsa adını yazdır, ortak olsun.'], ['Kulaklarım yelken oldu, iskele alabanda!']],
  sunny: [['Bu havada koşulmaz, uçulur.'], ['Ensem yandı, gölgeli kulvar yok mu?'], ['Güneş sırtımı ısıttı, keyfim yerinde.'], ['Gözlüğün var, benim niye yok?'], ['Gölgem bile bana yetişemiyor!'], ['Bronzlaşıyorum patron, eyer izi kalacak.']],
  night: [['Kendi nal sesimden ürktüm, gece işte.'], ['Bu saatte ahırda uyuyor olmam lazımdı.'], ['Projektör iyi tarafımı aldı mı?'], ['Gece vardiyası zammını konuşalım mı?'], ['Yıldızlar yukarıda, bir tanesi de burada.'], ['Karanlıkta güzel koşarım, yorulduğum görünmez.'], ['Ay dede bizi izliyor, düzgün bin!']],
  /** In the slipstream. */
  siper: [['Öndekine teşekkür kartı yazalım, rüzgârı o yiyor.'], ['Gölgesine saklandım, haberi yok.'], 
    ['{on} rüzgârı kesiyor, ben bedava gidiyorum!'], ['Burası sıcacık. Biraz daha kalalım.'], ['Öndeki yel değirmeni, ben ununu alıyorum.'], ['Nefesim geri geliyor, sakın çıkma buradan!'], ['Otobüsün arkasındaki bisikletli gibiyiz!'],
    ['Rüzgâr başkasının derdi artık.'], ['{on} çalışsın, ben faiz topluyorum.'], ['Tam arkasında kal, saklambaç oynuyoruz.'], ['Bir at boyu mesafe, en tatlı yer burası.'], ['Biletsiz yolcuyum, kondüktöre söyleme!'],
    ['Öndeki yorulsun, ben hesap yapıyorum.'], ['Kuyruğu perde gibi, arkası rahat.'], ['Siperdeyiz patron. Kafanı da eğ!'], ['Ciğerlerim bu mahalleyi sevdi.'],
  ],
  siperReady: [
    ['Nefesim doldu taştı! Çıkar beni, fırlayalım!'], ['Yay gerildi patron, bırak gitsin!'], ['Yeter dinlendik. Yana aç, {on} şaşırsın!'], ['Şimdi çıkarsak sapan taşı gibi gideriz!'], ['Arkada otura otura uyuşacağım, hadi!'], ['Kapıyı aç, içeride duramıyorum!'], ['Dinlendim, doydum, sıra bende!'], ['{on} bizi unuttu. Tam zamanı!'],
  ],
  sling: [['Sapandan fırlamış gibiyiz!'], ['Rüzgâr, ben geldim!'], ['{arka} ne olduğunu anlamadı bile!'], ['Bedava yolculuk bitti, şimdi ben sürüyorum!'], ['Gördün mü sıçramayı? Kediler öğrensin!'], ['Hesabı ödemeden kalktık masadan!']],
  passed: [['Bir isim daha listeden silindi!'], ['Yol verdi sağ olsun, ya da veremedi!'], 
    ['Bir eksildi, sıradaki gelsin!'], ['Geçerken göz kırptım, görmedi.'], ['{arka} arkada kaldı, el salladım!'], ['Bir tane daha! Tadını aldım bu işin.'], ['Affedersin {arka}, acelem vardı.'], ['Artık {sira}. sıradayız, manzara güzelleşiyor.'], ['Üstünden değil, yanından geçtim. Kibarım.'], ['Çentik attım eyerin kenarına!'],
  ],
  lost: [['Geçsin bakalım, uzun ip uzun yol.'], ['Bir anlık dalgınlık, bedelini o ödeyecek!'], 
    ['O neydi öyle? Biri geçti!'], ['{on} geçti! Sen de gördün, değil mi?'], ['Bırak, kuyruğunu ezberleyeyim, geri alırız.'], ['Geçti ama soluğunu duydum. Dayanamaz!'], ['Bunu üstüme alındım, haberin olsun!'], ['Tamam, şimdi sinirlendim.'], ['Yanlışlıkla yol verdim, bir daha olmaz.'],
  ],
  pressed: [
    ['Ensemde nefes var! Senin değilse kimin?'], ['{arka} yaklaşıyor, nallarını duyuyorum.'], ['Arkadaki çok sessiz geliyor. Beğenmedim.'], ['Biri kuyruğuma göz dikti!'], ['{arka} geliyor, kapıyı kapat!'], ['Kulaklarım arkada: bir boy, belki daha az.'], ['Arkamızda misafir var, çay koymuyoruz!'],
  ],
  chase: [
    ['{lider} uzadı gitti! Bilet mi aldı erkenden?'], ['Kaçan çok kaçtı. Nefesi yeter mi dersin?', (t) => t.left > 350], ['Öndeki nokta gibi kaldı. Büyütelim onu!'], ['Bırak {lider} kaçsın, faturası gelir.', (t) => t.left > 450], ['Fark açık ama yol uzun.', (t) => t.left > 600], ['Şimdi yavaş yavaş yaklaşalım, duymasın.'], ['O hızla giden ya kazanır ya ders olur.'],
  ],
  reeling: [['{on} geri geliyor, görüyor musun?'], ['Aradaki fark eriyor, dondurma gibi!'], ['Yaklaştıkça küçülüyor gözümde!'], ['{on} yoruldu, adımları kısaldı.'], ['Bir nefes daha, yakaladık!'], ['Kokusunu aldım, bu iş bizim!']],
  away: [['Arkada kimse kalmadı mı? Yankı yapıyor!'], ['Fark açıldı, ama gevşemek yok!'], ['Bizi dürbünle izliyorlar.'], ['Arkama baktım, {arka} el sallıyor.'], ['Yalnız koşmak güzel, kimse kuyruğuma basmıyor.']],
  nose: [['Burun buruna! Benim burnum daha uzun!'], ['Boynumu uzattım, dilimi de uzatırım!'], ['Gözünün içine bakıyorum, önce o kırpacak!'], ['Milim milim! Nefesini tut patron!'], ['Bu fotoğrafta önde ben çıkacağım!'], ['Kafa kafaya gidiyoruz, inatçı olan kazanır!'], ['Pes etmem! Annem de etmezdi!']],
  bend: [
    ['Viraj geldi, içeri yat!'], ['Dönerken iç bacağım kısa kalsa keşke.'], ['Rayı yalaya yalaya dönelim, yol kısalsın.', (t) => t.me.lane < 1.5], ['Dıştan dönüyoruz, bu fazla mesai!', (t) => t.me.lane > 3], ['Virajı temiz dönersek düzlük bizim.'], ['Savrulma, içimde yulaf var!'],
    ['Merkezkaç dedikleri bu mu? Tanıştığıma memnun olmadım.'], ['Viraj çıkışına nefes sakla!', (t) => t.left > 400], ['Eğil patron, motosiklet gibi!'],
  ],
  home: [['Düzlük bizim evin yolu, gözüm kapalı giderim!'], ['Tribünü gör, boynunu uzat!'], ['Son düzlük! İşte beklediğim sahne!'], ['Viraj bitti, önümüz açık. Ne duruyoruz?'], ['Tribünün sesi geldi, tüylerim diken diken!'], ['Düzlüğü gördüm, ayaklarım kaşındı!'], ['Herkes burada kartını açar. Bizde as var!'], ['Finiş direğini görüyorum, saat gibi ufak!']],
  half: [['Orta yerdeyiz patron, hesabı iyi tut.'], ['Buraya kadar prova, bundan sonrası sahne.'], ['Yarısı bitti! Kötü haber: yarısı kaldı.'], ['Yarı yoldayız, depo yerinde mi?'], ['İlk yarı ısınmaydı. Asıl film şimdi.'], ['Buraya kadar iyiydik. Şimdi akıllı olalım.'], ['Yarışın ortası, tam tartı yeri: ne harcadık, ne kaldı?']],
  deep: [['Oh be! Ciğerlerim pencere açtı!'], ['Üçü de tam yerinde! İşte jokey dediğin!'], ['İçime dağ havası doldu!'], ['Bu nefesle bir tur daha dönerim!'], ['Ellerin ciğerlerimin anahtarı patron!'], ['Taze hava servisi! Teşekkürler!'], ['Göğsüm açıldı, eyer dar geldi!'], ['Bir nefes daha aldım, yarısı sana!'], ['Burnumdan girdi, nalımdan çıktı!'], ['Zamanlaman güzel, saat mi yuttun?'], ['İçimde rüzgâr gülü dönüyor!'], ['Soluğum yerine geldi, sahibine teslim!']],
  launch: [['İşte şimdi! Tam zamanı!'], ['Beklediğim işaret buydu!'], ['Saatini mi kurdun? Milimetrik!'], ['Tuttun tuttun, tam yerinde bıraktın!']],
  rail: [['İç kulvar kısa yol. Kimse bilmesin.'], ['Raya yakın gidelim, metreler cebimize.'], ['Bu ray benim çocukluk arkadaşım.'], ['En kısa yol içeriden, dedemden öğrendim.']],
  wide: [['Dışarıda çok geziyoruz, turist miyiz?'], ['Buradan yol uzun patron, içeri kaysak?'], ['Dış kulvarda manzara güzel ama metre çok.'], ['Fazladan koştuğum metreleri maaşa yazarım!']],
} satisfies Record<string, Remark[]>;
export type Mood = keyof typeof SOLO;

/** The rider talks back now and then; the same situations, from the saddle. */
export const RIDER: Partial<Record<Mood, Remark[]>> = {
  flow: [['Kulağın bende, gerisi kolay.'], ['Bu uyumu kimse bozamaz.'], ['Aferin aslanım, tam böyle!'], ['Nefesin güzel, bozmuyoruz.'], ['Sen koş, ben hesap yapıyorum.'], ['Eller sabit, tempo sabit. Çok iyi.']],
  lead: [['Güzel gidiyoruz, kendini yorma.'], ['Öndeyiz, acele yok.', (t) => !late(t)], ['Tempoyu biz kuruyoruz, onlar düşünsün.'], ['Sakin, arkana bakma, ben bakarım.'], ['Biraz soluk çal, kimse anlamaz.', (t) => t.left > 600]],
  boxed: [['Telaş yok, öndeki yorulacak.'], ['Sabret, burası açılacak.'], ['Bir boşluk yeter, hazır ol!'], ['Beyler, biraz yol verin!'], ['Dışarı alacağım seni, bekle.']],
  tired: [['Biliyorum yoruldun, ben de. Az daha.'], ['Az kaldı, dayan aslanım!', late], ['Biraz topla kendini, buradayım.'], ['Nefes al, sonra konuşuruz.']],
  back: [['Sıra bize de gelecek, sakin.'], ['Bırak gitsinler, bizim zamanımız var.', (t) => t.left > 500], ['Hepsini görüyorum, planım hazır.'], ['Acele eden erken yorulur.', early]],
  final: [['Dedemin ahırı için!'], ['Bir adım daha, bir adım daha!'], ['Haydi yürü, haydi!'], ['Ne varsa ver şimdi!'], ['Son {kalan} metre, bırakma!'], ['Tribün seni istiyor, yürü!'], ['{on} orada, al onu!', (t) => t.me.rank > 1], ['Uç, kanatlarını unutma!']],
  siper: [['{on} rüzgârı yesin, biz bekleyelim.'], ['Kafanı sakla, tam arkasındayız.'], ['Burada kal, nefes topla.'], ['Siper bedava, kullanalım.'], ['Acele etme, burası bizim dinlenme tesisi.'], ['Şu sırtın arkası pazar günü gibi.']],
  siperReady: [['Dinlendin mi? Çıkıyoruz!'], ['Şimdi yana açacağım, hazır ol!'], ['Bir, iki, üç dediğimde fırla!'], ['Yeterince saklandık, sahneye!']],
  sling: [['Haydi yürü!'], ['İşte böyle, rüzgârı del!'], ['Şaşırdılar, durma!']],
  passed: [['Temiz geçiş, eline sağlık. Yani nalına!'], ['Biri tamam, sıradaki!'], ['Güzel geçtik, sakin ol.'], ['Görüşürüz {arka}!']],
  lost: [['Bırak, geri alacağız.'], ['Panik yok, nefesi bizden az.'], ['Not ettim, {on}. Not ettim.']],
  pressed: [['Arkadan geliyorlar, bir tık ver!'], ['{arka} kapıda, açmıyoruz!'], ['Duyuyorum, duyuyorum. Sen önüne bak.']],
  chase: [['{lider} erken kaçtı, bekleyelim.', (t) => t.left > 450], ['Farkı yavaş yavaş kapatacağız.'], ['Gözünü {lider} üstünden ayırma.']],
  reeling: [['Geliyoruz {on}!'], ['Yaklaştık, aynı tempo!'], ['Yoruldu o, bak kuyruğuna!']],
  nose: [['Gözünü çizgiden ayırma!'], ['Başını uzat, başını!'], ['Bir burun yeter, bir burun!'], ['Bırakma onu, göz göze!']],
  bend: [['İçe yat, yolu kısalt.'], ['Virajda sakin, çıkışta bas.', (t) => t.left > 300], ['Eğil benimle, beraber dönüyoruz.']],
  home: [['Buradan sonrası yürek işi!'], ['Düzlük geldi, göster kendini!'], ['Şimdi başlıyoruz ortak!'], ['Viraj bitti, dizgini saldım!'], ['Şu direğe kadar, hepsi bu!'], ['Önün açık, tribün ayakta!']],
  half: [['Yarısı tamam, akıllı gidiyoruz.'], ['İyi gidiyoruz, nefesini sakla.'], ['Yarı yol. Kimin nefesi kaldı, bakalım.'], ['Buradan sonrası akıl işi.']],
  deep: [['Tam zamanında üç nefes! Aferin bize.'], ['Hissettim, göğsün açıldı!'], ['Bir, iki, üç: ciğerler doldu!'], ['Nefesini tuttum, sen koş!'], ['Güzel, bir derin nefes daha cebimizde.'], ['Beraber soluyoruz, beraber koşuyoruz.'], ['İşte ritim bu, kulağın bende olsun.']],
  launch: [['Şimdi! Yürü!'], ['İşte bu an için bekledim!'], ['Kapıyı açtım, uç!'], ['Tam yerindeyiz, bas aslanım!']],
  snow: [['Ellerim dondu, sen beni ısıt.'], ['Kar gözlüğe yapıştı, sen gör benim yerime.']],
  mud: [['Gözlüğüm çamur, bir tane daha indiriyorum.'], ['Hiçbir şey görmüyorum. Sana güveniyorum!']],
  sand: [['Yüzüm kum içinde, yana kayalım.'], ['Zımpara gibi geldi bu!']],
  rain: [['Yağmur iyi, tozu alıyor.'], ['Dizginler kaygan, sıkı tutuyorum.']],
};

/** What horses and riders close in front of the player let slip, by what happens to them. */
export const RIVAL = {
  bolting: [['Kaçıyorum! Tutabilene aşk olsun!'], ['Bugün baştan sona ben!'], ['Yetişemezsiniz, bugün hafifim!'], ['Önde hava temiz, gelmeyin!']],
  fading: [['Dizlerim... Kim uzattı bu pisti?'], ['Çok erken bastık, demiştim!'], ['Ciğerim bitti, siz devam edin!'], ['Bana ne oluyor? Direkler durdu!'], ['Bir su molası olsaydı...']],
  sweeping: [['Yol verin, dıştan geliyorum!'], ['Bekledim, bekledim, şimdi sıra bende!'], ['Viraj benim uzmanlığım!'], ['Uyandım! Kim kaldı önümde?']],
  shadowing: [['Ben liderin gölgesiyim, güneş batana kadar.'], ['Bir boy arkasındayım, acelem yok.'], ['O koşsun, ben sayıyorum.']],
  mudslinging: [['Kusura bakma, arkaya servis yapıyorum!', rain], ['Arkada kim varsa gözlüğünü indirsin!'], ['Toz mu geldi? Ondan önce ben geldim!', (t) => !rain(t) && !snow(t)]],
  even: [['Benimki bugün çok kararlı.'], ['Sessiz olun, planım var.'], ['Biraz daha yaklaş, çekinme!'], ['Arkamda biri var, hissediyorum.'], ['Bugün favori kimdi, unuttum.']],
} satisfies Record<string, Remark[]>;
export type RivalMood = keyof typeof RIVAL;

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
  ['Burunla kazandık! Atımın burnunu sigortalatacağım!', (t) => t.better < 0.2],
  ['Son adımda aldık, nefesim hâlâ pistte!', (t) => t.better < 0.6],
  ['Başından sonuna öndeydik, kimse görmedi yüzümüzü!', (t) => t.better > 2],
  ['Teşekkürler ortak, bugün sen konuştun!'],
  ['Şu kulaklara bak, gülüyor kerata!'],
  ['Bu yarışı torunlarıma anlatırım, dört nala!'],
  ['Kar da yağsa kupa sıcak!', snow],
  ['Projektörler altında birinciyiz, ışığı kapatmayın!', night],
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
  ['Fotoğrafı iki kere bakacağım, inanmıyorum!', (t) => t.me.rank === 2 && t.better < 0.3],
  ['Yarım boy! Kahvaltıda yarım elma fazla yeseydi!', (t) => t.better < 0.8],
  ['Yolu bulamadık, trafik çoktu.', (t) => t.me.rank > 3],
  ['Erken kalktık, geç kaldık. İkisi bir arada!', (t) => t.me.stamina < 5],
  ['Nefesimiz kalmış, keşke daha erken bassaydık.', (t) => t.me.stamina > 25],
  ['Sorun yok ortak, terini sil, yine geliriz.'],
  ['Kaybettik ama yelesi güzel dalgalandı!'],
  ['Hocam bir tur daha olsa kesin alırdık!'],
];

/** Whether everybody the line names is there to be named. */
export const canName = (text: string, t: Talk): boolean =>
  (!!t.front || !text.includes('{on}')) && (!!t.chaser || !text.includes('{arka}')) && (!!t.leader || !text.includes('{lider}'));

export function fill(text: string, t: Talk): string {
  const left = t.left > 150 ? Math.round(t.left / 50) * 50 : Math.max(10, Math.round(t.left / 10) * 10);
  return text
    .replaceAll('{rakip}', t.other?.jockey.name ?? '')
    .replaceAll('{at}', t.other?.profile.name ?? '')
    .replaceAll('{kalan}', String(left))
    .replaceAll('{sira}', String(t.me.rank))
    .replaceAll('{on}', t.front?.profile.name ?? '')
    .replaceAll('{arka}', t.chaser?.profile.name ?? '')
    .replaceAll('{lider}', t.leader?.profile.name ?? '');
}
