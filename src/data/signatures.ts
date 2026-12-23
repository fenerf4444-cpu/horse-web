import { HorseSimState, RunningStyle } from '../types/game';

export interface SignatureContext {
  remaining: number;
  progress: number;
  /** Rivals within half a length either side. */
  company: number;
}

/** One-off surge that shows what makes this horse special. Everyone in the race has one, rivals included. */
export interface HorseSignature {
  name: string;
  /** How the player brings it out, one short sentence. */
  how: string;
  /** What the horse says when it kicks in. */
  shout: string;
  when: (h: HorseSimState, c: SignatureContext) => boolean;
  /** Extra km/h asked of the horse while it lasts. */
  gain: number;
  seconds: number;
  /** Stamina given back at the start. */
  breath?: number;
}

const SIGNATURES: Record<string, HorseSignature> = {
  bold_pilot: {
    name: 'Fırtına Finişi',
    how: 'Son 400 metreye arkadan girersen uçuşa geçer.',
    shout: 'Yer açın, son düzlük benim!',
    when: (h, c) => c.remaining < 400 && (h.rank >= 3 || c.remaining < 200),
    gain: 2.5, seconds: 4,
  },
  karayel: {
    name: 'Vites Değiştirme',
    how: 'Arkadan izler, son 350 metrede önü açılınca bir anda hızlanır.',
    shout: 'Şimdi vites değiştiriyorum!',
    when: (h, c) => c.remaining < 350 && (!h.blockedAhead || c.remaining < 160),
    gain: 2.6, seconds: 3.8,
  },
  turbo: {
    name: 'Turbo Modu',
    how: 'Tempo tutmuşken kamçı vurunca ikinci vitese geçer.',
    shout: 'Turbo açıldı, tutunun!',
    when: (h, c) => c.progress > 0.2 && h.sprint.activeBoostRemaining > 0 && h.rhythm.bonusRemaining > 0.5,
    gain: 2.2, seconds: 3.6,
  },
  kafkasli: {
    name: 'Demir Ciğer',
    how: 'Gücü yarıya inince ikinci nefesi gelir.',
    shout: 'Ben daha yeni ısındım!',
    when: (h) => h.stamina < 48,
    gain: 1.5, seconds: 4, breath: 10,
  },
  ribella: {
    name: 'Viraj Dansı',
    how: 'Yarışın ikinci yarısında viraja önü açık girince hızlanır.',
    shout: 'Viraj dediğin böyle alınır!',
    when: (h, c) => c.progress > 0.35 && !h.blockedAhead && (h.curvature > 0 || c.remaining < 260),
    gain: 2.1, seconds: 4.4,
  },
  yavuzstar: {
    name: 'Omuz Savaşçısı',
    how: 'Rakibiyle yan yana kalınca hırslanır.',
    shout: 'Omuz omuza mı? Bayılırım!',
    when: (_h, c) => c.progress > 0.35 && c.company > 0,
    gain: 2.2, seconds: 3.8,
  },
  hizlibatur: {
    name: 'Roket Ateşleme',
    how: 'İkinci kamçıda roket gibi patlar.',
    shout: 'Üç, iki, bir... ateş!',
    when: (h, c) => c.progress > 0.25 && h.sprint.totalUsed >= 2 && h.sprint.activeBoostRemaining > 0,
    gain: 3, seconds: 2.9,
  },
  ayabakan: {
    name: 'Hayalet Geçiş',
    how: 'Rakibin rüzgâr altında bekle, sonra yanından süzül.',
    shout: 'Beni gördünüz mü? Göremezsiniz!',
    when: (h, c) => c.progress > 0.3 && h.draftingActive,
    gain: 2.3, seconds: 3.8,
  },
  long_runner: {
    name: 'Bitmeyen Nefes',
    how: 'Son 600 metrede temposunu hiç düşürmez.',
    shout: 'Yoruldunuz mu? Ben yorulmadım.',
    when: (_h, c) => c.remaining < 600,
    gain: 1.7, seconds: 5, breath: 6,
  },
  piano_sonata: {
    name: 'Kusursuz Beste',
    how: 'Tempoyu tutturup akışa girince müziği başlar.',
    shout: 'Bu parça benim bestem!',
    when: (h, c) => c.progress > 0.2 && (h.pace.revolution || c.remaining < 240),
    gain: 2.3, seconds: 3.8,
  },
  sahbatur: {
    name: 'Altın Yele',
    how: 'Yarışın ikinci yarısında liderken bayrağı bırakmaz.',
    shout: 'Yeleme bakın, arkasından!',
    when: (h, c) => c.progress > 0.5 && (h.rank === 1 || c.remaining < 260),
    gain: 2.1, seconds: 4,
  },
  bosphorus_star: {
    name: 'Boğaz Akıntısı',
    how: 'Son düzlükte dış kulvara çık, önü açılsın.',
    shout: 'Akıntıya kapılan geride kalır!',
    when: (h, c) => c.remaining < 480 && (h.lane > 2 || c.remaining < 220),
    gain: 2.4, seconds: 3.9,
  },
};

const BY_STYLE: Record<RunningStyle, HorseSignature> = {
  front_runner: { ...SIGNATURES.sahbatur, name: 'Kaçış Ustası', shout: 'Öndeysem önde kalırım!' },
  closer: { ...SIGNATURES.bold_pilot, name: 'Son Atak', shout: 'Şimdi sıra bende!' },
  stalker: { ...SIGNATURES.ayabakan, name: 'Pusu', shout: 'Pusudan çıkıyorum!' },
  balanced: { ...SIGNATURES.long_runner, name: 'Sağlam Tempo', shout: 'Tempo bende, merak etmeyin.' },
};

export function signatureOf(horse: { id: string; style: RunningStyle }): HorseSignature {
  return SIGNATURES[horse.id] ?? BY_STYLE[horse.style] ?? BY_STYLE.balanced;
}
