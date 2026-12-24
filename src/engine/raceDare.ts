import { HorseSimState, RaceResultSummary } from '../types/game';

/** A challenge a rival rider throws over from the next stall: a small side goal with a small prize. */
export interface RaceDare {
  kind: 'beat' | 'late' | 'clean' | 'podium';
  from: string;
  rivalId: string;
  says: string;
  text: string;
  reward: number;
}

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

export function makeDare(horses: readonly HorseSimState[]): RaceDare | null {
  const rivals = horses.filter((h) => !h.isPlayer);
  if (rivals.length === 0) return null;
  const rival = pick(rivals);
  const base = { from: rival.jockey.name, rivalId: rival.id };
  const at = rival.profile.name;
  return pick<RaceDare>([
    { ...base, kind: 'beat', reward: 25, says: pick(['Beni geçersen çaylar benden!', 'Arkamda kalırsan üzülme, alışırsın!', 'Bugün tozumu yutmaya hazır mısın?']), text: `${at} atını geride bırak` },
    { ...base, kind: 'late', reward: 35, says: pick(['Son düzlükte uyuyorsun diyorlar!', 'Son 400 metre benim, sen seyret!']), text: 'Son 400 metrede 2 at geç' },
    { ...base, kind: 'clean', reward: 20, says: pick(['Sen kırbaçsız gidemezsin!', 'O kırbaç bir gün seni şikâyet edecek!']), text: 'Kırbaç cezası almadan ilk 5’e gir' },
    { ...base, kind: 'podium', reward: 30, says: pick(['Kürsüde yer kalmadı, haberin olsun!', 'Kürsü yüksek, başın döner!']), text: 'İlk 3’e gir' },
  ]);
}

export function settleDare(dare: RaceDare, r: RaceResultSummary): NonNullable<RaceResultSummary['dare']> {
  const rival = r.standings.find((s) => s.id === dare.rivalId);
  const won =
    dare.kind === 'beat' ? r.playerRank < (rival?.rank ?? 99)
    : dare.kind === 'late' ? (r.passedInLast400 ?? 0) >= 2
    : dare.kind === 'clean' ? (r.drivingReport?.whipFouls ?? 0) === 0 && r.playerRank <= 5
    : r.playerRank <= 3;
  return { text: dare.text, from: dare.from, reward: dare.reward, won };
}
