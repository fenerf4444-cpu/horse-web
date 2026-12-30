import { canName, Exchange, fill, HORSE_GATE, HORSE_PAIR, JOCKEY_AHEAD, LOSER, Mood, Remark, RIDER, RIVAL, RivalMood, SOLO, Talk, WINNER } from '../data/banter';
import { isDark, isRaining } from '../data/weather';
import { HorseSimState, SurfaceType, WeatherType } from '../types/game';
import { raceRating } from './raceRating';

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

const HEARD_KEY = 'horsetjk.heard';
/** Lines already used, across races and visits, so nothing comes back before everything else has been heard. */
const heard = new Map<string, number>();
let tick = 0;
/** A few letters stand for a line in the store. */
const sign = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};
try {
  // The oldest comes first in the store
  (JSON.parse(localStorage.getItem(HEARD_KEY) ?? '[]') as string[]).forEach((s) => heard.set(s, ++tick));
} catch {
  // A private window has no memory; the lines still take turns within the visit
}
function remember() {
  try {
    localStorage.setItem(HEARD_KEY, JSON.stringify([...heard].sort((a, b) => a[1] - b[1]).map(([s]) => s)));
  } catch {
    // Nothing is lost but the order of the jokes
  }
}

/** Of all that is true at this moment, takes what has been longest unheard, and rather what is about this very moment. */
function pick<T extends readonly unknown[]>(items: readonly T[], when: (item: T) => ((t: Talk) => boolean) | undefined, t: Talk): T {
  const fits = items.filter((i) => canName(`${i[0]}${typeof i[1] === 'string' ? i[1] : ''}`, t) && (when(i)?.(t) ?? true));
  const pool = fits.length ? fits : items.slice(0, 1);
  const age = (i: T) => heard.get(sign(String(i[0]))) ?? 0;
  const unheard = pool.filter((i) => !age(i));
  const fresh = unheard.length ? unheard : [...pool].sort((a, b) => age(a) - age(b)).slice(0, Math.max(1, Math.ceil(pool.length / 4)));
  const pointed = fresh.filter((i) => when(i));
  const from = pointed.length && Math.random() < 0.7 ? pointed : fresh;
  const item = from[Math.floor(Math.random() * from.length)];
  heard.set(sign(String(item[0])), ++tick);
  return item;
}
const exchange = (items: Exchange[], t: Talk) => pick(items, (i) => i[2], t);
const remark = (items: Remark[], t: Talk) => fill(pick(items, (i) => i[1], t)[0], t);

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

  /** Things that have just happened and are worth a word, with the moment they grow stale. */
  private readonly news = new Map<Mood, number>();
  private readonly usedMood = new Map<Mood, number>();
  private readonly before = { rank: 0, shelter: false, ready: false, bend: false, stretch: false, half: false, front: 0, hold: 0 };
  /** Metres to the horse in front and behind, and how fast the first is coming back. */
  private ahead = Infinity;
  private behind = Infinity;
  private closing = 0;
  private lastRivalAt = 0;

  private readonly placeBefore = new Map<string, number>();

  constructor(private readonly weather: WeatherType, private readonly field: readonly HorseSimState[], private readonly distanceMeters: number, private readonly surface: SurfaceType) {}

  private talk(me: HorseSimState, other: HorseSimState | null = null): Talk {
    return {
      me, other,
      left: Math.max(0, this.distanceMeters - me.distance),
      runners: this.field.length,
      weather: this.weather,
      outside: !!other && me.lane > other.lane,
      gained: (this.placeBefore.get(me.id) ?? me.rank) - me.rank,
      better: other ? raceRating(me) - raceRating(other) : 0,
      front: this.at(me.rank - 1),
      chaser: this.at(me.rank + 1),
      leader: me.rank > 1 ? this.at(1) : null,
    };
  }

  private at(rank: number): HorseSimState | null {
    return this.field.find((h) => h.rank === rank) ?? null;
  }

  /** Something happened to the player's horse that it will want to talk about within the next moments. */
  tell(what: Mood, seconds = 3) {
    this.news.set(what, this.clock + seconds);
  }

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
    const horses = Math.random() < 0.5;
    const voice: BanterVoice = horses ? 'horse' : 'jockey';
    const first = horses || playerAhead ? player : rival;
    const second = first === player ? rival : player;
    const [says, answer] = exchange(horses ? HORSE_PAIR : JOCKEY_AHEAD, this.talk(first, second));
    // Both speak of the same metres, whoever asks
    const lines = [fill(says, this.talk(first, second)), fill(answer, { ...this.talk(second, first), left: this.talk(first).left })];
    const start = 0.35;
    const turn = start + readingTime(lines[0]) + 0.15;
    this.say(start, voice, first, second, lines[0]);
    this.say(turn, voice, second, first, lines[1]);
    const total = turn + readingTime(lines[1]);
    // Whoever is in front has the last word, without words
    const cheeky = playerAhead ? player : rival;
    const from = horses ? this.clock + start : this.clock + turn - 0.4;
    this.stickOut(cheeky, from, horses && cheeky === first ? turn - start + 0.6 : 2.4);
    this.nextDuelAt = this.clock + total + 14;
    this.nextSoloAt = this.clock + total + 4;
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
    this.say(0.1, 'horse', h, null, remark(SOLO[about], this.talk(h)));
    this.nextSoloAt = this.clock + 9;
  }

  gateChat(player: HorseSimState) {
    if (this.gateChatDone) return;
    this.gateChatDone = true;
    this.say(0.2, 'horse', player, null, remark(HORSE_GATE, this.talk(player)));
    this.stickOut(player, this.clock + 1.2, 1.6);
  }

  finish(player: HorseSimState) {
    if (this.finishDone) return;
    this.finishDone = true;
    this.queue.length = 0;
    remember();
    if (player.rank <= 3) this.stickOut(player, this.clock + 3.4, 4);
    this.say(1.1, 'jockey', player, null, this.verdict(player));
  }

  private verdict(player: HorseSimState): string {
    const time = (h?: HorseSimState) => h?.finishTimeSec ?? player.finishTimeSec ?? 0;
    const other = this.field.find((h) => h.rank === (player.rank === 1 ? 2 : 1));
    // The runner-up may still be on the way home: then its distance to the post tells
    const lengths = other?.finished ? Math.abs(time(player) - time(other)) / 0.16 : Math.max(0, this.distanceMeters - (other?.distance ?? 0)) / 2.4;
    return remark(player.rank === 1 ? WINNER : LOSER, { ...this.talk(player), better: lengths });
  }

  /** `dt` is wall time, so conversations keep their rhythm in slow motion. */
  update(dt: number, params: {
    racing: boolean;
    remaining: number;
    player: HorseSimState;
    fieldSize: number;
  }) {
    this.clock += dt;
    if (params.racing && this.placeBefore.size === 0) for (const h of this.field) this.placeBefore.set(h.id, h.rank);
    for (let i = this.active.length - 1; i >= 0; i--) if (this.active[i].until < this.clock) this.active.splice(i, 1);

    if (params.racing) this.follow(params.player, params.remaining, dt);

    // Fresh news is told soon, everything else when there has been a pause
    const eager = this.freshest();
    if (params.racing && !this.busy && params.remaining > 60 && this.clock > this.nextSoloAt - (eager ? 5.5 : 0)) {
      const rival = !eager && this.clock > this.lastRivalAt + 16 && Math.random() < 0.4 ? this.within(params.player) : null;
      if (rival) {
        this.lastRivalAt = this.clock;
        this.say(0, Math.random() < 0.6 ? 'horse' : 'jockey', rival, null, remark(RIVAL[this.rivalMood(rival, params.remaining)], this.talk(rival)));
      } else {
        const mood = eager ?? this.mood(params.player, params.remaining, params.fieldSize);
        this.news.delete(mood);
        this.usedMood.set(mood, this.clock);
        const rider = RIDER[mood];
        const said: Remark[] = SOLO[mood];
        // The rider has fewer lines, so he speaks less
        const voice: BanterVoice = rider && Math.random() * (rider.length + said.length) < rider.length ? 'jockey' : 'horse';
        const line = remark(voice === 'jockey' ? rider! : said, this.talk(params.player));
        this.say(0, voice, params.player, null, line);
        if (voice === 'horse' && (mood === 'lead' || mood === 'spent' || mood === 'passed' || /\b[dD]il/.test(line))) this.stickOut(params.player, this.clock + 0.8, 2.6);
      }
      this.nextSoloAt = this.clock + 9 + Math.random() * 4;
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

  /** Keeps an eye on what changes around the player, frame by frame. */
  private follow(h: HorseSimState, remaining: number, dt: number) {
    const b = this.before;
    this.ahead = this.behind = Infinity;
    for (const o of this.field) {
      if (o.id === h.id || o.finished) continue;
      const d = o.distance - h.distance;
      if (d >= 0) this.ahead = Math.min(this.ahead, d);
      else this.behind = Math.min(this.behind, -d);
    }
    const rank = h.rank;
    if (b.rank === 0) Object.assign(b, { rank, front: this.ahead });
    if (rank !== b.rank) {
      // Swapping noses is no news until it has held for a second
      b.hold += dt;
      if (b.hold > 1.1) {
        this.news.delete(rank < b.rank ? 'lost' : 'passed');
        this.tell(rank < b.rank ? 'passed' : 'lost', 3.5);
        b.rank = rank;
        b.hold = 0;
        this.closing = 0;
      }
    } else {
      b.hold = 0;
      if (dt > 0 && Number.isFinite(this.ahead) && Number.isFinite(b.front)) this.closing += ((b.front - this.ahead) / dt - this.closing) * Math.min(1, dt * 0.8);
    }
    b.front = this.ahead;
    const sheltered = h.ride.cover > 0.35;
    if (sheltered && !b.shelter && remaining > 350) this.tell('siper', 4);
    b.shelter = sheltered || h.ride.cover > 0.15 && b.shelter;
    const bend = Math.abs(h.curvature) > 0.003;
    if (bend && !b.bend) this.tell('bend', 4);
    b.bend = bend;
    if (h.pace.stretch && !b.stretch) this.tell('home', 5);
    b.stretch = h.pace.stretch;
    if (!b.half && remaining < this.distanceMeters / 2) {
      b.half = true;
      this.tell('half', 5);
    }
  }

  /** The latest piece of news that has not been talked about in a while. */
  private freshest(): Mood | null {
    let best: Mood | null = null;
    let until = 0;
    for (const [mood, end] of this.news) {
      if (end < this.clock) this.news.delete(mood);
      else if (end > until && this.clock - (this.usedMood.get(mood) ?? -99) > (mood === 'deep' ? 42 : 18)) {
        best = mood;
        until = end;
      }
    }
    return best;
  }

  /** A rival a little way in front, where its bubble can be seen. */
  private within(player: HorseSimState): HorseSimState | null {
    const near = this.field.filter((h) => !h.isPlayer && !h.finished && h.distance - player.distance > 1.5 && h.distance - player.distance < 13 && Math.abs(h.lane - player.lane) < 4);
    return near[Math.floor(Math.random() * near.length)] ?? null;
  }

  private rivalMood(h: HorseSimState, remaining: number): RivalMood {
    if (h.stamina < 26 || h.ride.burnout) return 'fading';
    const gap = h.distance - (this.at(h.rank + 1)?.distance ?? h.distance);
    if (h.rank === 1 && gap > 5) return 'bolting';
    if (remaining < 650 && (this.placeBefore.get(h.id) ?? h.rank) - h.rank >= 3) return 'sweeping';
    if (h.rank === 2 && (this.at(1)?.distance ?? 0) - h.distance < 4) return 'shadowing';
    return this.surface === 'dirt' && Math.random() < 0.35 ? 'mudslinging' : 'even';
  }

  /** Everything that is true right now, the most telling first; what has been talked about lately waits its turn. */
  private mood(h: HorseSimState, remaining: number, fieldSize: number): Mood {
    if (h.ride.burnout) return 'spent';
    const wet = isRaining(this.weather);
    const behindOthers = h.rank > 1 && this.ahead < 7;
    const lead = (this.at(1)?.distance ?? h.distance) - h.distance;
    const strong: (Mood | false)[] = [
      h.blockedAhead && 'boxed',
      remaining < 420 && Math.min(this.ahead, this.behind) < 0.9 && 'nose',
      h.stamina < 22 && 'tired',
      h.ride.shelter > 3 && 'siperReady',
      (h.pace.stretch || remaining < 420) && 'final',
      h.pace.effort > h.pace.center + h.pace.half + 8 && 'fast',
      h.rank > 1 && this.closing > 0.7 && this.ahead > 2 && this.ahead < 16 && 'reeling',
      this.behind < 3 && h.ride.cover < 0.2 && 'pressed',
      h.ride.cover > 0.35 && remaining > 350 && 'siper',
      lead > 14 && 'chase',
      h.rank === 1 && this.behind > 9 && 'away',
    ];
    const mild: (Mood | false)[] = [
      h.rank === 1 && 'lead',
      h.pace.revolution && 'flow',
      h.rank > fieldSize * 0.6 && 'back',
      behindOthers && this.weather !== 'snow' && (wet ? 'mud' : this.surface === 'dirt' && 'sand'),
      wet && 'rain',
      this.weather === 'snow' && 'snow',
      this.weather === 'windy' && 'wind',
      this.weather === 'sunny' && 'sunny',
      isDark(this.weather) && 'night',
      Math.abs(h.curvature) > 0.003 && 'bend',
      h.lane < 0.8 && 'rail',
      h.lane > 4 && 'wide',
      'calm',
    ];
    const rested = (m: Mood | false): m is Mood => !!m && this.clock - (this.usedMood.get(m) ?? -99) > 26;
    const now = strong.filter(rested);
    if (now.length && Math.random() < 0.75) return now[0];
    const open = [...now, ...mild.filter(rested)];
    if (open.length) return open[Math.floor(Math.random() * open.length)];
    return [...strong, ...mild].filter((m): m is Mood => !!m).sort((a, b) => (this.usedMood.get(a) ?? 0) - (this.usedMood.get(b) ?? 0))[0];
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
