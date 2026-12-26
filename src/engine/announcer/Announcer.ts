import { HorseSimState } from '../../types/game';
import { raceRating } from '../raceRating';
import { AnnouncerLanguage, clipOfName, clipOfNumber, clipOfPhrase, PhraseId, PHRASES, Tone } from './phrases';
import { Voice } from './Voice';

export interface RaceMoment {
  horses: readonly HorseSimState[];
  distanceMeters: number;
  phase: 'countdown' | 'racing' | 'cooldown' | 'finished';
  raceTimeSec: number;
  wet: boolean;
}

/** Decides at the very moment it is spoken which clips a piece is, so a name is never a second old. */
type Piece = (now: RaceMoment) => string[];

interface Call {
  /** Higher ones cut lower ones short. */
  rank: number;
  /** One clause is always finished; between two of them the race may take the word. */
  clauses: Piece[][];
  /** Something has just happened: said with a raised voice however early in the race. */
  excited?: boolean;
  /** Checked before every clause: a call the race has overtaken is dropped. */
  holds?: (now: RaceMoment) => boolean;
}

const ROUTINE = 1;
const EVENT = 2;
const START = 3;
const FINISH = 4;
const LENGTH_METERS = 2.4;
const MARKS: [number, PhraseId][] = [[100, 'm100'], [200, 'm200'], [400, 'm400'], [600, 'm600'], [1000, 'm1000']];
/** Breath between two pieces and between a number and its name, in seconds. */
const BREATH = 0.07;
const NO_BREATH = 0.01;
/** The routine goes through the field in this order. */
const FRONT = 0;
const CHASERS = 1;
const BACK = 2;
/** Above this the caller raises his voice. */
const HOT = 0.42;

/**
 * Calls the race like a radio commentator: one voice, one sentence at a time, each lasting exactly as long as its recording.
 * It follows the race by itself; the caller only hands over the state of every frame.
 */
export class Announcer {
  enabled = true;
  language: AnnouncerLanguage = 'tr';
  /** Told when he starts and stops talking, so the race can make room for him. */
  onSpeaking?: (speaking: boolean) => void;

  private call: Call | null = null;
  private step = 0;
  private clause: Piece[] = [];
  private clips: string[] = [];
  private left = 0;
  private rest = 0;
  /** One call keeps one tone of voice from its first word to its last. */
  private hot = false;
  private readonly turn = new Map<string, number>();

  private leaderId = '';
  private challengerFor = 0;
  private leaders = new Set<string>();
  private passed = new Set<PhraseId>();
  private pending: Call | null = null;
  private trail: { at: number; ranks: Map<string, number> }[] = [];
  private lastMove = new Map<string, number>();
  private ranksAt400: Map<string, number> | null = null;
  private begun = false;
  private home = false;
  private placed = false;
  /** Which part of the field the next routine line is about. */
  private round = 0;
  private lastLevel = -99;
  private lastClear = -99;
  private lastMover = -99;

  constructor(private readonly voice: Voice) {}

  get speaking(): boolean {
    return this.call !== null;
  }

  reset() {
    if (this.call) this.onSpeaking?.(false);
    this.voice.stop();
    this.call = null;
    this.pending = null;
    this.left = 0;
  }

  /** Before the start, one horse at a time, with a remark on it if there is time for one. */
  introduce(h: HorseSimState, first: boolean, remark: PhraseId | null) {
    if (!this.enabled) return;
    this.begin({ rank: START, clauses: [...(first ? [[this.say('parade')]] : []), [this.the(h.id)], ...(remark ? [[this.say(remark)]] : [])] });
  }

  atTheGates() {
    if (this.enabled) this.begin({ rank: ROUTINE, clauses: [[this.say('gates')]] });
  }

  update(dt: number, now: RaceMoment) {
    if (!this.enabled) {
      if (this.call) this.reset();
      return;
    }
    if (now.phase === 'racing' || now.phase === 'cooldown') this.watch(dt, now);
    const waiting = this.pending;
    if (waiting && (!this.call || waiting.rank > this.call.rank) && (waiting.rank >= START || (this.left <= 0 && this.clips.length + this.clause.length === 0))) {
      this.pending = null;
      this.begin(waiting);
    }
    if (this.left > 0) {
      this.left -= dt;
      return;
    }
    if (this.call) {
      this.speakNext(now);
      return;
    }
    if (now.phase !== 'racing' || this.home || !this.begun) return;
    this.rest -= dt;
    if (this.rest <= 0) {
      const next = this.routine(now);
      if (next) this.begin(next);
      else this.rest = 0.5;
    }
  }

  // ---- speaking

  private begin(call: Call) {
    if (!this.call) this.onSpeaking?.(true);
    else if (this.left > 0) this.voice.stop();
    this.call = call;
    this.step = 0;
    this.clause = [];
    this.clips = [];
    this.left = 0;
  }

  private speakNext(now: RaceMoment) {
    const call = this.call!;
    const heat = this.heat(now);
    if (this.step === 0) this.hot = !!call.excited || heat >= HOT;
    for (;;) {
      if (this.clips.length === 0) {
        if (this.clause.length === 0) {
          if (this.step >= call.clauses.length || (call.holds && !call.holds(now))) break;
          this.clause = [...call.clauses[this.step++]];
        }
        this.clips = this.clause.shift()?.(now) ?? [];
        continue;
      }
      const length = this.voice.play(this.clips.shift()!, 1 + heat * 0.06);
      if (length === 0) continue;
      this.left = length + (this.clips.length ? NO_BREATH : BREATH);
      return;
    }
    this.call = null;
    this.onSpeaking?.(false);
    this.rest = 1.5 - heat * 1.2;
  }

  /** The recording of these words in the tone of the moment, or in the other one if there is no such. */
  private toned(clip: (tone: Tone) => string): string[] {
    return [clip(this.hot ? 'hot' : 'calm'), clip(this.hot ? 'calm' : 'hot')].filter((c) => this.voice.has(c)).slice(0, 1);
  }

  /** 0 at the start, 1 at the post and in a tight finish. */
  private heat(now: RaceMoment): number {
    if (now.phase === 'countdown') return 0;
    const [a, b] = order(now);
    const left = Math.max(0, now.distanceMeters - a.distance);
    const close = b && a.distance - b.distance < LENGTH_METERS ? 0.2 : 0;
    return Math.min(1, Math.max(0.15, 1 - left / 1100) + close);
  }

  private say(id: PhraseId): Piece {
    return () => {
      const wordings = PHRASES[id][this.language];
      const n = this.turn.get(id) ?? Math.floor(Math.random() * wordings.length);
      this.turn.set(id, n + 1);
      return this.toned((tone) => clipOfPhrase(id, n % wordings.length, tone));
    };
  }

  /** "Yedi numara Karay". A horse whose name has not been recorded goes by its number. */
  private horse(h: HorseSimState, justName = false): string[] {
    const name = this.toned((tone) => clipOfName(h.profile.name, tone));
    if (justName && name.length) return name;
    return [...this.toned((tone) => clipOfNumber(h.saddleNumber ?? h.gateNumber + 1, tone)), ...name];
  }

  /** Whoever lies in this place when it is said. */
  private at(rank: number): Piece {
    return (now) => {
      const h = order(now)[rank - 1];
      // Naming the new one in front is as good as announcing the change
      if (rank === 1 && this.leaderId) this.leaderId = h.id;
      return h ? this.horse(h) : [];
    };
  }
  private the(id: string): Piece {
    return (now) => this.horse(now.horses.find((h) => h.id === id)!);
  }

  // ---- watching

  private watch(dt: number, now: RaceMoment) {
    const field = order(now);
    const [leader, second] = field;
    const remaining = now.distanceMeters - leader.distance;

    if (!this.begun) {
      this.begun = true;
      this.rest = 0.6;
      this.pending = { rank: START, excited: true, clauses: [[this.say('start')]] };
    }
    if (now.phase === 'cooldown' || leader.finished) return this.watchFinish(now, field);

    if (now.raceTimeSec > 3 && this.leaderId === '') this.leaderId = leader.id;
    if (this.leaderId && leader.id !== this.leaderId && leader.distance - second.distance > 0.5) {
      this.challengerFor += dt;
      if (this.challengerFor > 0.35) {
        this.leaderId = leader.id;
        const id = leader.id;
        this.pending = { rank: EVENT, excited: true, clauses: [[this.say('new_leader'), this.the(id)]], holds: (n) => order(n)[0].id === id };
        // The leader has just been named: go on with those behind
        this.round = CHASERS;
      }
    } else this.challengerFor = 0;
    if (this.leaderId) this.leaders.add(this.leaderId);

    for (const [metres, id] of MARKS) {
      if (remaining > metres || this.passed.has(id)) continue;
      this.passed.add(id);
      // A short race starts inside its first marks
      if (remaining < metres - 25 || now.raceTimeSec < 6) continue;
      if (metres === 400) this.ranksAt400 = new Map(field.map((h) => [h.id, h.rank]));
      this.pending = { rank: EVENT, clauses: [[this.say(id)]] };
      this.round = FRONT;
      this.rest = 0;
    }

    const last = this.trail[this.trail.length - 1];
    if (!last || now.raceTimeSec - last.at >= 1) {
      this.trail.push({ at: now.raceTimeSec, ranks: new Map(now.horses.map((h) => [h.id, h.rank])) });
      if (this.trail.length > 6) this.trail.shift();
    }
  }

  private watchFinish(now: RaceMoment, field: HorseSimState[]) {
    const [winner, second] = field;
    if (!this.home) {
      this.home = true;
      const tight = second && winner.distance - second.distance < 0.7;
      this.pending = { rank: FINISH, clauses: tight ? [[this.say('photo')]] : [[this.say('won'), this.the(winner.id)]] };
      return;
    }
    const places = Math.min(4, field.length);
    if (this.placed || field.filter((h) => h.finished).length < places || this.call || this.pending) return;
    this.placed = true;
    const ids = (['place1', 'place2', 'place3', 'place4'] as const).slice(0, places);
    this.pending = { rank: FINISH, clauses: [...ids.map((id, i) => [this.say(id), this.the(field[i].id)]), [this.say(this.verdict(now, field))]] };
  }

  /** What there is to say about the race once it is over. */
  private verdict(now: RaceMoment, field: HorseSimState[]): PhraseId {
    const [winner, second] = field;
    const gap = second ? (second.noseCrossTimeSec ?? second.finishTimeSec ?? 0) - (winner.noseCrossTimeSec ?? winner.finishTimeSec ?? 0) : 9;
    const metres = gap * 16;
    const byRating = [...field].sort((a, b) => raceRating(b) - raceRating(a));
    const was = this.ranksAt400?.get(winner.id) ?? 1;
    if (metres < 0.7) return 'v_photo';
    if (metres >= 5 * LENGTH_METERS) return 'v_romp';
    if (was >= 4 && was > field.length / 2) return 'v_from_behind';
    if (field.length >= 6 && byRating.indexOf(winner) >= field.length * 0.66) return 'v_upset';
    if (this.leaders.size === 1 && this.leaders.has(winner.id)) return 'v_all_the_way';
    if (metres < LENGTH_METERS) return 'v_duel';
    return now.wet ? 'v_mud' : 'v_plain';
  }

  /** What to say when nothing has happened. */
  private routine(now: RaceMoment): Call | null {
    const field = order(now);
    const [a, b] = field;
    const remaining = now.distanceMeters - a.distance;
    if (now.raceTimeSec < 2.6 || !b) return null;
    const gap = a.distance - b.distance;
    const stillTop = (n: RaceMoment) => {
      const [x, y] = order(n);
      return (x.id === a.id && y.id === b.id) || (x.id === b.id && y.id === a.id);
    };

    // Down to the wire there is no time for sentences: only the names of those in it
    if (remaining < 130) {
      const close = b && gap < 3 ? [0, 1] : [0];
      return { rank: ROUTINE, clauses: close.map((i) => [(n: RaceMoment) => this.horse(order(n)[i], true)]) };
    }
    if (gap < 1.5 && remaining < 700 && now.raceTimeSec - this.lastLevel > 9) {
      this.lastLevel = now.raceTimeSec;
      this.round = CHASERS;
      return { rank: ROUTINE, clauses: [[this.the(a.id), this.say('with'), this.the(b.id)], [this.say('level')]], holds: stillTop };
    }
    const mover = this.mover(now);
    if (mover) return { rank: ROUTINE, excited: true, clauses: [[this.the(mover.id), this.say('moves')]] };
    if (gap > 3 * LENGTH_METERS && remaining < 900 && now.raceTimeSec - this.lastClear > 13) {
      this.lastClear = now.raceTimeSec;
      this.round = CHASERS;
      return { rank: ROUTINE, excited: true, clauses: [[this.the(a.id), this.say('clear')]], holds: (n) => order(n)[0].id === a.id };
    }

    const part = this.round;
    this.round = (part + 1) % 3;
    if (part === BACK && remaining > 250) {
      // The player's own horse is not forgotten when it runs behind the first four
      const own = field.find((h) => h.isPlayer);
      if (own && own.rank > 4 && own.blockedAhead) return { rank: ROUTINE, clauses: [[this.the(own.id), this.say('blocked')]] };
      const back = own && own.rank > 4 ? own : field[4 + (Math.floor(now.raceTimeSec) % Math.max(1, Math.min(3, field.length - 4)))];
      if (back) return { rank: ROUTINE, clauses: [[this.say('from_back'), this.the(back.id)]] };
    }
    const places = part === CHASERS && field.length > 2 ? ([[3, 'third'], [4, 'fourth']] as const) : ([[1, 'first'], [2, 'second']] as const);
    const there = (n: RaceMoment) => places.map(([rank]) => order(n)[rank - 1]?.id).join();
    const start = there(now);
    return {
      rank: ROUTINE,
      clauses: places.filter(([rank]) => rank <= field.length).map(([rank, id]) => [this.say(id), this.at(rank)]),
      holds: (n) => there(n) === start,
    };
  }

  /** A horse that has passed at least two others within the last seconds. */
  private mover(now: RaceMoment): HorseSimState | null {
    const then = this.trail[0];
    if (!then || now.raceTimeSec < 12 || now.raceTimeSec - this.lastMover < 9) return null;
    const h = now.horses.find((x) => (then.ranks.get(x.id) ?? x.rank) - x.rank >= 2 && x.rank <= 5 && now.raceTimeSec - (this.lastMove.get(x.id) ?? -99) > 14);
    if (h) {
      this.lastMove.set(h.id, now.raceTimeSec);
      this.lastMover = now.raceTimeSec;
    }
    return h ?? null;
  }
}

function order(now: RaceMoment): HorseSimState[] {
  return [...now.horses].sort((a, b) => a.rank - b.rank);
}
