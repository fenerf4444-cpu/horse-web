/** How a horse is turned out: the cut of its mane and forelock. The room server reads this file too, so it imports nothing. */
export const MANES = [
  { id: 'loose', label: 'Salık' },
  { id: 'wavy', label: 'Uzun dalgalı' },
  { id: 'parted', label: 'İki yana ayrık' },
  { id: 'braids', label: 'Sıra örgü' },
  { id: 'running', label: 'Tek boy örgü' },
  { id: 'net', label: 'Ağ örgü' },
  { id: 'buns', label: 'Topuz' },
  { id: 'short', label: 'Kısa kesim' },
  { id: 'roached', label: 'Dik kesim' },
] as const;

export const FORELOCKS = [
  { id: 'normal', label: 'Doğal' },
  { id: 'short', label: 'Kısa' },
  { id: 'long', label: 'Uzun' },
  { id: 'longest', label: 'Çok uzun' },
  { id: 'swept', label: 'Yana yatık' },
  { id: 'parted', label: 'Ortadan ayrık' },
  { id: 'bushy', label: 'Gür' },
  { id: 'thin', label: 'İnce tutam' },
  { id: 'blunt', label: 'Düz kesim' },
  { id: 'braid', label: 'Örgü' },
  { id: 'topknot', label: 'Tepe tutamı' },
  { id: 'bun', label: 'Topuz' },
] as const;

/** The bands around braids and buns. */
export const TIES = [
  { hex: '#f4f1e8', label: 'Beyaz' },
  { hex: '#1a1512', label: 'Siyah' },
  { hex: '#c81e2b', label: 'Kırmızı' },
  { hex: '#e8b431', label: 'Altın' },
  { hex: '#1f55c4', label: 'Mavi' },
  { hex: '#159a8c', label: 'Turkuaz' },
  { hex: '#e4588f', label: 'Pembe' },
  { hex: '#2f8a3c', label: 'Yeşil' },
] as const;

export type ManeId = (typeof MANES)[number]['id'];
export type ForelockId = (typeof FORELOCKS)[number]['id'];

export interface HorseLook {
  mane: ManeId;
  forelock: ForelockId;
  /** Index in TIES. */
  tie: number;
}

export const NATURAL: HorseLook = { mane: 'loose', forelock: 'normal', tie: 0 };

/** Whatever came from a save or from another phone, made safe to draw. */
export function readLook(raw: unknown): HorseLook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof HorseLook, unknown>>;
  return {
    mane: MANES.find((m) => m.id === r.mane)?.id ?? NATURAL.mane,
    forelock: FORELOCKS.find((f) => f.id === r.forelock)?.id ?? NATURAL.forelock,
    tie: Number.isInteger(r.tie) && TIES[r.tie as number] ? (r.tie as number) : 0,
  };
}
