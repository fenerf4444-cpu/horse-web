/** The career story: a small stable, one horse, twelve races and two people who want it gone. Everybody in it is invented. */
export type Speaker = 'cemal' | 'elif' | 'nevzat' | 'riza' | 'defne' | 'at' | 'rakip';
/** `{at}` is the player's horse, `{rakip}` the rival of the chapter; no suffix may follow either. */
export type StoryLine = [Speaker, string];

/**
 * What waits on the track besides the rival: riders paid to lean on you, a slow start from the widest stall,
 * a horse that slept badly, or one that woke up in great form.
 */
export type RaceTwist = 'rough' | 'late' | 'tired' | 'fresh';
export const TWIST_TEXT: Record<RaceTwist, string> = {
  rough: 'Rıza’nın jokeyleri seni sıkıştıracak. Boşluk bul ya da omuz ver.',
  late: 'Nalı yeni çakıldı: en dıştan ve geç çıkacaksın.',
  tired: 'Geceyi ayakta geçirdi: nefesin %88 ile başlıyorsun.',
  fresh: 'Atının keyfi yerinde: koşuya uyum içinde başlıyor.',
};

export interface StoryOption {
  label: string;
  /** What it costs or brings, said before the choice is made. */
  note: string;
  money?: number;
  honour?: number;
  twist?: RaceTwist;
  after: StoryLine[];
}

/** A side goal with its own purse. */
export interface StoryBonus {
  kind: 'beat' | 'clean' | 'late';
  text: string;
  money: number;
}

export interface StoryChapter {
  twist?: RaceTwist;
  /** Asked after the opening scene; the answer stays with the season. */
  choice?: StoryOption[];
  bonus: StoryBonus;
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
  riza: { name: 'Rıza Kara', role: 'Kara Eküri, karanlık işler' },
  defne: { name: 'Defne Kara', role: 'Kara Eküri’nin beyni' },
};

export const PROLOGUE: StoryLine[] = [
  ['cemal', 'Geldin demek. Deden bu ahırı sana bıraktı: bir yem deposu, delik bir çatı ve şu eski kronometre.'],
  ['elif', 'Bir de ben varım. Atlara ben bakıyorum. Çatıya da bakıyorum ama o hâlâ delik.'],
  ['nevzat', 'Başınız sağ olsun. Ahırı bana satın, bu iş bitsin. Burası benim atlarıma güzel bir otopark olur.'],
  ['cemal', 'Satılık değil Nevzat. Çocuk, Şampiyonluk Turu’nda on iki büyük koşu var. Hepsini koşup son kupayı alırsak bu ahır kurtulur.'],
  ['nevzat', 'Tek atla mı? Bahse varım. Finali kazanırsanız çatınızı ben yaptırırım. Kazanamazsanız anahtarları alırım.'],
  ['riza', 'Kapı açıktı, girdim. Ben Rıza. Bu arsaya göz koyan bir tek Nevzat değil. Ben sormam, alırım.'],
  ['cemal', 'Duydun. Şimdi bir at seç. Yolun sonuna kadar yanında o olacak, iyi düşün.'],
];

export const NEW_HORSE: StoryLine[] = [
  ['elif', 'Yeni misafirimiz geldi! Samanını kabarttım, adını kapıya yazdım.'],
  ['at', 'Oda fena değil. Çatıdaki deliği de yıldız manzarası sayıyorum.'],
];

export const CHAPTERS: StoryChapter[] = [
  {
    title: 'Dedemin kronometresi', rival: 'hizlibatur', goal: 4, purse: 200_000,
    bonus: { kind: 'clean', text: 'Kamçı cezası almadan bitir', money: 30_000 },
    before: [
      ['cemal', 'İlk koşumuz. Deden derdi ki at yarışı ayakla değil sabırla kazanılır. İşaretçiyi yeşilde tut, gerisi gelir.'],
      ['elif', '{rakip} kapıdan ok gibi çıkıyor. Peşine düşme, bırak yorulsun.'],
      ['defne', 'Yeni ahır mı? Ne tatlı. Fotoğrafınızı çektim, ilk koşu hatırası. Belki de son.'],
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
    bonus: { kind: 'beat', text: 'Rakibini geride bırak', money: 40_000 },
    before: [
      ['elif', 'İzmir! Kumda koşacağız. Öndekinin arkasında kalırsan yüzüne kum yersin, benden söylemesi.'],
      ['cemal', '{rakip} son düzlükte çok sert gelir. Virajdan önce yerini al, iç kulvarda kapana kısılma.'],
      ['rakip', 'Kumdan korkan eve gitsin. Ben saçımı yeni yaptırdım, yine de buradayım.'],
    ],
    won: [
      ['rakip', 'Tamam, kabul. Ama rüzgâr benim tarafımdan esmedi.'],
      ['cemal', 'İki koşu, iki ders. Boşluğu görünce beklemedin, bunu sevdim.'],
      ['riza', 'İki koşuda iki kupa. Benim planımda bu yoktu. Plan değişir, ben değişmem.'],
    ],
    passed: [
      ['cemal', 'Yerimizi aldık. Son yüz metrede biraz daha gücün kalsaydı bambaşka olurdu.'],
      ['elif', 'Yelesinden hâlâ kum çıkıyor. Kordon’u eve getirdik.'],
      ['riza', 'Güzel at. Güzel şeyler çabuk kaybolur, dikkat edin.'],
    ],
    missed: [
      ['cemal', 'Kapana kısıldık. Önün kapanınca bekleme, dışa çık. Uzun yol, kapalı yoldan iyidir.'],
      ['at', 'Kum yedim. Tuzu eksikti.'],
    ],
  },
  {
    title: 'Nevzat Bey’in teklifi', rival: 'sahbatur', goal: 4, purse: 340_000,
    bonus: { kind: 'beat', text: 'Rakibini geride bırak', money: 60_000 },
    choice: [
      {
        label: 'Zarfı geri ver', note: 'İtibarın artar, Rıza kızar', honour: 15, twist: 'rough',
        after: [
          ['riza', 'Yazık. Pistte üç jokey tanırım, üçü de omuz vermeyi sever.'],
          ['cemal', 'Doğrusunu yaptın. Sıkıştırırlarsa korkma: sen de omuz ver, boşluğu aç, sonra nefesini topla.'],
        ],
      },
      {
        label: 'Parayı al, yine de kazanmaya koş', note: '₺80.000 alırsın, itibarın düşer', money: 80_000, honour: -15,
        after: [
          ['riza', 'Akıllı çocuk. Sakın unutma, para veren hesabını da sorar.'],
          ['elif', 'O zarfı ahıra sokma. Samanın kokusu bozulur.'],
        ],
      },
    ],
    before: [
      ['nevzat', 'İki koşudur adınızı duyuyorum. Atınızı satın alayım, hem size de yol parası çıkar.'],
      ['elif', 'Atımız satılık değil. Yol paramız da var. Çoğu bozukluk ama var.'],
      ['cemal', '{rakip} öne geçerse kolay bırakmaz. Onu rahat koşturma, yanında bir nefes olsun.'],
      ['riza', 'Bir dakikanızı alacağım. Bu zarfta para var. Bugün dördüncüden iyi olmayın, zarf sizin olsun.'],
      ['elif', 'Zarfın üstünde kahve lekesi var. Kaç ahır dolaşmış acaba?'],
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
    bonus: { kind: 'late', text: 'Son 400 metrede 2 at geç', money: 75_000 },
    twist: 'rough',
    before: [
      ['cemal', 'Mesafe uzuyor. Artık hızlı olan değil, gücünü akıllı harcayan kazanır.'],
      ['elif', '{rakip} hiç yorulmuyor. Dün ahırın etrafında sekiz tur attı, sonra esnedi.'],
      ['rakip', 'Yüzden fazla koşu koştum evlat. Sen daha dünkü saman balyasısın.'],
      ['defne', 'Elif Hanım, bizde maaş üç katı, çatı da sağlam. Düşünün.'],
      ['elif', 'Düşündüm. Sizin atlar bana bakınca üzgün bakıyor. Hayır.'],
      ['defne', 'O zaman jokeylerimiz konuşsun. Onlar omuzla konuşur.'],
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
    bonus: { kind: 'beat', text: 'Rakibini geride bırak', money: 90_000 },
    choice: [
      {
        label: 'Bu gece ahırda nöbet tut', note: 'İtibarın artar, atın yorgun uyanır', honour: 10, twist: 'tired',
        after: [
          ['elif', 'Gece ikide biri geldi. Feneri tutunca şapkasını düşürüp kaçtı. Fötr şapka, siyah.'],
          ['cemal', 'Kimin şapkası olduğunu biliyoruz. Atı bugün iyi idare et, uykusu eksik.'],
        ],
      },
      {
        label: 'Bekçi tut', note: '₺60.000 öde, atın dinlensin', money: -60_000,
        after: [
          ['elif', 'Bekçi geldi. Adı Dursun. Kimseyi durdurmadı ama kimse de gelmedi.'],
          ['at', 'Sekiz saat uyudum. Rüyamda çatı vardı.'],
        ],
      },
    ],
    before: [
      ['elif', 'Dün gece fırtına çatının kalanını da aldı. {at} geceyi yağmurluğumla geçirdi.'],
      ['at', 'Yakıştı da. Kimse itiraz etmesin.'],
      ['elif', 'Yalnız kirişlere baktım usta. Fırtına kırmamış. Testereyle kesmişler.'],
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
    bonus: { kind: 'clean', text: 'Kamçı cezası almadan bitir', money: 110_000 },
    twist: 'late',
    before: [
      ['nevzat', 'Bu hafta bütün gazeteciler burada. Yenilirken gülümseyin, güzel çıkar.'],
      ['elif', 'Usta! Sağ ön nal gevşetilmiş. Yeni çaktım ama kapıya son biz gireceğiz.'],
      ['nevzat', 'Nal mı? Ben laf atarım, çivi sökmem. Bunu yapan başkası.'],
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
    bonus: { kind: 'beat', text: 'Rakibini geride bırak', money: 140_000 },
    before: [
      ['elif', 'Gece koşusu! Antalya ışıl ışıl. {at} gölgesine selam verdi, gölgesi cevap vermedi, biraz bozuldu.'],
      ['cemal', '{rakip} birinin rüzgârına saklanır, sonra görünmeden geçer. Aynada göremezsin, sesini dinle.'],
      ['rakip', 'Beni arıyorsanız arkanızdayım. Bir süre sonra önünüzde olacağım.'],
    ],
    won: [
      ['rakip', 'Işıklar açıktı, tuzak kapalıydı. Bu gece senin.'],
      ['elif', 'Kupa karanlıkta parlıyor. Ahırda gece lambası olarak kullanırız.'],
      ['defne', 'Abim bugün ilk defa bir bardak kırdı. Tebrik ederim, bunu ben bile başaramamıştım.'],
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
    bonus: { kind: 'late', text: 'Son 400 metrede 2 at geç', money: 180_000 },
    choice: [
      {
        label: 'Defteri hakemlere ver', note: 'İtibarın çok artar, Rıza adam yollar', honour: 25, twist: 'rough',
        after: [
          ['cemal', 'Deden bunu yapacak cesareti bulamamıştı. Sen buldun.'],
          ['riza', 'O defter yanlış ellere geçti. Bugün pist sana dar gelecek.'],
        ],
      },
      {
        label: 'Defteri sakla, zamanını bekle', note: 'Rakipler seni rahat bırakır', honour: -5, twist: 'fresh',
        after: [
          ['cemal', 'Olur. Ama saklanan şey ağırlaşır, bunu da bil.'],
          ['elif', 'Yem çuvalının altına koydum. {at} üstüne yattı, en güvenli kasa.'],
        ],
      },
    ],
    before: [
      ['cemal', 'Burada deden son koşusunu kazandı. O günden beri kronometreyi kurmadım.'],
      ['cemal', 'Bir de bu defteri buldum. Deden yazmış: Rıza yıllar önce kaç koşuyu satın aldı, kimlere para verdi, hepsi burada.'],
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
    bonus: { kind: 'beat', text: 'Rakibini geride bırak', money: 230_000 },
    twist: 'rough',
    before: [
      ['nevzat', 'Artık büyüklerin masasındasınız. Burada tabelaya girmek yetmez, ilk ikiyi konuşuruz.'],
      ['cemal', 'İki bin dört yüz metre. {rakip} son altı yüz metrede hiç yavaşlamaz. Ondan önce yıpranırsan yetişemezsin.'],
      ['at', 'İki bin dört yüz mü? Gidiş mi, gidiş dönüş mü?'],
      ['nevzat', 'Bir şey daha. Rıza benim borçlarımı satın almış. Size karşı koşuyorum ama onunla değilim, bilin.'],
      ['riza', 'Nevzat konuşuyor demek. O zaman bu gece iki ahır birden kaybeder.'],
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
    bonus: { kind: 'late', text: 'Son 400 metrede 2 at geç', money: 300_000 },
    choice: [
      {
        label: 'Defne’ye güven', note: 'Planı öğrenirsin, atın rahat koşar', honour: 10, twist: 'fresh',
        after: [
          ['defne', 'Abim iç kulvarı kapattıracak. Dıştan gel. Bunu benden duymadın.'],
          ['cemal', 'Gözüne baktım, bu sefer yalan yok. Dıştan gidiyoruz.'],
        ],
      },
      {
        label: 'Kapıyı göster', note: 'Kendi bildiğini okursun, pist sert olur', twist: 'rough',
        after: [
          ['defne', 'Peki. Bir gün birine güvenmen gerekecek. Umarım geç kalmazsın.'],
          ['elif', 'Kapıyı gösterdim, kapıyı beğendi galiba. Uzun uzun baktı.'],
        ],
      },
    ],
    before: [
      ['elif', 'Göz gözü görmüyor. Az önce {at} diye bir çalıyı tımar ettim.'],
      ['at', 'Çalı memnun kaldı, konuştuk.'],
      ['defne', 'Beş dakika. Abim bu sefer fazla ileri gitti. Ne planladığını biliyorum, dinlemek ister misiniz?'],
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
    bonus: { kind: 'clean', text: 'Kamçı cezası almadan bitir', money: 400_000 },
    twist: 'late',
    before: [
      ['cemal', 'Karşımızda {rakip} var. Koştuğu hiçbir yarışı kaybetmedi. On sekizde on sekiz.'],
      ['rakip', 'Arkanızdan izleyeceğim. Son düzlükte bir ses duyarsanız o benim.'],
      ['elif', 'Dizlerim titriyor. {at} gayet sakin, dizi dört tane olduğu halde.'],
      ['riza', 'Kapı numaranız değişmiş. En dış. Ne tesadüf. Kura işte, bazen kurayı da ben çekerim.'],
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
    bonus: { kind: 'beat', text: 'Rakibini geride bırak', money: 600_000 },
    twist: 'rough',
    before: [
      ['cemal', 'Son koşu. Kronometreyi sana veriyorum. Deden bunu bir gün sana vermemi istemişti, ben de günü bekledim.'],
      ['rakip', 'Ben son düzlükte konuşurum. Oraya kadar manzaranın tadını çıkarın.'],
      ['riza', 'Kaybederseniz ahır benim. Kazanırsanız… Kazanamazsınız. Bugün pistte dokuz at var, altısının jokeyi beni tanır.'],
      ['nevzat', 'Yedincisi de benim jokeyim. O size yol verecek. Hayatımda ilk defa birine yol veriyorum, alışkın değilim.'],
      ['nevzat', 'Anahtarlar yanımda bir cep, çatı ustasının telefonu öbür cepte. Hangisini çıkaracağımı siz söyleyin.'],
      ['elif', 'Buraya kadar geldik. Ne olursa olsun akşam yemekte havuç var. Hepimize.'],
      ['cemal', 'Sabret. Yerini al. Sonra bırak uçsun.'],
    ],
    won: [
      ['cemal', 'Şampiyon! Dedenin ahırından bir şampiyon çıktı!'],
      ['nevzat', 'Söz sözdür. Çatı benden. Kiremitleri de kırmızı yaptırıyorum, uzaktan görünsün.'],
      ['riza', 'Hakem odası beni çağırıyor. Hepinizi hatırlayacağım. Şapkamı verin.'],
      ['elif', 'Buyurun şapkanız. Çatıda bulmuştuk, delil diye saklıyorduk. Kopyasını hakemlere verdik.'],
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

/** The last word of the season, depending on how clean the hands stayed. */
export const ENDINGS: Record<'clean' | 'grey', StoryLine[]> = {
  clean: [
    ['defne', 'Kara Eküri’yi ben devraldım. İlk işim jokeylere omuz atmayı yasaklamak oldu. İkincisi sizden özür dilemek.'],
    ['cemal', 'Deden derdi ki kupa pas tutar, isim tutmaz. Adın tertemiz. Asıl kupa bu.'],
  ],
  grey: [
    ['defne', 'Abim gitti ama defterinde sizin de bir satırınız var. Merak etmeyin, şimdilik bende kalacak.'],
    ['cemal', 'Kupayı aldık. O satırı da yeni sezonda sileriz. Koşarak silinir, başka yolu yok.'],
  ],
};

/** What a horse costs once the right to buy one is earned. */
export const HORSE_PRICES: Record<string, number> = {
  long_runner: 550_000, hizlibatur: 600_000, sahbatur: 700_000, kafkasli: 850_000,
  bosphorus_star: 950_000, piano_sonata: 1_100_000, yavuzstar: 1_200_000, ribella: 1_300_000,
  ayabakan: 1_450_000, turbo: 1_800_000, karayel: 2_400_000, bold_pilot: 2_400_000,
  deniz_efe: 900_000, kardescan: 950_000, finesse: 1_000_000, hasafet: 1_100_000, powerman: 1_150_000, burgas: 1_250_000,
  ulan_bator: 1_250_000, call_to_victory: 1_400_000, distant_shining: 1_450_000, zafer_atesi: 1_500_000, fly_by_me: 1_550_000,
  yilmabasar: 1_600_000, grand_ekinoks: 2_200_000,
};
