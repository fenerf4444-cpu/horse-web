import { Dress, isOwn } from '../data/ownHorse';
import { COATS, findHorse } from '../data/stable';

const PORTRAITS = import.meta.glob<string>('../assets/horses/*.webp', { eager: true, query: '?url', import: 'default' });
/** A home-bred horse borrows the picture of the horse that looks most like it. */
export const portraitOf = (id: string, dress?: Dress) => {
  const like = dress?.own ? COATS[dress.own.coat].like : isOwn(id) ? Object.values(COATS).find((c) => c.coatHex === findHorse(id)?.visuals.coatHex)?.like ?? COATS.doru.like : id;
  return PORTRAITS[`../assets/horses/${like}.webp`];
};
