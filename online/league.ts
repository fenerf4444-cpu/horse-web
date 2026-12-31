import { DurableObject } from 'cloudflare:workers';
import { ALL_TIME, Career, CourseBoard, CourseTime, LeagueRow, LeagueTable, MyRoom, NameRefusal, Records, Run, sameName, seasonOf, wantedName } from '../src/online/league';
import { COURSES, News } from '../src/online/protocol';

const TOP = 50;
/** Phones on one mobile network can share an address, so this only stops a script. */
const NAMES_PER_HOUR = 40;
const RUNS_KEPT = 30;
const ROOMS_KEPT = 30;
/** Between coming back from Google and the game picking the answer up. */
const TICKET_MS = 10 * 60_000;

export interface Score {
  key: string;
  horse: string;
  points: number;
  won: boolean;
  /** Only absent for races handed in by a room from before the careers. */
  run?: {
    course: number;
    place: number;
    time: number | null;
    riders: number;
    /** Whether there were enough riders for league points. */
    counts: boolean;
    index: number;
  };
}

/**
 * Usernames, points, careers and course records: one object for everybody. A rider is known by the key on their phone,
 * of which only the hash is kept. The hash of the first key is the rider's id; `keys` holds the phones that joined later.
 */
export class League extends DurableObject {
  private readonly sql: SqlStorage;
  private readonly claims = new Map<string, number[]>();

  constructor(ctx: DurableObjectState, env: never) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS riders (id TEXT PRIMARY KEY, name TEXT NOT NULL, same TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS scores (season TEXT NOT NULL, rider TEXT NOT NULL, horse TEXT NOT NULL, points INTEGER NOT NULL, wins INTEGER NOT NULL, races INTEGER NOT NULL, PRIMARY KEY (season, rider));
      CREATE TABLE IF NOT EXISTS counted (race TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS ranking ON scores (season, points DESC, wins DESC);
      CREATE TABLE IF NOT EXISTS keys (key TEXT PRIMARY KEY, rider TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS google (account TEXT PRIMARY KEY, rider TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS tickets (ticket TEXT PRIMARY KEY, proof TEXT NOT NULL, account TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS careers (rider TEXT PRIMARY KEY, races INTEGER NOT NULL, wins INTEGER NOT NULL, podiums INTEGER NOT NULL, streak INTEGER NOT NULL, longest INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS runs (rider TEXT NOT NULL, at INTEGER NOT NULL, course INTEGER NOT NULL, horse TEXT NOT NULL, place INTEGER NOT NULL, time REAL, riders INTEGER NOT NULL, PRIMARY KEY (rider, at)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS bests (course INTEGER NOT NULL, rider TEXT NOT NULL, time REAL NOT NULL, horse TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (course, rider)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS quickest ON bests (course, time);
      CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, title TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS members (rider TEXT NOT NULL, code TEXT NOT NULL, shown INTEGER NOT NULL, PRIMARY KEY (rider, code)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS belongs ON members (code);
      CREATE TABLE IF NOT EXISTS tally (day TEXT NOT NULL, name TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, name)) WITHOUT ROWID;
    `);
  }

  /** One more of something players did, today. */
  count(name: string) {
    const day = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
    this.sql.exec('INSERT INTO tally VALUES (?, ?, 1) ON CONFLICT (day, name) DO UPDATE SET n = n + 1', day, name);
  }

  /** The last month of counts. */
  counts() {
    return this.sql.exec<{ day: string; name: string; n: number }>("SELECT day, name, n FROM tally WHERE day >= date('now', '-30 days') ORDER BY day DESC, name").toArray();
  }

  /** The rider a phone belongs to. */
  private async idOf(key: string) {
    const own = await hash(key);
    return this.sql.exec<{ rider: string }>('SELECT rider FROM keys WHERE key = ?', own).toArray()[0]?.rider ?? own;
  }

  private nameOf(id: string) {
    return this.sql.exec<{ name: string }>('SELECT name FROM riders WHERE id = ?', id).toArray()[0]?.name ?? null;
  }

  /** A username is given once; asking again returns the one the rider has. */
  async claim(key: string, raw: unknown, address: string): Promise<{ name: string } | { why: NameRefusal }> {
    const id = await this.idOf(key);
    const has = this.nameOf(id);
    if (has) return { name: has };
    const wanted = wantedName(raw);
    if ('why' in wanted) return wanted;
    const now = Date.now();
    const recent = (this.claims.get(address) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= NAMES_PER_HOUR) return { why: 'busy' };
    const given = this.sql.exec('INSERT INTO riders (id, name, same) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', id, wanted.name, sameName(wanted.name));
    if (given.rowsWritten === 0) return { why: 'taken' };
    if (this.claims.size > 5000) this.claims.clear();
    this.claims.set(address, [...recent, now]);
    return wanted;
  }

  /** Who a rider at the door of a room is, and whether the name they bring along belongs to someone else. */
  async rider(key: string, brought: string): Promise<{ id: string; name: string | null; taken: boolean }> {
    const id = await this.idOf(key);
    const name = this.nameOf(id);
    const taken = !name && this.sql.exec('SELECT 1 FROM riders WHERE same = ?', sameName(brought)).toArray().length > 0;
    return { id, name, taken };
  }

  /** A registered rider by the name others see. */
  async find(name: string): Promise<{ id: string; name: string } | null> {
    return this.sql.exec<{ id: string; name: string }>('SELECT id, name FROM riders WHERE same = ?', sameName(name)).toArray()[0] ?? null;
  }

  /** Counts a race once, even when the room is not sure its first message arrived and says it again. */
  async award(race: string, scores: Score[]): Promise<News[]> {
    const now = Date.now();
    const seasons = [seasonOf(now), ALL_TIME];
    const ids = await Promise.all(scores.map((s) => this.idOf(s.key)));
    // From here on nothing waits, so the race is written down completely or not at all
    if (this.sql.exec('INSERT INTO counted (race, at) VALUES (?, ?) ON CONFLICT DO NOTHING', race, now).rowsWritten === 0) return [];
    this.sql.exec('DELETE FROM counted WHERE at < ?', now - 7 * 86_400_000);
    for (const [i, s] of scores.entries()) {
      const id = ids[i];
      if (!this.nameOf(id)) continue;
      if (s.run) this.writeRun(id, s, now);
      if (s.run && !s.run.counts) continue;
      for (const season of seasons) {
        this.sql.exec(
          `INSERT INTO scores (season, rider, horse, points, wins, races) VALUES (?, ?, ?, ?, ?, 1)
           ON CONFLICT (season, rider) DO UPDATE SET horse = excluded.horse, points = points + excluded.points, wins = wins + excluded.wins, races = races + 1`,
          season, id, s.horse, s.points, s.won ? 1 : 0
        );
      }
    }
    return this.writeBests(scores, ids, now);
  }

  private writeRun(id: string, { horse, run }: Score, now: number) {
    const { course, place, time, riders } = run!;
    const podium = time !== null && place <= 3 ? 1 : 0;
    this.sql.exec(
      `INSERT INTO careers (rider, races, wins, podiums, streak, longest) VALUES (?1, 1, ?2, ?3, ?3, ?3)
       ON CONFLICT (rider) DO UPDATE SET races = races + 1, wins = wins + ?2, podiums = podiums + ?3,
         streak = CASE ?3 WHEN 1 THEN streak + 1 ELSE 0 END, longest = max(longest, CASE ?3 WHEN 1 THEN streak + 1 ELSE 0 END)`,
      id, time !== null && place === 1 ? 1 : 0, podium
    );
    this.sql.exec('INSERT OR REPLACE INTO runs (rider, at, course, horse, place, time, riders) VALUES (?, ?, ?, ?, ?, ?, ?)', id, now, course, horse, place, time, riders);
    this.sql.exec(`DELETE FROM runs WHERE rider = ?1 AND at <= (SELECT at FROM runs WHERE rider = ?1 ORDER BY at DESC LIMIT 1 OFFSET ${RUNS_KEPT})`, id);
  }

  /** Personal bests and the record of the course. The quickest goes first, so that one race has one record holder. */
  private writeBests(scores: Score[], ids: string[], now: number): News[] {
    const news: News[] = [];
    const timed = scores.flatMap((s, i) => (s.run && s.run.time !== null && this.nameOf(ids[i]) ? [{ id: ids[i], horse: s.horse, ...s.run, time: s.run.time }] : []));
    for (const { id, horse, course, time, index } of timed.sort((a, b) => a.time - b.time)) {
      const record = this.quickest(course, 1)[0];
      const own = this.sql.exec<{ time: number }>('SELECT time FROM bests WHERE course = ? AND rider = ?', course, id).toArray()[0];
      if (own && own.time <= time) continue;
      this.sql.exec('INSERT OR REPLACE INTO bests (course, rider, time, horse, at) VALUES (?, ?, ?, ?, ?)', course, id, time, horse, now);
      if (own) news.push({ index, kind: 'best', before: { name: this.nameOf(id)!, time: own.time } });
      if (!record || time < record.time) news.push({ index, kind: 'course', before: record && { name: record.name, time: record.time } });
    }
    return news;
  }

  private quickest(course: number, n: number): CourseTime[] {
    return this.sql.exec<CourseTime & Record<string, SqlStorageValue>>(
      'SELECT course, name, horse, time, at FROM bests JOIN riders ON riders.id = bests.rider WHERE course = ? ORDER BY time, at LIMIT ?', course, n
    ).toArray();
  }

  /** The rider's own career, or that of somebody by name. */
  async career(key: string, name: unknown): Promise<Career | null> {
    const id = name ? this.sql.exec<{ id: string }>('SELECT id FROM riders WHERE same = ?', sameName(String(name).slice(0, 40))).toArray()[0]?.id : await this.idOf(key);
    const called = id && this.nameOf(id);
    if (!called) return null;
    const c = this.sql.exec<Pick<Career, 'races' | 'wins' | 'podiums' | 'streak' | 'longest'>>('SELECT races, wins, podiums, streak, longest FROM careers WHERE rider = ?', id).toArray()[0];
    return {
      name: called,
      ...(c ?? { races: 0, wins: 0, podiums: 0, streak: 0, longest: 0 }),
      points: this.sql.exec<{ points: number }>('SELECT points FROM scores WHERE season = ? AND rider = ?', ALL_TIME, id).toArray()[0]?.points ?? 0,
      runs: this.sql.exec<Run & Record<string, SqlStorageValue>>(`SELECT at, course, horse, place, time, riders FROM runs WHERE rider = ? ORDER BY at DESC LIMIT ${RUNS_KEPT}`, id).toArray(),
      bests: this.bestsOf(id),
      records: this.courseRecords(),
    };
  }

  private bestsOf(id: string): CourseTime[] {
    return COURSES.flatMap((_, course) => this.sql.exec<CourseTime & Record<string, SqlStorageValue>>(
      'SELECT course, name, horse, time, at FROM bests JOIN riders ON riders.id = bests.rider WHERE course = ? AND rider = ?', course, id
    ).toArray());
  }

  private courseRecords(): CourseTime[] {
    return COURSES.flatMap((_, course) => this.quickest(course, 1));
  }

  async records(key: string): Promise<Records> {
    return { records: this.courseRecords(), mine: this.bestsOf(await this.idOf(key)) };
  }

  async course(key: string, course: number): Promise<CourseBoard> {
    const mine = this.sql.exec<{ time: number }>('SELECT time FROM bests WHERE course = ? AND rider = ?', course, await this.idOf(key)).toArray()[0];
    const quicker = mine && this.sql.exec<{ n: number }>('SELECT count(*) AS n FROM bests WHERE course = ? AND time < ?', course, mine.time).one().n;
    return { top: this.quickest(course, 20), me: mine ? { place: quicker! + 1, time: mine.time } : null };
  }

  /** A friends' room tells who belongs to it, when somebody new comes, it gets a name or a race is over. */
  async room(code: string, title: string, rider: string | null) {
    this.sql.exec('INSERT OR REPLACE INTO rooms (code, title, at) VALUES (?, ?, ?)', code, title, Date.now());
    if (rider) this.sql.exec('INSERT OR REPLACE INTO members (rider, code, shown) VALUES (?, ?, 1)', rider, code);
  }

  async roomGone(code: string) {
    this.sql.exec('DELETE FROM rooms WHERE code = ?', code);
    this.sql.exec('DELETE FROM members WHERE code = ?', code);
  }

  /** Who wants to hear of a room: its members who still have it on their list. */
  async membersOf(code: string): Promise<string[]> {
    return this.sql.exec<{ rider: string }>('SELECT rider FROM members WHERE code = ? AND shown = 1', code).toArray().map((m) => m.rider);
  }

  async rooms(key: string): Promise<MyRoom[]> {
    return this.sql.exec<MyRoom & Record<string, SqlStorageValue>>(
      `SELECT rooms.code, title, at, (SELECT count(*) FROM members m WHERE m.code = rooms.code) AS members
       FROM members JOIN rooms ON rooms.code = members.code WHERE rider = ? AND shown = 1 ORDER BY at DESC LIMIT ${ROOMS_KEPT}`, await this.idOf(key)
    ).toArray();
  }

  /** Off the rider's list; what they did there stays in the room until they delete their name. */
  async hideRoom(key: string, code: string) {
    this.sql.exec('UPDATE members SET shown = 0 WHERE rider = ? AND code = ?', await this.idOf(key), code);
  }

  /** Somebody has signed in with Google. The ticket only helps the phone that asked for it: `proof` is the hash of a secret it kept. */
  async ticket(proof: string, account: string): Promise<string> {
    const ticket = crypto.randomUUID();
    const id = await hash(`google ${account}`);
    this.sql.exec('DELETE FROM tickets WHERE at < ?', Date.now() - TICKET_MS);
    this.sql.exec('INSERT INTO tickets (ticket, proof, account, at) VALUES (?, ?, ?, ?)', ticket, proof, id, Date.now());
    return ticket;
  }

  /** Ties the Google account to the rider on this phone, or brings the rider of that account here. */
  async google(key: string, ticket: string, secret: string): Promise<{ name: string | null } | { why: 'ticket' } | { why: 'other'; name: string }> {
    const [phone, mine, proof] = await Promise.all([hash(key), this.idOf(key), hash(secret)]);
    const t = this.sql.exec<{ account: string; at: number }>('DELETE FROM tickets WHERE ticket = ? AND proof = ? RETURNING account, at', ticket, proof).toArray()[0];
    if (!t || t.at < Date.now() - TICKET_MS) return { why: 'ticket' };
    const theirs = this.sql.exec<{ rider: string }>('SELECT rider FROM google WHERE account = ?', t.account).toArray()[0]?.rider;
    const known = theirs && this.nameOf(theirs);
    if (theirs === mine) return { name: this.nameOf(mine) };
    if (known) {
      if (this.nameOf(mine)) return { why: 'other', name: known };
      this.sql.exec('INSERT OR REPLACE INTO keys (key, rider) VALUES (?, ?)', phone, theirs);
      return { name: known };
    }
    this.sql.exec('DELETE FROM google WHERE account = ? OR rider = ?', t.account, mine);
    this.sql.exec('INSERT INTO google (account, rider) VALUES (?, ?)', t.account, mine);
    return { name: this.nameOf(mine) };
  }

  async linked(key: string): Promise<boolean> {
    return this.sql.exec('SELECT 1 FROM google WHERE rider = ?', await this.idOf(key)).toArray().length > 0;
  }

  async table(key: string, allTime: boolean): Promise<LeagueTable> {
    const season = allTime ? ALL_TIME : seasonOf(Date.now());
    const top: LeagueRow[] = [];
    const rows = this.sql.exec<Omit<LeagueRow, 'place'>>(
      `SELECT name, horse, points, wins, races FROM scores JOIN riders ON riders.id = scores.rider
       WHERE season = ? ORDER BY points DESC, wins DESC, races, name LIMIT ${TOP}`, season
    );
    for (const row of rows) {
      const above = top[top.length - 1];
      top.push({ place: above && above.points === row.points && above.wins === row.wins ? above.place : top.length + 1, ...row });
    }
    const riders = this.sql.exec<{ n: number }>('SELECT count(*) AS n FROM scores WHERE season = ?', season).one().n;

    const id = await this.idOf(key);
    const name = this.nameOf(id);
    let me: LeagueRow | null = null;
    if (name) {
      const mine = this.sql.exec<Omit<LeagueRow, 'place' | 'name'>>('SELECT horse, points, wins, races FROM scores WHERE season = ? AND rider = ?', season, id).toArray()[0];
      const better = mine && this.sql.exec<{ n: number }>('SELECT count(*) AS n FROM scores WHERE season = ? AND (points > ? OR (points = ? AND wins > ?))', season, mine.points, mine.points, mine.wins).one().n;
      me = mine ? { place: better! + 1, name, ...mine } : { place: 0, name, horse: '', points: 0, wins: 0, races: 0 };
    }
    return { season, top, riders, me };
  }

  /** Out of the league: the name is free again and everything about the rider is gone. Returns the rooms that still know them. */
  async leave(key: string): Promise<{ id: string; rooms: string[] }> {
    const id = await this.idOf(key);
    const rooms = this.sql.exec<{ code: string }>('SELECT code FROM members WHERE rider = ?', id).toArray().map((r) => r.code);
    for (const table of ['scores', 'careers', 'runs', 'bests', 'members', 'google', 'keys']) this.sql.exec(`DELETE FROM ${table} WHERE rider = ?`, id);
    this.sql.exec('DELETE FROM riders WHERE id = ?', id);
    return { id, rooms };
  }
}

export async function hash(key: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}
