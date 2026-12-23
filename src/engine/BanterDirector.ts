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
];

const PLAYER_REPLY = [
  'Keyfini çıkar, birazdan geliyorum!',
  'Seni öne aldım, rüzgârı sen kes!',
  'Planın bir parçası bu, planın!',
  'Yer tut, yanına geleceğim!',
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
];

const HORSE_FINAL: [string, string][] = [
  ['Son düzlük! Hissediyor musun?', 'Evet, baldırıma kramp girdi!'],
  ['Tribün bana mı bağırıyor?', 'Hayır, arkandaki simitçiye!'],
  ['Şimdi basıyorum!', 'Ayağıma basma da nereye basarsan bas!'],
  ['Elma kovasını görüyorum!', 'O kova benim, bakma!'],
];

const HORSE_RAIN: [string, string][] = [
  ['Fönüm bozuldu ya!', 'Benim yelem kıvırcık oldu, bayıldım!'],
  ['Çamur banyosu cildi güzelleştirirmiş.', 'O zaman sen birkaç tur daha at!'],
];

const HORSE_NIGHT: [string, string][] = [
  ['Bu saatte ahırda uyuyor olmam lazımdı.', 'Işıklar yanınca ben de tavuk sandım kendimi!'],
  ['Projektör en iyi tarafımı aldı mı?', 'Aldı, arkanı!'],
];

const HORSE_GATE: [string, string][] = [
  ['Kapı açılınca ilk ben çıkarım!', 'Önce kapıya çarpma da!'],
  ['Burası biraz dar değil mi?', 'Kahvaltıyı abartmasaydın!'],
  ['Heyecandan nalım titriyor.', 'O senin karnın, acıkmışsın!'],
];

const WINNER = ['Kupayı parlatın, geliyoruz!', 'Elma kovası bizde, dağılın!', 'Fotoğrafı sağdan çekin, iyi çıkıyorum!'];
const LOSER = ['Atım “bu ısınmaydı” diyor!', 'Sayılmaz, güneş gözüme girdi!', 'Haftaya rövanş, çaylar benden!'];

class Deck<T> {
  private queue: T[] = [];
  constructor(private readonly items: T[]) {}
  draw(): T {
    if (this.queue.length === 0) {
      this.queue = [...this.items];
      for (let i = this.queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
      }
    }
    return this.queue.pop() as T;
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

const readingTime = (text: string) => Math.min(3.4, 1.35 + text.length * 0.034);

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
    final: new Deck(HORSE_FINAL),
    rain: new Deck(HORSE_RAIN),
    night: new Deck(HORSE_NIGHT),
    gate: new Deck(HORSE_GATE),
    winner: new Deck(WINNER),
    loser: new Deck(LOSER),
  };
  private readonly queue: Scheduled[] = [];
  private readonly watch = new Map<string, PassWatch>();
  private readonly active: { until: number; voice: BanterVoice; speaker: HorseSimState; target: HorseSimState | null }[] = [];
  private readonly pose: BanterPose = { horseTalk: 0, horseLookYaw: 0, jockeyTaunt: 0, tauntSide: 'left' };
  private clock = 0;
  private quietUntil = 1.2;
  private nextChatAt = 9;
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

  /** The passer teases, the other one answers. */
  overtake(m: OvertakeMoment) {
    this.queue.length = 0;
    this.say(0.12, 'jockey', m.passer, m.passed, m.byPlayer ? this.decks.passing.draw() : this.decks.rival.draw());
    this.say(1.75, 'jockey', m.passed, m.passer, m.byPlayer ? this.decks.reply.draw() : this.decks.playerReply.draw());
    this.nextChatAt = this.clock + 9;
  }

  /** The horse announces its own signature move; it cuts into small talk but not into a duel. */
  signature(h: HorseSimState, text: string) {
    if (this.queue.some((q) => q.voice === 'jockey')) return;
    this.queue.length = 0;
    this.say(0.15, 'horse', h, null, text);
    this.nextChatAt = this.clock + 8;
  }

  gateChat(horses: readonly HorseSimState[]) {
    if (this.gateChatDone || horses.length < 2) return;
    this.gateChatDone = true;
    const player = horses.find((h) => h.isPlayer) ?? horses[0];
    const mate = [...horses].filter((h) => h !== player).sort((a, b) => Math.abs(a.lane - player.lane) - Math.abs(b.lane - player.lane))[0];
    const [a, b] = this.decks.gate.draw();
    this.say(0.2, 'horse', mate, player, a);
    this.say(1.9, 'horse', player, mate, b);
  }

  finish(player: HorseSimState) {
    if (this.finishDone) return;
    this.finishDone = true;
    this.queue.length = 0;
    this.say(1.1, 'jockey', player, null, player.rank === 1 ? this.decks.winner.draw() : this.decks.loser.draw());
  }

  /** `dt` is wall time, so conversations keep their rhythm in slow motion. */
  update(dt: number, params: {
    racing: boolean;
    remaining: number;
    player: HorseSimState;
    horses: readonly HorseSimState[];
    inView: (h: HorseSimState) => boolean;
  }) {
    this.clock += dt;
    for (let i = this.active.length - 1; i >= 0; i--) if (this.active[i].until < this.clock) this.active.splice(i, 1);

    if (params.racing && !this.busy && this.clock > this.nextChatAt && params.remaining > 60) {
      const pair = this.pickPair(params);
      if (pair) {
        const finalStretch = params.remaining < 420;
        const wet = this.weather === 'heavy_rain' || this.weather === 'light_rain';
        const roll = Math.random();
        const deck = finalStretch && roll < 0.7
          ? this.decks.final
          : wet && roll < 0.4
            ? this.decks.rain
            : this.weather === 'night' && roll < 0.35
              ? this.decks.night
              : this.decks.chat;
        const [a, b] = deck.draw();
        this.say(0, 'horse', pair[0], pair[1], a);
        this.say(readingTime(a) * 0.86, 'horse', pair[1], pair[0], b);
        this.nextChatAt = this.clock + 11 + Math.random() * 6;
      } else {
        this.nextChatAt = this.clock + 1;
      }
    }

    for (let i = 0; i < this.queue.length; i++) {
      const q = this.queue[i];
      if (q.at > this.clock) continue;
      this.queue.splice(i--, 1);
      const duration = readingTime(q.text);
      this.active.push({ until: this.clock + duration, voice: q.voice, speaker: q.speaker, target: q.target });
      this.quietUntil = this.clock + duration * 0.8;
      this.onLine({
        id: ++this.seq,
        voice: q.voice,
        speakerId: q.speaker.id,
        targetId: q.target?.id ?? null,
        speakerLabel: q.voice === 'horse' ? q.speaker.profile.name : `${genitive(q.speaker.profile.name)} jokeyi`,
        text: q.text,
        duration,
      });
    }
  }

  private pickPair(p: { player: HorseSimState; horses: readonly HorseSimState[]; inView: (h: HorseSimState) => boolean }): [HorseSimState, HorseSimState] | null {
    let best: [HorseSimState, HorseSimState] | null = null;
    let score = Infinity;
    for (let i = 0; i < p.horses.length; i++) {
      for (let j = 0; j < p.horses.length; j++) {
        if (i === j) continue;
        const a = p.horses[i];
        const b = p.horses[j];
        if (a.finished || b.finished) continue;
        const along = Math.abs(a.distance - b.distance);
        const across = Math.abs(a.lane - b.lane);
        if (along > 4.5 || across > 2.6 || !p.inView(a) || !p.inView(b)) continue;
        const s = along + across + (a.isPlayer || b.isPlayer ? 0 : 1.5) + Math.abs(a.distance - p.player.distance) * 0.15 + Math.random();
        if (s < score) {
          score = s;
          best = [a, b];
        }
      }
    }
    return best;
  }

  /** Reused object: read it before the next call. */
  poseFor(h: HorseSimState): BanterPose {
    const o = this.pose;
    o.horseTalk = 0;
    o.horseLookYaw = 0;
    o.jockeyTaunt = 0;
    for (const a of this.active) {
      const other = a.speaker === h ? a.target : a.target === h ? a.speaker : null;
      if (a.speaker !== h && a.target !== h) continue;
      const side = other && other.lane < h.lane ? -1 : 1;
      if (a.voice === 'horse') {
        o.horseLookYaw = side * (a.speaker === h ? 0.55 : 0.32);
        if (a.speaker === h) o.horseTalk = 1;
      } else if (a.speaker === h) {
        o.jockeyTaunt = 1;
        o.tauntSide = side < 0 ? 'left' : 'right';
      }
    }
    return o;
  }
}
