import { applyUpgradesToStats } from '../engine/RaceSimulationEngine';
import type { CareerSaveData, HorseProfile, HorseUpgradeState, HorseVisuals } from '../types/game';
import { HorseLook, readLook } from './look';
import { Dress, isOwn, OWN_COATS, OWN_ID, OwnHorse, readOwnHorse } from './ownHorse';
import { HORSES } from './roster';

type Coat = Omit<HorseVisuals, 'hasBlaze' | 'socks'> & { label: string; /** Whose portrait comes closest. */ like: string };
export const COATS: Record<(typeof OWN_COATS)[number], Coat> = {
  doru: { label: 'Doru', like: 'bold_pilot', coat: 'doru', coatHex: '#6e3419', secondaryCoatHex: '#4b200d', maneHex: '#151210', muzzleHex: '#26140c', dappleIntensity: 0.12 },
  koyu_doru: { label: 'Koyu doru', like: 'bosphorus_star', coat: 'doru', coatHex: '#3e1e11', secondaryCoatHex: '#241008', maneHex: '#0f0c0a', muzzleHex: '#180c07', dappleIntensity: 0.16 },
  al: { label: 'Al', like: 'ayabakan', coat: 'al', coatHex: '#9d431c', secondaryCoatHex: '#7d3011', maneHex: '#b86832', muzzleHex: '#59230e', dappleIntensity: 0.18 },
  sari_al: { label: 'Sarı yeleli al', like: 'sahbatur', coat: 'al', coatHex: '#c26a28', secondaryCoatHex: '#964a16', maneHex: '#f0d3a0', muzzleHex: '#733510', dappleIntensity: 0.22 },
  kir: { label: 'Kır', like: 'kafkasli', coat: 'kir', coatHex: '#d3d7dc', secondaryCoatHex: '#a0a6b0', maneHex: '#ebedf0', muzzleHex: '#646b75', dappleIntensity: 0.42 },
  siyah: { label: 'Siyah', like: 'piano_sonata', coat: 'siyah', coatHex: '#25262b', secondaryCoatHex: '#15161a', maneHex: '#0d0e11', muzzleHex: '#18181b', dappleIntensity: 0.15 },
  yagiz: { label: 'Yağız', like: 'bosphorus_star', coat: 'yagiz', coatHex: '#2f1c14', secondaryCoatHex: '#1c100b', maneHex: '#0c0a09', muzzleHex: '#4a2a1a', dappleIntensity: 0.1 },
  kula: { label: 'Kula', like: 'sahbatur', coat: 'kula', coatHex: '#b98d52', secondaryCoatHex: '#8f6733', maneHex: '#15110e', muzzleHex: '#2a2019', dappleIntensity: 0.1 },
  boz: { label: 'Boz', like: 'kafkasli', coat: 'boz', coatHex: '#7f858f', secondaryCoatHex: '#555b66', maneHex: '#2c2f36', muzzleHex: '#33373e', dappleIntensity: 0.6 },
};

const TRIPS: Record<OwnHorse['trip'], [number, number]> = { short: [1000, 1600], middle: [1300, 2000], long: [1800, 2800] };

/** A good young horse: the champions are still better, a fully trained one is their equal. */
const YOUNG = { speed: 88, stamina: 86, sprint: 88, acceleration: 87, cornering: 86, wetTrack: 83 };
const BENT: Record<OwnHorse['style'], Partial<typeof YOUNG>> = {
  front_runner: { acceleration: 90, speed: 89, sprint: 85 },
  stalker: { cornering: 88, acceleration: 88 },
  balanced: { stamina: 88 },
  closer: { sprint: 91, acceleration: 85 },
};
const PLACES: Record<OwnHorse['style'], [number, number]> = { front_runner: [1, 2], stalker: [2, 5], balanced: [3, 7], closer: [5, 10] };

export function ownProfile(own: OwnHorse, id: string = OWN_ID, look?: HorseLook): HorseProfile {
  const { label: _label, like: _like, ...coat } = COATS[own.coat];
  return {
    id, name: own.name, fullName: own.name, title: 'Senin Atın', style: own.style, idealRankRange: PLACES[own.style],
    preferredDistances: TRIPS[own.trip], preferredSurfaces: [own.ground],
    strengths: ['Kazandıkça güçlenir'], weaknesses: ['Daha genç, tecrübesi az'],
    bio: 'Kendi yetiştirdiğin at. Her dereceye girişinde biraz daha güçlenir.', careerHighlights: [],
    stats: { ...YOUNG, ...BENT[own.style] },
    traits: { startReaction: 86, rhythmSkill: 88, jockeySync: 92, competitiveness: 90, crowdComposure: 86, finalStretch: own.style === 'closer' ? 93 : 88, sprintRecovery: 87, speedRetention: own.style === 'front_runner' ? 92 : 87 },
    morphology: { breed: 'ingiliz', bodyLength: 1.01, neckLength: 1.02, muscleBulk: 1.01, legLength: 1.02, strideFrequencyBias: 1 },
    visuals: { ...coat, hasBlaze: own.blaze, socks: own.socks },
    look,
  };
}

let own: HorseProfile | null = null;
let dressed: HorseProfile[] = HORSES;

/** The horses as the save has them. Kept here, so that a horse stays the same object until something about it changes. */
export function openStable(save: Pick<CareerSaveData, 'ownHorse' | 'looks'>) {
  const mine = readOwnHorse(save.ownHorse);
  const lookOf = (id: string) => (save.looks?.[id] ? readLook(save.looks[id]) : undefined);
  const next = mine && ownProfile(mine, OWN_ID, lookOf(OWN_ID));
  if (JSON.stringify(next) !== JSON.stringify(own)) own = next;
  const all = HORSES.map((h, i) => {
    const look = lookOf(h.id) ?? h.look;
    return JSON.stringify(look) === JSON.stringify(dressed[i].look) ? dressed[i] : { ...h, look };
  });
  if (all.some((h, i) => h !== dressed[i])) dressed = all;
}

/** All horses the player can ride, their own first. */
export const stableHorses = (): HorseProfile[] => (own ? [own, ...dressed] : dressed);
export const findHorse = (id: string | undefined): HorseProfile | undefined => (id && isOwn(id) ? own ?? undefined : dressed.find((h) => h.id === id));

export const horseName = (id: string, dress?: Dress) => dress?.own?.name ?? (isOwn(id) ? 'Kendi atı' : HORSES.find((h) => h.id === id)?.name ?? '');

const TRAINED: (keyof HorseUpgradeState)[] = ['speed', 'stamina', 'sprint', 'acceleration', 'cornering', 'wetTrack'];

/** What the other phones are told about the horse we bring along. */
export function dressFor(save: CareerSaveData, horseId: string): Dress {
  const horse = findHorse(horseId);
  const mine = isOwn(horseId) ? readOwnHorse(save.ownHorse) : null;
  const up = save.horseUpgrades[OWN_ID];
  return { look: readLook(horse?.look), gear: save.equippedGear, ...(mine && { own: { ...mine, trained: TRAINED.map((k) => up?.[k] ?? 0) } }) };
}

/** The horse of another player, or ours as the others see it. */
export function dressedHorse(horseId: string, dress: Dress | undefined, index: number): HorseProfile | undefined {
  let horse = HORSES.find((h) => h.id === horseId);
  if (dress?.own) {
    horse = ownProfile(dress.own, `${OWN_ID}_${index}`);
    const levels = Object.fromEntries(TRAINED.map((k, i) => [k, dress.own!.trained[i]])) as unknown as HorseUpgradeState;
    horse.stats = applyUpgradesToStats(horse.stats, levels);
  }
  return horse && dress ? { ...horse, look: dress.look, defaultGear: { ...horse.defaultGear, ...dress.gear }, ownCloth: true } : horse;
}

/** Points for training, earned with the player's own horse in every kind of race. */
export const TRAINING_POINTS = [3, 2, 1] as const;
export const trainingFor = (horseId: string, place: number) => (isOwn(horseId) ? TRAINING_POINTS[place - 1] ?? 0 : 0);
