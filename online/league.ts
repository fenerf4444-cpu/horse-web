import { DurableObject } from 'cloudflare:workers';
import { ALL_TIME, LeagueRow, LeagueTable, NameRefusal, sameName, seasonOf, wantedName } from '../src/online/league';

const TOP = 50;
/** Phones on one mobile network can share an address, so this only stops a script. */
const NAMES_PER_HOUR = 40;

export interface Score {
  key: string;
  horse: string;
  points: number;
  won: boolean;
}

/** Usernames and points: one object for everybody. A rider is known by the key on their phone, of which only the hash is kept. */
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
    `);
  }

  private nameOf(id: string) {
    return this.sql.exec<{ name: string }>('SELECT name FROM riders WHERE id = ?', id).toArray()[0]?.name ?? null;
  }

  /** A username is given once; asking again returns the one the rider has. */
  async claim(key: string, raw: unknown, address: string): Promise<{ name: string } | { why: NameRefusal }> {
    const id = await hash(key);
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
  async rider(key: string, brought: string): Promise<{ name: string | null; taken: boolean }> {
    const name = this.nameOf(await hash(key));
    const taken = !name && this.sql.exec('SELECT 1 FROM riders WHERE same = ?', sameName(brought)).toArray().length > 0;
    return { name, taken };
  }

  /** Counts a race once, even when the room is not sure its first message arrived and says it again. */
  async award(race: string, scores: Score[]) {
    const now = Date.now();
    const seasons = [seasonOf(now), ALL_TIME];
    const ids = await Promise.all(scores.map((s) => hash(s.key)));
    // From here on nothing waits, so the race is written down completely or not at all
    if (this.sql.exec('INSERT INTO counted (race, at) VALUES (?, ?) ON CONFLICT DO NOTHING', race, now).rowsWritten === 0) return;
    this.sql.exec('DELETE FROM counted WHERE at < ?', now - 7 * 86_400_000);
    for (const [i, s] of scores.entries()) {
      const id = ids[i];
      if (!this.nameOf(id)) continue;
      for (const season of seasons) {
        this.sql.exec(
          `INSERT INTO scores (season, rider, horse, points, wins, races) VALUES (?, ?, ?, ?, ?, 1)
           ON CONFLICT (season, rider) DO UPDATE SET horse = excluded.horse, points = points + excluded.points, wins = wins + excluded.wins, races = races + 1`,
          season, id, s.horse, s.points, s.won ? 1 : 0
        );
      }
    }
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

    const id = await hash(key);
    const name = this.nameOf(id);
    let me: LeagueRow | null = null;
    if (name) {
      const mine = this.sql.exec<Omit<LeagueRow, 'place' | 'name'>>('SELECT horse, points, wins, races FROM scores WHERE season = ? AND rider = ?', season, id).toArray()[0];
      const better = mine && this.sql.exec<{ n: number }>('SELECT count(*) AS n FROM scores WHERE season = ? AND (points > ? OR (points = ? AND wins > ?))', season, mine.points, mine.points, mine.wins).one().n;
      me = mine ? { place: better! + 1, name, ...mine } : { place: 0, name, horse: '', points: 0, wins: 0, races: 0 };
    }
    return { season, top, riders, me };
  }

  /** Out of the league: the name is free again and the points are gone. */
  async leave(key: string) {
    const id = await hash(key);
    this.sql.exec('DELETE FROM scores WHERE rider = ?', id);
    this.sql.exec('DELETE FROM riders WHERE id = ?', id);
  }
}

async function hash(key: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}
