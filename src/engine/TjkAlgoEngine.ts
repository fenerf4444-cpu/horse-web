import { silkIdOf } from './silkImage';
import {
  JockeyLicenseTier,
  TjkComputedRunner,
  TjkHorseEntry,
  TjkRaceEntry,
  TjkRaceRewardSummary,
  TjkRunningStyle,
  TjkSaveState,
} from '../types/tjk';
import { HorseProfile, JockeyProfile, SurfaceType } from '../types/game';
import { JOCKEYS } from '../data/roster';
import { programmePoints } from './raceRating';

export const JOCKEY_LICENSES: JockeyLicenseTier[] = [
  {
    level: 1,
    title: 'Çırak',
    minWins: 0,
    minXp: 0,
    minPct: 0,
    maxPct: 45,
    allowedGroupsLabel: 'Maiden · Şartlı · Handikap 13–14',
    tempoToleranceBonus: 0,
    badgeColor: '#94a3b8',
    description: 'Alt yarı güç dilimindeki bineklerle tecrübe kazan ve ilk zaferlerini topla.',
  },
  {
    level: 2,
    title: 'Stajyer',
    minWins: 2,
    minXp: 1200,
    minPct: 0,
    maxPct: 65,
    allowedGroupsLabel: '+ Handikap 15–16 · KV-6',
    tempoToleranceBonus: 0.04,
    badgeColor: '#38bdf8',
    description: 'Orta grup safkanların kapısı açılır; ritim toleransı +%4 artar.',
  },
  {
    level: 3,
    title: 'Jokey',
    minWins: 6,
    minXp: 3500,
    minPct: 10,
    maxPct: 85,
    allowedGroupsLabel: '+ KV-7 / KV-8 · Açık-3',
    tempoToleranceBonus: 0.08,
    badgeColor: '#10b981',
    description: 'Plase ve sürpriz potansiyeli yüksek güçlü bineklerde söz sahibi olursun.',
  },
  {
    level: 4,
    title: 'Usta',
    minWins: 14,
    minXp: 8500,
    minPct: 20,
    maxPct: 96,
    allowedGroupsLabel: '+ Grup 2 · Grup 3 Koşuları',
    tempoToleranceBonus: 0.12,
    badgeColor: '#a855f7',
    description: 'Grup koşularında ana favorilerin hemen yanındaki elit binekler açılır.',
  },
  {
    level: 5,
    title: 'Şampiyon',
    minWins: 25,
    minXp: 16000,
    minPct: 0,
    maxPct: 100,
    allowedGroupsLabel: 'Tüm Gruplar · Grup 1 & Derbiler',
    tempoToleranceBonus: 0.16,
    badgeColor: '#f59e0b',
    description: 'Sınırsız lisans: Gazi, Enternasyonal ve tüm G1 favorileri emrinde.',
  },
];

export const DEFAULT_TJK_SAVE: TjkSaveState = {
  xp: 0,
  pts: 0,
  wins: 0,
  races: 0,
  streak: 0,
  bestStreak: 0,
  surpriseWins: 0,
  lastDate: '',
};

export function getJockeyLicense(state?: Partial<TjkSaveState> | null): JockeyLicenseTier {
  const wins = state?.wins ?? 0;
  const xp = state?.xp ?? 0;
  let current = JOCKEY_LICENSES[0];
  for (const tier of JOCKEY_LICENSES) {
    if (wins >= tier.minWins && xp >= tier.minXp) {
      current = tier;
    }
  }
  return current;
}

export function getNextLicenseProgress(state?: Partial<TjkSaveState> | null): {
  current: JockeyLicenseTier;
  next: JockeyLicenseTier | null;
  winsNeeded: number;
  xpNeeded: number;
  progressPct: number;
} {
  const wins = state?.wins ?? 0;
  const xp = state?.xp ?? 0;
  const current = getJockeyLicense(state);
  const next = JOCKEY_LICENSES.find((t) => t.level === current.level + 1) ?? null;
  if (!next) {
    return { current, next: null, winsNeeded: 0, xpNeeded: 0, progressPct: 100 };
  }
  const winSpan = Math.max(1, next.minWins - current.minWins);
  const xpSpan = Math.max(1, next.minXp - current.minXp);
  const winRatio = Math.min(1, Math.max(0, (wins - current.minWins) / winSpan));
  const xpRatio = Math.min(1, Math.max(0, (xp - current.minXp) / xpSpan));
  const progressPct = Math.round(((winRatio + xpRatio) * 0.5) * 100);
  return {
    current,
    next,
    winsNeeded: Math.max(0, next.minWins - wins),
    xpNeeded: Math.max(0, next.minXp - xp),
    progressPct,
  };
}

/**
 * Weights of the form model, used only while the pool has no numbers yet. Fitted on 475 official results (13-26 December 2026);
 * weight, draw, days off and the last 20 runs told nothing beyond these.
 */
const FORM_W = { form: 0.05, last: 0.25, hp: 0.39 } as const;

const TOP_JOCKEY_RATING: Record<string, number> = {
  'HALİS KARATAŞ': 98,
  'H.KARATAŞ': 98,
  'AHMET ÇELİK': 96,
  'A.ÇELİK': 96,
  'GÖKHAN KOCAKAYA': 95,
  'G.KOCAKAYA': 95,
  'ÖZCAN YILDIRIM': 93,
  'Ö.YILDIRIM': 93,
  'AYHAN KURŞUN': 92,
  'A.KURŞUN': 92,
  'VEDAT ABİŞ': 93,
  'V.ABİŞ': 93,
  'AKIN SÖZEN': 91,
  'A.SÖZEN': 91,
  'MÜSLÜM ÇELİK': 91,
  'M.ÇELİK': 91,
  'MEHMET KAYA': 90,
  'M.KAYA': 90,
  'NEVZAT AVCİ': 88,
  'N.AVCİ': 88,
  'GÖRKEM ÖZÇELİK': 89,
  'G.ÖZÇELİK': 89,
  'SELİM KAYA': 92,
  'S.KAYA': 92,
  'TOLGA YILDIZ': 87,
  'T.YILDIZ': 87,
  'KADİR TOKAÇOĞLU': 88,
  'K.TOKAÇOĞLU': 88,
  'ALİ KAÇMAZ': 86,
  'MERTCAN ÇELİK': 87,
  'SADETTİN BOYRAZ': 89,
  'S.BOYRAZ': 89,
  'MEHMET AKYAVUZ': 88,
  'M.AKYAVUZ': 88,
  'FERİT YARDIMCI': 88,
  'F.YARDIMCI': 88,
  'HİŞMAN ÇİZİK': 89,
  'H.ÇİZİK': 89,
  'MUSTAFA ÇİÇEK': 87,
  'M.ÇİÇEK': 87,
};

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Finishing places of the last runs, newest first. TJK writes them oldest first as surface letter and place, 0 for tenth or worse. */
function lastRuns(last6: string): { place: number; surface: SurfaceType | null }[] {
  const runs = [...last6.toUpperCase().matchAll(/([ÇCKS])?\s*-?(\d)/g)].slice(-6).map((m) => ({
    place: m[2] === '0' ? 10 : Number(m[2]),
    surface: m[1] === 'K' ? ('dirt' as const) : m[1] === 'S' ? ('synthetic' as const) : m[1] ? ('turf' as const) : null,
  }));
  return runs.reverse();
}

const placeScore = (place: number) => [1, 0.74, 0.54, 0.38, 0.24, 0.14][place - 1] ?? 0.06;

function formOf(last6: string): { form: number; last: number } | null {
  const runs = lastRuns(last6);
  if (runs.length === 0) return null;
  const weights = [1.6, 1.35, 1.15, 1, 0.85, 0.7];
  const total = runs.reduce((s, _, i) => s + weights[i], 0);
  return { form: runs.reduce((s, r, i) => s + placeScore(r.place) * weights[i], 0) / total, last: placeScore(runs[0].place) };
}

/** Judged on the full name, before it is shortened for the screen. */
export function jockeyRating(jockeyName: string): number {
  const upper = jockeyName.trim().toUpperCase();
  if (!upper) return 80;
  if (TOP_JOCKEY_RATING[upper]) return TOP_JOCKEY_RATING[upper];
  for (const [k, v] of Object.entries(TOP_JOCKEY_RATING)) {
    if (upper.includes(k) || k.includes(upper)) return v;
  }
  return 80;
}

/** Going a horse has shown it can run on. With nothing in the book it gets the benefit of the doubt. */
function getPreferredSurfacesForRunner(horse: TjkHorseEntry, raceSurface: SurfaceType): SurfaceType[] {
  const runs = lastRuns(horse.last6).filter((r) => r.surface);
  const liked = [...new Set(runs.filter((r) => r.place <= 4).map((r) => r.surface as SurfaceType))];
  const triedHere = runs.some((r) => r.surface === raceSurface);
  return liked.includes(raceSurface) || triedHere && liked.length > 0 ? liked : [raceSurface, ...liked];
}

function deriveRunningStyle(horse: TjkHorseEntry): TjkRunningStyle {
  const h = stableHash(horse.name);
  if (horse.startBox <= 3 && h % 2 === 0) return 'KACAK';
  if (horse.last6.endsWith('1') || horse.last6.endsWith('2')) {
    return h % 3 === 0 ? 'KACAK' : 'ORTA';
  }
  if (horse.startBox >= 7 || h % 3 === 2) return 'BEKLEME';
  return 'ORTA';
}

function mapTjkStyleToGameStyle(style: TjkRunningStyle): HorseProfile['style'] {
  if (style === 'KACAK') return 'front_runner';
  if (style === 'BEKLEME') return 'closer';
  return 'balanced';
}

function buildGameHorseProfile(
  horse: TjkHorseEntry,
  raceSurface: SurfaceType,
  raceDistance: number,
  power: number,
  style: TjkRunningStyle
): HorseProfile {
  const h = stableHash(horse.name + horse.no);
  const isArabian = horse.breed === 'ARAP';
  const baseStat = Math.max(72, Math.min(98, 72 + (power / 100) * 24));

  const doruVariants = ['#6e3419', '#542411', '#7d3d1f', '#461d0e'];
  const alVariants = ['#9c431f', '#b5562b', '#863214', '#c16531'];
  const kirVariants = ['#d6dce4', '#bcc4cf', '#e4e8ef', '#9aa4b2'];

  const coatMap: Record<
    TjkHorseEntry['coat'],
    {
      coat: HorseProfile['visuals']['coat'];
      coatHex: string;
      secondary: string;
      mane: string;
      muzzle: string;
      dapple: number;
    }
  > = {
    DORU: {
      coat: 'doru',
      coatHex: doruVariants[h % doruVariants.length],
      secondary: '#371609',
      mane: '#14110f',
      muzzle: '#221008',
      dapple: 0.14 + (h % 3) * 0.04,
    },
    AL: {
      coat: 'al',
      coatHex: alVariants[h % alVariants.length],
      secondary: '#69270e',
      mane: h % 3 === 0 ? '#c4864b' : '#58200a',
      muzzle: '#753116',
      dapple: 0.12 + (h % 3) * 0.04,
    },
    KIR: {
      coat: 'kir',
      coatHex: kirVariants[h % kirVariants.length],
      secondary: '#86909e',
      mane: h % 2 === 0 ? '#424957' : '#d5dce4',
      muzzle: '#545c69',
      dapple: 0.36 + (h % 3) * 0.08,
    },
    YAGIZ: {
      coat: 'yagiz',
      coatHex: h % 2 === 0 ? '#1b1d22' : '#242228',
      secondary: '#101216',
      mane: '#08090b',
      muzzle: '#14161a',
      dapple: 0.09,
    },
    KULA: {
      coat: 'kula',
      coatHex: h % 2 === 0 ? '#c28d46' : '#b27c39',
      secondary: '#855820',
      mane: '#15100c',
      muzzle: '#281d14',
      dapple: 0.18,
    },
  };

  const visualCfg = coatMap[horse.coat] ?? coatMap.DORU;
  const preferredSurfaces = getPreferredSurfacesForRunner(horse, raceSurface);

  // Derive 3D headgear & leg wrap tack directly from TJK TAKI codes (KG, SKG, K, YP)
  const tackSet = new Set((horse.tack ?? []).map((t) => t.toUpperCase()));
  const hasBlinker = tackSet.has('KG') || tackSet.has('SKG');
  const hasBonnet = tackSet.has('K');
  const hasShadow = tackSet.has('YP');
  const colorVariants = ['black', 'navy', 'red'] as const;
  const tone = colorVariants[h % colorVariants.length];
  let headgearId: string | undefined;
  if (hasBlinker && hasBonnet) {
    headgearId = `tack_blinker_bonnet_${tone}`;
  } else if (hasBlinker) {
    headgearId = `tack_blinker_${tone}`;
  } else if (hasBonnet) {
    headgearId = `tack_bonnet_${tone}`;
  } else if (hasShadow) {
    headgearId = 'gear_shadow_lambskin';
  }
  const wrapChoices = ['gear_wraps_amber', 'gear_wraps_emerald', 'gear_wraps_crimson'];
  const defaultGear = {
    ...(headgearId ? { headgear: headgearId } : {}),
    ...(h % 3 === 0 ? { leg_wraps: wrapChoices[h % wrapChoices.length] } : {}),
  };

  return {
    id: `tjk_h_${horse.no}_${h % 99999}`,
    name: horse.name,
    fullName: horse.fullName,
    title: `${horse.age}y ${horse.coat} ${isArabian ? 'Arap' : 'İngiliz'} · ${horse.pedigree || 'TJK'}`,
    style: mapTjkStyleToGameStyle(style),
    idealRankRange: style === 'KACAK' ? [1, 3] : style === 'BEKLEME' ? [4, 9] : [2, 6],
    preferredDistances: [Math.max(1000, raceDistance - 300), Math.min(2600, raceDistance + 300)],
    preferredSurfaces,
    strengths: [
      `HP: ${horse.handicap || '-'} · KGS: ${horse.kgs || '-'}${horse.tackLabel ? ` · Takı: ${horse.tackLabel}` : ''}`,
      `Son 6: ${horse.last6 || '-'} · AGF: %${horse.agf1.toFixed(1)}`,
    ],
    weaknesses: [`Siklet: ${horse.weightKg.toFixed(1)} kg · Start: ${horse.startBox}`],
    bio: `${horse.ownerName || 'Eküri'} ekürisinden, ${horse.trainerName || 'Antrenör'} antrenesindeki ${horse.name}.`,
    careerHighlights: [`Ganyan: ${horse.ganyan.toFixed(2)}`, `Algoritma Gücü: ${Math.round(power)}/100`],
    stats: {
      speed: Math.round((baseStat + (isArabian ? -2 : 2) + (style === 'KACAK' ? 2 : 0)) * 10) / 10,
      stamina: Math.round((baseStat + (isArabian ? 4 : 0) + (style === 'BEKLEME' ? 3 : 0)) * 10) / 10,
      sprint: Math.round((baseStat + (style === 'BEKLEME' ? 4 : 1)) * 10) / 10,
      acceleration: Math.round((baseStat + (style === 'KACAK' ? 4 : 0)) * 10) / 10,
      cornering: Math.round((80 + (h % 14)) * 10) / 10,
      wetTrack: Math.round((78 + ((h >> 3) % 16)) * 10) / 10,
    },
    traits: {
      startReaction: Math.round(78 + ((h % 18))),
      rhythmSkill: Math.round(80 + ((h >> 2) % 16)),
      jockeySync: Math.round(82 + ((h >> 4) % 14)),
      competitiveness: Math.round(82 + (power / 100) * 16),
      crowdComposure: Math.round(80 + ((h >> 5) % 15)),
      finalStretch: Math.round(78 + (power / 100) * 20),
      sprintRecovery: Math.round(80 + ((h >> 6) % 15)),
      speedRetention: Math.round(80 + (power / 100) * 16),
    },
    morphology: {
      breed: isArabian ? 'arap' : 'ingiliz',
      bodyLength: isArabian ? 0.96 : 1.03,
      neckLength: isArabian ? 0.98 : 1.04,
      muscleBulk: isArabian ? 0.96 : 1.01,
      legLength: isArabian ? 0.96 : 1.04,
      strideFrequencyBias: isArabian ? 1.04 : 0.99,
    },
    visuals: {
      coat: visualCfg.coat,
      coatHex: visualCfg.coatHex,
      secondaryCoatHex: visualCfg.secondary,
      maneHex: visualCfg.mane,
      muzzleHex: visualCfg.muzzle,
      hasBlaze: h % 3 !== 0,
      socks: [h % 2 === 0, h % 3 === 0, h % 4 === 0, h % 5 === 0],
      dappleIntensity: visualCfg.dapple,
    },
    defaultGear: Object.keys(defaultGear).length > 0 ? defaultGear : undefined,
  };
}

function buildGameJockeyProfile(horse: TjkHorseEntry, jockRating: number): JockeyProfile {
  const baseTemplate = JOCKEYS[stableHash(horse.jockeyName) % JOCKEYS.length];
  const ratingNorm = Math.max(0.88, Math.min(1.16, 0.88 + ((jockRating - 72) / 28) * 0.26));
  const patMap: Record<
    TjkHorseEntry['silk']['pattern'],
    JockeyProfile['silkPattern']
  > = {
    solid: 'sash',
    stripes: 'stripes',
    checks: 'diamond',
    dots: 'stars',
    sash: 'sash',
    halves: 'halves',
    diamond: 'diamond',
    stars: 'stars',
  };

  const silkImage = silkIdOf(horse.silkText) ?? undefined;

  return {
    silkImage,
    id: `tjk_j_${stableHash(horse.jockeyName + horse.silk.rawText + horse.no)}`,
    name: horse.jockeyName,
    nickname: `Forma #${horse.no}`,
    silkPrimary: horse.silk.bodyColor,
    silkSecondary: horse.silk.accentColor,
    silkPattern: patMap[horse.silk.pattern],
    extraSilkPattern: horse.silk.pattern,
    sleeveColor: horse.silk.sleeveColor,
    sleeveSecondary: horse.silk.accentColor,
    helmetColor: horse.silk.capColor,
    specialtyLabel: (silkImage ? '' : horse.silk.rawText) || 'Resmi Eküri Forması',
    description: `${horse.jockeyName} · ${horse.trainerName} ekürisi resmi yarış forması`,
    experience: Math.round(jockRating),
    specialty: {
      energyManagement: Math.round((2 - ratingNorm) * 100) / 100,
      startTiming: Math.round(ratingNorm * 100) / 100,
      paceControl: Math.round(ratingNorm * 100) / 100,
      finalAttack: Math.round(ratingNorm * 100) / 100,
      railStrategy: baseTemplate.specialty.railStrategy,
      cornerControl: baseTemplate.specialty.cornerControl,
      contactAvoidance: baseTemplate.specialty.contactAvoidance,
      sprintEfficiency: Math.round(ratingNorm * 100) / 100,
      horseHarmony: Math.round(ratingNorm * 100) / 100,
    },
  };
}

export function computeTjkRaceField(
  entries: TjkHorseEntry[],
  raceSurface: SurfaceType,
  raceDistance: number
): TjkComputedRunner[] {
  const active = entries.filter((e) => !e.isScratched);
  if (active.length === 0) return [];

  const rawList = active.map((h) => ({ horse: h, jock: h.jockeyRating, form: formOf(h.last6) }));

  // 1. What the form book says, each figure measured against this field; an unknown figure counts as average
  const against = (values: (number | null)[]) => {
    const known = values.filter((v): v is number => v !== null);
    const mean = known.reduce((a, b) => a + b, 0) / Math.max(1, known.length);
    const spread = Math.sqrt(known.reduce((a, v) => a + (v - mean) ** 2, 0) / Math.max(1, known.length)) || 1;
    return values.map((v) => (v === null ? 0 : (v - mean) / spread));
  };
  const form = against(rawList.map((r) => r.form?.form ?? null));
  const last = against(rawList.map((r) => r.form?.last ?? null));
  const hp = against(rawList.map((r) => (r.horse.missingFactors?.includes('HP') ? null : r.horse.handicap)));
  const odds = rawList.map((_, i) => Math.exp(form[i] * FORM_W.form + last[i] * FORM_W.last + hp[i] * FORM_W.hp));
  const sumOdds = odds.reduce((a, b) => a + b, 0);
  const pModels = odds.map((o) => o / sumOdds);

  // 2. What the pool says: AGF, else the win odds. On 468 official results the AGF favourite won 29% of the races and
  // adding form to it made the call worse, so where the pool has spoken its order is the order.
  const byAgf = rawList.some((r) => r.horse.agf1 > 0);
  const byOdds = !byAgf && rawList.some((r) => r.horse.ganyan > 1);
  const pool = rawList.map((r, i) => (byAgf ? Math.max(0.2, r.horse.agf1) : byOdds ? (r.horse.ganyan > 1 ? 100 / r.horse.ganyan : 0.5) : pModels[i] * 100));
  const sumPool = pool.reduce((a, b) => a + b, 0);
  const pMarkets = pool.map((p) => p / sumPool);
  const pFinals = pMarkets;

  // Compute sorted rank percentiles (100 = strongest, 0 = weakest)
  const indexed = pFinals.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const pctByIdx = new Array<number>(rawList.length).fill(50);
  indexed.forEach((item, orderIdx) => {
    pctByIdx[item.i] =
      rawList.length <= 1 ? 50 : Math.round((orderIdx / (rawList.length - 1)) * 100);
  });

  const minP = Math.min(...pFinals);
  const maxP = Math.max(...pFinals);
  const spanP = Math.max(0.001, maxP - minP);

  return rawList.map((r, i) => {
    const pFinal = pFinals[i];
    const rankPct = pctByIdx[i];
    const power = Math.round(28 + ((pFinal - minP) / spanP) * 68);
    const style = deriveRunningStyle(r.horse);
    const staminaMax = Math.round(88 + (r.horse.breed === 'ARAP' ? 8 : 0) + (style === 'BEKLEME' ? 6 : 0));
    const sprintBurst = Math.round(82 + (power / 100) * 16);
    const volatility =
      rankPct >= 75 ? 0.035 : rankPct >= 40 ? 0.055 : 0.08;
    const riskBadge: TjkComputedRunner['riskBadge'] =
      pFinal === maxP ? 'FAVORİ' : rankPct >= 35 ? 'DENGELİ' : 'SÜRPRİZ';
    const tacticalTip =
      style === 'KACAK'
        ? 'Startla öne fırlayıp iç kulvarda tempoyu dikte et.'
        : style === 'BEKLEME'
          ? 'İlk 600m rüzgâr arkasında bekle, son 350m kamçıları patlat.'
          : 'Orta grupta ritmi %85+ sarı bölgede tut, viraj çıkışında öne süzül.';

    const derivedMissing: string[] = Array.isArray(r.horse.missingFactors)
      ? [...r.horse.missingFactors]
      : [];
    if (!r.horse.missingFactors) {
      if (r.horse.handicap <= 0) derivedMissing.push('HP');
      if (!r.horse.last6.replace(/[^0-9]/g, '')) derivedMissing.push('Son 6');
      if (r.horse.weightKg <= 0) derivedMissing.push('Siklet');
      if (r.horse.kgs <= 0) derivedMissing.push('KGS');
      if (r.horse.startBox <= 0) derivedMissing.push('Start');
      if (r.horse.age <= 0) derivedMissing.push('Yaş');
      if (r.horse.last20 <= 0) derivedMissing.push('Son 20');
      if (r.horse.ratingRaw <= 0) derivedMissing.push('Puan');
    }
    const uniqueMissing = Array.from(new Set(derivedMissing));
    const factorCount = Math.max(0, Math.min(14, 14 - uniqueMissing.length));
    const confidenceLabel: TjkComputedRunner['confidenceLabel'] =
      r.horse.dataProvenance === 'fallback_sim'
        ? 'Orta'
        : factorCount >= 11
          ? 'Yüksek'
          : factorCount >= 7
            ? 'Orta'
            : 'Sınırlı';
    const hasOfficialSilk = Boolean(r.horse.silkText && r.horse.silkText.trim().length > 0);
    const dataProvenanceLabel: TjkComputedRunner['dataProvenanceLabel'] =
      r.horse.dataProvenance === 'fallback_sim' ? 'Model Tahmini' : 'Resmî Bülten';

    const points = programmePoints(pFinal, rawList.length, rawList.map((x) => (x.horse.missingFactors?.includes('HP') ? 0 : x.horse.handicap)));
    const gameHorse = { ...buildGameHorseProfile(r.horse, raceSurface, raceDistance, power, style), points };
    const gameJockey = buildGameJockeyProfile(r.horse, r.jock);

    return {
      horse: r.horse,
      power,
      points,
      pModel: pModels[i],
      pMarket: pMarkets[i],
      pFinal,
      rankPct,
      style,
      staminaMax,
      sprintBurst,
      volatility,
      riskBadge,
      tacticalTip,
      factorCount,
      missingFactors: uniqueMissing,
      confidenceLabel,
      hasOfficialSilk,
      dataProvenanceLabel,
      gameHorse,
      gameJockey,
    };
  });
}

export function calculateTjkReward(params: {
  rank: number;
  runner: TjkComputedRunner;
  race: TjkRaceEntry;
  avgHarmony: number;
  perfectRhythmRate: number;
  isRandomPick: boolean;
  prevState: TjkSaveState;
}): TjkRaceRewardSummary {
  const { rank, runner, race, avgHarmony, perfectRhythmRate, isRandomPick, prevState } = params;

  const basePlacementXp = [260, 145, 95, 55, 38, 25, 18, 14, 10, 8][rank - 1] ?? 8;
  const basePts = [180, 95, 55, 25, 15, 10, 8, 5, 4, 2][rank - 1] ?? 2;

  const g = race.groupLabel.toUpperCase();
  const groupMult =
    g.includes('G1') || g.includes('GRUP 1')
      ? 1.65
      : g.includes('G2') || g.includes('G3')
        ? 1.4
        : g.includes('KV') || g.includes('AÇIK')
          ? 1.2
          : 1.0;

  const tempoBonus = avgHarmony >= 68 || perfectRhythmRate >= 45 ? 1.15 : 1.0;
  const surpriseBonus = runner.pFinal < 0.08 && rank <= 2;
  const surpriseMult = surpriseBonus ? 1.5 : 1.0;
  const randomBonus = isRandomPick;
  const randomMult = randomBonus ? 1.15 : 1.0;
  const nextStreak = rank === 1 ? prevState.streak + 1 : 0;
  const streakMult = rank === 1 ? Math.min(1.4, 1 + Math.max(0, nextStreak - 1) * 0.1) : 1.0;

  const xpEarned = Math.round(
    basePlacementXp * groupMult * tempoBonus * surpriseMult * randomMult * streakMult
  );
  const ptsEarned = Math.round(basePts * groupMult * (surpriseBonus ? 1.35 : 1.0));

  const licenseBefore = getJockeyLicense(prevState);
  const nextState: TjkSaveState = {
    xp: prevState.xp + xpEarned,
    pts: prevState.pts + ptsEarned,
    wins: prevState.wins + (rank === 1 ? 1 : 0),
    races: prevState.races + 1,
    streak: nextStreak,
    bestStreak: Math.max(prevState.bestStreak, nextStreak),
    surpriseWins: prevState.surpriseWins + (surpriseBonus ? 1 : 0),
    lastDate: prevState.lastDate,
  };
  const licenseAfter = getJockeyLicense(nextState);

  return {
    xpEarned,
    ptsEarned,
    surpriseBonus,
    randomBonus,
    streakCount: nextStreak,
    licenseBefore,
    licenseAfter,
    promoted: licenseAfter.level > licenseBefore.level,
    mountName: runner.horse.name,
    mountNo: runner.horse.no,
    mountWinProbPct: Math.round(runner.pFinal * 1000) / 10,
    officialResults: race.officialResults,
  };
}
