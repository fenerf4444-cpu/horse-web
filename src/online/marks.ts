/**
 * The record hunt: every online course has four times to beat. Every horse is level online and course and weather never
 * change, so the same times are fair to everybody. The master's time is the quickest of a rider who never missed the
 * stride, measured by `tools/qa/marks.ts`; a record of the course counts only below it.
 */
import type { CourseTime } from './league';
import { COURSES } from './protocol';

/** Seconds, in the order of `COURSES`. */
export const MASTER: readonly number[] = [82.7, 84.26, 94.82, 77.91, 96.61, 84.22, 90.13, 84.51, 90.93, 95.63, 78.84, 107.13, 71.52, 84.22];
export const MASTER_NAME = 'Usta Jokey';

/** The marks from the hardest down: share of the master's time, and what it is worth in the hunt. */
const MARKS = [
  { key: 'usta', name: 'Usta', share: 1, points: 4 },
  { key: 'altin', name: 'Altın', share: 1.006, points: 3 },
  { key: 'gumus', name: 'Gümüş', share: 1.018, points: 2 },
  { key: 'bronz', name: 'Bronz', share: 1.032, points: 1 },
] as const;

const markTime = (course: number, share: number) => Math.round(MASTER[course] * share * 100) / 100;
export const beatsMaster = (course: number, time: number) => time < MASTER[course];
/** The best mark a time has reached. The master has to be beaten, the others only reached. */
export const medalOf = (course: number, time: number) => MARKS.find((m) => (m.key === 'usta' ? beatsMaster(course, time) : time <= markTime(course, m.share))) ?? null;
/** The next mark up from a time, or the first one for a rider without a time. */
export function nextMark(course: number, time?: number) {
  const reached = time === undefined ? null : medalOf(course, time);
  const at = reached ? MARKS.indexOf(reached) : MARKS.length;
  const next = MARKS[at - 1];
  return next ? { name: next.name, time: markTime(course, next.share) } : null;
}

const TITLES: readonly [number, string][] = [[0, 'Çaylak avcı'], [6, 'Bronz avcı'], [16, 'Gümüş avcı'], [30, 'Altın avcı'], [48, 'Pistlerin efendisi']];
export const HUNT_MAX = COURSES.length * MARKS[0].points;

/** Where a rider stands in the hunt, from their best time on each course. */
export function huntOf(bests: readonly Pick<CourseTime, 'course' | 'time'>[]) {
  const points = bests.reduce((sum, b) => sum + (medalOf(b.course, b.time)?.points ?? 0), 0);
  const at = TITLES.filter(([from]) => points >= from).length - 1;
  const next = TITLES[at + 1];
  return { points, title: TITLES[at][1], next: next ? { title: next[1], missing: next[0] - points } : null };
}
