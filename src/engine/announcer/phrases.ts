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
  parade: { tr: ['Atlarımız pistte.'], en: ['The runners are out on the track.'], ku: ['Hespên me li ser pistê ne.'] },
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
  gates: { tr: ['Atlar start makinesinde, nefesler tutuldu.'], en: ['They are in the gates. Not a sound.'], ku: ['Hesp li ber dergehê ne, her kes bêdeng e.'] },
  start: { tr: ['Ve start verildi!'], en: ["And they're off!"], ku: ['Û dest pê kir!'] },

  first: { tr: ['Önde', 'Başı çeken'], en: ['In front,', 'Leading them,'], ku: ['Li pêş', 'Pêşeng'] },
  second: { tr: ['İkinci sırada', 'Hemen arkasında'], en: ['In second,', 'Right behind,'], ku: ['Duyem', 'Li dû wî'] },
  third: { tr: ['Üçüncü sırada'], en: ['In third,'], ku: ['Sêyem'] },
  fourth: { tr: ['Dördüncü sırada'], en: ['In fourth,'], ku: ['Çarem'] },
  from_back: { tr: ['Geriden gelen'], en: ['From the back comes'], ku: ['Ji paş ve tê'] },
  new_leader: { tr: ['Liderlik değişti! Öne geçen', 'Bakın kim öne çıktı!'], en: ['We have a new leader!', 'Look who takes over!'], ku: ['Pêşeng guherî!', 'Binêrin kî derket pêş!'] },
  moves: { tr: ['atağa kalktı!', 'sıraları bir bir geçiyor!'], en: ['is on the move!', 'is passing them one by one!'], ku: ['êrîş dike!', 'yek bi yek derbas dike!'] },
  blocked: { tr: ['kendine yer arıyor.'], en: ['is looking for room.'], ku: ['li rê digere.'] },
  clear: { tr: ['farkı açıyor!'], en: ['is drawing clear!'], ku: ['ji wan dûr dikeve!'] },
  with: { tr: ['ile'], en: ['and'], ku: ['û'] },
  level: { tr: ['başa baş!', 'omuz omuza!'], en: ['neck and neck!', 'shoulder to shoulder!'], ku: ['serî bi serî!', 'mil bi mil!'] },

  m1000: { tr: ['Son bin metre.'], en: ['One thousand to go.'], ku: ['Hezar metre ma.'] },
  m600: { tr: ['Son altı yüz metre, tempo yükseliyor.'], en: ['Six hundred to go, and the pace is on.'], ku: ['Şeş sed metre ma, lez zêde dibe.'] },
  m400: { tr: ['Son dört yüz metre!'], en: ['Four hundred to go!'], ku: ['Çar sed metre ma!'] },
  m200: { tr: ['Son iki yüz!'], en: ['Two hundred to go!'], ku: ['Du sed ma!'] },
  m100: { tr: ['Son yüz metre!'], en: ['The last hundred!'], ku: ['Sed metreyên dawî!'] },

  photo: { tr: ['Fotofiniş! Burun buruna geçtiler!'], en: ['Photo finish! Nose to nose on the line!'], ku: ['Fotofînîş! Poz bi poz derbas bûn!'] },
  won: { tr: ['Ve bitiş! Kazanan'], en: ['At the line! The winner is'], ku: ['Û dawî! Serketî'] },
  place1: { tr: ['Birinci'], en: ['First,'], ku: ['Yekem'] },
  place2: { tr: ['İkinci'], en: ['Second,'], ku: ['Duyem'] },
  place3: { tr: ['Üçüncü'], en: ['Third,'], ku: ['Sêyem'] },
  place4: { tr: ['Dördüncü'], en: ['Fourth,'], ku: ['Çarem'] },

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
/** How a clip is spoken: before the race and between events, or with the race on. */
export type Tone = 'calm' | 'hot';
const CALM = new Set<PhraseId>(['parade', 'front_runner', 'balanced', 'stalker', 'closer', 'jockey', 'yours', 'gates', 'm1000']);
const BOTH = new Set<PhraseId>(['first', 'second', 'third', 'fourth', 'from_back', 'with', 'place1', 'place2', 'place3', 'place4']);
export const TONES = (id: PhraseId): readonly Tone[] => (BOTH.has(id) ? ['calm', 'hot'] : CALM.has(id) || /^[rv]_/.test(id) ? ['calm'] : ['hot']);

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
