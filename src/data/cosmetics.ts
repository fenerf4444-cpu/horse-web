import { CosmeticGearItem, CosmeticGearSlot, EquippedHorseGear } from '../types/game';

export const COSMETIC_SLOT_LABELS: Record<CosmeticGearSlot, string> = {
  headgear: 'Gözlük, Kulaklık & Burunluk',
  bridle: 'Yarış Başlığı',
  saddle_pad: 'Eyer Altlığı',
  leg_wraps: 'Bacak Bandajı',
  charm: 'Süs & Takı',
};

export const COSMETIC_GEAR_CATALOG: CosmeticGearItem[] = [
  {
    id: 'gear_bonnet_imperial',
    name: 'Boğaziçi Altın Kulaklık',
    slot: 'headgear',
    description: 'Altın şerit işlemeli lacivert ses yalıtımlı yarış kulaklığı.',
    priceTokens: 180,
    primaryColor: '#172554',
    accentColor: '#f59e0b',
    styleVariant: 'ear_bonnet',
    badgeLabel: 'Sınırlı Seri',
    rotationGroup: 1,
  },
  {
    id: 'gear_bonnet_crimson',
    name: 'Gazi Kızılı Akustik Başlık',
    slot: 'headgear',
    description: 'Kalabalık tribün uğultusunu kesen krem biyeli kızıl kulaklık.',
    priceTokens: 160,
    primaryColor: '#991b1b',
    accentColor: '#fef3c7',
    styleVariant: 'ear_bonnet',
    badgeLabel: 'Derbi Özel',
    rotationGroup: 0,
  },
  {
    id: 'gear_shadow_lambskin',
    name: 'Merinos Yün Burunluk',
    slot: 'headgear',
    description: 'Görüş hattını pist odaklı tutan doğal merinos yün shadow roll.',
    priceTokens: 140,
    primaryColor: '#f8fafc',
    accentColor: '#b45309',
    styleVariant: 'shadow_roll',
    badgeLabel: 'Sınırlı Seri',
    rotationGroup: 2,
  },
  {
    id: 'gear_blinker_classic',
    name: 'Klasik Kapalı Gözlük (KG)',
    slot: 'headgear',
    description: 'Yan dikkati kesen, sprint odağını artıran altın biyeli mat siyah kapalı gözlük.',
    priceTokens: 155,
    primaryColor: '#111827',
    accentColor: '#f59e0b',
    styleVariant: 'blinker',
    badgeLabel: 'KG Standart',
    rotationGroup: 0,
  },
  {
    id: 'gear_blinker_cobalt',
    name: 'Kraliyet Kapalı Gözlük (KG)',
    slot: 'headgear',
    description: 'Lacivert neopren başlık ve gümüş çerçeveli yüksek hız kapalı gözlüğü.',
    priceTokens: 170,
    primaryColor: '#1e3a8a',
    accentColor: '#e2e8f0',
    styleVariant: 'blinker',
    badgeLabel: 'Grup 1 Özel',
    rotationGroup: 1,
  },
  {
    id: 'gear_blinker_bonnet_crimson',
    name: 'Derbi Kapalı Gözlük + Kulaklık (KG+K)',
    slot: 'headgear',
    description: 'Kapalı gözlük ve ses yalıtımlı kulaklığı birleştiren kızıl-altın tam odak seti.',
    priceTokens: 215,
    primaryColor: '#991b1b',
    accentColor: '#fbbf24',
    styleVariant: 'blinker_bonnet',
    badgeLabel: 'KG+K Pro',
    rotationGroup: 2,
  },
  {
    id: 'gear_bridle_gold',
    name: 'Şampiyon Pirinç Alınlık',
    slot: 'bridle',
    description: 'Kestane derisi üzerine işlenmiş altın kabartmalı tören başlığı.',
    priceTokens: 210,
    primaryColor: '#451a03',
    accentColor: '#fbbf24',
    styleVariant: 'gold_browband',
    badgeLabel: 'Kupa Serisi',
    rotationGroup: 0,
  },
  {
    id: 'gear_bridle_obsidian',
    name: 'Gece Karbon Yarış Başlığı',
    slot: 'bridle',
    description: 'Mat siyah deri ve titanyum halkalı modern sprint başlığı.',
    priceTokens: 190,
    primaryColor: '#0f172a',
    accentColor: '#38bdf8',
    styleVariant: 'pro_leather',
    badgeLabel: 'Gece Özel',
    rotationGroup: 1,
  },
  {
    id: 'gear_pad_imperial',
    name: 'İmparatorluk Altın Eyer Altlığı',
    slot: 'saddle_pad',
    description: 'Zümrüt kumaş üzerine çift altın şeritli ve armalı eyer altlığı.',
    priceTokens: 220,
    primaryColor: '#064e3b',
    accentColor: '#fbbf24',
    styleVariant: 'royal_trim',
    badgeLabel: 'Sınırlı Seri',
    rotationGroup: 0,
  },
  {
    id: 'gear_pad_turquoise',
    name: 'Akdeniz Turkuaz Eyer Altlığı',
    slot: 'saddle_pad',
    description: 'Parlak gümüş biyeli, nefes alan mikrofiber yarış eyer altlığı.',
    priceTokens: 175,
    primaryColor: '#0e7490',
    accentColor: '#e2e8f0',
    styleVariant: 'royal_trim',
    badgeLabel: 'Sezon Özel',
    rotationGroup: 1,
  },
  {
    id: 'gear_pad_ruby',
    name: 'Anadolu Yakutu Eyer Altlığı',
    slot: 'saddle_pad',
    description: 'Bordo dokuma ve altın taç kenarlıklı klasik Gazi koşusu altlığı.',
    priceTokens: 200,
    primaryColor: '#7f1d1d',
    accentColor: '#fcd34d',
    styleVariant: 'royal_trim',
    badgeLabel: 'Sınırlı Seri',
    rotationGroup: 2,
  },
  {
    id: 'gear_wraps_amber',
    name: 'Kehribar Elit Bandaj Seti',
    slot: 'leg_wraps',
    description: 'Dört bacağı saran, altın şerit detaylı profesyonel destek bandajı.',
    priceTokens: 150,
    primaryColor: '#d97706',
    accentColor: '#fef3c7',
    styleVariant: 'wrap_classic',
    badgeLabel: 'Pist Pro',
    rotationGroup: 0,
  },
  {
    id: 'gear_wraps_emerald',
    name: 'Zümrüt Çim Bandaj Seti',
    slot: 'leg_wraps',
    description: 'Çim pist temposu için beyaz şeritli esnek koruma bandajı.',
    priceTokens: 165,
    primaryColor: '#047857',
    accentColor: '#f8fafc',
    styleVariant: 'wrap_chevron',
    badgeLabel: 'Sınırlı Seri',
    rotationGroup: 1,
  },
  {
    id: 'gear_wraps_crimson',
    name: 'Alev Kızılı Sprint Bandajı',
    slot: 'leg_wraps',
    description: 'Son düzlük ataklarında öne çıkan koyu kızıl yüksek tutuş bandajı.',
    priceTokens: 170,
    primaryColor: '#b91c1c',
    accentColor: '#fde68a',
    styleVariant: 'wrap_classic',
    badgeLabel: 'Sınırlı Seri',
    rotationGroup: 2,
  },
  {
    id: 'gear_charm_nazar',
    name: 'Nazar Boncuğu',
    slot: 'charm',
    description: 'Alnında mavi boncuk, kem gözden korur.',
    priceTokens: 90,
    primaryColor: '#1f55c4',
    accentColor: '#8a5a2b',
    styleVariant: 'nazar',
    badgeLabel: 'Uğurlu',
    rotationGroup: 0,
  },
  {
    id: 'gear_charm_collar',
    name: 'Püsküllü Göğüslük',
    slot: 'charm',
    description: 'Kırmızı sarı dokuma, püskülleri dörtnalda savrulur.',
    priceTokens: 160,
    primaryColor: '#a51d2a',
    accentColor: '#e8b431',
    styleVariant: 'collar',
    badgeLabel: 'El Dokuması',
    rotationGroup: 0,
  },
  {
    id: 'gear_charm_bells',
    name: 'Pirinç Çıngıraklar',
    slot: 'charm',
    description: 'Deri kayışa dizilmiş on beş parlak çıngırak.',
    priceTokens: 140,
    primaryColor: '#3a2014',
    accentColor: '#d9a13a',
    styleVariant: 'bells',
    badgeLabel: 'Bayram',
    rotationGroup: 0,
  },
  {
    id: 'gear_charm_plume',
    name: 'Tören Sorgucu',
    slot: 'charm',
    description: 'Kulakların arasında kırmızı beyaz tüyler.',
    priceTokens: 190,
    primaryColor: '#c81e2b',
    accentColor: '#f7f3ea',
    styleVariant: 'plume',
    badgeLabel: 'Tören',
    rotationGroup: 0,
  },
  {
    id: 'gear_charm_plume_blue',
    name: 'Gece Sorgucu',
    slot: 'charm',
    description: 'Lacivert ve gümüş tüylü sorguç.',
    priceTokens: 190,
    primaryColor: '#1c2f6e',
    accentColor: '#cfd8e6',
    styleVariant: 'plume',
    badgeLabel: 'Tören',
    rotationGroup: 0,
  },
  {
    id: 'gear_charm_garland',
    name: 'Şampiyon Çelengi',
    slot: 'charm',
    description: 'Kırmızı beyaz çiçeklerden boyun çelengi.',
    priceTokens: 240,
    primaryColor: '#d3202f',
    accentColor: '#ffffff',
    styleVariant: 'garland',
    badgeLabel: 'Şampiyon',
    rotationGroup: 0,
  },
  {
    id: 'gear_charm_garland_spring',
    name: 'Bahar Çelengi',
    slot: 'charm',
    description: 'Pembe ve sarı kır çiçekleri.',
    priceTokens: 240,
    primaryColor: '#f07fae',
    accentColor: '#ffe27a',
    styleVariant: 'garland',
    badgeLabel: 'Bahar',
    rotationGroup: 0,
  },
];

const INTERNAL_RACING_TACK_PRESETS: Record<string, CosmeticGearItem> = {
  tack_blinker_black: {
    id: 'tack_blinker_black',
    name: 'Yarış Kapalı Gözlük (KG)',
    slot: 'headgear',
    description: 'Standart yarış kapalı gözlüğü',
    priceTokens: 0,
    primaryColor: '#171923',
    accentColor: '#eab308',
    styleVariant: 'blinker',
    badgeLabel: 'KG',
    rotationGroup: 0,
  },
  tack_blinker_navy: {
    id: 'tack_blinker_navy',
    name: 'Lacivert Kapalı Gözlük (KG)',
    slot: 'headgear',
    description: 'Lacivert yarış kapalı gözlüğü',
    priceTokens: 0,
    primaryColor: '#1e3a8a',
    accentColor: '#f8fafc',
    styleVariant: 'blinker',
    badgeLabel: 'KG',
    rotationGroup: 0,
  },
  tack_blinker_red: {
    id: 'tack_blinker_red',
    name: 'Kırmızı Kapalı Gözlük (KG)',
    slot: 'headgear',
    description: 'Kırmızı yarış kapalı gözlüğü',
    priceTokens: 0,
    primaryColor: '#991b1b',
    accentColor: '#fef3c7',
    styleVariant: 'blinker',
    badgeLabel: 'KG',
    rotationGroup: 0,
  },
  tack_blinker_bonnet_black: {
    id: 'tack_blinker_bonnet_black',
    name: 'Kapalı Gözlük + Kulaklık (KG+K)',
    slot: 'headgear',
    description: 'Kapalı gözlük ve kulaklık seti',
    priceTokens: 0,
    primaryColor: '#111827',
    accentColor: '#f59e0b',
    styleVariant: 'blinker_bonnet',
    badgeLabel: 'KG+K',
    rotationGroup: 0,
  },
  tack_blinker_bonnet_navy: {
    id: 'tack_blinker_bonnet_navy',
    name: 'Lacivert Gözlük + Kulaklık (KG+K)',
    slot: 'headgear',
    description: 'Lacivert kapalı gözlük ve kulaklık',
    priceTokens: 0,
    primaryColor: '#172554',
    accentColor: '#e2e8f0',
    styleVariant: 'blinker_bonnet',
    badgeLabel: 'KG+K',
    rotationGroup: 0,
  },
  tack_blinker_bonnet_red: {
    id: 'tack_blinker_bonnet_red',
    name: 'Kırmızı Gözlük + Kulaklık (KG+K)',
    slot: 'headgear',
    description: 'Kırmızı kapalı gözlük ve kulaklık',
    priceTokens: 0,
    primaryColor: '#7f1d1d',
    accentColor: '#fde68a',
    styleVariant: 'blinker_bonnet',
    badgeLabel: 'KG+K',
    rotationGroup: 0,
  },
  tack_bonnet_black: {
    id: 'tack_bonnet_black',
    name: 'Yarış Kulaklığı (K)',
    slot: 'headgear',
    description: 'Standart ses kesici kulaklık',
    priceTokens: 0,
    primaryColor: '#1f2937',
    accentColor: '#e2e8f0',
    styleVariant: 'ear_bonnet',
    badgeLabel: 'K',
    rotationGroup: 0,
  },
  tack_bonnet_navy: {
    id: 'tack_bonnet_navy',
    name: 'Lacivert Kulaklık (K)',
    slot: 'headgear',
    description: 'Lacivert yarış kulaklığı',
    priceTokens: 0,
    primaryColor: '#1e3a8a',
    accentColor: '#fbbf24',
    styleVariant: 'ear_bonnet',
    badgeLabel: 'K',
    rotationGroup: 0,
  },
  tack_bonnet_red: {
    id: 'tack_bonnet_red',
    name: 'Kırmızı Kulaklık (K)',
    slot: 'headgear',
    description: 'Kırmızı yarış kulaklığı',
    priceTokens: 0,
    primaryColor: '#991b1b',
    accentColor: '#fef3c7',
    styleVariant: 'ear_bonnet',
    badgeLabel: 'K',
    rotationGroup: 0,
  },
};

export function getGearById(id?: string | null): CosmeticGearItem | undefined {
  if (!id) return undefined;
  return (
    COSMETIC_GEAR_CATALOG.find((item) => item.id === id) ??
    INTERNAL_RACING_TACK_PRESETS[id]
  );
}

export function resolveEquippedGearItems(equipped?: EquippedHorseGear): {
  headgear?: CosmeticGearItem;
  bridle?: CosmeticGearItem;
  saddle_pad?: CosmeticGearItem;
  leg_wraps?: CosmeticGearItem;
  charm?: CosmeticGearItem;
} {
  if (!equipped) return {};
  return {
    headgear: getGearById(equipped.headgear),
    bridle: getGearById(equipped.bridle),
    saddle_pad: getGearById(equipped.saddle_pad),
    leg_wraps: getGearById(equipped.leg_wraps),
    charm: getGearById(equipped.charm),
  };
}

/**
 * Returns a deterministic limited-time countdown label & urgency flag based on a 48h rotating cycle
 * so limited-time drops cycle naturally without leaving unlocked gear inaccessible.
 */
export function getLimitedTimeRemainingLabel(
  item: CosmeticGearItem,
  nowMs = Date.now()
): { label: string; isExpiringSoon: boolean; isFeaturedToday: boolean } {
  const CYCLE_MS = 48 * 3600 * 1000;
  const phaseOffset = item.rotationGroup * 16 * 3600 * 1000;
  const elapsed = (nowMs + phaseOffset) % CYCLE_MS;
  const remainingMs = CYCLE_MS - elapsed;
  const hours = Math.floor(remainingMs / (3600 * 1000));
  const mins = Math.floor((remainingMs % (3600 * 1000)) / (60 * 1000));

  const dayBucket = Math.floor(nowMs / (24 * 3600 * 1000)) % 2;
  const isFeaturedToday = item.rotationGroup === 0 || item.rotationGroup === dayBucket + 1;

  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remH = hours % 24;
    return {
      label: `Sınırlı Süre: ${days}g ${remH}s`,
      isExpiringSoon: false,
      isFeaturedToday,
    };
  }
  return {
    label: `Son Şans: ${hours}s ${mins}dk`,
    isExpiringSoon: hours < 10,
    isFeaturedToday,
  };
}
