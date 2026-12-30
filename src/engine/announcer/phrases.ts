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
  gates: { tone: 'warm', tr: ['Atlar yerini aldı. Nefesler tutuldu.', 'Son atlar da giriyor. Birazdan kapılar açılacak.'], en: ['They are all in. Hold your breath.', 'The last ones are going in. Any moment now.'], ku: ['Hesp di cihê xwe de ne. Her kes bêhna xwe digire.', 'Hespên dawî jî dikevin. Niha derî vedibin.'] },

  // The race
  start: { tone: 'warm', tr: ['Kapılar açıldı, yarış başladı!', 'Ve çıktılar! Yarış başladı!'], en: ['The gates open, and they are off!', 'And away they go!'], ku: ['Derî vebûn, pêşbazî dest pê kir!', 'Û derketin! Pêşbazî dest pê kir!'] },
  rough: { tone: 'warm', tr: ['Çıkışta ortalık karıştı!', 'Kapıda biraz itiş kakış var. Metrobüs gibi.'], en: ['A messy start out there!', 'Plenty of pushing at the gates. Like the morning bus.'], ku: ['Di destpêkê de tevlihevî çêbû!', 'Li ber derî hev du didin alî.'] },
  fast: { tone: 'warm', tr: ['Tempo çok yüksek! Bunun faturası son düzlükte gelir.', 'Öndekiler çok hızlı başladı. Sanki yarış iki yüz metre.'], en: ['They are going very fast! The bill comes in the straight.', 'The front ones went off like it was a two hundred metre race.'], ku: ['Lez pir zêde ye! Hesabê wê di dawiyê de tê.', 'Yên li pêş pir bi lez dest pê kirin.'] },
  crawling: { tone: 'calm', tr: ['Tempo çok düşük. Böyle giderse her şey son düzlükte belli olur.', 'Kimse öne geçmek istemiyor. Hesabı ödeyecek kişiyi bekler gibiler.'], en: ['A very slow pace. It will all come down to the straight.', 'Nobody wants the lead. As if the leader had to pay the bill.'], ku: ['Lez pir kêm e. Her tişt dê di dawiyê de diyar bibe.', 'Kes naxwaze derkeve pêş.'] },
  away: { tone: 'warm', tr: ['Öndeki kaçtı gitti! Yakalayabilecekler mi?', 'Tek başına gidiyor! Ya çok cesur ya da dönmeyi unuttu.'], en: ['The leader has run off! Can they catch it?', 'All alone out there! Very brave, or it forgot to wait.'], ku: ['Yê li pêş reviya! Gelo dê bigihîjin wî?', 'Bi tenê diçe! An pir wêrek e, an jî yên din ji bîr kirin.'] },
  bunched: { tone: 'warm', tr: ['Hepsi bir arada, aralarında kart geçmez.', 'Grup çok sıkışık, herkes birbirinin nefesini duyuyor.'], en: ['All in a bunch, you could not slip a card between them.', 'So tightly packed, they can hear each other breathe.'], ku: ['Hemû bi hev re ne, di navbera wan de cih tune.', 'Kom pir teng e, bêhna hev dibihîzin.'] },
  strung: { tone: 'calm', tr: ['Grup iyice açıldı, arkadakilerin işi zor.', 'Uzun bir kuyruk oluştu. Bilet kuyruğu gibi.'], en: ['The field is strung out. Hard work for those at the back.', 'One long queue out there. Like the ticket office.'], ku: ['Kom ji hev vebû, karê yên li paş zehmet e.', 'Rêzeke dirêj çêbû.'] },
  steady: { tone: 'calm', tr: ['Tempo sakin. Herkes gücünü sona saklıyor.', 'Kimse acele etmiyor. Ama bu sakinlik uzun sürmez.', 'Şimdilik herkes çok kibar. Birazdan görürüz.'], en: ['A steady pace. Everyone is saving something for later.', 'Nobody is in a hurry. That will not last.', 'All very polite so far. We shall see.'], ku: ['Lez aram e. Her kes hêza xwe ji dawiyê re diparêze.', 'Kes lez nake. Lê ev aramî dirêj nake.', 'Niha her kes pir nazik e. Em ê bibînin.'] },
  bend: { tone: 'warm', tr: ['Viraja giriyorlar, iç kulvar altın değerinde.', 'Ve viraj! Burada cesaret konuşur.'], en: ['Into the bend, and the rail is worth gold.', 'And the bend! This is where courage talks.'], ku: ['Dikevin zivirokê, rêya hundir wek zêr e.', 'Û zivirok! Li vir wêrekî dipeyive.'] },
  straight: { tone: 'hot', tr: ['Ve son düzlük! Şimdi herkes kozunu oynayacak!', 'Son düzlüğe döndüler! Asıl yarış şimdi başlıyor!'], en: ['Into the straight! Now they show their cards!', 'They turn for home! This is where the race begins!'], ku: ['Û rêya dawî! Niha her kes hêza xwe nîşan dide!', 'Ber bi dawiyê ve zivirîn! Pêşbazî niha dest pê dike!'] },
  duel: { tone: 'hot', tr: ['Kafa kafaya! Kafa kafaya gidiyorlar!', 'Omuz omuza! Hiçbiri bırakmıyor!', 'İnanılmaz bir mücadele! Burun buruna!'], en: ['Head to head! They are head to head!', 'Shoulder to shoulder! Neither gives in!', 'What a battle! Nose to nose!'], ku: ['Serî bi serî! Serî bi serî diçin!', 'Mil bi mil! Kes bernade!', 'Çi şer e! Poz bi poz!'] },
  shrinking: { tone: 'hot', tr: ['Fark eriyor! Fark her adımda eriyor!', 'Aradaki fark kapanıyor, bu iş daha bitmedi!'], en: ['The gap is melting! With every stride!', 'The gap is closing, this is not over!'], ku: ['Ferq dihele! Bi her gavê ferq dihele!', 'Ferq kêm dibe, ev kar hê neqediyaye!'] },
  open_race: { tone: 'hot', tr: ['Yarış hâlâ açık! Her şey olabilir!', 'Kim kazanacak? Ben de bilmiyorum!'], en: ['It is still wide open! Anything can happen!', 'Who is going to win this? I have no idea!'], ku: ['Pêşbazî hê vekirî ye! Her tişt dikare bibe!', 'Kî dê bi ser bikeve? Ez jî nizanim!'] },
  crowd: { tone: 'hot', tr: ['Tribünler ayakta! Yer yerinden oynuyor!', 'Duyuyor musunuz bu sesi? Herkes ayakta!', 'Toynaklar davul gibi! Ne yarış ama, ne yarış!'], en: ['The stands are on their feet! The ground is shaking!', 'Can you hear that? Everybody is up!', 'Hooves like drums! What a race! What a race!'], ku: ['Temaşevan li ser piyan in! Erd dihejê!', 'Hûn vî dengî dibihîzin? Her kes li ser piyan e!', 'Sim wek defê ne! Çi pêşbazî ye!'] },
  line: { tone: 'hot', tr: ['Çizgi göründü! Son adımlar!', 'Son nefesler, son adımlar!'], en: ['There is the line! The last few strides!', 'The last breath, the last strides!'], ku: ['Xet xuya bû! Gavên dawî!', 'Bêhna dawî, gavên dawî!'] },
  // Only when nothing else happens, once in a race
  joke: {
    tone: 'calm',
    tr: ['Bu tempoda çay bile soğumaz.', 'Benim komşum market kasasında daha hırslı.', 'Atlar hiç konuşmuyor. Jokeyler onların yerine de konuşuyor.', 'Şu an en çok yorulan kişi benim galiba.', 'Öndekiler manzaraya, arkadakiler kuyruklara bakıyor.'],
    en: ['At this pace, not even the tea goes cold.', 'My neighbour is more aggressive at the checkout.', 'The horses say nothing. The jockeys talk enough for both.', 'I think the most tired one here is me.', 'The front ones enjoy the view. The rest enjoy the tails.'],
    ku: ['Bi vê lezê çay jî sar nabe.', 'Cîranê min li dikanê ji vana bileztir e.', 'Hesp napeyivin. Siwar li şûna wan jî dipeyivin.', 'Ez bawer im yê herî westiyayî ez im.', 'Yên li pêş li dîmenê, yên li paş li dûvan dinêrin.'],
  },

  m1000: { tone: 'warm', tr: ['Son bin metre.', 'Bin metre kaldı.'], en: ['One thousand metres to go.', 'The last thousand.'], ku: ['Hezar metre ma.', 'Hezar metreyên dawî.'] },
  m600: { tone: 'warm', tr: ['Son altı yüz! Tempo yükseliyor.', 'Altı yüz metre kaldı, kıpırdanmalar başladı.'], en: ['Six hundred to go! The pace is rising.', 'Six hundred left, and they are starting to move.'], ku: ['Şeş sed metre ma! Lez zêde dibe.', 'Şeş sed metre ma, tevger dest pê kir.'] },
  m400: { tone: 'hot', tr: ['Son dört yüz! İşte şimdi başlıyor!', 'Son dört yüz metre! Kırbaçlar kalktı!'], en: ['The last four hundred! Here we go!', 'Four hundred to go! And now they ride!'], ku: ['Çar sed metreyên dawî! Niha dest pê dike!', 'Çar sed metre ma! Niha her kes dibeze!'] },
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
export function callText(lang: AnnouncerLanguage, id: CallId, who: string): string {
  const vowel = [...who.toLocaleLowerCase('tr-TR')].filter((c) => 'aeıioöuüâî'.includes(c)).pop() ?? 'i';
  const mi = 'aıâ'.includes(vowel) ? 'mı' : 'ou'.includes(vowel) ? 'mu' : 'öü'.includes(vowel) ? 'mü' : 'mi';
  const text = CALLS[id][lang].replaceAll('{N}', who).replace('{MI}', mi);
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
  return calls.map((id) => ({ pack: packOfHorse(fullName), key: id, text: callText(lang, id, said), tone: CALLS[id].tone, name: said }));
}
/** Everything that is recorded once and for all. */
export function allJobs(lang: AnnouncerLanguage): Job[] {
  const jobs: Job[] = [];
  for (const id of Object.keys(PHRASES) as PhraseId[]) PHRASES[id][lang].forEach((text: string, i: number) => jobs.push({ ...clipOfPhrase(id, i), text, tone: PHRASES[id].tone }));
  for (const [id, text] of Object.entries(VENUES)) jobs.push({ ...clipOfVenue({ id }), text: text[lang], tone: 'warm' });
  for (const surface of SURFACES) for (const m of DISTANCES) jobs.push({ ...clipOfDistance(m, surface), text: distanceText(lang, m, surface), tone: 'calm' });
  for (let n = 1; n <= HIGHEST_NUMBER; n++) {
    jobs.push({ pack: packOfNumber(n), key: STALL, text: stallText(lang, n), tone: 'calm' });
    for (const id of Object.keys(CALLS) as CallId[]) if (id !== 'meet') jobs.push({ pack: packOfNumber(n), key: id, text: callText(lang, id, numberWords(lang, n)), tone: CALLS[id].tone });
  }
  return jobs;
}
