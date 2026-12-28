import { Exchange, fill, HORSE_GATE, HORSE_PAIR, JOCKEY_AHEAD, LOSER, Mood, Remark, SOLO, Talk, WINNER } from '../data/banter';
import { isDark, isRaining } from '../data/weather';
import { HorseSimState, WeatherType } from '../types/game';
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

/** Lines already used, across races, so nothing comes back before everything else has been heard. */
const heard = new Map<unknown, number>();
let tick = 0;

/** Of all that is true at this moment, prefers what is about this moment, then what has been longest unheard. */
function pick<T extends readonly unknown[]>(items: readonly T[], when: (item: T) => ((t: Talk) => boolean) | undefined, t: Talk): T {
  const fits = items.filter((i) => when(i)?.(t) ?? true);
  const pointed = fits.filter((i) => when(i));
  const pool = pointed.length > 0 && Math.random() < 0.7 ? pointed : fits;
  const oldest = Math.min(...pool.map((i) => heard.get(i) ?? 0));
  const fresh = pool.filter((i) => (heard.get(i) ?? 0) === oldest);
  const item = fresh[Math.floor(Math.random() * fresh.length)];
  heard.set(item, ++tick);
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

  private readonly placeBefore = new Map<string, number>();

  constructor(private readonly weather: WeatherType, private readonly field: readonly HorseSimState[], private readonly distanceMeters: number) {}

  private talk(me: HorseSimState, other: HorseSimState | null = null): Talk {
    return {
      me, other,
      left: Math.max(0, this.distanceMeters - me.distance),
      runners: this.field.length,
      weather: this.weather,
      outside: !!other && me.lane > other.lane,
      gained: (this.placeBefore.get(me.id) ?? me.rank) - me.rank,
      better: other ? raceRating(me) - raceRating(other) : 0,
    };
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

    if (params.racing && !this.busy && this.clock > this.nextSoloAt && params.remaining > 60) {
      const mood = this.mood(params.player, params.remaining, params.fieldSize);
      const line = remark(SOLO[mood], this.talk(params.player));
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

  private mood(h: HorseSimState, remaining: number, fieldSize: number): Mood {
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
