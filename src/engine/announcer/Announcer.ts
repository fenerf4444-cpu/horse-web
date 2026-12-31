import type { RaceShape } from '../raceDay';
import { HorseSimState, SurfaceType } from '../../types/game';
import { raceRating } from '../raceRating';
import { AnnouncerLanguage, CallId, callText, Clip, clipOfDistance, clipOfPhrase, clipOfTown, clipOfVenue, isCall, keysOfCall, packOfHorse, packOfNumber, PhraseId, PHRASES, STALL, TOWNS } from './phrases';
import { Voice } from './Voice';

export interface RaceMoment {
  horses: readonly HorseSimState[];
  distanceMeters: number;
  phase: 'countdown' | 'racing' | 'cooldown' | 'finished';
  raceTimeSec: number;
  wet: boolean;
  /** How the race is being run, and whether there was trouble at the gates. */
  shape: RaceShape;
  rough: boolean;
}

/** One sentence, chosen at the very moment it is spoken, so it is never a second old. */
type Sentence = (now: RaceMoment) => Clip | null;

interface Call {
  /** Higher ones cut lower ones short. */
  rank: number;
  /** A sentence is always finished; between two of them the race may take the word. */
  says: Sentence[];
  /** Checked before every sentence: a call the race has overtaken is dropped. */
  holds?: (now: RaceMoment) => boolean;
}

const ROUTINE = 1;
const EVENT = 2;
const START = 3;
const FINISH = 4;
const LENGTH_METERS = 2.4;
const MARKS: [number, PhraseId][] = [[100, 'm100'], [200, 'm200'], [400, 'm400'], [600, 'm600'], [1000, 'm1000']];
/** Between two sentences of one call, in seconds: he takes a breath at the start and hardly any at the end. */
const BREATH = 0.28;
/** The routine goes through the field in this order. */
const FRONT = 0;
const CHASERS = 1;
const COLOUR = 2;
const BACK = 3;
/** From here on the drive to the line is told. */
const STRETCH = 400;

/**
 * Calls the race like a commentator on television: one voice, whole sentences, each lasting exactly as long as its recording.
 * It follows the race by itself; the caller only hands over the state of every frame.
 */
export class Announcer {
  enabled = true;
  language: AnnouncerLanguage = 'tr';
  /** Told when he starts and stops talking, so the race can make room for him. */
  onSpeaking?: (speaking: boolean) => void;
  /** Every sentence as he begins it, in words. */
  onLine?: (text: string) => void;
  /** Between people the words on the screen name the rider, though he calls the horse. */
  byRider = false;

  private call: Call | null = null;
  private step = 0;
  private left = 0;
  private rest = 0;
  private readonly turn = new Map<string, number>();

  private leaderId = '';
  private challengerFor = 0;
  private leaders = new Set<string>();
  private passed = new Set<PhraseId>();
  private pending: Call | null = null;
  private trail: { at: number; ranks: Map<string, number>; gaps: Map<string, number> }[] = [];
  private lastMove = new Map<string, number>();
  private ranksAt400: Map<string, number> | null = null;
  private bending = false;
  private begun = false;
  private outOfGates = false;
  private home = false;
  private placed = false;
  /** He has already called the winner home, just before the line. */
  private crowned = '';
  /** Which part of the field the next routine line is about. */
  private round = 0;
  private byNumber = false;
  /** When each kind of remark was last made, some of them per horse. */
  private readonly saidAt = new Map<string, number>();
  private lastMover = -99;
  private town = '';
  /** Since when the first four have run in the same order, and in which. */
  private settled = { order: '', since: 0 };
  private readonly whips = new Map<string, { count: number; at: number }>();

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

  /** Comes to a race that is already under way, such as a film of its last furlongs. */
  joinLate() {
    this.begun = true;
    this.outOfGates = true;
    this.rest = 0.3;
  }

  /** On the air: where we are, what will be run and what the day is like. */
  welcome(hippo: { id: string }, distanceMeters: number, surface: SurfaceType, about: PhraseId[]) {
    if (!this.enabled) return;
    this.begin({ rank: START, says: [() => clipOfVenue(hippo), () => clipOfDistance(distanceMeters, surface), this.ofTown(hippo.id), ...about.map((id) => this.say(id))] });
  }

  /** A word about the town and its track, another one each time. */
  private ofTown(id: string): Sentence {
    this.town = id;
    return () => {
      const n = this.turn.get(`town ${id}`) ?? Math.floor(Math.random() * 2);
      this.turn.set(`town ${id}`, n + 1);
      const lines = TOWNS[id]?.[this.language].length ?? 0;
      const clip = lines ? clipOfTown({ id }, n % lines) : null;
      return clip && this.voice.has(clip) ? clip : null;
    };
  }

  /** Before the start, one horse at a time, with a remark on it if there is time for one. */
  introduce(h: HorseSimState, remark: PhraseId | null) {
    if (!this.enabled) return;
    // No two horses in a row are presented with the same words
    const named = (): Clip | null => {
      const keys = keysOfCall('meet');
      const n = this.turn.get('meet') ?? Math.floor(Math.random() * keys.length);
      this.turn.set('meet', n + 1);
      const pack = packOfHorse(nameOf(h));
      return keys.map((_, i) => ({ pack, key: keys[(n + i) % keys.length] })).find((c) => this.voice.has(c)) ?? { pack, key: 'meet' };
    };
    const presented: Sentence[] = [() => ({ pack: packOfNumber(numberOf(h)), key: STALL }), named];
    this.begin({ rank: START, says: [...presented, ...(remark ? [this.say(remark)] : [])] });
  }

  atTheGates() {
    if (this.enabled) this.begin({ rank: ROUTINE, says: [this.say('gates')] });
  }

  update(dt: number, now: RaceMoment) {
    if (!this.enabled) {
      if (this.call) this.reset();
      return;
    }
    if (now.phase === 'racing' || now.phase === 'cooldown') this.watch(dt, now);
    const waiting = this.pending;
    // Only the start and the finish take the word out of his mouth
    if (waiting && (!this.call || (waiting.rank > this.call.rank && (waiting.rank >= START || this.left <= 0)))) {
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
    if (now.phase !== 'racing' || this.home || this.crowned || !this.begun) return;
    this.rest -= dt;
    if (this.rest <= 0) {
      const next = this.routine(now);
      if (next) this.begin(next);
      else this.rest = 0.4;
    }
  }

  // ---- speaking

  private begin(call: Call) {
    if (!this.call) this.onSpeaking?.(true);
    else if (this.left > 0) this.voice.stop();
    this.call = call;
    this.step = 0;
    this.left = 0;
  }

  private speakNext(now: RaceMoment) {
    const call = this.call!;
    const heat = this.heat(now);
    while (this.step < call.says.length && (!call.holds || call.holds(now))) {
      const clip = call.says[this.step++](now);
      // Nobody says two sentences at quite the same pitch
      const length = clip ? this.voice.play(clip, 1 + heat * 0.04 + (Math.random() - 0.5) * 0.03) : 0;
      if (length === 0) continue;
      const words = this.onLine && inWords(this.language, clip!, now.horses, this.byRider);
      if (words) this.onLine!(words);
      this.left = length + (clip!.key === STALL ? 0.02 : BREATH * (1 - heat * 0.8));
      return;
    }
    this.call = null;
    this.onSpeaking?.(false);
    this.rest = 1.7 * (1 - heat) + Math.random() * 0.5 * (1 - heat);
  }

  /** 0 at the start, 1 at the post and in a tight finish. */
  private heat(now: RaceMoment): number {
    if (now.phase !== 'racing') return 0;
    const [a, b] = order(now);
    const left = Math.max(0, now.distanceMeters - a.distance);
    const close = b && a.distance - b.distance < LENGTH_METERS ? 0.2 : 0;
    return Math.min(1, Math.max(0.15, 1 - left / 1100) + close);
  }

  private say(id: PhraseId): Sentence {
    return () => {
      const wordings = PHRASES[id][this.language].length;
      const n = this.turn.get(id) ?? Math.floor(Math.random() * wordings);
      this.turn.set(id, n + 1);
      const clip = clipOfPhrase(id, n % wordings);
      // Where one wording has not been recorded another one will do
      return this.voice.has(clip) ? clip : (PHRASES[id][this.language].map((_, i) => clipOfPhrase(id, i)).find((c) => this.voice.has(c)) ?? null);
    };
  }

  /**
   * The sentence about this horse; its name and its number take turns, and an important moment prefers the name.
   * The ways of saying it take turns too.
   */
  private about(h: HorseSimState, id: CallId, named = false): Clip | null {
    if (!named) this.byNumber = !this.byNumber;
    const packs = [packOfHorse(nameOf(h)), packOfNumber(numberOf(h))];
    if (!named && this.byNumber) packs.reverse();
    const keys = keysOfCall(id);
    const n = this.turn.get(`call ${id}`) ?? Math.floor(Math.random() * keys.length);
    this.turn.set(`call ${id}`, n + 1);
    for (const pack of packs) {
      // The wording whose turn it is, or the next one that has been recorded
      for (let i = 0; i < keys.length; i++) {
        const clip = { pack, key: keys[(n + i) % keys.length] };
        if (this.voice.has(clip)) return clip;
      }
    }
    return null;
  }
  private the(h: HorseSimState, id: CallId, named = false): Sentence {
    return () => this.about(h, id, named);
  }
  /** Whoever lies in this place when it is said. */
  private at(rank: number, id: CallId): Sentence {
    return (now) => {
      const h = order(now)[rank - 1];
      // Naming the new one in front is as good as announcing the change
      if (rank === 1 && this.leaderId && h) this.leaderId = h.id;
      return h ? this.about(h, id) : null;
    };
  }

  // ---- watching

  private watch(dt: number, now: RaceMoment) {
    const field = order(now);
    const [leader, second] = field;
    const remaining = now.distanceMeters - leader.distance;

    if (!this.begun) {
      this.begun = true;
      this.rest = 0.6;
      this.pending = { rank: START, says: [this.say('start')] };
    }
    if (now.phase === 'cooldown' || leader.finished) return this.watchFinish(now, field);

    if (!this.outOfGates && now.raceTimeSec > 1) {
      this.outOfGates = true;
      const down = now.horses.find((h) => (h.stumble ?? 0) > 0);
      if (down) this.pending = { rank: EVENT, says: [this.the(down, 'stumbles')], holds: (n) => n.raceTimeSec < 7 };
      else if (now.rough) this.pending = { rank: EVENT, says: [this.say('rough')], holds: (n) => n.raceTimeSec < 7 };
    }

    if (now.raceTimeSec > 3 && this.leaderId === '') this.leaderId = leader.id;
    if (!this.crowned && this.leaderId && second && leader.id !== this.leaderId && leader.distance - second.distance > 0.5) {
      this.challengerFor += dt;
      if (this.challengerFor > 0.35) {
        this.leaderId = leader.id;
        const id = leader.id;
        this.pending = { rank: EVENT, says: [this.the(leader, remaining < STRETCH ? 'storms' : 'takes', true)], holds: (n) => order(n)[0].id === id };
        // The leader has just been named: go on with those behind
        this.round = CHASERS;
      }
    } else this.challengerFor = 0;
    if (this.leaderId) this.leaders.add(this.leaderId);

    // The winner is called home over the last strides, when nobody can take it away any more
    if (!this.crowned && remaining < 30 && (!second || leader.distance - second.distance > 1.4)) {
      this.crowned = leader.id;
      // Calling the winner says who has taken the lead
      this.leaderId = leader.id;
      this.leaders.add(leader.id);
      this.pending = { rank: FINISH, says: [this.the(leader, 'wins', true)] };
      return;
    }

    for (const [metres, id] of MARKS) {
      if (remaining > metres || this.passed.has(id)) continue;
      this.passed.add(id);
      // A short race starts inside its first marks
      if (remaining < metres - 25 || now.raceTimeSec < 6) continue;
      if (metres === 400) this.ranksAt400 = new Map(field.map((h) => [h.id, h.rank]));
      // Two hundred to go is the leader's moment, if there is a clear one
      const clear = metres === 200 && second && leader.distance - second.distance > 1.5;
      this.pending = { rank: EVENT, says: [clear ? this.either(this.the(leader, 'last_furlong', true), this.say(id)) : this.say(id)], holds: (n) => n.distanceMeters - order(n)[0].distance > metres - 45 };
      this.round = FRONT;
      this.rest = 0;
    }

    const bending = Math.abs(leader.curvature) > 0.002;
    if (bending !== this.bending && now.raceTimeSec > 8) {
      this.bending = bending;
      if (!this.pending && remaining > 150) {
        if (bending && this.fresh(now, 'bend', 20)) this.pending = { rank: EVENT, says: [this.say('bend')], holds: (n) => Math.abs(order(n)[0].curvature) > 0.002 };
        else if (!bending && remaining < 700) this.pending = { rank: EVENT, says: [this.say('straight'), this.at(1, 'turns_first')] };
      }
    }

    this.watchPlaces(dt, now, remaining);
    const four = field.slice(0, 4).map((h) => h.id).join();
    if (four !== this.settled.order) this.settled = { order: four, since: now.raceTimeSec };
    for (const h of now.horses) {
      const count = h.whipTriggerCount ?? 0;
      if (count > (this.whips.get(h.id)?.count ?? 0)) this.whips.set(h.id, { count, at: now.raceTimeSec });
    }

    const last = this.trail[this.trail.length - 1];
    if (!last || now.raceTimeSec - last.at >= 1) {
      this.trail.push({ at: now.raceTimeSec, ranks: new Map(now.horses.map((h) => [h.id, h.rank])), gaps: new Map(now.horses.map((h) => [h.id, leader.distance - h.distance])) });
      if (this.trail.length > 6) this.trail.shift();
    }
  }

  /** Who has just fought its way into second or third, and for how long it has been there. */
  private climbing = { id: '', rank: 0, seconds: 0 };
  private podium: string[] = [];
  /** A place won among the first three is news, above all when it is the player's. */
  private watchPlaces(dt: number, now: RaceMoment, remaining: number) {
    const front = order(now).slice(0, 3).map((h) => h.id);
    if (now.raceTimeSec < 9 || remaining < 40) {
      this.podium = front;
      return;
    }
    const c = this.climbing;
    const places = [1, 2].filter((i) => front[i] && !this.podium.slice(0, i + 1).includes(front[i]));
    const own = places.find((i) => now.horses.some((h) => h.isPlayer && h.id === front[i]));
    const i = own ?? places[0];
    if (i === undefined) {
      c.id = '';
      this.podium = front;
      return;
    }
    if (c.id !== front[i] || c.rank !== i) Object.assign(c, { id: front[i], rank: i, seconds: 0 });
    c.seconds += dt;
    if (c.seconds < 0.7) return;
    this.podium = front;
    const id = c.id;
    const h = now.horses.find((o) => o.id === id)!;
    c.id = '';
    if (this.pending || !this.fresh(now, h.isPlayer ? 'climb own' : 'climb', h.isPlayer ? 6 : 13)) return;
    this.pending = { rank: EVENT, says: [this.the(h, i === 1 ? 'second_up' : 'third_up', true)], holds: (n) => (n.horses.find((o) => o.id === id)?.rank ?? 9) <= i + 1 };
  }

  private either(first: Sentence, other: Sentence): Sentence {
    return (now) => first(now) ?? other(now);
  }

  private watchFinish(now: RaceMoment, field: HorseSimState[]) {
    const [winner, second] = field;
    if (!this.home) {
      this.home = true;
      const tight = second && winner.distance - second.distance < 0.7;
      if (tight) this.pending = { rank: FINISH, says: [this.say('photo')] };
      else if (this.crowned !== winner.id) this.pending = { rank: FINISH, says: [this.the(winner, 'wins', true)] };
      return;
    }
    const places = Math.min(4, field.length);
    if (this.placed || field.filter((h) => h.finished).length < places || this.call || this.pending) return;
    this.placed = true;
    const ids = (['won', 'place2', 'place3', 'place4'] as const).slice(0, places);
    this.pending = { rank: FINISH, says: [...ids.map((id, i) => this.the(field[i], id, true)), this.say(this.verdict(now, field))] };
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
    if (remaining < STRETCH) return this.stretch(now, field, remaining);

    const mover = this.mover(now);
    if (mover) return { rank: ROUTINE, says: [this.the(mover, 'moves')] };
    if (gap > 3 * LENGTH_METERS && remaining < 900 && this.fresh(now, 'clear', 14)) {
      this.round = CHASERS;
      return { rank: ROUTINE, says: [this.the(a, 'clear')], holds: (n) => order(n)[0].id === a.id };
    }

    const then = this.trail[Math.max(0, this.trail.length - 5)]?.gaps.get(b.id) ?? 0;
    if (gap > 1.5 && gap < 12 && then - gap > 1.2 && this.fresh(now, 'gains', 15)) return { rank: ROUTINE, says: [this.the(b, 'gains')], holds: (n) => order(n)[1]?.id === b.id };

    if (now.distanceMeters >= 1200 && remaining < now.distanceMeters / 2 && remaining > now.distanceMeters / 2 - 120 && this.fresh(now, 'halfway', 999)) return { rank: ROUTINE, says: [this.say('halfway')] };
    // Every other thing he says is what he makes of the race
    if (now.raceTimeSec > 9 && !this.reading) {
      const seen = this.read(now, field, remaining);
      if (seen) {
        this.reading = true;
        return seen;
      }
    }
    this.reading = false;

    const part = this.round;
    this.round = (part + 1) % 4;
    if (part === COLOUR && remaining > 650) {
      const spread = a.distance - field[field.length - 1].distance;
      const { shape } = now;
      const id: PhraseId =
        shape === 'breakaway' && gap > 4 ? 'away' : shape === 'hot' ? 'fast' : shape === 'crawl' ? 'crawling' : spread < 11 ? 'bunched' : spread > 26 ? 'strung' : 'steady';
      if (this.fresh(now, id, 40)) return { rank: ROUTINE, says: [this.say(id)] };
      if (remaining > 800 && this.town && this.fresh(now, 'town', 999)) return { rank: ROUTINE, says: [this.ofTown(this.town)] };
      if (this.fresh(now, 'hoofbeat', 999)) return { rank: ROUTINE, says: [this.say('hoofbeat')] };
      if (remaining > 800 && this.fresh(now, 'joke', 999)) return { rank: ROUTINE, says: [this.say('joke')] };
    }
    if (part === BACK) {
      // The player's own horse is not forgotten when it runs behind the first four
      const own = field.find((h) => h.isPlayer);
      if (own && own.rank > 4 && own.blockedAhead) return { rank: ROUTINE, says: [this.the(own, 'boxed')] };
      const back = own && own.rank > 4 ? own : field[4 + (Math.floor(now.raceTimeSec) % Math.max(1, Math.min(3, field.length - 4)))];
      if (back && this.fresh(now, `back ${back.id}`, 20)) return { rank: ROUTINE, says: [this.the(back, 'back')], holds: (n) => (n.horses.find((h) => h.id === back.id)?.rank ?? 0) > 4 };
    }
    const chasers = part === CHASERS && field.length > 2;
    const front: CallId = this.fresh(now, 'lead', 12) ? 'lead' : 'pace';
    const places: [number, CallId][] = chasers ? [[3, 'third'], [4, 'fourth']] : [[1, front], [2, 'second']];
    const there = (n: RaceMoment) => places.map(([rank]) => order(n)[rank - 1]?.id).join();
    const start = there(now);
    const lengths = gap / LENGTH_METERS;
    const margin: PhraseId | null = chasers ? null : lengths > 4 ? 'gap_many' : lengths > 1.6 && lengths < 2.5 ? 'gap_two' : lengths > 0.75 && lengths < 1.3 ? 'gap_one' : null;
    const says = places.map(([rank, id]) => this.at(rank, id));
    if (margin && this.fresh(now, margin, 30)) says.push(this.say(margin));
    return { rank: ROUTINE, says, holds: (n) => there(n) === start };
  }

  private reading = false;
  /** What an old hand sees from the stand: who goes the long way round, who is sheltered, whose breath will not last. */
  private read(now: RaceMoment, field: HorseSimState[], remaining: number): Call | null {
    const [a, b] = field;
    const gap = a.distance - b.distance;
    const front = field.slice(0, 6);
    const bending = Math.abs(a.curvature) > 0.002;
    const { shape } = now;
    const then = this.trail[Math.max(0, this.trail.length - 5)];
    const won = (h: HorseSimState) => (then?.gaps.get(h.id) ?? 0) - (a.distance - h.distance);
    /** Breath left against the way left: 1 is an even share. */
    const share = (h: HorseSimState) => h.stamina / 100 / Math.max(0.1, remaining / now.distanceMeters);
    const middle = [...field].map(share).sort((x, y) => x - y)[field.length >> 1];
    const of = (h: HorseSimState | undefined, id: CallId, seconds: number, still?: (h: HorseSimState) => boolean): Call | null =>
      h && now.raceTimeSec - (this.saidAt.get(id) ?? -999) >= seconds && this.fresh(now, `seen ${h.id}`, 11) && this.fresh(now, id, seconds)
        ? { rank: ROUTINE, says: [this.the(h, id)], holds: (n) => (still ? n.horses.some((o) => o.id === h.id && still(o)) : true) }
        : null;
    const remark = (id: PhraseId, when: boolean, seconds: number): Call | null => (when && this.fresh(now, id, seconds) ? { rank: ROUTINE, says: [this.say(id)] } : null);
    // The player's own horse first, if there is a choice
    const pick = (fits: (h: HorseSimState) => boolean) => front.find((h) => h.isPlayer && fits(h)) ?? front.find(fits);

    return (
      of(pick((h) => h.rank <= 4 && share(h) < Math.min(0.72, middle * 0.82)), 'spent', 24) ??
      (bending ? of(pick((h) => h.lane > 3.6), 'wide', 26, (h) => h.lane > 3) : null) ??
      of(pick((h) => h.rank > 1 && h.rank < 5 && a.distance - h.distance < 8 && won(h) > 1.1), 'danger', 20) ??
      remark('crowded_rail', bending && field.filter((h) => h.lane < 1.6 && a.distance - h.distance < 9).length >= 4, 60) ??
      of(pick((h) => h.rank > 1 && h.ride.shelter > 2.5), 'shelter', 26, (h) => h.draftingActive) ??
      (gap < 1 ? of(a, 'pressed', 28, (h) => h.rank === 1) : gap > 2 && share(a) > middle ? of(a, 'easy', 34, (h) => h.rank === 1) : null) ??
      remark('hot_front', shape === 'hot' && remaining < now.distanceMeters * 0.6 && share(a) < middle, 999) ??
      remark('slow_front', shape === 'crawl' && remaining < now.distanceMeters * 0.6, 999) ??
      (bending ? of(pick((h) => h.lane < 0.5 && h.rank < 6), 'rail', 34, (h) => h.lane < 1) : null) ??
      remark('same_order', now.raceTimeSec - this.settled.since > 11, 45) ??
      of(field.find((h) => h.rank > 4 && h.profile.style === 'closer' && share(h) > middle * 1.05), 'patient', 40, (h) => h.rank > 3)
    );
  }

  /** Whether this has not been said for so many seconds; from now on it has. */
  private fresh(now: RaceMoment, what: string, seconds: number): boolean {
    if (now.raceTimeSec - (this.saidAt.get(what) ?? -999) < seconds) return false;
    this.saidAt.set(what, now.raceTimeSec);
    return true;
  }

  /** The last furlongs as a story: who comes, who holds on, who tires. The order itself is hardly mentioned. */
  private stretch(now: RaceMoment, field: HorseSimState[], remaining: number): Call | null {
    const [a, b, c] = field;
    const gap = a.distance - b.distance;
    const then = this.trail[Math.max(0, this.trail.length - 4)];
    const behind = (h: HorseSimState) => a.distance - h.distance;
    /** Metres won back from the leader within the last three seconds. */
    const won = (h: HorseSimState) => (then?.gaps.get(h.id) ?? 0) - behind(h);
    const line = (...says: Sentence[]): Call => ({ rank: ROUTINE, says });

    const chaser = field
      .slice(1, 6)
      .filter((h) => behind(h) < 9 && won(h) > 0.5)
      .sort((x, y) => won(y) - behind(y) * 0.15 - (won(x) - behind(x) * 0.15))[0];
    if (chaser && this.fresh(now, `chaser ${chaser.id}`, 6)) {
      const beside = chaser.lane - a.lane;
      const way: CallId = beside > 1.3 && this.fresh(now, 'outside', 9) ? 'outside' : beside < -1.3 && this.fresh(now, 'inside', 9) ? 'inside' : 'comes';
      return line(this.the(chaser, way));
    }
    // One that had dropped back and comes again
    const again = field.slice(1, 4).find((h) => behind(h) < 4 && h.ride.surge > 0 && won(h) > 0.1);
    if (again && this.fresh(now, 'digs', 16)) return line(this.the(again, 'digs_in'));
    const whipped = field.slice(0, 5).find((h) => now.raceTimeSec - (this.whips.get(h.id)?.at ?? -99) < 1.6 && won(h) > 0.15);
    if (whipped && this.fresh(now, 'whip', 11)) return line(this.the(whipped, 'whip'));
    if (c && behind(c) < 1.1 && this.fresh(now, 'three', 99)) return line(this.say('three_abreast'));
    if (remaining > 90 && field.slice(3).filter((h) => behind(h) < 14 && won(h) > 0.8).length >= 2 && this.fresh(now, 'rush', 99)) return line(this.say('late_rush'));
    if (gap < 1 && this.fresh(now, 'duel', 7)) {
      // Close enough to the post to wonder aloud
      const wonder = remaining < 260 && this.fresh(now, 'ask', 99);
      return line(this.say('duel'), ...(wonder ? [this.the(a, 'ask', true), this.the(b, 'or', true)] : []));
    }
    if (remaining < 130 && this.fresh(now, 'line', 99)) return line(this.say('line'));
    if (gap < 3 && won(b) > 0.2 && this.fresh(now, 'shrinking', 9)) return line(this.say('shrinking'));
    if (gap < 3 && this.fresh(now, 'holds', 9)) return line(this.the(a, 'holds'));
    if (gap > 2 * LENGTH_METERS && won(b) < 0.3 && this.fresh(now, 'alone', 14)) return line(this.the(a, 'alone'));
    const tired = field.slice(1, 7).find((h) => (then?.ranks.get(h.id) ?? 9) <= 3 && won(h) < -1);
    if (tired && this.fresh(now, 'fades', 8)) return line(this.the(tired, 'fades'));
    if (c && behind(c) < 5 && this.fresh(now, 'open', 99)) return line(this.say('open_race'));
    if (this.fresh(now, 'crowd', 14)) return line(this.say('crowd'));
    return null;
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

/** What a clip says. */
function inWords(lang: AnnouncerLanguage, { pack, key }: Clip, horses: readonly HorseSimState[], byRider: boolean): string | null {
  if (key === STALL) return null;
  if (isCall(key)) {
    const h = horses.find((o) => pack === packOfHorse(nameOf(o)) || pack === packOfNumber(numberOf(o)));
    return h ? callText(lang, key, byRider ? h.profile.name : nameOf(h)) : null;
  }
  const [id, wording, which] = key.split('.');
  if (id === 'town') return TOWNS[wording]?.[lang][Number(which)] ?? null;
  return PHRASES[id as PhraseId]?.[lang][Number(wording)] ?? null;
}

function order(now: RaceMoment): HorseSimState[] {
  return [...now.horses].sort((a, b) => a.rank - b.rank);
}

const numberOf = (h: HorseSimState) => h.saddleNumber ?? h.gateNumber + 1;
const nameOf = (h: HorseSimState) => h.profile.fullName ?? h.profile.name;
