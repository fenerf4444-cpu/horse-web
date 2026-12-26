export type AnnouncerLanguage = 'tr' | 'en' | 'ku';
export const ANNOUNCER_LANGUAGES: { id: AnnouncerLanguage; label: string }[] = [
  { id: 'tr', label: 'Türkçe' },
  { id: 'en', label: 'English' },
  { id: 'ku', label: 'Kurdî' },
];

/**
 * Everything the race caller can say, as recorded by tools/spiker. Calls are put together from these pieces and a horse
 * ("yedi numara" + "Karay"),
 * and names always stand on their own, so no language has to bend them.
 * Several wordings of one piece take turns.
 */
export const PHRASES = {
  parade: { tr: ['Canlı yayındayız. Atlar pistte.'], en: ['We are live. The runners are on the track.'], ku: ['Em zindî ne. Hesp li ser pistê ne.'] },
  // One remark for every horse, meant to raise a smile: how it runs, how good it is, who sits on it
  front_runner: { tr: ['Önde koşmayı sever. Trafikten nefret eder.'], en: ['Loves to run in front. Hates traffic.'], ku: ['Ji pêşiyê hez dike. Ji qerebalixê na.'] },
  balanced: { tr: ['Ne önde ne arkada, tam ortada. Diplomat gibi.'], en: ['Never first, never last, always in the middle. A born diplomat.'], ku: ['Ne li pêş e, ne li paş e, li navê ye. Wek dîplomatekî.'] },
  stalker: { tr: ['Lideri adım adım takip eder. Dedektif gibi.'], en: ['Follows the leader step by step, like a detective.'], ku: ['Gav bi gav li dû pêşeng diçe. Wek dedektîfekî.'] },
  closer: { tr: ['En arkadan gelir. Randevulara da geç kalır.'], en: ['Comes from the very back. Late for everything else, too.'], ku: ['Ji paş ve tê. Li her derê dereng dimîne.'] },
  r_best: { tr: ['Kâğıt üstünde en güçlüsü. Ama yarışı kâğıt koşmuyor.'], en: ['The strongest on paper. Paper does not run, though.'], ku: ['Li ser kaxizê yê herî bihêz e. Lê kaxiz naxe baz.'] },
  r_strong: { tr: ['Çok güçlü. Aynaya bakınca kendi bile çekiniyor.', 'Bu at yem değil, benzin yiyor.'], en: ['Very strong. Even the mirror steps back.', 'This one does not eat oats. It burns fuel.'], ku: ['Pir bihêz e. Neynik jî jê ditirse.', 'Ev hesp ne ceh, benzînê dixwe.'] },
  r_fair: { tr: ['İyi gününde herkesi üzer. Bugün hangi günde, bilmiyoruz.', 'Sessiz sakin. Asıl bunlardan korkacaksın.'], en: ['On a good day, beats them all. Is it a good day? We shall see.', 'Quiet and calm. Those are the ones to fear.'], ku: ['Di roja xwe ya baş de her kesî derbas dike. Îro kîjan roj e, em nizanin.', 'Bêdeng û aram e. Ji yên wisa bitirse.'] },
  r_weak: { tr: ['Puanı düşük, özgüveni tavan.', 'Bugün buraya gezmeye gelmiş olabilir.'], en: ['Low on points, sky high on confidence.', 'May have come just for the view.'], ku: ['Puana wî kêm e, baweriya wî pir e.', 'Dibe ku îro ji bo gerê hatibe.'] },
  r_quick: { tr: ['Kapıdan bir çıkar, gölgesi geride kalır.'], en: ['Leaves the gate so fast, the shadow stays behind.'], ku: ['Ew qas zû derdikeve, siya wî li paş dimîne.'] },
  r_deep: { tr: ['Nefesi hiç bitmez. Rakiplerin sabrı biter.'], en: ['Never runs out of breath. The others run out of patience.'], ku: ['Bêhna wî naqede. Sebra yên din diqede.'] },
  r_finish: { tr: ['Son düzlükte uçar. Kanatlarını saklıyor.'], en: ['Flies down the straight. The wings are hidden.'], ku: ['Di rêya dawî de difire. Baskên xwe vedişêre.'] },
  jockey: {
    tr: ['Jokeyi çok sakin. Atı sinirli, dengeliyorlar.', 'Jokeyi tartıya çıkmış, tartı fark etmemiş.', 'Jokeyi kazanma konuşmasını hazırlamış bile.'],
    en: ['The jockey is very calm. The horse is not. It evens out.', 'The jockey stepped on the scales. The scales did not notice.', 'The jockey has already written the victory speech.'],
    ku: ['Siwarê wî pir aram e. Hesp ne aram e, hevdu temam dikin.', 'Siwar derket ser terazûyê, terazûyê pê nehesiya.', 'Siwar axaftina serkeftinê ji niha ve amade kiriye.'],
  },
  yours: { tr: ['Bu da senin atın. Baskı yok, sadece herkes sana bakıyor.'], en: ['And this one is yours. No pressure, everybody is only watching you.'], ku: ['Ev jî hespê te ye. Netirse, tenê her kes li te dinêre.'] },
  gates: { tr: ['Atlar start makinesinde.'], en: ['They are in the gates.'], ku: ['Hesp li ber dergehê ne.'] },
  start: { tr: ['Ve yarış başladı.'], en: ['And they are off.'], ku: ['Û pêşbazî dest pê kir.'] },

  first: { tr: ['Önde,', 'Lider,'], en: ['In front,', 'The leader,'], ku: ['Li pêş,', 'Pêşeng,'] },
  second: { tr: ['İkinci,', 'Arkasında,'], en: ['In second,', 'Behind,'], ku: ['Duyem,', 'Li dû wî,'] },
  third: { tr: ['Üçüncü,'], en: ['In third,'], ku: ['Sêyem,'] },
  fourth: { tr: ['Dördüncü,'], en: ['In fourth,'], ku: ['Çarem,'] },
  from_back: { tr: ['Geride,'], en: ['Further back,'], ku: ['Li paş,'] },
  new_leader: { tr: ['Liderlik değişti.', 'Yeni lider,'], en: ['The lead has changed.', 'A new leader,'], ku: ['Pêşeng guherî.', 'Pêşengê nû,'] },
  moves: { tr: ['atakta', 'yükseliyor'], en: ['is on the move', 'is moving up'], ku: ['êrîş dike', 'pêş ve tê'] },
  blocked: { tr: ['yer arıyor'], en: ['is looking for room'], ku: ['li rê digere'] },
  clear: { tr: ['farkı açıyor', 'uzaklaşıyor'], en: ['is drawing clear', 'is getting away'], ku: ['ji wan dûr dikeve', 'ferqê zêde dike'] },
  with: { tr: ['ile'], en: ['and'], ku: ['û'] },
  level: { tr: ['başa baş', 'omuz omuza'], en: ['neck and neck', 'side by side'], ku: ['serî bi serî', 'mil bi mil'] },

  // A word on the race as a whole, while nothing changes
  bunched: { tr: ['Grup birbirine çok yakın.', 'Aralarında fark yok.'], en: ['They are tightly bunched.', 'Nothing between them.'], ku: ['Hemû nêzî hev in.', 'Di navbera wan de ferq tune.'] },
  strung: { tr: ['Grup açıldı.'], en: ['The field is strung out.'], ku: ['Kom ji hev vebû.'] },
  steady: { tr: ['Tempo sakin.', 'Herkes gücünü saklıyor.'], en: ['The pace is steady.', 'Everyone is saving something.'], ku: ['Lez aram e.', 'Her kes hêza xwe diparêze.'] },
  bend: { tr: ['Viraja giriyorlar.'], en: ['Into the bend they go.'], ku: ['Dikevin zivirokê.'] },
  straight: { tr: ['Ve son düzlük.'], en: ['And into the straight.'], ku: ['Û rêya dawî.'] },

  // The drive to the line is told by what the horses do to each other, not by the order they are in
  closing: { tr: ['yaklaşıyor', 'farkı eritiyor'], en: ['is closing', 'is eating up the gap'], ku: ['nêzîk dibe', 'ferqê kêm dike'] },
  outside: { tr: ['dıştan geliyor'], en: ['comes on the outside'], ku: ['ji derve tê'] },
  inside: { tr: ['içeriden geliyor'], en: ['comes on the inside'], ku: ['ji hundir tê'] },
  holds: { tr: ['direniyor', 'bırakmıyor'], en: ['is holding on', 'will not give in'], ku: ['li ber xwe dide', 'bernade'] },
  fades: { tr: ['geriliyor', 'yoruldu'], en: ['is fading', 'is tiring'], ku: ['li paş dimîne', 'westiya'] },
  shrinking: { tr: ['Fark kapanıyor.', 'Fark eriyor.'], en: ['The gap is closing.', 'The gap is melting.'], ku: ['Ferq kêm dibe.', 'Ferq dihele.'] },
  open_race: { tr: ['Yarış hâlâ açık.', 'Her şey olabilir.'], en: ['It is still wide open.', 'Anything can happen.'], ku: ['Pêşbazî hê vekirî ye.', 'Her tişt dikare bibe.'] },
  crowd: { tr: ['Tribünler ayakta.', 'Nefesler tutuldu.'], en: ['The stands are on their feet.', 'Nobody is breathing.'], ku: ['Temaşevan li ser piyan in.', 'Bêhna her kesî sekinî.'] },
  line: { tr: ['Çizgi göründü.', 'Son adımlar.'], en: ['The line is in sight.', 'The last few strides.'], ku: ['Xet xuya bû.', 'Gavên dawî.'] },

  m1000: { tr: ['Son bin metre.'], en: ['One thousand to go.'], ku: ['Hezar metre ma.'] },
  m600: { tr: ['Son altı yüz metre.'], en: ['Six hundred to go.'], ku: ['Şeş sed metre ma.'] },
  m400: { tr: ['Son dört yüz metre.'], en: ['Four hundred to go.'], ku: ['Çar sed metre ma.'] },
  m200: { tr: ['Son iki yüz metre.'], en: ['Two hundred to go.'], ku: ['Du sed metre ma.'] },
  m100: { tr: ['Son yüz metre!'], en: ['The last hundred!'], ku: ['Sed metreyên dawî!'] },

  photo: { tr: ['Fotofiniş! Burun buruna!'], en: ['Photo finish! Nose to nose!'], ku: ['Fotofînîş! Poz bi poz!'] },
  won: { tr: ['Ve kazanan,'], en: ['And the winner,'], ku: ['Û serketî,'] },
  place1: { tr: ['Birinci,'], en: ['First,'], ku: ['Yekem,'] },
  place2: { tr: ['İkinci,'], en: ['Second,'], ku: ['Duyem,'] },
  place3: { tr: ['Üçüncü,'], en: ['Third,'], ku: ['Sêyem,'] },
  place4: { tr: ['Dördüncü,'], en: ['Fourth,'], ku: ['Çarem,'] },

  // The last word on the race; which one is said depends on how it was run
  v_photo: {
    tr: ['Aylarca emek, bir burunluk farka sığdı.', 'Göz ayıramadı, kare karar verdi.'],
    en: ['Months of work, decided by a nose.', 'The eye could not split them. The camera did.'],
    ku: ['Keda mehan, bi ferqa pozekî diyar bû.', 'Çav nedît, wêne dît.'],
  },
  v_romp: {
    tr: ['Bu bir yarış değildi, bir gövde gösterisiydi.', 'Diğerleri birbiriyle yarıştı, o rüzgârla.'],
    en: ['That was not a race. That was a statement.', 'The others raced each other. This one raced the wind.'],
    ku: ['Ev ne pêşbazî bû, ev nîşandana hêzê bû.', 'Yên din bi hev re bazdan, wî bi bayê re.'],
  },
  v_all_the_way: {
    tr: ['Öne geçti ve arkasına hiç bakmadı.', 'Liderlik ona emanet değildi, onundu.'],
    en: ['Took the lead, and never looked back.', 'The lead was never borrowed. It was owned.'],
    ku: ['Ket pêş û qet li paş xwe nenêrî.', 'Pêşengî ne deyn bû, ya wî bû.'],
  },
  v_from_behind: {
    tr: ['Herkes önü izliyordu, yarış arkadan geldi.', 'Sabretti, bekledi ve hepsini son düzlükte topladı.'],
    en: ['Everyone watched the front. The race came from behind.', 'Waited, waited, and took them all in the straight.'],
    ku: ['Her kesî li pêş dinêrî, serkeftin ji paş ve hat.', 'Sebir kir, li bendê ma, û di dawiyê de hemû derbas kirin.'],
  },
  v_upset: {
    tr: ['Kâğıt başka söyledi, toynaklar başka.', 'Onu kimse yazmamıştı, o kendini yazdı.'],
    en: ['The paper said one thing. The hooves said another.', 'Nobody wrote this name down. It wrote itself.'],
    ku: ['Kaxizê tiştek got, simên hespan tiştekî din.', 'Kesî navê wî nenivîsandibû, wî bi xwe nivîsand.'],
  },
  v_duel: {
    tr: ['İki yürek aynı çizgiye koştu, biri bir adım fazla istedi.', 'Kaybeden de alkışı hak etti.'],
    en: ['Two hearts ran for one line. One wanted it a stride more.', 'Even the loser earned the applause.'],
    ku: ['Du dil ber bi yek xetê bazdan, yekî gavek zêdetir xwest.', 'Yê ku winda kir jî heqê çepikan e.'],
  },
  v_mud: {
    tr: ['Çamur herkese eşitti, cesaret değildi.'],
    en: ['The mud was the same for all. The courage was not.'],
    ku: ['Herî ji bo her kesî yek bû, wêrekî na.'],
  },
  v_plain: {
    tr: ['Doğru tempo, doğru an, doğru at.', 'Yarış ayakla koşulur, akılla kazanılır.'],
    en: ['Right pace, right moment, right horse.', 'You run with the legs. You win with the head.'],
    ku: ['Leza rast, dema rast, hespê rast.', 'Bi lingan tê bazdan, bi aqil tê qezenckirin.'],
  },
} satisfies Record<string, Record<AnnouncerLanguage, string[]>>;

export type PhraseId = keyof typeof PHRASES;
/** How a clip is spoken: composed, or with the race coming to its end. He never shouts. */
export type Tone = 'calm' | 'hot';
const HOT_ONLY = new Set<PhraseId>(['closing', 'outside', 'inside', 'holds', 'fades', 'shrinking', 'open_race', 'crowd', 'line', 'straight', 'm400', 'm200', 'm100', 'photo', 'won']);
const BOTH = new Set<PhraseId>(['first', 'second', 'third', 'fourth', 'from_back', 'new_leader', 'moves', 'blocked', 'clear', 'with', 'level']);
export const TONES = (id: PhraseId): readonly Tone[] => (BOTH.has(id) ? ['calm', 'hot'] : HOT_ONLY.has(id) ? ['hot'] : ['calm']);

export const HIGHEST_NUMBER = 24;
const NUMBER_WORDS: Record<AnnouncerLanguage, string[]> = {
  tr: 'bir iki üç dört beş altı yedi sekiz dokuz on,on bir,on iki,on üç,on dört,on beş,on altı,on yedi,on sekiz,on dokuz,yirmi,yirmi bir,yirmi iki,yirmi üç,yirmi dört'.split(',').flatMap((s, i) => (i ? [s] : s.split(' '))),
  en: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four'.split(' '),
  ku: 'yek du sê çar pênc şeş heft heşt neh deh yanzdeh duwanzdeh sêzdeh çardeh panzdeh şanzdeh hivdeh hijdeh nozdeh bîst,bîst û yek,bîst û du,bîst û sê,bîst û çar'.split(',').flatMap((s, i) => (i ? [s] : s.split(' '))),
};
export function numberWords(lang: AnnouncerLanguage, n: number): string {
  const word = NUMBER_WORDS[lang][n - 1];
  return lang === 'tr' ? `${word} numara` : lang === 'en' ? `number ${word}` : `hejmar ${word}`;
}

/** "BolPil" is read as one word. */
export const spokenName = (name: string) => name.charAt(0) + name.slice(1).toLocaleLowerCase('tr-TR');

export const clipOfPhrase = (id: PhraseId, wording: number, tone: Tone) => `${id}.${wording}.${tone}`;
export const clipOfNumber = (n: number, tone: Tone) => `n${n}.${tone}`;
export const clipOfName = (name: string, tone: Tone) => `@${name.toLocaleLowerCase('tr-TR')}.${tone}`;
