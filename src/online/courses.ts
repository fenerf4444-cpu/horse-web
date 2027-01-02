import { HIPPODROMES } from '../data/roster';
import { horseName } from '../data/stable';
import { portraitOf } from '../components/horsePortraits';
import type { Dress } from '../data/ownHorse';
import type { CardContent } from '../engine/shareCard';
import { clock, SITE } from '../engine/shareCard';
import { IS_APP } from '../utils/platform';
import { COURSES, News } from './protocol';

export const SURFACES = { turf: 'çim', dirt: 'kum', synthetic: 'sentetik' };
export const hippodromeName = (course: number) => HIPPODROMES.find((h) => h.id === COURSES[course].hippodrome)?.name ?? '';
/** "İstanbul Sprint, 1400 m çim" */
export const courseLine = (course: number) => `${COURSES[course].name}, ${COURSES[course].distance} m ${SURFACES[COURSES[course].surface]}`;
export const siteOrigin = () => (IS_APP ? `https://${SITE}` : location.origin);
export const inviteLink = (code: string) => `${siteOrigin()}/?oda=${code}`;

export const ago = (at: number) => {
  const days = Math.floor((Date.now() - at) / 86_400_000);
  return days < 1 ? 'bugün' : days === 1 ? 'dün' : days < 30 ? `${days} gün önce` : `${Math.floor(days / 30)} ay önce`;
};

export interface Feat {
  course: number;
  who: string;
  horse: string;
  dress?: Dress;
  time: number;
  place?: number;
  field?: number;
  kind?: News['kind'];
  before?: News['before'];
  code?: string;
  photo?: string | null;
  hero?: string | null;
}

/** The card for a time ridden online. The link leads into the room where it can be beaten. */
export function featCard({ course, who, horse, dress, time, place, field, kind, before, code, photo, hero }: Feat): CardContent {
  const c = COURSES[course];
  const ribbon = kind === 'course' ? 'Pist rekoru' : kind === 'room' ? 'Oda rekoru' : place === 1 ? 'Birinci' : kind === 'best' ? 'En iyi derecem' : place && place <= 3 ? `${place}. oldum` : 'Derecem';
  const facts: CardContent['facts'] = [['Ortalama hız', `${Math.round((c.distance / time) * 3.6)} km/sa`]];
  if (place && field) facts.push(['Sıralama', `${place}. / ${field}`]);
  if (before && before.time > time) facts.push([before.name === who ? 'Kendi rekorundan' : `${before.name} rekorundan`, `${(before.time - time).toFixed(2)} sn hızlı`]);
  else facts.push(['Mesafe', `${c.distance} m`]);
  return {
    who, under: `Atı: ${horseName(horse, dress)}`, ribbon, big: clock(time), place: `${c.name}, ${hippodromeName(course)}, ${SURFACES[c.surface]}`, facts,
    course: { hippodrome: c.hippodrome, surface: c.surface }, portrait: portraitOf(horse, dress), photo, hero,
    dare: 'Geçebilir misin?', code,
    text: `${courseLine(course)}: ${clock(time)}. ${ribbon}! Geçebilir misin? ${code ? `Oda kodu ${code}: ${inviteLink(code)}` : siteOrigin()}`,
    file: 'horsefun-derece',
  };
}
