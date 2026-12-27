import { HorseSimState, RideAdvice, RunningStyle, TempoStep } from '../types/game';
import { breathDue, driveReserve } from './pacing';

/** Where in the field a horse is ridden before the straight. Each plan is the way of going of one leg type. */
export const PLANS: Record<RunningStyle, { label: string; how: string }> = {
  front_runner: { label: 'Önde git', how: 'Erken öne geç, tempoyu sen belirle.' },
  stalker: { label: 'Önde takip', how: 'Liderin hemen arkasında kal, düzlükte geç.' },
  balanced: { label: 'Grup içinde takip', how: 'Grubun ortasında siper al, viraj çıkışında açıl.' },
  closer: { label: 'Geride takip', how: 'Arkada nefes biriktir, son düzlükte dıştan gel.' },
};

/** What suits each horse, its own way of running first. */
const SUITS: Record<RunningStyle, RunningStyle[]> = {
  front_runner: ['front_runner', 'stalker'],
  stalker: ['stalker', 'front_runner', 'balanced'],
  balanced: ['balanced', 'stalker', 'closer'],
  closer: ['closer', 'balanced'],
};
export const plansFor = (style: RunningStyle): RunningStyle[] => SUITS[style];

/** First and last place the plan is happy with. */
export function placesOf(plan: RunningStyle, field: number): [number, number] {
  switch (plan) {
    case 'front_runner': return [1, Math.min(2, field)];
    case 'stalker': return [Math.min(2, field), Math.max(2, Math.round(field * 0.42))];
    case 'balanced': return [Math.max(1, Math.round(field * 0.35)), Math.max(2, Math.round(field * 0.7))];
    case 'closer': return [Math.max(1, Math.round(field * 0.55)), field];
  }
}

/** In a long race a wise rider takes a pull: from which distance on, metres from the start, and for how long. */
const LONG_METERS = 2200;
const SETTLED_METERS = 600;
const BREATHER_METERS = 110;
/** Seconds one piece of advice stands at least, so that it can be followed. */
const STANDS_SEC = 2.2;
/** Seconds of good riding until the horse trusts its rider completely, and of bad riding until it stops. */
const TRUST_SEC = 22;
const DOUBT_SEC = 30;

function counsel(h: HorseSimState, field: number, metres: number, stretchMeters: number, now: TempoStep): RideAdvice {
  const left = metres - h.distance;
  if (h.ride.burnout) return { step: 'hold', why: 'spent' };
  if (h.pace.stretch) return driveReserve(h.stamina, left) > (now === 'all' ? 1.0 : 1) ? { step: 'all', why: 'home' } : { step: 'push', why: 'save' };
  const spare = h.stamina - breathDue(left, metres, stretchMeters);
  if (spare < (now === 'hold' ? -1 : -7)) return { step: 'hold', why: 'breath' };
  // Once the field has settled the horse is given a breather, long before anybody asks a question
  if (metres >= LONG_METERS && h.distance > SETTLED_METERS && h.distance < SETTLED_METERS + BREATHER_METERS && left > stretchMeters + 250) return { step: 'hold', why: 'breath' };
  const [first, last] = placesOf(h.ride.plan, field);
  if (h.rank > last && spare > (now === 'push' ? 0 : 3) && !h.blockedAhead) return { step: 'push', why: 'behind' };
  return { step: 'cruise', why: h.rank < first ? 'ahead' : h.rank > last ? 'behind' : 'there' };
}

/** Whether a horse could move over to this lane without riding into anyone. */
const open = (h: HorseSimState, field: readonly HorseSimState[], lane: number) =>
  !field.some((o) => o !== h && !o.finished && Math.abs(o.lane - lane) < 0.95 && o.distance - h.distance > -3 && o.distance - h.distance < 7);

/** -1 towards the rail, 1 away from it, 0 to stay: round a horse in the way, otherwise the shortest way home. */
function wayOut(h: HorseSimState, field: readonly HorseSimState[], lanes: number): -1 | 0 | 1 {
  if (h.blockedAhead || (h.pace.stretch && !open(h, field, h.lane))) {
    if (h.lane + 1.1 < lanes - 1 && open(h, field, h.lane + 1.1)) return 1;
    return h.lane >= 1.1 && open(h, field, h.lane - 1.1) ? -1 : 0;
  }
  return !h.pace.stretch && h.lane > 1 && open(h, field, h.lane - 1) ? -1 : 0;
}

/**
 * What an old hand would do now: the tempo to ask for. Advice is worth following, because the horse comes to trust a rider
 * who does (`trust`), saves breath for him and gives a little more in the straight.
 */
export function guide(h: HorseSimState, dt: number, field: readonly HorseSimState[], lanes: number, metres: number, stretchMeters: number, following: boolean) {
  const r = h.ride;
  r.adviceFor += dt;
  const next = counsel(h, field.length, metres, stretchMeters, r.advice.step);
  r.way = wayOut(h, field, lanes);
  const urgent = next.why === 'spent' || (h.pace.stretch && r.advice.why !== 'home' && r.advice.why !== 'save');
  if (next.step === r.advice.step) r.advice = next;
  else if (r.adviceFor > STANDS_SEC || urgent) {
    r.advice = next;
    r.adviceFor = 0;
  }
  // A new word needs a moment to reach the thumb
  const kept = following || r.adviceFor < 1.4;
  r.trust = Math.max(0, Math.min(1, r.trust + (kept ? dt / TRUST_SEC : -dt / DOUBT_SEC)));
}
