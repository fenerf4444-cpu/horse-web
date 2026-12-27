import { isDark, isRaining } from '../data/weather';
import { HorseSimState, WeatherType } from '../types/game';

export type BanterVoice = 'jockey' | 'horse';

export interface BanterLine {
  id: number;
  voice: BanterVoice;
  speakerId: string;
  targetId: string | null;
  speakerLabel: string;
  text: string;
  /** Seconds the bubble stays up. */
  duration: number;
}

/** What a rig should be doing because of the conversation. */
export interface BanterPose {
  horseTalk: number;
  horseLookYaw: number;
  jockeyTaunt: number;
  tauntSide: 'left' | 'right';
  jockeyTalk: number;
  jockeySurprise: number;
  horseTongue: number;
}

export interface OvertakeMoment {
  passer: HorseSimState;
  passed: HorseSimState;
  byPlayer: boolean;
}

const JOCKEY_PASSING = [
  'Selam! Finişte sana da yer tutarım!',
  'Sinyal verdim, görmedin mi?',
  'Pardon, hızlı şerit burası mıydı?',
  'Rüzgâr mı esti? Yok yok, bendim!',
  'Navigasyonun “geri dön” mü diyor?',
  'Sen manzarayı izle, kupaya ben bakarım!',
  'Toz seviyorsan arkamda kal!',
  'El frenini indirmeyi unutmuşsun!',
  'Finişten sana kartpostal atarım!',
  'Sen çayı demle, ben kupayı alıp geliyorum!',
  'Burası koşu mu, park yeri mi?',
  'Kusura bakma, fırında böreğim var!',
  'Yol ver, benim at tuvalete yetişecek!',
  'Arkadan görünüşümü beğendin mi? Alış!',
  'Bir an seni tabela sandım!',
  'Acele etme, ödül törenine yetişirsin!',
  'Atına söyle, bu koşu yürüyüş değil!',
  'Üzülme, ikincilik de çok havalı!',
  'Çekil aslanım, büyükler koşuyor!',
  'Bu at mı, bahçe süsü mü?',
  'Gaza bas gaza! Ha, sende gaz yokmuş!',
  'Sana bakınca frenim tutuyor, bakmıyorum!',
  'Kaplumbağa liginden mi geldin?',
  'Hava atma, nefesin yetmez!',
  'Dur, sana yürüteç getireyim!',
  'Kupayı görürsen bana ait, dokunma!',
  'O kırbaçla sinek mi kovalıyorsun?',
  'Seninle yarışmak dinlenmek gibi!',
  'Hey {rakip}, ayakkabın çözülmüş! Şaka şaka, güle güle!',
  '{rakip}, bana çay söyle, birazdan dönmem!',
  'Affedersin, finiş bu taraftan mıydı?',
  'Atın el frenine basmış, bir bak istersen!',
  'Bu geçiş ücretsizdi, bir dahaki paralı!',
  'Kameraya gülümse, arka planda çıkacaksın!',
  '{rakip}, yolun açık olsun! Arkası tamamen senin.',
  'Sana yer ayırdım: tam arkamda!',
  'Seninki koşuyor mu, düşünüyor mu?',
  'Ben ineyim de sen de geç bari! Yok, inmem.',
  'Bugün hava güzel, sen gez biraz!',
  'Merak etme, sonucu sana anlatırım!',
];

const JOCKEY_REPLY = [
  'Sen bekle, son düzlükte konuşuruz!',
  'Benimki daha ısınıyor!',
  'Hey, orası benim şeridimdi!',
  'Yavaş git, ileride radar var!',
  'Nal sesinden duyamadım, ne dedin?',
  'Atım diyette, ondan ağır!',
  'Kibarlıktan yol verdim, kibarlıktan!',
  'Kask saçımı bozdu, moralim yok!',
  'Bu lafı finişte de söyle bakalım!',
  'Tamam ama selfie çekmeden geçme!',
  'Çok konuşanın nefesi çabuk biter!',
  'Lafla at yürümez, görürsün!',
  'Dilin atından hızlı maşallah!',
  'Gül gül, son gülen fotoğrafa çıkar!',
  'Şov bitti mi? Ben başlıyorum!',
  '{rakip}, o lafı turşu yap, kışa lazım olur!',
  'Geç geç, trafik cezası sana gelsin!',
  'Ben burada stratejik oyalanıyorum!',
  'Git sen, kapıyı açık bırak!',
  'Benim at mola hakkını kullanıyor!',
  'Sırtındaki numarayı beğendim, okuyorum!',
  'Dur kaçma, hesabı kim ödeyecek?',
];

const RIVAL_PASSING = [
  'Günaydın! Koşu başladı, haberin var mı?',
  'İleriden bir şey lazım mı?',
  'Sağdan geliyorum, soldan üzülüyorsun!',
  'Atın mola mı verdi?',
  'Bu tozu sana hediye ediyorum!',
  'Kenara çekil, paket servis geçiyor!',
  'Seni aynada bile göremiyorum artık!',
  'Bir çay içimi önden gidiyorum!',
  'Yarış mı? Ben ısınma sanıyordum!',
  'Sen acele etme, sonuncuya da alkış var!',
  'Pes edersen söyle, el sallarım!',
  'O at yem mi yiyor, uyku ilacı mı?',
  '{rakip}, seni tribünden soruyorlar!',
  'Atına kahve söyleyeyim mi?',
  'Affedersin, dalmışım, seni geçmişim!',
  'Senin tempoda ben kitap okuyorum!',
  'Selam {rakip}! Güle güle {rakip}!',
  'Tozlu yolların kralı sensin artık!',
  'Bu virajı sana bırakıyorum, düzlük benim!',
];

const PLAYER_REPLY = [
  'Keyfini çıkar, birazdan geliyorum!',
  'Seni öne aldım, rüzgârı sen kes!',
  'Planın bir parçası bu, planın!',
  'Yer tut, yanına geleceğim!',
  'Bol bol konuş, nefesin bitsin!',
  'Sırtını iyi tanıyayım diye bıraktım!',
  'Havan sönünce haber ver, pompam var!',
  'Az sonra bu lafı sana yedireceğim!',
  '{rakip}, fotofinişte görüşürüz!',
  'Isınıyoruz daha, film başlamadı!',
  'Kaç bakalım, ayak izlerini takip ediyorum!',
  'Sen kaç, ben kovalamayı severim!',
  'Not aldım, defterin kabardı {rakip}!',
];

const HORSE_CHAT: [string, string][] = [
  ['Sabahki havuçtan sen de yedin mi?', 'Yedim, şu an roket yakıtı gibi yanıyor!'],
  ['Üstümdeki hâlâ “deh” diyor.', 'Benimki dizginle gitar çalıyor!'],
  ['Nallar yeni mi? Yakışmış!', 'Dört alana dört ödedim, kampanya yok!'],
  ['Kuyruğunu yüzümden çeker misin?', 'O kuyruk değil, şampuan reklamı!'],
  ['Finişte ne varmış?', 'Bir kova elma diyorlar. Çekil!'],
  ['Ben buraya kilo vermeye geldim.', 'Belli, eyer bile terledi!'],
  ['Sen terliyor musun?', 'Hayır, doğal parlaklık bu!'],
  ['Bu virajı da mı döneceğiz?', 'Yok, düz gidip denize girelim!'],
  ['Jokeyim kahvaltıda ne yedi biliyor musun?', 'Hissettim, benim nal bile düzleşti!'],
  ['Kişnesem ayıp olur mu?', 'Kişne kişne, tribün bayılıyor!'],
  ['Sen o meşhur at mısın?', 'İmza vermem, nal baskısı veririm!'],
  ['Tozun hep bana geliyor!', 'O toz değil, yıldız tozu!'],
  ['Yarıştan sonra ne yapıyorsun?', 'Ayakta uyuyacağım, her zamanki gibi.'],
  ['Kaçıncıyız?', 'Saymayı bilmiyorum, ben atım!'],
  ['Beni mi takip ediyorsun?', 'Sen önümde duruyorsun kardeşim!'],
  ['Benim dedem de burada koşmuş.', 'Hâlâ bitirememiş mi?'],
  ['Bak bende dil var, bııı!', 'Bende de var ama terbiyem de var!'],
  ['Dilimi çıkarınca hızlanıyorum!', 'Rüzgâr tutuyordur, yelken gibi!'],
  ['Senin jokey horluyor mu?', 'Hayır, o benim karnım!'],
  ['Hangi burçsun?', 'Yem burcu, yükselenim saman!'],
  ['Kaç beygir gücündesin?', 'Bir. Sayması kolay oluyor!'],
  ['Benim nalım 46 numara.', 'Benimki dört ayrı numara, moda!'],
  ['Şu tribündeki bana mı el salladı?', 'Yok, sinek kovaladı!'],
  ['Dört nala mı gidiyoruz?', 'Ben beşinciyi arıyorum!'],
  ['Sence neden hep sola dönüyoruz?', 'Sağa dönen eve gitmiş!'],
  ['Selfie çekelim mi?', 'Parmağım yok, sen bas!'],
  ['Yelen dökülüyor galiba.', 'O dökülme değil, aerodinamik!'],
  ['Ben aslında dansçı olacaktım.', 'Belli, düz gidemiyorsun!'],
];

const HORSE_GATE = [
  'Kapı açılınca ilk ben çıkarım!',
  'Heyecandan nalım titriyor. Belki de acıktım.',
  'Yanımdakiler çok ciddi. Hiç mi eğlenmiyorlar?',
  'Kapı dar, göbeğimi içeri çektim. Çabuk aç!',
  'Yandakine dil çıkardım, konsantrasyonu bitti.',
  'Son kez soruyorum: havuç yanında mı?',
];

/** What the player's own horse mutters to its jockey, by situation. */
const SOLO = {
  flow: ['İşte bu tempo! Böyle akşama kadar koşarım.', 'Ritmi bulduk, müziği sen aç!', 'Nallarım kendi kendine koşuyor sanki.', 'Rüzgâr yeleme fön çekiyor, bozma!', 'Böyle gidersek terlemeden kazanırım.', 'Sen otur, manzarayı izle, bende bu iş.', 'Kalbim saat gibi, tık tık tık.', 'Bak ne kadar hızlıyım, dilim arkada kaldı!', 'Bu tempoda türkü söylenir, sen başla!', 'Nal sesim bugün çok formda, duyuyor musun?'],
  lead: ['Önümde kimse yok. Manzara çok güzelmiş!', 'Liderlik bana yakıştı, değil mi?', 'Arkadan nal sesi geliyor, bakma ama.', 'Onlara el salla, ayıp olmasın.', 'Önde olmanın kötü yanı yok, düşündüm.', 'Tozu onlar yutsun, ben değil!', 'Arkadakilere dil çıkardım, görmediler. Bir daha!', 'Öndeyim diye söylemiyorum ama öndeyim!', 'Kırmızı halı nerede? Çime razıyım.'],
  spent: ['Pilim bitti patron. Dizgini çek, nefes alayım!', 'Yıldızlar görüyorum, hem de gündüz!'],
  sulk: ['Yeter ama! Davul muyum ben?', 'Küstüm, koşmuyorum. Üç saniye!', 'O kırbacı bir de sen tatsana!'],
  boxed: ['Önüm duvar gibi! Beni dışarı çıkar.', 'Burada kaldık patron, bir boşluk bul!', 'Kuyruk seyretmeye gelmedim ben!', 'Trafik var, kornam da yok!', 'Şu öndeki sinyal vermeden durdu!', 'Asansöre sıkışmış gibiyiz!', 'Öndeki kuyruk burnuma giriyor, hapşıracağım!'],
  tired: ['Baldırlarım yanıyor, biraz dizgin lütfen.', 'Bana bir kova su, acil!', 'Ben iyiyim. Yalan söyledim, değilim.', 'Bitiş direğini biri yaklaştırsa olmaz mı?', 'Dört ayağım var, dördü de yoruldu.', 'Dilim yere değecek, haberin olsun.', 'Nefesim önden gitti, ben yetişeceğim.', 'Bacaklarım toplantıda, birazdan döner.'],
  back: ['Acele etme, onları son düzlükte yerim.', 'Arkadan hepsinin saçı görünüyor, komik!', 'Bırak kaçsınlar, planım var benim.', 'Son gülen iyi kişner.', 'Sabret, onların pili bitecek.', 'Sondan saymayı biliyor musun? Birinciyiz!', 'Buradan tüm yarış görünüyor, en iyi yer!'],
  fast: ['Yavaş patron, bu gazla finişi göremem!', 'Biraz sakin, daha yolumuz var.', 'Gaz pedalı değil o, benim!'],
  final: ['Son düzlük! Tribün bizi bekliyor!', 'Elma kovasını görüyorum, bas!', 'Şimdi tam zamanı, uçalım!', 'Kanat çıkardım sayılır, tutun!', 'Bugün akşam yemeği çifte porsiyon!', 'Finişi gördüm, el sallıyor!', 'Şimdi bas, yarın dinleniriz!', 'Kupa parladı, gözüm kamaştı!'],
  calm: ['Sabahki havuç roket yakıtı gibi yanıyor.', 'Yarıştan sonra ayakta uyuyacağım, her zamanki gibi.', 'Benim dedem de burada koşmuş.', 'Kilo mu aldın sen? Eyer öyle diyor.', 'Bu çimen çok taze, bir ısırık alsam mı?', 'Eve dönünce kuyruğumu ördüreceğim.', 'Şu kuş bizimle yarışıyor galiba.', 'Sence zebralar formalı doğmuş at mı?', 'Bir at bara girmiş. Sonunu unuttum, ben de atım.', 'Kaskını beğendim. İçinde ne var?', 'Dün rüyamda sen beni taşıyordun.', 'Acaba nalburda indirim var mı?', 'Kişneyince yankı oldu, çok yakışıklıymışım.', 'Sana bir sır vereyim: pist yuvarlak.'],
  rain: ['Fönüm bozuldu ya!', 'Çamur banyosu cilde iyi gelirmiş.', 'Bir şemsiye taksan bana, hayır demem.', 'Su birikintisinde kendimi gördüm, yakışıklı!'],
  night: ['Bu saatte ahırda uyuyor olmam lazımdı.', 'Projektör en iyi tarafımı aldı mı?', 'Gece vardiyası zammını konuşalım mı?', 'Ay mı o, projektör mü? Kişnesem mi?'],
} as const;

const WINNER = ['Kupayı parlatın, geliyoruz!', 'Elma kovası bizde, dağılın!', 'Fotoğrafı sağdan çekin, iyi çıkıyorum!', 'Kupa benim, saman atımın!', 'Anne, televizyondayım!', 'Bugün herkese limonata benden!'];
const LOSER = ['Atım “bu ısınmaydı” diyor!', 'Sayılmaz, güneş gözüme girdi!', 'Haftaya rövanş, çaylar benden!', 'Kazanmadık ama çok eğlendik!', 'Bizim at fotoğraf için yavaşladı!', 'Planımız buydu, gerçekten!'];

class Deck<T> {
  private queue: T[] = [];
  private last?: T;
  constructor(private readonly items: T[]) {}
  draw(): T {
    if (this.queue.length === 0) {
      const last = this.last;
      this.queue = [...this.items];
      for (let i = this.queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
      }
      if (this.queue.length > 1 && this.queue[this.queue.length - 1] === last) this.queue.reverse();
    }
    return (this.last = this.queue.pop() as T);
  }
}

/** Turkish genitive for a horse name: "Karayel" -> "Karayel'in". */
export function genitive(name: string): string {
  const vowels = name.toLocaleLowerCase('tr-TR').match(/[aeıioöuü]/g);
  const last = vowels ? vowels[vowels.length - 1] : 'i';
  const v = 'aı'.includes(last) ? 'ı' : 'ei'.includes(last) ? 'i' : 'ou'.includes(last) ? 'u' : 'ü';
  const endsInVowel = /[aeıioöuü]$/i.test(name.toLocaleLowerCase('tr-TR'));
  return `${name}'${endsInVowel ? 'n' : ''}${v}n`;
}

const readingTime = (text: string) => Math.min(5, 1.5 + text.length * 0.055);

interface Scheduled {
  at: number;
  voice: BanterVoice;
  speaker: HorseSimState;
  target: HorseSimState | null;
  text: string;
}

interface PassWatch {
  gap: number;
  /** Largest distance between the two since they last swapped places. */
  lead: number;
}

/**
 * Decides who says what. Purely cosmetic: it reads the simulation and never writes to it,
 * so a race is identical with banter on or off.
 */
export class BanterDirector {
  public onLine: (line: BanterLine) => void = () => {};
  private readonly decks = {
    passing: new Deck(JOCKEY_PASSING),
    reply: new Deck(JOCKEY_REPLY),
    rival: new Deck(RIVAL_PASSING),
    playerReply: new Deck(PLAYER_REPLY),
    chat: new Deck(HORSE_CHAT),
    gate: new Deck(HORSE_GATE),
    solo: Object.fromEntries(Object.entries(SOLO).map(([k, v]) => [k, new Deck<string>([...v])])) as Record<keyof typeof SOLO, Deck<string>>,
    winner: new Deck(WINNER),
    loser: new Deck(LOSER),
  };
  private readonly queue: Scheduled[] = [];
  private readonly watch = new Map<string, PassWatch>();
  private readonly active: { until: number; voice: BanterVoice; speaker: HorseSimState; target: HorseSimState | null }[] = [];
  private readonly pose: BanterPose = { horseTalk: 0, horseLookYaw: 0, jockeyTaunt: 0, tauntSide: 'left', jockeyTalk: 0, jockeySurprise: 0, horseTongue: 0 };
  /** Horses with their tongue out, and until when. */
  private readonly tongues = new Map<string, { from: number; until: number }>();
  private clock = 0;
  private quietUntil = 1.2;
  private nextSoloAt = 7;
  private nextDuelAt = 9;
  private level = 0;
  private seq = 0;
  private gateChatDone = false;
  private finishDone = false;

  constructor(private readonly weather: WeatherType) {}

  private get busy(): boolean {
    return this.queue.length > 0 || this.clock < this.quietUntil;
  }

  private say(delay: number, voice: BanterVoice, speaker: HorseSimState, target: HorseSimState | null, text: string) {
    this.queue.push({ at: this.clock + delay, voice, speaker, target, text });
  }

  /**
   * Watches the player against every rival and reports a pass in the moment the horses are level.
   * Call once per frame with fresh simulation state.
   */
  detectOvertake(player: HorseSimState, horses: readonly HorseSimState[], raceTimeSec: number): OvertakeMoment | null {
    let found: OvertakeMoment | null = null;
    for (const h of horses) {
      if (h.isPlayer) continue;
      const gap = player.distance - h.distance;
      const w = this.watch.get(h.id);
      if (!w) {
        this.watch.set(h.id, { gap, lead: 0 });
        continue;
      }
      const near = Math.abs(h.lane - player.lane) < 3.4 && !h.finished && !player.finished;
      const swapped = gap < 0 !== w.gap < 0;
      if (swapped) {
        // Only a real pass counts: they must have been clearly apart before, not trading noses.
        if (w.lead > 1.4 && near && raceTimeSec > 5) {
          if (gap >= 0) found = { passer: player, passed: h, byPlayer: true };
          else found ??= { passer: h, passed: player, byPlayer: false };
        }
        w.lead = Math.abs(gap);
      } else {
        w.lead = Math.max(w.lead, Math.abs(gap));
      }
      w.gap = gap;
    }
    return found;
  }

  /**
   * The player and a rival tease each other, one line each, never both at once.
   * Returns how long the exchange takes, or 0 when it is too soon for another one.
   */
  duel(player: HorseSimState, rival: HorseSimState, playerAhead: boolean): number {
    if (this.clock < this.nextDuelAt || this.queue.some((q) => q.target)) return 0;
    this.queue.length = 0;
    const horses = Math.random() < 0.55;
    const voice: BanterVoice = horses ? 'horse' : 'jockey';
    let first = playerAhead ? player : rival;
    let lines: [string, string];
    if (horses) {
      lines = this.decks.chat.draw();
      first = player;
    } else {
      lines = playerAhead ? [this.decks.passing.draw(), this.decks.reply.draw()] : [this.decks.rival.draw(), this.decks.playerReply.draw()];
    }
    const second = first === player ? rival : player;
    lines = [lines[0].replaceAll('{rakip}', second.jockey.name), lines[1].replaceAll('{rakip}', first.jockey.name)];
    const start = 0.35;
    const turn = start + readingTime(lines[0]) + 0.15;
    this.say(start, voice, first, second, lines[0]);
    this.say(turn, voice, second, first, lines[1]);
    const total = turn + readingTime(lines[1]);
    // Whoever is in front has the last word, without words
    const cheeky = playerAhead ? player : rival;
    const from = horses ? this.clock + start : this.clock + turn - 0.4;
    this.stickOut(cheeky, from, horses && cheeky === first ? turn - start + 0.6 : 2.4);
    this.nextDuelAt = this.clock + total + 17;
    this.nextSoloAt = this.clock + total + 6;
    return total;
  }

  private stickOut(h: HorseSimState, from: number, seconds: number) {
    this.tongues.set(h.id, { from, until: from + seconds });
  }

  /** A rival that has been running level with the player for a moment, ready for a word. */
  alongside(player: HorseSimState, horses: readonly HorseSimState[], dt: number): HorseSimState | null {
    let rival: HorseSimState | null = null;
    let best = 1.7;
    for (const h of horses) {
      if (h === player || h.finished || Math.abs(h.lane - player.lane) > 2.3) continue;
      const along = Math.abs(h.distance - player.distance);
      if (along < best) {
        best = along;
        rival = h;
      }
    }
    this.level = rival ? this.level + dt : 0;
    return this.level > 0.9 ? rival : null;
  }

  /** The player's horse announces its own signature move; it cuts into small talk but not into a duel. */
  signature(h: HorseSimState, text: string) {
    if (!h.isPlayer || this.queue.some((q) => q.target)) return;
    this.queue.length = 0;
    this.say(0.15, 'horse', h, null, text);
    this.nextSoloAt = this.clock + 9;
  }

  /** The horse complains at once about a heavy hand or an empty tank. */
  protest(h: HorseSimState, about: 'sulk' | 'spent') {
    if (this.queue.some((q) => q.target)) return;
    this.queue.length = 0;
    this.say(0.1, 'horse', h, null, this.decks.solo[about].draw());
    this.nextSoloAt = this.clock + 9;
  }

  gateChat(player: HorseSimState) {
    if (this.gateChatDone) return;
    this.gateChatDone = true;
    this.say(0.2, 'horse', player, null, this.decks.gate.draw());
    this.stickOut(player, this.clock + 1.2, 1.6);
  }

  finish(player: HorseSimState) {
    if (this.finishDone) return;
    this.finishDone = true;
    this.queue.length = 0;
    if (player.rank <= 3) this.stickOut(player, this.clock + 3.4, 4);
    this.say(1.1, 'jockey', player, null, player.rank === 1 ? this.decks.winner.draw() : this.decks.loser.draw());
  }

  /** `dt` is wall time, so conversations keep their rhythm in slow motion. */
  update(dt: number, params: {
    racing: boolean;
    remaining: number;
    player: HorseSimState;
    fieldSize: number;
  }) {
    this.clock += dt;
    for (let i = this.active.length - 1; i >= 0; i--) if (this.active[i].until < this.clock) this.active.splice(i, 1);

    if (params.racing && !this.busy && this.clock > this.nextSoloAt && params.remaining > 60) {
      const mood = this.mood(params.player, params.remaining, params.fieldSize);
      const line = this.decks.solo[mood].draw();
      this.say(0, 'horse', params.player, null, line);
      if (mood === 'lead' || mood === 'spent' || /\b[dD]il/.test(line)) this.stickOut(params.player, this.clock + 0.8, 2.6);
      this.nextSoloAt = this.clock + 13 + Math.random() * 5;
    }

    for (let i = 0; i < this.queue.length; i++) {
      const q = this.queue[i];
      if (q.at > this.clock) continue;
      this.queue.splice(i--, 1);
      const duration = readingTime(q.text);
      this.active.push({ until: this.clock + duration, voice: q.voice, speaker: q.speaker, target: q.target });
      this.quietUntil = this.clock + duration;
      this.onLine({
        id: ++this.seq,
        voice: q.voice,
        speakerId: q.speaker.id,
        targetId: q.target?.id ?? null,
        speakerLabel: q.voice === 'horse' ? q.speaker.profile.name : `${q.speaker.jockey.name}, ${q.speaker.profile.name}`,
        text: q.text,
        duration,
      });
    }
  }

  private mood(h: HorseSimState, remaining: number, fieldSize: number): keyof typeof SOLO {
    if (h.ride.burnout) return 'spent';
    if (h.blockedAhead) return 'boxed';
    if (h.stamina < 22) return 'tired';
    if (h.pace.stretch || remaining < 420) return 'final';
    if (h.pace.effort > h.pace.center + h.pace.half + 8) return 'fast';
    const roll = Math.random();
    if (roll < 0.3 && isRaining(this.weather)) return 'rain';
    if (roll < 0.3 && isDark(this.weather)) return 'night';
    if (h.rank === 1 && roll < 0.8) return 'lead';
    if (h.pace.revolution && roll < 0.75) return 'flow';
    if (h.rank > fieldSize * 0.6 && roll < 0.8) return 'back';
    return 'calm';
  }

  /** Who is talking right now, so the camera can lean towards them. */
  get speaker(): HorseSimState | null {
    return this.active.length ? this.active[this.active.length - 1].speaker : null;
  }

  /** Reused object: read it before the next call. */
  poseFor(h: HorseSimState): BanterPose {
    const o = this.pose;
    o.horseTalk = 0;
    o.horseLookYaw = 0;
    o.jockeyTaunt = 0;
    o.jockeyTalk = 0;
    o.jockeySurprise = 0;
    const tongue = this.tongues.get(h.id);
    o.horseTongue = tongue && this.clock > tongue.from && this.clock < tongue.until ? 1 : 0;
    for (const a of this.active) {
      const other = a.speaker === h ? a.target : a.target === h ? a.speaker : null;
      if (a.speaker !== h && a.target !== h) continue;
      const side = other && other.lane < h.lane ? -1 : 1;
      if (a.voice === 'horse') {
        o.horseLookYaw = side * (a.speaker === h ? 0.55 : 0.32);
        if (a.speaker === h) o.horseTalk = 1;
      } else if (a.speaker === h) {
        o.jockeyTaunt = 1;
        o.jockeyTalk = 1;
        o.tauntSide = side < 0 ? 'left' : 'right';
      } else o.jockeySurprise = 1;
    }
    return o;
  }
}
