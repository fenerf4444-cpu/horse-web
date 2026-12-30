import { WALK_STRIDE_METERS } from './walkGait';
import { HorseSimState } from '../types/game';
import { PhraseId, PHRASES } from './announcer/phrases';
import { MOOD_WORDS } from './raceDay';
import { outOf100, shownRating } from './raceRating';
import { TrackGeometryEngine } from './TrackGeometryEngine';

/** The card shown beside the horse that is being presented. */
export interface ParadeCard {
  place: number;
  total: number;
  number: number;
  name: string;
  jockey: string;
  colors: [string, string];
  isPlayer: boolean;
  /** What it is worth in this race, out of 100. */
  rating: number;
  /** Whether nobody in the field is rated higher. */
  best: boolean;
  skills: { label: string; value: number }[];
  /** How it feels today, in a word or two. */
  mood: string;
}

const WALK_KMH = 6.2;
/** Each horse comes on this far before the post, in front of the stands. */
const ENTRY_METERS = 22;
const LANE = 3;
/** Seconds a horse is on at least, and at most when the caller has a lot to say about it. */
const SHORTEST = 2.3;
const SHORTEST_BIG_FIELD = 1.8;
const LONGEST = 9;
const WELCOME = 14;
const BIG_FIELD = 10;

/** A field is presented once; whoever runs the same race again has seen it. */
let shown = '';

/** Before the race the horses walk past the stands one at a time, as on television. */
export class Parade {
  private at = -1;
  private time = 0;
  private readonly order: HorseSimState[];
  private readonly top: number;
  private readonly said = new Map<PhraseId, number>();

  /** Null when this field has just been presented. */
  static of(field: readonly HorseSimState[], race: string, track: TrackGeometryEngine, distanceMeters: number): Parade | null {
    const id = `${race}|${field.map((h) => h.id).join()}`;
    if (id === shown) return null;
    return new Parade(id, field, track, distanceMeters);
  }

  private constructor(private readonly id: string, field: readonly HorseSimState[], private readonly track: TrackGeometryEngine, private readonly distanceMeters: number) {
    this.order = [...field].sort((a, b) => numberOf(a) - numberOf(b));
    this.top = Math.max(...field.map(shownRating));
  }

  get horse(): HorseSimState | undefined {
    return this.order[this.at];
  }
  get done(): boolean {
    return this.at >= this.order.length;
  }

  /**
   * What the caller says about the horse. What really matters today comes first: a trip or a ground that does not suit it,
   * an outsider with something up its sleeve. Otherwise its mood, its strength, its place in the race and its rider take
   * turns. Nothing is said more often than there are wordings of it.
   */
  remark(): PhraseId | null {
    const h = this.horse;
    if (!h || (this.order.length > BIG_FIELD && this.at % 2 && !h.isPlayer)) return null;
    const mood = h.day && (`d_${h.day.mood}` as const);
    const topics: PhraseId[] = mood ? [mood, strengthOf(h, this.top), mood, h.profile.style, mood, 'jockey'] : [strengthOf(h, this.top), h.profile.style, 'jockey'];
    const turn = this.at % topics.length;
    const wishes: PhraseId[] = [...topics.slice(turn), ...topics.slice(0, turn)];
    if (shownRating(h) === this.top) wishes.unshift('r_best');
    const fact = factOf(h, this.distanceMeters);
    if (fact) wishes.unshift(fact);
    // The rider's own horse: what to know about it today, or simply whose it is
    if (h.isPlayer) wishes.unshift(...(mood && this.at % 2 ? [fact ?? mood] : []), 'yours');
    const id = wishes.find((w) => (this.said.get(w) ?? 0) < PHRASES[w].tr.length);
    if (!id) return null;
    this.said.set(id, (this.said.get(id) ?? 0) + 1);
    return id;
  }

  next() {
    shown = this.id;
    this.at += 1;
    this.time = 0;
  }

  /** Returns true when a new horse comes on. */
  advance(dt: number, stillTalking: boolean): boolean {
    this.time += dt;
    // He finishes his welcome first
    if (this.at < 0 && stillTalking && this.time < WELCOME) return false;
    const enough = this.time >= (this.order.length > BIG_FIELD ? SHORTEST_BIG_FIELD : SHORTEST);
    if (this.at >= 0 && (!enough || (stillTalking && this.time < LONGEST))) return false;
    this.next();
    return !this.done;
  }

  /** Puts the horse of the moment in front of the stands; the next live picture puts it back into its stall. */
  pose() {
    const h = this.horse;
    if (!h) return;
    const speed = WALK_KMH / 3.6;
    const spot = this.track.sampleHorsePosition(this.distanceMeters - ENTRY_METERS + this.time * speed, LANE);
    h.worldX = spot.x;
    h.worldY = spot.y;
    h.worldZ = spot.z;
    h.headingRad = spot.headingRad;
    h.curvature = 0;
    h.speedMs = speed;
    h.speedKmh = WALK_KMH;
    h.jockeyLean = 0.12;
    h.stridePhase = ((this.time * speed) / WALK_STRIDE_METERS) % 1;
    h.animState = 'cooldown';
  }

  card(): ParadeCard | null {
    const h = this.horse;
    if (!h) return null;
    const s = h.effectiveStats;
    const rating = shownRating(h);
    return {
      place: this.at + 1,
      total: this.order.length,
      number: numberOf(h),
      name: h.profile.name,
      jockey: h.jockey.name,
      colors: [h.jockey.silkPrimary, h.jockey.sleeveColor ?? h.jockey.silkSecondary],
      isPlayer: h.isPlayer,
      rating,
      best: rating === this.top,
      mood: h.day ? MOOD_WORDS[h.day.mood] : '',
      skills: [
        { label: 'Hız', value: s.speed },
        { label: 'Dayanıklılık', value: s.stamina },
        { label: 'Çıkış', value: s.acceleration },
        { label: 'Son düzlük', value: (s.sprint + h.profile.traits.finalStretch) / 2 },
      ].map((k) => ({ label: k.label, value: outOf100(k.value) })),
    };
  }
}

const numberOf = (h: HorseSimState) => h.saddleNumber ?? h.gateNumber + 1;

/** The one thing about today that everybody should know, if there is one. */
function factOf(h: HorseSimState, meters: number): PhraseId | null {
  const { day, profile } = h;
  if (!day) return null;
  if (day.surprise) return 'd_surprise';
  if (day.ground < 0) return 'd_ground';
  const [min, max] = profile.preferredDistances;
  if (meters < min - 50) return 'd_short';
  if (meters > max + 50) return 'd_long';
  return day.trip > 0.55 ? 'd_trip' : null;
}

function strengthOf(h: HorseSimState, top: number): PhraseId {
  const s = h.effectiveStats;
  const best = Math.max(s.speed, s.stamina, s.sprint, s.acceleration);
  if (best >= 80 && best === s.acceleration) return 'r_quick';
  if (best >= 80 && best === s.stamina) return 'r_deep';
  if (best >= 80 && best === s.sprint) return 'r_finish';
  const behind = top - shownRating(h);
  return behind < 14 ? 'r_strong' : behind < 32 ? 'r_fair' : 'r_weak';
}
