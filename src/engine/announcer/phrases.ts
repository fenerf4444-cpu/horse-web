import type { HippodromeConfig, SurfaceType, TrackConditionType, WeatherType } from '../../types/game';

export type AnnouncerLanguage = 'tr' | 'en' | 'ku';
export const ANNOUNCER_LANGUAGES: { id: AnnouncerLanguage; label: string }[] = [
  { id: 'tr', label: 'Türkçe' },
  { id: 'en', label: 'English' },
  { id: 'ku', label: 'Kurdî' },
];

/** How a sentence is spoken: chatting before the race, following it, or carried away by its end. */
export type Tone = 'calm' | 'warm' | 'hot';
type Said<T> = { tone: Tone } & Record<AnnouncerLanguage, T>;

/**
 * Everything the race caller can say, recorded by tools/spiker as whole sentences: nothing is glued together from words,
 * so every sentence has its own melody. Several wordings of one line take turns.
 */
export const PHRASES = {
  // Before the race. One remark for every horse, meant to raise a smile and true of the horse it is said about
  front_runner: { tone: 'calm', tr: ['Önde koşmayı sever. Trafikten nefret eder, kim etmez ki.', 'Kapı açılınca öne fırlar. Sıra beklemek ona göre değil.', 'Kimsenin kuyruğuna bakmaz. Manzarası hep açık olsun ister.'], en: ['Loves to run in front. Hates traffic. Who does not?', 'Goes straight to the lead. Queueing is for other horses.', 'Never looks at another tail. Likes an open view.'], ku: ['Ji pêşiyê hez dike. Ji qerebalixê nefret dike.', 'Derî vedibe, ew li pêş e. Li bendê namîne.', 'Li dûvê kesî nanêre. Dixwaze pêşiya wî vekirî be.'] },
  balanced: { tone: 'calm', tr: ['Ne önde ne arkada, tam ortada. Diplomat gibi at.', 'Herkesle arası iyi. Ta ki son düzlüğe kadar.', 'Ortada bekler, hesap yapar. Muhasebeci gibi, ama hızlı.'], en: ['Never first, never last. A born diplomat.', 'Friends with everyone. Until the home straight.', 'Sits in the middle and does the maths. An accountant, but a fast one.'], ku: ['Ne li pêş e, ne li paş e. Wek dîplomatekî.', 'Bi her kesî re dost e. Heta rêya dawî.', 'Di navê de disekine û hesab dike.'] },
  stalker: { tone: 'calm', tr: ['Lideri adım adım takip eder. Dedektif sanki.', 'Öndekinin ensesinde gezer. Sosyal mesafe nedir, bilmez.', 'Bekler, bekler, sonra faturayı keser.'], en: ['Follows the leader step by step, like a detective.', 'Breathes down the leader’s neck. Has never heard of personal space.', 'Waits, and waits, and then sends the bill.'], ku: ['Gav bi gav li dû pêşeng diçe. Wek dedektîfekî.', 'Her tim li pişt stûyê pêşeng e.', 'Li bendê dimîne, û paşê hesabê dibire.'] },
  closer: { tone: 'calm', tr: ['En arkadan gelir. Randevulara da geç kalır, ama gelir.', 'Yarışın ilk yarısını izler, ikinci yarısını kazanmaya çalışır.', 'Filmin sonunu sever. Başında uyur.'], en: ['Comes from the very back. Late for everything, but always turns up.', 'Watches the first half, and tries to win the second.', 'Loves the end of the film. Sleeps through the start.'], ku: ['Ji paş ve tê. Li her derê dereng dimîne, lê tê.', 'Nîvê yekem temaşe dike, nîvê duyem dixwaze bi ser bikeve.', 'Ji dawiya fîlmê hez dike. Di destpêkê de radizê.'] },
  r_best: { tone: 'calm', tr: ['Kâğıt üstünde en güçlüsü bu. Ama yarışı kâğıt koşmuyor.', 'Bugünün favorisi. Kendisi de biliyor, yürüyüşünden belli.'], en: ['The strongest on paper. But paper does not run.', 'Today’s favourite. And knows it. Just look at that walk.'], ku: ['Li ser kaxizê yê herî bihêz ev e. Lê kaxiz naxe baz.', 'Favorîyê îro ev e. Ew jî dizane.'] },
  r_strong: { tone: 'calm', tr: ['Çok güçlü. Aynaya bakınca kendisi bile çekiniyor.', 'Bu at yem değil, benzin yiyor galiba.', 'Kas var, nefes var, bir de fena halde özgüven var.'], en: ['Very strong. Even the mirror takes a step back.', 'This one does not eat oats. It burns fuel.', 'Muscle, lungs, and a frightening amount of confidence.'], ku: ['Pir bihêz e. Neynik jî jê ditirse.', 'Ev hesp ne ceh, benzînê dixwe.', 'Hêz heye, bêhn heye, bawerî jî pir e.'] },
  r_fair: { tone: 'calm', tr: ['İyi gününde herkesi üzer. Bugün hangi günde, birazdan göreceğiz.', 'Sessiz, sakin. Asıl bunlardan korkacaksın.', 'Sürpriz seven varsa, buyursun, aradığı at bu.'], en: ['On a good day, beats them all. Is it a good day? We are about to find out.', 'Quiet and calm. Those are the ones to fear.', 'If you like surprises, here is your horse.'], ku: ['Di roja xwe ya baş de her kesî derbas dike. Îro em ê bibînin.', 'Bêdeng û aram e. Ji yên wisa bitirse.', 'Heke ji surprîzan hez dikî, hespê te ev e.'] },
  r_weak: { tone: 'calm', tr: ['Puanı düşük, özgüveni tavan.', 'Bugün buraya biraz da gezmeye gelmiş olabilir.', 'Kimse şans vermiyor. Tam da filmlerin sevdiği cinsten.'], en: ['Low on points, sky high on confidence.', 'May have come just for the view.', 'Nobody gives this one a chance. Exactly the kind films are made about.'], ku: ['Puana wî kêm e, baweriya wî pir e.', 'Dibe ku îro ji bo gerê hatibe.', 'Kes şansê nade wî. Fîlm ji yên wisa hez dikin.'] },
  r_quick: { tone: 'calm', tr: ['Kapıdan bir çıkar, gölgesi arkada kalır.', 'Çıkışı roket. İnişini henüz bilen yok.'], en: ['Leaves the gate so fast, the shadow has to catch up.', 'Takes off like a rocket. Nobody has seen the landing yet.'], ku: ['Ew qas zû derdikeve, siya wî li paş dimîne.', 'Wek roketekê derdikeve.'] },
  r_deep: { tone: 'calm', tr: ['Nefesi hiç bitmez. Rakiplerin sabrı biter.', 'Üç tur daha at desen, atar.'], en: ['Never runs out of breath. The others run out of patience.', 'Ask for three more laps, and you will get them.'], ku: ['Bêhna wî naqede. Sebra yên din diqede.', 'Bibêje sê tûrên din, ew ê bibeze.'] },
  r_finish: { tone: 'calm', tr: ['Son düzlükte uçar. Kanatlarını veterinerden saklıyor.', 'Son iki yüz metrede başka bir ata dönüşür.'], en: ['Flies down the straight. Hides the wings from the vet.', 'Turns into another horse in the last two hundred.'], ku: ['Di rêya dawî de difire. Baskên xwe vedişêre.', 'Di du sed metreyên dawî de dibe hespekî din.'] },
  jockey: {
    tone: 'calm',
    tr: ['Jokeyi çok sakin, atı çok sinirli. Birbirlerini dengeliyorlar.', 'Jokeyi tartıya çıkmış, tartı fark etmemiş.', 'Jokeyi kazanma konuşmasını hazırlamış bile. Üç sayfa.', 'Jokeyi atına bir şeyler fısıldadı. At güldü.'],
    en: ['The jockey is very calm. The horse is not. It evens out.', 'The jockey stepped on the scales. The scales did not notice.', 'The jockey has already written the victory speech. Three pages.', 'The jockey whispered something. The horse laughed.'],
    ku: ['Siwarê wî pir aram e, hespê wî ne aram e. Hevdu temam dikin.', 'Siwar derket ser terazûyê, terazûyê pê nehesiya.', 'Siwar axaftina serkeftinê ji niha ve nivîsandiye. Sê rûpel.', 'Siwar tiştek bi hesp re pistand. Hesp kenî.'],
  },
  yours: { tone: 'calm', tr: ['Ve bu da senin atın! Baskı yok. Sadece herkes sana bakıyor.', 'Bu senin atın. O hazır. Peki sen hazır mısın?'], en: ['And this one is yours! No pressure. Everybody is only watching you.', 'This is your horse. The horse is ready. Are you?'], ku: ['Ev jî hespê te ye! Netirse. Tenê her kes li te dinêre.', 'Ev hespê te ye. Ew amade ye. Tu amade yî?'] },
  // The horse as it is on the day: its mood, and what the trip and the ground really mean for it
  d_fiery: { tone: 'calm', tr: ['Bugün ateş gibi. Yanına yaklaşan itfaiyeyi arasın.', 'Gözleri parlıyor, yerinde duramıyor. Kahveyi kim verdi buna?', 'Bugün kavga arıyor. Rakiplerine geçmiş olsun.'], en: ['On fire today. Keep an extinguisher nearby.', 'Bright eyes, cannot stand still. Who gave this one coffee?', 'Looking for trouble today. Good luck to the others.'], ku: ['Îro wek agir e. Kî nêzîk bibe, bila avê bîne.', 'Çavên wî dibiriqin, nikare raweste. Kê qehwe da vî?', 'Îro li şer digere. Hêvî ji hevrikan re.'] },
  d_cheerful: { tone: 'calm', tr: ['Keyfi yerinde, kulakları önde. Kirayı ödemiş gibi rahat.', 'Bugün çok neşeli. Kötü haberi daha kimse vermemiş.', 'Seke seke geliyor. Düğüne mi geldi, yarışa mı, belli değil.'], en: ['In a fine mood, ears forward. Like somebody who has paid the rent.', 'Very cheerful today. Nobody has told it the odds yet.', 'Skipping along. Hard to say if this is a race or a wedding.'], ku: ['Kêfa wî li cih e. Wek yekî ku kirê daye.', 'Îro pir dilşad e. Hê kesî nûçeya xirab negotiye.', 'Bi reqsê tê. Hatiye dawetê an pêşbaziyê, ne diyar e.'] },
  d_calm: { tone: 'calm', tr: ['Çok sakin. Ya her şeyi planladı ya da hiçbir şeyden haberi yok.', 'Nabzı normal, bakışı normal. Bu kadar normal olması şüpheli.', 'Bugün dünya yansa umrunda değil. Yarış için iyi haber.'], en: ['Very calm. Either it has a plan, or it has no idea.', 'Normal pulse, normal look. Suspiciously normal.', 'The world could end, it would not mind. Good news for a race.'], ku: ['Pir aram e. An planek wî heye, an haya wî ji tiştekî tune ye.', 'Her tiştê wî asayî ye. Ev jî gumanê çêdike.', 'Îro tiştek ne xema wî ye. Ji bo pêşbaziyê baş e.'] },
  d_proud: { tone: 'calm', tr: ['Bugün çok havalı. Fotoğrafçıyı görünce yavaşladı.', 'Başı dik, göğsü önde. Kupayı şimdiden rafa koymuş.', 'Kendine hayran. Umarım çizgide aynaya bakmaz.'], en: ['Very pleased with itself. It slowed down for the photographer.', 'Head high, chest out. The trophy is already on the shelf.', 'Its own biggest fan. Let us hope there is no mirror at the line.'], ku: ['Îro pir bi xwe bawer e. Wênekêş dît, hêdî bû.', 'Serê wî bilind e. Kûpa ji niha ve daniye ser refê.', 'Heyranê xwe ye. Bila li ser xetê neynik tunebe.'] },
  d_nervous: { tone: 'calm', tr: ['Biraz gergin, erken terlemiş. Sınava çalışmamış öğrenci gibi.', 'Tribüne bakıp duruyor. Kalabalık onu ürkütmüş.', 'Bugün huzursuz. Kapıda bir adım geç kalırsa şaşırmayın.'], en: ['A little tense, and sweating early. Like a student who did not study.', 'It keeps looking at the stands. The crowd is getting to it.', 'Restless today. Do not be surprised if it is slow away.'], ku: ['Hinekî aciz e, zû xwêdan daye. Wek xwendekarê ku nexwendiye.', 'Her li temaşevanan dinêre. Qerebalix wî ditirsîne.', 'Îro bêhuzûr e. Dibe ku li derî dereng bimîne.'] },
  d_sleepy: { tone: 'calm', tr: ['Gözleri yarı kapalı. Alarmı beş dakika daha ertelemiş.', 'Bugün biraz uykulu. Kapı açılınca biri haber versin.', 'Esneye esneye geliyor. Umarım rüyasında koşmuyordur.'], en: ['Eyes half closed. It has pressed the snooze button.', 'A bit sleepy today. Somebody wake it when the gates open.', 'Here it comes, yawning. Let us hope it is not only racing in its dreams.'], ku: ['Çavên wî nîv girtî ne. Pênc deqeyên din dixwaze.', 'Îro hinekî bi xew e. Derî vebû, bila yek wî hişyar bike.', 'Bi bawişkan tê. Hêvî dikim ne tenê di xewnê de bibeze.'] },
  d_sulky: { tone: 'calm', tr: ['Bugün yüzü asık. Jokeyiyle konuşmuyorlar galiba.', 'Huysuz. Yemi beğenmemiş, seyirciyi de beğenmedi.', 'Keyfi hiç yok. Ama bazıları kızınca daha hızlı koşar.'], en: ['In a mood today. I think it is not speaking to its jockey.', 'Grumpy. It did not like breakfast, and it does not like us.', 'Not happy at all. But some of them run faster when they are cross.'], ku: ['Îro rûyê wî tirş e. Bi siwarê xwe re napeyive.', 'Aciz e. Ne êm eciband, ne jî temaşevan.', 'Kêfa wî tune ye. Lê hin hesp bi hêrs zûtir dibezin.'] },
  d_short: { tone: 'calm', tr: ['Bu mesafe ona kısa gelir. O ısınana kadar yarış biter.', 'Uzun yolcu bu. Kısa yarışta otobüs gibi geç hızlanır.'], en: ['This trip is too short. The race will be over before it is warm.', 'A long distance traveller. In a short race it picks up speed like a bus.'], ku: ['Ev mesafe ji wî re kurt e. Heta germ bibe, pêşbazî diqede.', 'Ew hespê riya dirêj e. Di riya kurt de dereng bilez dibe.'] },
  d_long: { tone: 'calm', tr: ['Bu mesafe ona uzun. Son iki yüz metrede taksi arayabilir.', 'Kısa koşucu bu. Bugün yol uzun, nefesi idareli harcamalı.'], en: ['This trip is too long. It may call a taxi for the last two hundred.', 'A sprinter. It is a long way today, so it must save its breath.'], ku: ['Ev mesafe ji wî re dirêj e. Di dawiyê de dibe ku li taksiyê bigere.', 'Ew hespê riya kurt e. Îro rê dirêj e, divê bêhna xwe biparêze.'] },
  d_trip: { tone: 'calm', tr: ['Tam onun mesafesi. Bahane kalmadı.', 'Bu mesafe ona terzi elinden çıkmış gibi.'], en: ['Exactly its distance. No excuses left.', 'This trip fits like a tailored suit.'], ku: ['Ev tam mesafeya wî ye. Hincet nema.', 'Ev mesafe wek kincê li gor wî hatiye dirûtin.'] },
  d_ground: { tone: 'calm', tr: ['Bu zemini hiç sevmez. Yeni ayakkabıyla çamura basmış gibi yürüyor.', 'Pistle arası bozuk. Bugün barışırlarsa sürpriz olur.'], en: ['It does not like this ground at all. It walks as if in new shoes.', 'This track and this horse are not friends. Making up today would be a surprise.'], ku: ['Ew ji vê erdê hez nake. Wek yekî bi sola nû di heriyê de dimeşe.', 'Ew û ev pîst ne heval in. Ger îro li hev bên, dê surprîz be.'] },
  d_surprise: { tone: 'calm', tr: ['Dikkat! Seyisi sabahtan beri gülümsüyor. Bir şey biliyor olabilir.', 'Kimse yazmamış bunu. Ama sabah idmanında saatler şaşırmış.', 'Sessiz sedasız gelmiş. Bana sorarsanız, gözünüz bunda olsun.'], en: ['Careful! Its groom has been smiling since the morning. Maybe there is a reason.', 'Nobody has picked this one. But the clocks were surprised this morning.', 'It came in very quietly. If you ask me, keep an eye on it.'], ku: ['Baldar bin! Seyîsê wî ji sibê ve dikene. Dibe ku tiştekî dizane.', 'Kesî navê wî nenivîsandiye. Lê sibê demjimêr şaş man.', 'Bêdeng hatiye. Ger hûn ji min bipirsin, çavê we lê be.'] },
  gates: { tone: 'warm', tr: ['Atlar yerini aldı. Nefesler tutuldu.', 'Son atlar da giriyor. Birazdan kapılar açılacak.', 'Kapılar birazdan açılacak, gözler orada.', 'Pistte çıt yok, herkes kapıya bakıyor.'], en: ['They are all in. Hold your breath.', 'The last ones are going in. Any moment now.', 'The gates are about to open. All eyes there.', 'Not a sound on the track. Everyone watches the gates.'], ku: ['Hesp di cihê xwe de ne. Her kes bêhna xwe digire.', 'Hespên dawî jî dikevin. Niha derî vedibin.', 'Derî niha vedibin, çav li wir in.', 'Li pîstê deng tune, her kes li derî dinêre.'] },

  // The race
  start: { tone: 'warm', tr: ['Kapılar açıldı, yarış başladı!', 'Ve çıktılar! Yarış başladı!', 'Ve fırladılar! Hepsi pistte!', 'Başladı! Toz bulutu yükseliyor!'], en: ['The gates open, and they are off!', 'And away they go!', 'And they spring out! They are all away!', 'We are racing! Up goes the dust!'], ku: ['Derî vebûn, pêşbazî dest pê kir!', 'Û derketin! Pêşbazî dest pê kir!', 'Û firiyan! Hemû li pîstê ne!', 'Dest pê kir! Toz bilind dibe!'] },
  rough: { tone: 'warm', tr: ['Çıkışta ortalık karıştı!', 'Kapıda biraz itiş kakış var. Metrobüs gibi.'], en: ['A messy start out there!', 'Plenty of pushing at the gates. Like the morning bus.'], ku: ['Di destpêkê de tevlihevî çêbû!', 'Li ber derî hev du didin alî.'] },
  fast: { tone: 'warm', tr: ['Tempo çok yüksek! Bunun faturası son düzlükte gelir.', 'Öndekiler çok hızlı başladı. Sanki yarış iki yüz metre.'], en: ['They are going very fast! The bill comes in the straight.', 'The front ones went off like it was a two hundred metre race.'], ku: ['Lez pir zêde ye! Hesabê wê di dawiyê de tê.', 'Yên li pêş pir bi lez dest pê kirin.'] },
  crawling: { tone: 'calm', tr: ['Tempo çok düşük. Böyle giderse her şey son düzlükte belli olur.', 'Kimse öne geçmek istemiyor. Hesabı ödeyecek kişiyi bekler gibiler.'], en: ['A very slow pace. It will all come down to the straight.', 'Nobody wants the lead. As if the leader had to pay the bill.'], ku: ['Lez pir kêm e. Her tişt dê di dawiyê de diyar bibe.', 'Kes naxwaze derkeve pêş.'] },
  away: { tone: 'warm', tr: ['Öndeki kaçtı gitti! Yakalayabilecekler mi?', 'Tek başına gidiyor! Ya çok cesur ya da dönmeyi unuttu.'], en: ['The leader has run off! Can they catch it?', 'All alone out there! Very brave, or it forgot to wait.'], ku: ['Yê li pêş reviya! Gelo dê bigihîjin wî?', 'Bi tenê diçe! An pir wêrek e, an jî yên din ji bîr kirin.'] },
  bunched: { tone: 'warm', tr: ['Hepsi bir arada, aralarında kart geçmez.', 'Grup çok sıkışık, herkes birbirinin nefesini duyuyor.'], en: ['All in a bunch, you could not slip a card between them.', 'So tightly packed, they can hear each other breathe.'], ku: ['Hemû bi hev re ne, di navbera wan de cih tune.', 'Kom pir teng e, bêhna hev dibihîzin.'] },
  strung: { tone: 'calm', tr: ['Grup iyice açıldı, arkadakilerin işi zor.', 'Uzun bir kuyruk oluştu. Bilet kuyruğu gibi.'], en: ['The field is strung out. Hard work for those at the back.', 'One long queue out there. Like the ticket office.'], ku: ['Kom ji hev vebû, karê yên li paş zehmet e.', 'Rêzeke dirêj çêbû.'] },
  steady: { tone: 'calm', tr: ['Tempo sakin. Herkes gücünü sona saklıyor.', 'Kimse acele etmiyor. Ama bu sakinlik uzun sürmez.', 'Şimdilik herkes çok kibar. Birazdan görürüz.', 'Jokeylerin elleri kıpırdamıyor. Herkes atının nefesini dinliyor.', 'Güzel bir ritim tutturdular. Akıllı jokey burada kazanır.', 'Ritim oturdu. Herkes rakibini tartıyor.', 'Sessiz bir satranç oynanıyor pistte.', 'Acele eden yok, herkes fırsat kolluyor.'], en: ['A steady pace. Everyone is saving something for later.', 'Nobody is in a hurry. That will not last.', 'All very polite so far. We shall see.', 'The jockeys’ hands are still. Everyone listens to the breath of the horse.', 'A fine rhythm out there. This is where clever jockeys win.', 'The rhythm has settled. Everyone is weighing up the others.', 'A quiet game of chess out there.', 'No rush at all. Everyone waits for a chance.'], ku: ['Lez aram e. Her kes hêza xwe ji dawiyê re diparêze.', 'Kes lez nake. Lê ev aramî dirêj nake.', 'Niha her kes pir nazik e. Em ê bibînin.', 'Destên siwaran nalivin. Her kes guh dide bêhna hespê xwe.', 'Rîtmeke xweş girtine. Siwarê jîr li vir bi ser dikeve.', 'Rîtm rûnişt. Her kes hevrikê xwe dipîve.', 'Li pîstê şetrenceke bêdeng tê lîstin.', 'Kes lez nake, her kes li firsendê digere.'] },
  bend: { tone: 'warm', tr: ['Viraja giriyorlar, iç kulvar altın değerinde.', 'Ve viraj! Burada cesaret konuşur.', 'Viraj başladı. Dışta kalan bedelini öder.', 'Virajda yer kavgası var, kimse iç kulvarı vermek istemiyor.', 'Dönemeçteler! Yerini iyi tutan kazanır.', 'Virajda herkes hesap yapıyor, hata affedilmez.'], en: ['Into the bend, and the rail is worth gold.', 'And the bend! This is where courage talks.', 'The bend begins. Whoever is out wide will pay for it.', 'They fight for position on the bend, and nobody gives up the rail.', 'On the turn! Hold your place and you profit.', 'Sums are being done on this bend. No room for mistakes.'], ku: ['Dikevin zivirokê, rêya hundir wek zêr e.', 'Û zivirok! Li vir wêrekî dipeyive.', 'Zivirok dest pê kir. Yê li derve bimîne dê berdêlê bide.', 'Li zivirokê şerê cih heye, kes rêya hundir nade.', 'Li zivirokê ne! Kê cihê xwe biparêze, qezenc dike.', 'Li zivirokê her kes hesab dike, şaşî nayê efûkirin.'] },
  straight: { tone: 'hot', tr: ['Ve son düzlük! Şimdi herkes kozunu oynayacak!', 'Son düzlüğe döndüler! Asıl yarış şimdi başlıyor!', 'Karşımızda son düzlük! Saklanan nefesler şimdi çıkacak!', 'Düzlüğe çıktılar! Artık saklanacak yer yok!', 'Viraj bitti, şimdi yürek konuşacak!', 'Önlerinde uzun bir düzlük, hiçbir şey belli değil!'], en: ['Into the straight! Now they show their cards!', 'They turn for home! This is where the race begins!', 'The home straight! All the breath they saved is for now!', 'They straighten up! Nowhere left to hide!', 'The bend is behind them. Now it is all heart!', 'A long straight ahead, and nothing is settled!'], ku: ['Û rêya dawî! Niha her kes hêza xwe nîşan dide!', 'Ber bi dawiyê ve zivirîn! Pêşbazî niha dest pê dike!', 'Rêya dawî li pêş me ye! Bêhna veşartî niha derdikeve!', 'Derketin rêya rast! Êdî cihê veşartinê nema!', 'Zivirok qediya, niha dil dipeyive!', 'Rêyeke rast a dirêj li pêş e, hê tiştek ne diyar e!'] },
  duel: { tone: 'hot', tr: ['Kafa kafaya! Kafa kafaya gidiyorlar!', 'Omuz omuza! Hiçbiri bırakmıyor!', 'İnanılmaz bir mücadele! Burun buruna!', 'İkisi de bırakmıyor! Kulaklar geride, boyunlar uzandı!', 'Bir o önde, bir öteki! Gözümü kırpamıyorum!', 'Ayrılmıyorlar! Biri ötekinin aynası gibi!', 'Bu ikilinin inadı görülmeye değer!'], en: ['Head to head! They are head to head!', 'Shoulder to shoulder! Neither gives in!', 'What a battle! Nose to nose!', 'Neither one yields! Ears back, necks out!', 'Now one, now the other! I dare not blink!', 'They cannot be parted! Like a mirror image!', 'The stubbornness of these two is a sight to see!'], ku: ['Serî bi serî! Serî bi serî diçin!', 'Mil bi mil! Kes bernade!', 'Çi şer e! Poz bi poz!', 'Her du jî bernadin! Guh li paş, stû dirêj bûn!', 'Carekê ew li pêş e, carekê yê din! Ez nikarim çavê xwe bigirim!', 'Ji hev venaqetin! Wek neynikê hev in!', 'Înada van herdukan hêjayî dîtinê ye!'] },
  shrinking: { tone: 'hot', tr: ['Fark eriyor! Fark her adımda eriyor!', 'Aradaki fark kapanıyor, bu iş daha bitmedi!'], en: ['The gap is melting! With every stride!', 'The gap is closing, this is not over!'], ku: ['Ferq dihele! Bi her gavê ferq dihele!', 'Ferq kêm dibe, ev kar hê neqediyaye!'] },
  open_race: { tone: 'hot', tr: ['Yarış hâlâ açık! Her şey olabilir!', 'Kim kazanacak? Ben de bilmiyorum!', 'Favori filan kalmadı, herkes iddialı!', 'Şimdi bir şans, bir boşluk her şeyi değiştirir!'], en: ['It is still wide open! Anything can happen!', 'Who is going to win this? I have no idea!', 'Never mind the favourite. They all have a say!', 'One stroke of luck, one gap, and everything changes!'], ku: ['Pêşbazî hê vekirî ye! Her tişt dikare bibe!', 'Kî dê bi ser bikeve? Ez jî nizanim!', 'Favorî nema, her kes bi îdîa ye!', 'Niha şansek, valahiyek her tiştî diguherîne!'] },
  crowd: { tone: 'hot', tr: ['Tribünler ayakta! Yer yerinden oynuyor!', 'Duyuyor musunuz bu sesi? Herkes ayakta!', 'Toynaklar davul gibi! Ne yarış ama, ne yarış!', 'Tribün çıldırdı! Kendi sesimi duyamıyorum!'], en: ['The stands are on their feet! The ground is shaking!', 'Can you hear that? Everybody is up!', 'Hooves like drums! What a race! What a race!', 'The stands have gone wild! I cannot hear myself!'], ku: ['Temaşevan li ser piyan in! Erd dihejê!', 'Hûn vî dengî dibihîzin? Her kes li ser piyan e!', 'Sim wek defê ne! Çi pêşbazî ye!', 'Temaşevan dîn bûn! Ez dengê xwe nabihîzim!'] },
  line: { tone: 'hot', tr: ['Çizgi göründü! Son adımlar!', 'Son nefesler, son adımlar!'], en: ['There is the line! The last few strides!', 'The last breath, the last strides!'], ku: ['Xet xuya bû! Gavên dawî!', 'Bêhna dawî, gavên dawî!'] },
  // What he makes of the race: the pace, the gaps, the traffic
  hoofbeat: { tone: 'warm', tr: ['Toynak sesini duyuyor musunuz? Yer titriyor.', 'Atların soluğu buraya kadar geliyor. Körük gibi çalışıyorlar.'], en: ['Can you hear the hooves? The ground is trembling.', 'You can hear them breathe from up here. They work like bellows.'], ku: ['Hûn dengê siman dibihîzin? Erd dilerize.', 'Bêhna hespan heta vir tê. Wek kûreyê dixebitin.'] },
  halfway: { tone: 'calm', tr: ['Yarışın yarısı geride kaldı. Henüz kimse kartını açmadı.', 'Yolun yarısındayız. Nefesini idare eden birazdan belli olur.'], en: ['Half the race is run. Nobody has shown their cards yet.', 'We are halfway. Soon we will know who has managed their breath.'], ku: ['Nîvê pêşbaziyê çû. Hê kesî kartên xwe venekirine.', 'Em di nîvê rê de ne. Kê bêhna xwe parast, em ê niha bibînin.'] },
  hot_front: { tone: 'warm', tr: ['Önde gidenler çok harcadı. Arkadan gelenlerin iştahı açıldı.', 'Bu tempo öndekileri bitirir. Bekleyenler ellerini ovuşturuyor.'], en: ['The front ones have spent a lot. Those behind smell their chance.', 'This pace will finish the leaders. The patient ones rub their hands.'], ku: ['Yên li pêş gelek xerc kirin. Yên li paş dilxweş bûn.', 'Ev lez dê yên pêş biwestîne. Yên li bendê ne kêfxweş in.'] },
  slow_front: { tone: 'calm', tr: ['Öndeki tempoyu uyuttu. Dikkat, arkadakiler geç kalabilir.', 'Bu tempoda önde olan avantajlı, nefesi hâlâ cebinde.'], en: ['The leader has put the race to sleep. Careful, those behind may be too late.', 'At this pace it pays to be in front. The breath is still in the bank.'], ku: ['Yê li pêş lez kêm kir. Baldar bin, yên paş dikarin dereng bimînin.', 'Bi vê lezê yê li pêş bi avantaj e, bêhna wî hê heye.'] },
  gap_one: { tone: 'calm', tr: ['Lider ile ikinci arasında bir boy var.'], en: ['There is a length between first and second.'], ku: ['Di navbera yekem û duyem de bejnek heye.'] },
  gap_two: { tone: 'calm', tr: ['Lider iki boy önde.'], en: ['The leader is two lengths clear.'], ku: ['Pêşeng du bejn li pêş e.'] },
  gap_many: { tone: 'warm', tr: ['Fark dört boyu geçti. Bu iş uzarsa yakalamak zor.'], en: ['More than four lengths now. Leave it any longer, and it will be hard to catch.'], ku: ['Ferq ji çar bejnan derbas bû. Heke dirêj bibe, girtina wî zehmet e.'] },
  same_order: { tone: 'calm', tr: ['Sıralama uzun süredir aynı. İlk hamleyi kim yapacak?', 'Kimse yerini bozmuyor. Satranç gibi, ama nefes nefese.'], en: ['The order has not changed for a while. Who moves first?', 'Nobody gives up a place. Like chess, only out of breath.'], ku: ['Rêz demeke dirêj e naguhere. Kî dê destpêkê bilive?', 'Kes cihê xwe naguherîne. Wek şetrencê, lê bi bêhnçikandî.'] },
  three_abreast: { tone: 'hot', tr: ['Üç at yan yana! Üç at! Böylesi zor bulunur!', 'Üçü bir hizada! Kim önde, ayıramıyorum!'], en: ['Three in a line! Three! You do not see this often!', 'Three abreast! I cannot tell who leads!'], ku: ['Sê hesp li rex hev! Sê hesp! Tiştekî wiha kêm tê dîtin!', 'Her sê di yek rêzê de ne! Kî li pêş e, ez nizanim!'] },
  late_rush: { tone: 'hot', tr: ['Arkadan büyük bir akın var! Öndekiler dikkat etsin!', 'Geridekiler uyandı! Hepsi birden geliyor!'], en: ['There is a great rush from behind! Watch out in front!', 'The back markers are awake! They come all at once!'], ku: ['Ji paş ve êrîşeke mezin heye! Bila yên pêş baldar bin!', 'Yên li paş şiyar bûn! Hemû bi hev re tên!'] },
  crowded_rail: { tone: 'warm', tr: ['İç kulvar tıkandı. Orada kapı açılmasını bekleyen çok.', 'İçerisi kalabalık. Dışarısı uzun yol, ama açık yol.'], en: ['The rail is blocked. Plenty in there waiting for a door to open.', 'It is crowded inside. Outside is the long way, but the open way.'], ku: ['Rêya hundir hat girtin. Gelek li wir li bendê ne ku derî vebe.', 'Hundir qerebalix e. Derve rêya dirêj e, lê rêya vekirî ye.'] },
  // Only when nothing else happens, once in a race
  joke: {
    tone: 'calm',
    tr: ['Bu tempoda çay bile soğumaz.', 'Benim komşum market kasasında daha hırslı.', 'Atlar hiç konuşmuyor. Jokeyler onların yerine de konuşuyor.', 'Şu an en çok yorulan kişi benim galiba.', 'Öndekiler manzaraya, arkadakiler kuyruklara bakıyor.', 'Seyis amca kenarda dua ediyor, ben de eşlik ediyorum.', 'Mikrofonum heyecanlandı, ben sakinim.', 'Bir at bana göz kırptı, yeminle.', 'Simitçi bile satışı bıraktı, yarışa bakıyor.'],
    en: ['At this pace, not even the tea goes cold.', 'My neighbour is more aggressive at the checkout.', 'The horses say nothing. The jockeys talk enough for both.', 'I think the most tired one here is me.', 'The front ones enjoy the view. The rest enjoy the tails.', 'The old groom is praying by the rail, and I am joining in.', 'My microphone is excited. I am perfectly calm.', 'One of those horses winked at me, I swear.', 'Even the bagel seller has stopped to watch.'],
    ku: ['Bi vê lezê çay jî sar nabe.', 'Cîranê min li dikanê ji vana bileztir e.', 'Hesp napeyivin. Siwar li şûna wan jî dipeyivin.', 'Ez bawer im yê herî westiyayî ez im.', 'Yên li pêş li dîmenê, yên li paş li dûvan dinêrin.', 'Seyîsê pîr li kêlekê dua dike, ez jî bi wî re.', 'Mîkrofona min bi heyecan e, ez aram im.', 'Hespekî çav li min şikand, bi sond.', 'Firoşkarê simîtê jî firotin hişt, li pêşbaziyê dinêre.'],
  },

  m1000: { tone: 'warm', tr: ['Son bin metre.', 'Bin metre kaldı.'], en: ['One thousand metres to go.', 'The last thousand.'], ku: ['Hezar metre ma.', 'Hezar metreyên dawî.'] },
  m600: { tone: 'warm', tr: ['Son altı yüz! Tempo yükseliyor.', 'Altı yüz metre kaldı, kıpırdanmalar başladı.'], en: ['Six hundred to go! The pace is rising.', 'Six hundred left, and they are starting to move.'], ku: ['Şeş sed metre ma! Lez zêde dibe.', 'Şeş sed metre ma, tevger dest pê kir.'] },
  m400: { tone: 'hot', tr: ['Son dört yüz! İşte şimdi başlıyor!', 'Son dört yüz metre! Kırbaçlar kalktı!', 'Dört yüz metre! Kim nefesini sakladıysa şimdi göstersin!'], en: ['The last four hundred! Here we go!', 'Four hundred to go! And now they ride!', 'Four hundred metres! Whoever saved some breath, show it now!'], ku: ['Çar sed metreyên dawî! Niha dest pê dike!', 'Çar sed metre ma! Niha her kes dibeze!', 'Çar sed metre! Kê bêhna xwe parastibe, bila niha nîşan bide!'] },
  m200: { tone: 'hot', tr: ['Son iki yüz!', 'İki yüz metre! Sadece iki yüz metre!'], en: ['The last two hundred!', 'Two hundred! Only two hundred!'], ku: ['Du sed metreyên dawî!', 'Du sed metre! Tenê du sed metre!'] },
  m100: { tone: 'hot', tr: ['Son yüz metre!', 'Yüz metre! Yüz metre kaldı!'], en: ['The last hundred!', 'One hundred! One hundred to go!'], ku: ['Sed metreyên dawî!', 'Sed metre! Sed metre ma!'] },

  photo: { tone: 'hot', tr: ['Fotofiniş! Aman Allahım, fotofiniş!', 'Çizgiyi beraber geçtiler! Fotofiniş!'], en: ['Photo finish! Oh my word, a photo finish!', 'They hit the line together! It is a photo!'], ku: ['Fotofînîş! Xwedêyo, fotofînîş!', 'Bi hev re derbas bûn! Fotofînîş!'] },
  // The last word on the race; which one is said depends on how it was run
  v_photo: { tone: 'warm', tr: ['Aylarca emek, bir burunluk farka sığdı.', 'Göz ayıramadı, kare karar verdi.'], en: ['Months of work, decided by a nose.', 'The eye could not split them. The camera did.'], ku: ['Keda mehan, bi ferqa pozekî diyar bû.', 'Çav nedît, wêne dît.'] },
  v_romp: { tone: 'warm', tr: ['Bu bir yarış değildi, bu bir gövde gösterisiydi.', 'Diğerleri birbiriyle yarıştı, o rüzgârla.'], en: ['That was not a race. That was a statement.', 'The others raced each other. This one raced the wind.'], ku: ['Ev ne pêşbazî bû, ev nîşandana hêzê bû.', 'Yên din bi hev re bazdan, wî bi bayê re.'] },
  v_all_the_way: { tone: 'warm', tr: ['Öne geçti ve arkasına hiç bakmadı.', 'Liderlik ona emanet değildi, onundu.'], en: ['Took the lead, and never looked back.', 'The lead was never borrowed. It was owned.'], ku: ['Ket pêş û qet li paş xwe nenêrî.', 'Pêşengî ne deyn bû, ya wî bû.'] },
  v_from_behind: { tone: 'warm', tr: ['Herkes önü izliyordu, yarış arkadan geldi.', 'Sabretti, bekledi ve hepsini son düzlükte topladı.'], en: ['Everyone watched the front. The race came from behind.', 'Waited, waited, and took them all in the straight.'], ku: ['Her kesî li pêş dinêrî, serkeftin ji paş ve hat.', 'Sebir kir, li bendê ma, û di dawiyê de hemû derbas kirin.'] },
  v_upset: { tone: 'warm', tr: ['Kâğıt başka söyledi, toynaklar başka.', 'Onu kimse yazmamıştı, o kendini yazdı.'], en: ['The paper said one thing. The hooves said another.', 'Nobody wrote this name down. It wrote itself.'], ku: ['Kaxizê tiştek got, simên hespan tiştekî din.', 'Kesî navê wî nenivîsandibû, wî bi xwe nivîsand.'] },
  v_duel: { tone: 'warm', tr: ['İki yürek aynı çizgiye koştu, biri bir adım fazla istedi.', 'Kaybeden de alkışı hak etti.'], en: ['Two hearts ran for one line. One wanted it a stride more.', 'Even the loser earned the applause.'], ku: ['Du dil ber bi yek xetê bazdan, yekî gavek zêdetir xwest.', 'Yê ku winda kir jî heqê çepikan e.'] },
  v_mud: { tone: 'warm', tr: ['Çamur herkese eşitti, cesaret değildi.'], en: ['The mud was the same for all. The courage was not.'], ku: ['Herî ji bo her kesî yek bû, wêrekî na.'] },
  v_plain: { tone: 'warm', tr: ['Doğru tempo, doğru an, doğru at.', 'Yarış ayakla koşulur, akılla kazanılır.'], en: ['Right pace, right moment, right horse.', 'You run with the legs. You win with the head.'], ku: ['Leza rast, dema rast, hespê rast.', 'Bi lingan tê bazdan, bi aqil tê qezenckirin.'] },

  // What it is like today
  sky_fair: { tone: 'calm', tr: ['Hava pırıl pırıl. Tam yarış havası.'], en: ['Bright skies. Perfect weather for racing.'], ku: ['Hewa pir xweş e. Tam hewaya pêşbaziyê ye.'] },
  sky_cloud: { tone: 'calm', tr: ['Gökyüzü bulutlu, tribünler kalabalık.'], en: ['Clouds in the sky, and crowds in the stands.'], ku: ['Ezman bi ewr e, temaşevan pir in.'] },
  sky_rain: { tone: 'calm', tr: ['Yağmur yağıyor. Şemsiyesi olan tek canlı benim.'], en: ['It is raining. I am the only one here with an umbrella.'], ku: ['Baran dibare. Tenê sîwana min heye.'] },
  sky_storm: { tone: 'calm', tr: ['Sağanak var! Atlar koşacak mı, yüzecek mi, göreceğiz.'], en: ['It is pouring! Will they run or swim? We shall see.'], ku: ['Baraneke xurt heye! Gelo dê bazdin an avjenî bikin?'] },
  sky_fog: { tone: 'calm', tr: ['Sis bastı. Karşı düzlüğü ben de merak ediyorum.'], en: ['Fog today. I wonder what is on the far side, too.'], ku: ['Mij heye. Ez jî aliyê din baş nabînim.'] },
  sky_wind: { tone: 'calm', tr: ['Rüzgâr sert. Şapkanızı tutun.'], en: ['A strong wind. Hold on to your hats.'], ku: ['Ba xurt e. Kumê xwe bigirin.'] },
  sky_dusk: { tone: 'calm', tr: ['Güneş batıyor, manzara kartpostal gibi.'], en: ['The sun is going down, and it looks like a postcard.'], ku: ['Roj diçe ava, dîmen pir xweş e.'] },
  sky_night: { tone: 'calm', tr: ['Gece yarışı. Işıklar yandı, sahne hazır.'], en: ['Racing at night. The lights are on, the stage is set.'], ku: ['Pêşbaziya şevê ye. Ronahî vêketin, sehne amade ye.'] },
  sky_snow: { tone: 'calm', tr: ['Kar yağıyor! Atların burnundan duman çıkıyor.'], en: ['It is snowing! The horses are breathing steam.'], ku: ['Berf dibare! Ji pozê hespan dûman derdikeve.'] },
  going_iyi: { tone: 'calm', tr: ['Pist iyi durumda, bahane yok.'], en: ['The track is good. No excuses.'], ku: ['Pîst baş e, bihane tune.'] },
  going_nemli: { tone: 'calm', tr: ['Pist hafif nemli.'], en: ['The track is slightly damp.'], ku: ['Pîst hinekî şil e.'] },
  going_islak: { tone: 'calm', tr: ['Pist ıslak, adımlara dikkat.'], en: ['The track is wet. Mind your step.'], ku: ['Pîst şil e, hay ji gavan hebin.'] },
  going_agir: { tone: 'calm', tr: ['Pist çok ağır. Bugün bacaklar yanacak.'], en: ['Very heavy going. Legs will burn today.'], ku: ['Pîst pir giran e. Îro ling dê biêşin.'] },
} satisfies Record<string, Said<string[]>>;
export type PhraseId = keyof typeof PHRASES;

/** Where we are, one greeting for each racecourse. */
export const VENUES: Record<string, Record<AnnouncerLanguage, string>> = {
  veliefendi: { tr: 'İstanbul Veliefendi’den herkese merhaba!', en: 'Hello, everyone, from Veliefendi in Istanbul!', ku: 'Ji Stenbolê, ji Veliefendiyê, silav ji we re!' },
  sirinyer: { tr: 'İzmir Şirinyer’den herkese merhaba!', en: 'Hello, everyone, from Şirinyer in Izmir!', ku: 'Ji Îzmîrê, ji Şîrînyerê, silav ji we re!' },
  yesiloba: { tr: 'Adana Yeşiloba’dan herkese merhaba!', en: 'Hello, everyone, from Yeşiloba in Adana!', ku: 'Ji Edeneyê, silav ji we re!' },
  osmangazi: { tr: 'Bursa Osmangazi’den herkese merhaba!', en: 'Hello, everyone, from Osmangazi in Bursa!', ku: 'Ji Bûrsayê, silav ji we re!' },
  antalya: { tr: 'Antalya’dan herkese merhaba!', en: 'Hello, everyone, from Antalya!', ku: 'Ji Antalyayê, silav ji we re!' },
  ankara: { tr: 'Ankara Yetmiş Beşinci Yıl Hipodromu’ndan herkese merhaba!', en: 'Hello, everyone, from the capital, Ankara!', ku: 'Ji Enqereyê, silav ji we re!' },
  elazig: { tr: 'Elazığ’dan herkese merhaba!', en: 'Hello, everyone, from Elazığ!', ku: 'Ji Xarpêtê, silav ji we re!' },
  kartepe: { tr: 'Kocaeli Kartepe’den herkese merhaba!', en: 'Hello, everyone, from Kartepe in Kocaeli!', ku: 'Ji Kocaeliyê, silav ji we re!' },
  sanliurfa: { tr: 'Şanlıurfa’dan herkese merhaba!', en: 'Hello, everyone, from Şanlıurfa!', ku: 'Ji Rihayê, silav ji we re!' },
  diyarbakir: { tr: 'Diyarbakır’dan herkese merhaba!', en: 'Hello, everyone, from Diyarbakır!', ku: 'Ji Amedê, silav ji we re!' },
  kapadokya: { tr: 'Kapadokya’dan, balonların altından herkese merhaba!', en: 'Hello, everyone, from Cappadocia, under the balloons!', ku: 'Ji Kapadokyayê, ji bin balonan, silav ji we re!' },
  trabzon: { tr: 'Trabzon’dan, yemyeşil yaylalardan herkese merhaba!', en: 'Hello, everyone, from the green hills of Trabzon!', ku: 'Ji Trabzonê, ji zozanên kesk, silav ji we re!' },
  erzurum: { tr: 'Erzurum’dan, karlı dağların eteğinden herkese merhaba!', en: 'Hello, everyone, from Erzurum, below the snowy peaks!', ku: 'Ji Erziromê, ji binê çiyayên bi berf, silav ji we re!' },
  van: { tr: 'Van’dan, göl kıyısından herkese merhaba!', en: 'Hello, everyone, from the shore of Lake Van!', ku: 'Ji Wanê, ji qeraxa golê, silav ji we re!' },
  edirne: { tr: 'Edirne’den, ayçiçeği tarlalarının arasından herkese merhaba!', en: 'Hello, everyone, from Edirne, among the sunflowers!', ku: 'Ji Edîrneyê, ji nav gulberojan, silav ji we re!' },
  bodrum: { tr: 'Bodrum’dan, mavi koyun kıyısından herkese merhaba!', en: 'Hello, everyone, from the blue bay of Bodrum!', ku: 'Ji Bodrumê, ji qeraxa deryaya şîn, silav ji we re!' },
  final_arena: { tr: 'Büyük finalden herkese merhaba!', en: 'Hello, everyone, from the grand final!', ku: 'Ji fînala mezin, silav ji we re!' },
};

/** What is special about riding here, and about the town: said before the start and once on the way round. */
export const TOWNS: Record<string, Record<AnnouncerLanguage, string[]>> = {
  veliefendi: { tr: ['Türkiye’nin en büyük sahnesi burası. Dönüş sağa, son düzlük uzun, acele eden kaybeder.', 'Üstümüzden martılar geçiyor. İstanbul’da onlar bile acele ediyor.'], en: ['The biggest stage in the country. They turn right, the straight is long, and haste is punished.', 'Seagulls overhead. In Istanbul even they are in a hurry.'], ku: ['Sehneya herî mezin a welêt ev e. Ber bi rastê ve dizivirin, yê lez bike winda dike.', 'Teyrên behrê di ser me re diçin. Li Stenbolê ew jî bi lez in.'] },
  sirinyer: { tr: ['Burada ilk viraj daracık. Dıştan giren, İzmir turu atmış olur.', 'Ağustos böcekleri bile sustu, körfezden meltem esiyor.'], en: ['The first bend is very tight here. Take it wide and you tour the whole of Izmir.', 'Even the cicadas have gone quiet. There is a breeze from the gulf.'], ku: ['Li vir ziviroka yekem pir teng e. Yê ji derve bikeve, li Îzmîrê digere.', 'Kêzik jî bêdeng bûn, bayekî xweş ji behrê tê.'] },
  yesiloba: { tr: ['Adana’nın sıcağında nefes çabuk biter. Akıllı jokey atını yakmaz.', 'Pistten kebap kokusu geliyor. Odaklanmak zor, ama deneyeceğiz.'], en: ['In the heat of Adana the breath runs out early. A clever jockey does not burn the horse.', 'I can smell kebab from here. Hard to concentrate, but we will try.'], ku: ['Di germa Edeneyê de bêhn zû diqede. Siwarê jîr hespê xwe naşewitîne.', 'Bêhna kebabê tê. Baldarî zehmet e, lê em ê biceribînin.'] },
  osmangazi: { tr: ['Arkamızda Uludağ, önümüzde kısa virajlar. Yerini erken alan rahat eder.', 'Uludağ izliyor bizi. Bursa’da hava temiz, atların nefesi açık.'], en: ['Mount Uludağ behind us, short bends ahead. Take your place early.', 'Mount Uludağ is watching. Clean air in Bursa, and the horses breathe well.'], ku: ['Li pişt me Uludag, li pêş me zivirokên kurt. Cihê xwe zû bigire.', 'Uludag li me temaşe dike. Li Bûrsayê hewa paqij e, bêhna hespan vekirî ye.'] },
  antalya: { tr: ['Geniş virajlar, düzgün zemin. Burada bahane yok, bacak konuşur.', 'Turistler denize, biz piste. Bence biz kazançlıyız.'], en: ['Wide bends and an even track. No excuses here, the legs do the talking.', 'The tourists go to the sea, and we go to the track. We got the better deal.'], ku: ['Zivirokên fireh, erdeke rast. Li vir hincet tune, ling dipeyivin.', 'Turîst diçin behrê, em diçin pîstê. Bi ya min em qezenc dikin.'] },
  ankara: { tr: ['Burada tur uzun, virajlar çok geniş. Nefesi olan kazanır.', 'Bozkır rüzgârı düzlükte yüze vurur. Öndekinin arkası en sıcak yer.'], en: ['A long lap here, with very wide bends. The one with breath wins.', 'The wind of the plains hits you in the straight. The warmest place is behind the leader.'], ku: ['Li vir tur dirêj e, zivirok pir fireh in. Yê bi bêhn bi ser dikeve.', 'Bayê deştê li rû dixe. Cihê herî germ li pişt yê pêş e.'] },
  elazig: { tr: ['Kısa tur, sık viraj. Dışta kalan at iki yarış koşar.', 'Doğunun sert havası, nehir kumu ve cesur atlar. Kolay yarış yok burada.'], en: ['A short lap, one bend after another. Stay wide and you run two races.', 'Hard eastern air, river sand and brave horses. No easy races here.'], ku: ['Turek kurt, zivirok li pey hev. Hespê li derve du pêşbaziyan dibeze.', 'Hewaya tund a rojhilat, qûma çem û hespên wêrek. Li vir pêşbaziya hêsan tune.'] },
  kartepe: { tr: ['Dikkat, burada yön ters! Türkiye’de atların sola döndüğü tek pist.', 'Dağda sis, pistte nem. Kartepe’de kum biraz ağır basar.'], en: ['Careful, everything is the other way round! The only track in the country that turns left.', 'Mist on the mountain, damp on the track. The sand rides a little heavy in Kartepe.'], ku: ['Baldar bin, li vir rê berevajî ye! Li welêt tenê li vir hesp ber bi çepê ve dizivirin.', 'Li çiyê mij, li pîstê şilî. Li Kartepeyê qûm hinekî giran e.'] },
  sanliurfa: { tr: ['Urfa’da güneş de yarışır. Erken yüklenen, sonda su ister.', 'Güvercinler tepemizde dönüyor. Atın memleketi burası.'], en: ['In Urfa the sun races too. Push early, and you will beg for water at the end.', 'Pigeons circle above us. This is horse country.'], ku: ['Li Rihayê roj jî dibeze. Yê zû lez bike, di dawiyê de avê dixwaze.', 'Kevok di ser me re digerin. Welatê hespan ev der e.'] },
  diyarbakir: { tr: ['Nehir kumu derin, düzlük açık. Güçlü bacak ister.', 'Surların şehri burası. Atlar da surlar gibi sağlam durur.'], en: ['The river sand is deep and the straight is open. You need strong legs.', 'This is the city of walls. Its horses stand just as firm.'], ku: ['Qûma çem kûr e, rê vekirî ye. Lingên xurt dixwaze.', 'Ev bajarê sûran e. Hespên wê jî wek sûran xurt in.'] },
  kapadokya: { tr: ['Yüksek yayla, kuru hava. Nefesini iyi böl.'], en: ['High ground and dry air. Share out your breath.'], ku: ['Zozana bilind, hewaya hişk. Bêhna xwe baş parve bike.'] },
  trabzon: { tr: ['Karadeniz havası her an değişir, zemin de öyle.'], en: ['Black Sea weather changes by the minute, and so does the ground.'], ku: ['Hewaya Behra Reş her gav diguhere, erd jî wisa.'] },
  erzurum: { tr: ['İki bin metreye yakınız, hava ince. Nefes burada altından değerli.'], en: ['Almost two thousand metres up, and the air is thin. Breath is worth more than gold.'], ku: ['Em nêzîkî du hezar metre ne, hewa zirav e. Li vir bêhn ji zêr hêjatir e.'] },
  van: { tr: ['Gölden esen rüzgâr karşı düzlükte yüzlerine vuracak.'], en: ['The wind off the lake will meet them on the far side.'], ku: ['Bayê golê dê li aliyê din li rûyê wan bixe.'] },
  edirne: { tr: ['Dümdüz ova, uzun düzlük. Son sözü hız söyler.'], en: ['Flat country and a long straight. Speed has the last word.'], ku: ['Deşteke rast, rêyeke dirêj. Gotina dawî ya lezê ye.'] },
  bodrum: { tr: ['Kısa tur, dar viraj, deniz rüzgârı. Erken yerleşen kazanır.'], en: ['A short lap, tight bends and a sea wind. Settle early.'], ku: ['Turek kurt, zivirokên teng, bayê behrê. Zû cih bigire.'] },
};

/**
 * Sentences about one horse. Every one is recorded for each saddle number ("Yedi numara geliyor!") and again for the horses whose
 * names the caller knows, so {N} is spoken in one breath with the rest.
 */
export const CALLS = {
  lead: { tone: 'calm', tr: 'Önde {N} var.', en: '{N} leads the way.', ku: 'Li pêş {N} heye.' },
  pace: { tone: 'calm', tr: 'Tempoyu {N} belirliyor.', en: '{N} is setting the pace.', ku: '{N} lezê diyar dike.' },
  second: { tone: 'calm', tr: 'Hemen arkasında {N}.', en: '{N} sits in second.', ku: 'Li pey wî {N}.' },
  third: { tone: 'calm', tr: 'Üçüncü sırada {N}.', en: '{N} is third.', ku: 'Di rêza sêyem de {N}.' },
  fourth: { tone: 'calm', tr: 'Onları {N} izliyor.', en: '{N} follows them.', ku: '{N} li dû wan e.' },
  stumbles: { tone: 'warm', tr: '{N} çıkışta tökezledi!', en: '{N} stumbled at the start!', ku: '{N} di destpêkê de terpilî!' },
  back: { tone: 'calm', tr: '{N} arkalarda, acele etmiyor.', en: '{N} is further back, in no hurry.', ku: '{N} li paş e, lez nake.' },
  boxed: { tone: 'warm', tr: '{N} sıkıştı, kendine yer arıyor.', en: '{N} is boxed in, looking for room.', ku: '{N} asê ma, li rêyekê digere.' },
  takes: { tone: 'warm', tr: '{N} öne geçti!', en: '{N} takes the lead!', ku: '{N} ket pêş!' },
  moves: { tone: 'warm', tr: '{N} atağa kalktı!', en: '{N} makes a move!', ku: '{N} êrîş kir!' },
  clear: { tone: 'warm', tr: '{N} farkı açıyor!', en: '{N} is drawing clear!', ku: '{N} ferqê zêde dike!' },
  comes: { tone: 'hot', tr: '{N} geliyor! {N} geliyor!', en: 'Here comes {N}! Here comes {N}!', ku: '{N} tê! {N} tê!' },
  outside: { tone: 'hot', tr: 'Dıştan {N} geliyor!', en: '{N}, down the outside!', ku: 'Ji derve {N} tê!' },
  inside: { tone: 'hot', tr: 'İçeriden {N} sokuldu!', en: '{N} squeezes through on the inside!', ku: 'Ji hundir {N} tê!' },
  storms: { tone: 'hot', tr: '{N} öne fırladı!', en: '{N} hits the front!', ku: '{N} derket pêş!' },
  holds: { tone: 'hot', tr: '{N} direniyor, bırakmıyor!', en: '{N} is holding on! Will not give in!', ku: '{N} li ber xwe dide, bernade!' },
  fades: { tone: 'hot', tr: '{N} yoruldu, geriliyor!', en: '{N} is tiring, and dropping back!', ku: '{N} westiya, li paş dimîne!' },
  alone: { tone: 'hot', tr: '{N} uçuyor! Kimse yetişemiyor!', en: '{N} is flying! Nobody can catch up!', ku: '{N} difire! Kes nikare bigihêjê!' },
  second_up: { tone: 'warm', tr: '{N} ikinciliğe yükseldi!', en: '{N} moves up into second!', ku: '{N} derket rêza duyem!' },
  third_up: { tone: 'warm', tr: '{N} üçüncü sıraya çıktı!', en: '{N} moves up into third!', ku: '{N} derket rêza sêyem!' },
  gains: { tone: 'warm', tr: '{N} lidere yaklaşıyor, adım adım!', en: '{N} is closing on the leader, stride by stride!', ku: '{N} nêzîkî pêşeng dibe, gav bi gav!' },
  turns_first: { tone: 'hot', tr: 'Düzlüğe {N} önde giriyor!', en: '{N} leads them into the straight!', ku: '{N} li pêş dikeve rêya dawî!' },
  last_furlong: { tone: 'hot', tr: '{N} önde, bitişe iki yüz metre!', en: '{N} in front, two hundred to go!', ku: '{N} li pêş e, du sed metre ma!' },
  digs_in: { tone: 'hot', tr: '{N} yeniden toparlandı, pes etmiyor!', en: '{N} finds more! Refuses to be beaten!', ku: '{N} dîsa hêz girt, dev jê bernade!' },
  // What he sees in one horse: its way round, its breath, its rider's plan
  wide: { tone: 'warm', tr: '{N} dıştan dönüyor, yolu uzadı.', en: '{N} is out wide, covering extra ground.', ku: '{N} ji derve dizivire, rêya wî dirêj bû.' },
  rail: { tone: 'calm', tr: '{N} içeride, en kısa yoldan gidiyor.', en: '{N} is on the rail, taking the shortest way.', ku: '{N} li hundir e, ji rêya herî kurt diçe.' },
  shelter: { tone: 'calm', tr: '{N} öndekinin arkasına saklandı, nefesini koruyor.', en: '{N} is tucked in behind, saving breath.', ku: '{N} li pişt yê pêş e, bêhna xwe diparêze.' },
  easy: { tone: 'calm', tr: '{N} önde ve çok rahat, dizginler gevşek.', en: '{N} leads, and does it easily, on a loose rein.', ku: '{N} li pêş e û pir rehet e.' },
  pressed: { tone: 'warm', tr: '{N} önde, ama ensesinde nefes var!', en: '{N} leads, but there is breath on that neck!', ku: '{N} li pêş e, lê yên din li pey in!' },
  patient: { tone: 'calm', tr: '{N} sabırlı, hamlesini sona saklıyor.', en: '{N} is patient, keeping the move for later.', ku: '{N} bi sebir e, êrîşa xwe ji dawiyê re dihêle.' },
  spent: { tone: 'warm', tr: '{N} erken harcadı, nefesi daralıyor!', en: '{N} went too soon, and is short of breath!', ku: '{N} zû xerc kir, bêhna wî teng dibe!' },
  danger: { tone: 'warm', tr: '{N} sessizce sokuldu, gözünüz onda olsun!', en: '{N} has crept closer. Keep an eye on this one!', ku: '{N} bêdeng nêzîk bû, çavê we lê be!' },
  whip: { tone: 'hot', tr: '{N} kamçıya cevap verdi, uçuyor!', en: '{N} answers the whip, and flies!', ku: '{N} bersiva qamçiyê da, difire!' },
  ask: { tone: 'hot', tr: '{N} {MI}?', en: 'Is it {N}?', ku: 'Gelo {N}?' },
  or: { tone: 'hot', tr: 'Yoksa {N} {MI}?', en: 'Or is it {N}?', ku: 'An jî {N}?' },
  wins: { tone: 'hot', tr: '{N} kazanıyor! {N}!', en: '{N} wins it! {N}!', ku: '{N} bi ser dikeve! {N}!' },
  won: { tone: 'warm', tr: 'Kazanan {N}!', en: 'The winner is {N}!', ku: 'Serketî {N}!' },
  place2: { tone: 'calm', tr: 'İkinci {N}.', en: 'In second, {N}.', ku: 'Duyem {N}.' },
  place3: { tone: 'calm', tr: 'Üçüncü {N}.', en: 'In third, {N}.', ku: 'Sêyem {N}.' },
  place4: { tone: 'calm', tr: 'Dördüncü {N}.', en: 'And in fourth, {N}.', ku: 'Çarem {N}.' },
  // The number and then the name, when the horses are presented
  meet: { tone: 'warm', tr: 'Karşınızda {N}!', en: 'This is {N}!', ku: 'Li pêşberî we {N}!' },
} satisfies Record<string, Said<string>>;
export type CallId = keyof typeof CALLS;
/**
 * Other ways of saying the same about a horse, taken in turn with the sentence in CALLS so that no two names sound alike.
 * A clip of one is stored as `lead~1`.
 */
export const MORE_CALLS: Partial<Record<CallId, Said<string>[]>> = {
  meet: [{ tone: 'calm', tr: 'Sırada {N}.', en: 'Next up, {N}.', ku: 'Niha jî {N}.' }, { tone: 'warm', tr: 'Ve işte {N}!', en: 'And here is {N}!', ku: 'Va ye {N}!' }, { tone: 'calm', tr: '{N} tribünün önünden geçiyor.', en: '{N} passes in front of the stands.', ku: '{N} li ber temaşevanan derbas dibe.' }, { tone: 'warm', tr: 'Gözler {N} üzerinde.', en: 'All eyes on {N}.', ku: 'Çav li ser {N} ne.' }, { tone: 'calm', tr: 'Şimdi de pistte {N}.', en: 'On the track now, {N}.', ku: 'Niha li pîstê {N} heye.' }],
  lead: [{ tone: 'calm', tr: '{N} en önde, grubu o çekiyor.', en: '{N} heads them, towing the field.', ku: '{N} li pêş e, komê ew dikişîne.' }, { tone: 'warm', tr: 'Liderlik şu an {N} üzerinde.', en: 'Right now the lead belongs to {N}.', ku: 'Niha pêşengî ya {N} e.' }],
  second: [{ tone: 'calm', tr: 'İkinci sırayı {N} tutuyor.', en: '{N} holds second place.', ku: 'Rêza duyem {N} digire.' }, { tone: 'warm', tr: '{N} liderin gölgesi gibi, hemen peşinde.', en: '{N}, like a shadow, right behind the leader.', ku: '{N} wek siyê li pey pêşeng e.' }],
  third: [{ tone: 'calm', tr: '{N} üçüncü sırada bekliyor.', en: '{N} waits in third.', ku: '{N} di rêza sêyem de li bendê ye.' }],
  back: [{ tone: 'calm', tr: '{N} geride, gücünü saklıyor.', en: '{N} is biding its time at the back.', ku: '{N} li paş e, hêza xwe diparêze.' }],
  takes: [{ tone: 'hot', tr: 'Liderlik el değiştirdi, {N} en önde!', en: 'A new leader! {N} is in front!', ku: 'Pêşeng guherî, {N} li pêş e!' }, { tone: 'warm', tr: 'Ve {N} dizginleri ele aldı!', en: 'And {N} takes command!', ku: 'Û {N} dizgîn girt dest!' }],
  moves: [{ tone: 'warm', tr: '{N} vites büyüttü!', en: '{N} shifts up a gear!', ku: '{N} leza xwe zêde kir!' }, { tone: 'hot', tr: 'Bakın bakın, {N} harekete geçti!', en: 'Look, look! {N} is on the move!', ku: 'Binêrin, {N} liviya!' }],
  comes: [{ tone: 'hot', tr: '{N} fırtına gibi geliyor!', en: '{N} is coming like a storm!', ku: '{N} wek bahozê tê!' }, { tone: 'hot', tr: 'Ve {N}! {N} yetişiyor!', en: 'And {N}! {N} is getting there!', ku: 'Û {N}! {N} digihîje!' }],
  outside: [{ tone: 'hot', tr: '{N} dış kulvardan uçarak geliyor!', en: '{N} comes flying wide on the outside!', ku: '{N} ji derve difire tê!' }],
  holds: [{ tone: 'hot', tr: '{N} yerini kimseye vermiyor!', en: '{N} will not give up that place!', ku: '{N} cihê xwe nade kesî!' }],
  wins: [{ tone: 'hot', tr: 'Ve {N}! Yarış onun!', en: 'And it is {N}! The race is won!', ku: 'Û {N}! Pêşbazî ya wî ye!' }, { tone: 'hot', tr: '{N}! {N}! Çizgiye ilk o gidiyor!', en: '{N}! {N}! First to the line!', ku: '{N}! {N}! Yekem ew diçe ser xetê!' }],
  won: [{ tone: 'warm', tr: 'Günün galibi {N}!', en: 'Your winner today, {N}!', ku: 'Serketiyê îro {N}!' }],
};
/** The keys under which one call is recorded, the plain one first. */
export const keysOfCall = (id: CallId): string[] => [id, ...(MORE_CALLS[id] ?? []).map((_, i) => `${id}~${i + 1}`)];
export const isCall = (key: string) => key.split('~')[0] in CALLS;
function callLine(key: string): Said<string> {
  const [id, n] = key.split('~') as [CallId, string?];
  return n ? MORE_CALLS[id]![Number(n) - 1] : CALLS[id];
}
/** What is recorded for the horses of the live races, whose names change every day; for the rest they go by their number. */
export const DAILY_CALLS: CallId[] = ['meet', 'lead', 'second', 'takes', 'moves', 'comes', 'holds', 'wins', 'won'];

export const HIGHEST_NUMBER = 20;
const NUMBER_WORDS: Record<AnnouncerLanguage, string[]> = {
  tr: 'bir,iki,üç,dört,beş,altı,yedi,sekiz,dokuz,on,on bir,on iki,on üç,on dört,on beş,on altı,on yedi,on sekiz,on dokuz,yirmi'.split(','),
  en: 'one,two,three,four,five,six,seven,eight,nine,ten,eleven,twelve,thirteen,fourteen,fifteen,sixteen,seventeen,eighteen,nineteen,twenty'.split(','),
  ku: 'yek,du,sê,çar,pênc,şeş,heft,heşt,neh,deh,yanzdeh,duwanzdeh,sêzdeh,çardeh,panzdeh,şanzdeh,hivdeh,hijdeh,nozdeh,bîst'.split(','),
};
export function numberWords(lang: AnnouncerLanguage, n: number): string {
  const word = NUMBER_WORDS[lang][n - 1];
  return lang === 'tr' ? `${word} numara` : lang === 'en' ? `number ${word}` : `hejmar ${word}`;
}

/** The sentence with this horse in it. Turkish asks with a word that follows the last vowel. */
export function callText(lang: AnnouncerLanguage, key: string, who: string): string {
  const vowel = [...who.toLocaleLowerCase('tr-TR')].filter((c) => 'aeıioöuüâî'.includes(c)).pop() ?? 'i';
  const mi = 'aıâ'.includes(vowel) ? 'mı' : 'ou'.includes(vowel) ? 'mu' : 'öü'.includes(vowel) ? 'mü' : 'mi';
  const text = callLine(key)[lang].replaceAll('{N}', who).replace('{MI}', mi);
  return text.charAt(0).toLocaleUpperCase(lang === 'tr' ? 'tr-TR' : 'en-US') + text.slice(1);
}

export const DISTANCES = Array.from({ length: 19 }, (_, i) => 800 + i * 100);
const SURFACES: SurfaceType[] = ['turf', 'dirt', 'synthetic'];
const SURFACE_WORDS: Record<AnnouncerLanguage, Record<SurfaceType, string>> = {
  tr: { turf: 'Çim pistte', dirt: 'Kum pistte', synthetic: 'Sentetik pistte' },
  en: { turf: 'on turf', dirt: 'on sand', synthetic: 'on the all-weather track' },
  ku: { turf: 'li ser çîmenê', dirt: 'li ser qûmê', synthetic: 'li ser pîsta sentetîk' },
};
function distanceText(lang: AnnouncerLanguage, metres: number, surface: SurfaceType): string {
  const digit = (n: number) => NUMBER_WORDS[lang][n - 1];
  const [thousands, hundreds] = [Math.floor(metres / 1000), (metres % 1000) / 100];
  const parts: string[] = [];
  if (lang === 'en') {
    if (thousands) parts.push(`${digit(thousands)} thousand`);
    if (hundreds) parts.push(`${digit(hundreds)} hundred`);
    return `${parts.join(' ')} metres ${SURFACE_WORDS.en[surface]} today.`.replace(/^./, (c) => c.toUpperCase());
  }
  const [thousand, hundred, and] = lang === 'tr' ? ['bin', 'yüz', ' '] : ['hezar', 'sed', ' û '];
  if (thousands) parts.push(thousands > 1 ? `${digit(thousands)} ${thousand}` : thousand);
  if (hundreds) parts.push(hundreds > 1 ? `${digit(hundreds)} ${hundred}` : hundred);
  const text = parts.join(and);
  return lang === 'tr' ? `${SURFACE_WORDS.tr[surface]} ${text} metre koşacaklar.` : `Îro ${text} metre ${SURFACE_WORDS.ku[surface]}.`;
}

const SKY_LINES: Record<WeatherType, PhraseId> = {
  sunny: 'sky_fair', partly_cloudy: 'sky_cloud', overcast: 'sky_cloud', light_rain: 'sky_rain', heavy_rain: 'sky_storm', thunderstorm: 'sky_storm',
  snow: 'sky_snow', foggy: 'sky_fog', windy: 'sky_wind', sunset: 'sky_dusk', night: 'sky_night', night_rain: 'sky_rain',
};
export const skyLine = (weather: WeatherType): PhraseId => SKY_LINES[weather];
export const goingLine = (going: TrackConditionType): PhraseId => `going_${going}`;

/** Every clip by the pack it lies in and its name there. A pack is fetched as a whole: the words, one number or one horse. */
export interface Clip {
  pack: string;
  key: string;
}
export const WORDS = 'words';
export const clipOfPhrase = (id: PhraseId, wording: number): Clip => ({ pack: WORDS, key: `${id}.${wording}` });
export const clipOfVenue = (hippo: Pick<HippodromeConfig, 'id'>): Clip => ({ pack: WORDS, key: `at.${hippo.id}` });
export const clipOfTown = (hippo: Pick<HippodromeConfig, 'id'>, n: number): Clip => ({ pack: WORDS, key: `town.${hippo.id}.${n}` });
export const clipOfDistance = (metres: number, surface: SurfaceType): Clip => ({ pack: WORDS, key: `go.${surface}.${Math.round(metres / 100) * 100}` });
export const packOfNumber = (n: number) => `n${n}`;
/** File names stay plain letters: "Şahbatur" lies in h--15f-ahbatur. */
export const packOfHorse = (fullName: string) => `h-${fullName.toLocaleLowerCase('tr-TR').replace(/[^a-z0-9]/g, (c) => (c === ' ' ? '_' : `-${c.codePointAt(0)!.toString(16)}-`))}`;
/** Only a number is ever said alone, before the horse is presented by its name. */
export const STALL = 'stall';
const stallText = (lang: AnnouncerLanguage, n: number) => {
  const word = numberWords(lang, n);
  const text = lang === 'tr' ? `${word}da,` : `${word},`;
  return text.charAt(0).toLocaleUpperCase(lang === 'tr' ? 'tr-TR' : 'en-US') + text.slice(1);
};

export interface Job extends Clip {
  text: string;
  tone: Tone;
  /** Part of the text a recogniser may well write down differently. */
  name?: string;
}
export function jobsOfHorse(lang: AnnouncerLanguage, fullName: string, calls = Object.keys(CALLS) as CallId[]): Job[] {
  // Capitals are spelled out letter by letter
  const said = fullName.replace(/\p{Lu}{2,}/gu, (w) => w.charAt(0) + w.slice(1).toLocaleLowerCase('tr-TR'));
  return calls.flatMap(keysOfCall).map((key) => ({ pack: packOfHorse(fullName), key, text: callText(lang, key, said), tone: callLine(key).tone, name: said }));
}
/** Everything that is recorded once and for all. */
export function allJobs(lang: AnnouncerLanguage): Job[] {
  const jobs: Job[] = [];
  for (const id of Object.keys(PHRASES) as PhraseId[]) PHRASES[id][lang].forEach((text: string, i: number) => jobs.push({ ...clipOfPhrase(id, i), text, tone: PHRASES[id].tone }));
  for (const [id, text] of Object.entries(VENUES)) jobs.push({ ...clipOfVenue({ id }), text: text[lang], tone: 'warm' });
  for (const [id, text] of Object.entries(TOWNS)) text[lang].forEach((t, n) => jobs.push({ ...clipOfTown({ id }, n), text: t, tone: 'calm' }));
  for (const surface of SURFACES) for (const m of DISTANCES) jobs.push({ ...clipOfDistance(m, surface), text: distanceText(lang, m, surface), tone: 'calm' });
  for (let n = 1; n <= HIGHEST_NUMBER; n++) {
    jobs.push({ pack: packOfNumber(n), key: STALL, text: stallText(lang, n), tone: 'calm' });
    for (const key of (Object.keys(CALLS) as CallId[]).filter((id) => id !== 'meet').flatMap(keysOfCall))
      jobs.push({ pack: packOfNumber(n), key, text: callText(lang, key, numberWords(lang, n)), tone: callLine(key).tone });
  }
  return jobs;
}
