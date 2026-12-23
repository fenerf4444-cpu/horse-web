/** The career story: a small stable, one horse, twelve races. Trainer, groom and rival owner are invented people. */
export type Speaker = 'cemal' | 'elif' | 'nevzat' | 'at' | 'rakip';
/** `{at}` is the player's horse, `{rakip}` the rival of the chapter; no suffix may follow either. */
export type StoryLine = [Speaker, string];

export interface StoryChapter {
  title: string;
  /** Horse the chapter is about beating; it always runs. */
  rival: string;
  /** Worst place that still moves the story on. */
  goal: number;
  /** Lira for the winner. */
  purse: number;
  before: StoryLine[];
  won: StoryLine[];
  /** Made the goal without winning. */
  passed: StoryLine[];
  missed: StoryLine[];
}

export const PEOPLE: Record<Exclude<Speaker, 'at' | 'rakip'>, { name: string; role: string }> = {
  cemal: { name: 'Cemal Usta', role: 'Antrenör' },
  elif: { name: 'Elif', role: 'Seyis' },
  nevzat: { name: 'Nevzat Bey', role: 'Gümüş Eküri sahibi' },
};

export const PROLOGUE: StoryLine[] = [
  ['cemal', 'Geldin demek. Deden bu ahırı sana bıraktı: bir yem deposu, delik bir çatı ve şu eski kronometre.'],
  ['elif', 'Bir de ben varım. Atlara ben bakıyorum. Çatıya da bakıyorum ama o hâlâ delik.'],
  ['nevzat', 'Başınız sağ olsun. Ahırı bana satın, bu iş bitsin. Burası benim atlarıma güzel bir otopark olur.'],
  ['cemal', 'Satılık değil Nevzat. Çocuk, Şampiyonluk Turu’nda on iki büyük koşu var. Hepsini koşup son kupayı alırsak bu ahır kurtulur.'],
  ['nevzat', 'Tek atla mı? Bahse varım. Finali kazanırsanız çatınızı ben yaptırırım. Kazanamazsanız anahtarları alırım.'],
  ['cemal', 'Duydun. Şimdi bir at seç. Yolun sonuna kadar yanında o olacak, iyi düşün.'],
];

export const NEW_HORSE: StoryLine[] = [
  ['elif', 'Yeni misafirimiz geldi! Samanını kabarttım, adını kapıya yazdım.'],
  ['at', 'Oda fena değil. Çatıdaki deliği de yıldız manzarası sayıyorum.'],
];

export const CHAPTERS: StoryChapter[] = [
  {
    title: 'Dedemin kronometresi', rival: 'hizlibatur', goal: 4, purse: 200_000,
    before: [
      ['cemal', 'İlk koşumuz. Deden derdi ki at yarışı ayakla değil sabırla kazanılır. İşaretçiyi yeşilde tut, gerisi gelir.'],
      ['elif', '{rakip} kapıdan ok gibi çıkıyor. Peşine düşme, bırak yorulsun.'],
      ['at', 'Ben hazırım. Yalnız kahvaltıdaki havuç azdı, not düştüm.'],
    ],
    won: [
      ['elif', 'Birinci! İlk koşuda birinci! Çatı akıyor ama ben ağlamıyorum, yağmur bu.'],
      ['cemal', 'Kronometreye baktım. Deden görseydi bir kere başını sallardı. Bu onda alkış demekti.'],
    ],
    passed: [
      ['cemal', 'İlk koşu için iyi. Tabelaya girdik, para kazandık. Şimdi eksikleri konuşalım.'],
      ['at', 'Benim eksiğim havuç. Yazın bunu.'],
    ],
    missed: [
      ['cemal', 'Olur. İlk koşuda herkes acele eder. Gücünü son düzlüğe sakla, yine deneriz.'],
      ['elif', 'Bir hazırlık koşusu yapsak iyi gelir. Hem mama parası çıkar.'],
    ],
  },
  {
    title: 'Kordon rüzgârı', rival: 'ribella', goal: 4, purse: 260_000,
    before: [
      ['elif', 'İzmir! Kumda koşacağız. Öndekinin arkasında kalırsan yüzüne kum yersin, benden söylemesi.'],
      ['cemal', '{rakip} son düzlükte çok sert gelir. Virajdan önce yerini al, iç kulvarda kapana kısılma.'],
      ['rakip', 'Kumdan korkan eve gitsin. Ben saçımı yeni yaptırdım, yine de buradayım.'],
    ],
    won: [
      ['rakip', 'Tamam, kabul. Ama rüzgâr benim tarafımdan esmedi.'],
      ['cemal', 'İki koşu, iki ders. Boşluğu görünce beklemedin, bunu sevdim.'],
    ],
    passed: [
      ['cemal', 'Yerimizi aldık. Son yüz metrede biraz daha gücün kalsaydı bambaşka olurdu.'],
      ['elif', 'Yelesinden hâlâ kum çıkıyor. Kordon’u eve getirdik.'],
    ],
    missed: [
      ['cemal', 'Kapana kısıldık. Önün kapanınca bekleme, dışa çık. Uzun yol, kapalı yoldan iyidir.'],
      ['at', 'Kum yedim. Tuzu eksikti.'],
    ],
  },
  {
    title: 'Nevzat Bey’in teklifi', rival: 'sahbatur', goal: 4, purse: 340_000,
    before: [
      ['nevzat', 'İki koşudur adınızı duyuyorum. Atınızı satın alayım, hem size de yol parası çıkar.'],
      ['elif', 'Atımız satılık değil. Yol paramız da var. Çoğu bozukluk ama var.'],
      ['cemal', '{rakip} öne geçerse kolay bırakmaz. Onu rahat koşturma, yanında bir nefes olsun.'],
    ],
    won: [
      ['nevzat', 'Şans. Güneş gözüne geldi hayvanın.'],
      ['at', 'Güneş herkese aynı güneş. Gözlük satıyorsanız alırım.'],
      ['cemal', 'Üç galibiyete ulaşan ahıra kulüp yeni at alma hakkı veriyor. Kasaya göz atarsın.'],
    ],
    passed: [
      ['cemal', 'Grup koşusunda tabelaya girdik. Artık bizi ciddiye alıyorlar.'],
      ['nevzat', 'Teklifim hâlâ geçerli. Biraz düştü ama geçerli.'],
    ],
    missed: [
      ['cemal', 'Lider rahat koşarsa yakalayamazsın. Tempoyu o değil, sen kur.'],
      ['elif', 'Moral bozmak yok. Hazırlık koşusu açık, bir tur atalım.'],
    ],
  },
  {
    title: 'Harran sıcağı', rival: 'kafkasli', goal: 3, purse: 450_000,
    before: [
      ['cemal', 'Mesafe uzuyor. Artık hızlı olan değil, gücünü akıllı harcayan kazanır.'],
      ['elif', '{rakip} hiç yorulmuyor. Dün ahırın etrafında sekiz tur attı, sonra esnedi.'],
      ['rakip', 'Yüzden fazla koşu koştum evlat. Sen daha dünkü saman balyasısın.'],
    ],
    won: [
      ['rakip', 'Helal olsun. Benim yaşıma gel, bir daha konuşalım.'],
      ['elif', 'Gün batımında kupa! Fotoğrafı çektim, parmağım biraz çıkmış.'],
    ],
    passed: [
      ['cemal', 'Uzun yolda ilk üçe girdik. Nefesimiz açılıyor.'],
      ['at', 'Nefesim açık da su nerede?'],
    ],
    missed: [
      ['cemal', 'Yolun yarısında kendini harcadın. Yeşilin altına düşmeden Dizgin’le dinlendir.'],
      ['elif', 'Bu mesafe ona uzun geldiyse ahıra uzun soluklu bir at yakışır, aklında olsun.'],
    ],
  },
  {
    title: 'Çatı yine akıyor', rival: 'yavuzstar', goal: 3, purse: 600_000,
    before: [
      ['elif', 'Dün gece fırtına çatının kalanını da aldı. {at} geceyi yağmurluğumla geçirdi.'],
      ['at', 'Yakıştı da. Kimse itiraz etmesin.'],
      ['cemal', 'Pist ağır. {rakip} omuz omuza kalınca hırslanır. Yanında uzun kalma, geçeceksen bir kerede geç.'],
    ],
    won: [
      ['cemal', 'Çamurda böyle koşan at az gördüm. Bir tanesi dedenindi.'],
      ['elif', 'Çatının parası çıktı! Ustalar yarın geliyor. Kova görevinden emekli oldum.'],
    ],
    passed: [
      ['elif', 'Çatının yarısının parası çıktı. Doğu tarafı kuru, batı tarafı duş.'],
      ['cemal', 'Ağır pistte ilk üç, az iş değil.'],
    ],
    missed: [
      ['cemal', 'Çamurda gaz verdikçe battık. Islak pistte acele eden kaybeder.'],
      ['at', 'Yağmurluğumu geri istiyorum.'],
    ],
  },
  {
    title: 'İki ahır, bir pist', rival: 'turbo', goal: 3, purse: 750_000,
    before: [
      ['nevzat', 'Bu hafta bütün gazeteciler burada. Yenilirken gülümseyin, güzel çıkar.'],
      ['cemal', '{rakip} öndekilerin hemen ardında oturur, kamçıyı görünce ikinci vitese geçer. Ondan önce hamleni yap ama erken de yapma.'],
      ['elif', 'Yani tam zamanında. Usta bunu her koşuda söylüyor, ben de her koşuda anlamış gibi yapıyorum.'],
    ],
    won: [
      ['nevzat', 'Gazeteye çıkmışsınız. Beni de köşeden kesmişler.'],
      ['cemal', 'Altı koşu bitti. Yarı yoldayız ve hâlâ ayaktayız.'],
    ],
    passed: [
      ['cemal', 'Yarı yol bitti. İkinci yarı daha dik, ama ayaklarımız alıştı.'],
      ['at', 'Dört ayağım var, ikisi alıştı. Diğerleriyle konuşacağım.'],
    ],
    missed: [
      ['nevzat', 'Fotoğrafta güzel gülümsemişsiniz ama.'],
      ['cemal', 'Boş ver onu. Kamçıyı erken vurduk. Son düzlükte gücün yetiyorsa vur, yoksa bekle.'],
    ],
  },
  {
    title: 'Projektörlerin altında', rival: 'ayabakan', goal: 3, purse: 950_000,
    before: [
      ['elif', 'Gece koşusu! Antalya ışıl ışıl. {at} gölgesine selam verdi, gölgesi cevap vermedi, biraz bozuldu.'],
      ['cemal', '{rakip} birinin rüzgârına saklanır, sonra görünmeden geçer. Aynada göremezsin, sesini dinle.'],
      ['rakip', 'Beni arıyorsanız arkanızdayım. Bir süre sonra önünüzde olacağım.'],
    ],
    won: [
      ['rakip', 'Işıklar açıktı, tuzak kapalıydı. Bu gece senin.'],
      ['elif', 'Kupa karanlıkta parlıyor. Ahırda gece lambası olarak kullanırız.'],
    ],
    passed: [
      ['cemal', 'Rüzgâra saklanmayı öğreniyoruz. Öndekinin arkasında dinlen, son düzlükte çık.'],
    ],
    missed: [
      ['cemal', 'Rüzgârı tek başına göğüsledin. Birinin arkasına yerleş, gücün yarıya inmesin.'],
      ['at', 'Gölgem de yoruldu. Ona da havuç lazım.'],
    ],
  },
  {
    title: 'Surların dibinde', rival: 'piano_sonata', goal: 3, purse: 1_200_000,
    before: [
      ['cemal', 'Burada deden son koşusunu kazandı. O günden beri kronometreyi kurmadım.'],
      ['elif', 'Bugün kuralım mı usta?'],
      ['cemal', 'Kuralım. {rakip} temposunu hiç bozmaz. Sen de bozma, kim önce telaşlanırsa o kaybeder.'],
    ],
    won: [
      ['cemal', 'Kronometre dedenin derecesinde durdu. Saniyesi saniyesine. Bana bir dakika verin.'],
      ['elif', 'Usta ağlıyor. Yağmur yok, çatı da yok. Bahanesi kalmadı.'],
    ],
    passed: [
      ['cemal', 'Dedenin derecesine yaklaştık. Kronometre artık masada duracak, dolapta değil.'],
    ],
    missed: [
      ['cemal', 'Kronometreyi kurduk, bir dahaki koşuya da kurarız. Eski alet, sabırlıdır.'],
      ['elif', 'Ben de sabırlıyım. Biraz daha az ama.'],
    ],
  },
  {
    title: 'Uzun gece', rival: 'long_runner', goal: 2, purse: 1_550_000,
    before: [
      ['nevzat', 'Artık büyüklerin masasındasınız. Burada tabelaya girmek yetmez, ilk ikiyi konuşuruz.'],
      ['cemal', 'İki bin dört yüz metre. {rakip} son altı yüz metrede hiç yavaşlamaz. Ondan önce yıpranırsan yetişemezsin.'],
      ['at', 'İki bin dört yüz mü? Gidiş mi, gidiş dönüş mü?'],
    ],
    won: [
      ['nevzat', 'Peki. Bu sefer güneş yoktu, kimsenin gözüne bir şey gelmedi.'],
      ['cemal', 'Birinci Grup kazandık. Bunu bir kâğıda yaz, altına tarih at.'],
    ],
    passed: [
      ['cemal', 'Birinci Grup’ta ilk iki. Taç koşusuna üç adım kaldı.'],
    ],
    missed: [
      ['cemal', 'Uzun koşuda ilk yarı at koşar, ikinci yarı akıl koşar. Aklını sona sakla.'],
      ['elif', 'Atımız da çok yoruldu. Biraz güç antrenmanı yapalım, ahırda puanımız var mı bak.'],
    ],
  },
  {
    title: 'Başkentte sis', rival: 'bosphorus_star', goal: 2, purse: 2_000_000,
    before: [
      ['elif', 'Göz gözü görmüyor. Az önce {at} diye bir çalıyı tımar ettim.'],
      ['at', 'Çalı memnun kaldı, konuştuk.'],
      ['cemal', 'Son düzlük uzun. {rakip} dıştan gelecek, sisin içinden. Sesini duyunca panik yapma, gücün varsa o an vur.'],
    ],
    won: [
      ['cemal', 'Sisin içinden önce bizim forma çıktı. Tribün bir saniye sustu, sonra koptu.'],
      ['nevzat', 'Ahırınıza bir uğradım. Çatı güzel olmuş. Yani, fena olmamış.'],
    ],
    passed: [
      ['cemal', 'İlk ikideyiz. Önümüzde iki koşu kaldı. Deden bu kadar ilerisini görmemişti.'],
    ],
    missed: [
      ['cemal', 'Uzun düzlükte erken atak yaptık. Dört yüz metre kala değil, gücün yettiği yerde.'],
      ['elif', 'Çalı da öyle dedi.'],
    ],
  },
  {
    title: 'Yenilmeyen', rival: 'karayel', goal: 2, purse: 2_800_000,
    before: [
      ['cemal', 'Karşımızda {rakip} var. Koştuğu hiçbir yarışı kaybetmedi. On sekizde on sekiz.'],
      ['rakip', 'Arkanızdan izleyeceğim. Son düzlükte bir ses duyarsanız o benim.'],
      ['elif', 'Dizlerim titriyor. {at} gayet sakin, dizi dört tane olduğu halde.'],
      ['cemal', 'Onu bekleme. O vites değiştirince cevap verecek gücün olsun, yeter.'],
    ],
    won: [
      ['rakip', 'Demek kaybetmek böyle bir şeymiş. İlginç. Bir daha istemem.'],
      ['nevzat', 'Finalde benim yerim protokolde. Sizin yeriniz pistte. Bol şans. Bunu gerçekten söylüyorum.'],
    ],
    passed: [
      ['cemal', 'Yenilmeyenle aynı çizgiye geldik. Final bizi bekliyor.'],
      ['nevzat', 'Finalde görüşürüz. Anahtarları unutmayın.'],
    ],
    missed: [
      ['cemal', 'Vites değiştirdi, biz boştaydık. Virajdan çıkarken bir kamçılık güç ayır.'],
      ['at', 'Bir dahaki sefere ben de vites taktırayım.'],
    ],
  },
  {
    title: 'Taç', rival: 'bold_pilot', goal: 1, purse: 5_000_000,
    before: [
      ['cemal', 'Son koşu. Kronometreyi sana veriyorum. Deden bunu bir gün sana vermemi istemişti, ben de günü bekledim.'],
      ['rakip', 'Ben son düzlükte konuşurum. Oraya kadar manzaranın tadını çıkarın.'],
      ['nevzat', 'Anahtarlar yanımda bir cep, çatı ustasının telefonu öbür cepte. Hangisini çıkaracağımı siz söyleyin.'],
      ['elif', 'Buraya kadar geldik. Ne olursa olsun akşam yemekte havuç var. Hepimize.'],
      ['cemal', 'Sabret. Yerini al. Sonra bırak uçsun.'],
    ],
    won: [
      ['cemal', 'Şampiyon! Dedenin ahırından bir şampiyon çıktı!'],
      ['nevzat', 'Söz sözdür. Çatı benden. Kiremitleri de kırmızı yaptırıyorum, uzaktan görünsün.'],
      ['at', 'Bir şey diyeceğim. Havuç artık kasayla gelsin.'],
      ['elif', 'Yeni sezon üç ay sonra başlıyor. Rakipler daha hazırlıklı gelecekmiş. Biz de geliriz.'],
    ],
    passed: [],
    missed: [
      ['nevzat', 'Bir dakika. Anahtarları bugün istemiyorum. Böyle bir koşu bir kere daha izlenir.'],
      ['cemal', 'Duydun. Bir hakkımız daha var. Taç, birinciye takılır; bu sefer sonuna kadar.'],
    ],
  },
];

/** What a horse costs once the right to buy one is earned. */
export const HORSE_PRICES: Record<string, number> = {
  long_runner: 550_000, hizlibatur: 600_000, sahbatur: 700_000, kafkasli: 850_000,
  bosphorus_star: 950_000, piano_sonata: 1_100_000, yavuzstar: 1_200_000, ribella: 1_300_000,
  ayabakan: 1_450_000, turbo: 1_800_000, karayel: 2_400_000, bold_pilot: 2_400_000,
};
