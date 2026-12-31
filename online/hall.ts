import { DurableObject } from 'cloudflare:workers';
import { KEY_LENGTH, sameName } from '../src/online/league';
import { COURSES, FIELD_SIZE, HORSE_IDS, isCode, Line, LineRefusal } from '../src/online/protocol';
import { HORSES } from '../src/data/roster';
import { cleanLine, Friend, FRIENDS, HallAsk, HallTell, Invitation, LAST_CALL_SECONDS, OPEN_WAIT_SECONDS, Report, REPORTS_TO_HIDE, SILENCE_MS } from '../src/online/social';
import type { League } from './league';
import { Push, pushReady, tellPhone } from './push';

export interface HallEnv extends Push {
  LEAGUE: DurableObjectNamespace<League>;
  /** Usernames of those who keep order, separated by commas. */
  MODERATORS?: string;
}

/** The open race that whoever comes next gets into. */
interface Table {
  id: string;
  leavesAt: number;
  course: number;
  riders: number;
  openedAt: number;
}

interface Guest {
  id: string;
  name: string | null;
  mod: boolean;
}

const LINES_KEPT = 200;
const LINES_SHOWN = 60;
const LINE_AGE_MS = 7 * 86_400_000;
const REPORT_AGE_MS = 30 * 86_400_000;
const PHONES = 5;
/** The same friend is not called again within this time. */
const INVITE_MS = 60_000;
/** Nor is anybody asked to be friends more often than this in an hour. */
const ASKS_PER_HOUR = 30;

/**
 * Where everybody meets who has the online part of the game open: hands out the open races, carries the public chat,
 * knows who is friends with whom and passes calls on, to the screen or to the phone's notifications. One object for all.
 */
export class Hall extends DurableObject<HallEnv> {
  private readonly sql: SqlStorage;
  private table: Table | null = null;
  private count = 0;
  private readonly talk = new Map<string, { at: number[]; last: string }>();
  private readonly calls = new Map<string, number>();
  private readonly asks = new Map<string, number[]>();
  private readonly rate = new WeakMap<WebSocket, { second: number; count: number }>();
  private telling = false;

  constructor(ctx: DurableObjectState, env: HallEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, name TEXT NOT NULL, horse TEXT NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS ties (rider TEXT NOT NULL, other TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (rider, other)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS towards ON ties (other, kind);
      CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, rider TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS reports (what TEXT NOT NULL, by TEXT NOT NULL, author TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, counts INTEGER NOT NULL, PRIMARY KEY (what, by)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS silenced (rider TEXT PRIMARY KEY, until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS phones (token TEXT PRIMARY KEY, rider TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS owner ON phones (rider);
      CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, here INTEGER NOT NULL);
    `);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      this.table = (await ctx.storage.get<Table>('table')) ?? null;
      this.count = (await ctx.storage.get<number>('count')) ?? 0;
    });
  }

  // ---- open races

  /** The race whoever asks now rides in. `again`: they were turned away from the last one. */
  async seat(again: boolean): Promise<{ id: string; leavesAt: number; course: number }> {
    const now = Date.now();
    const t = this.table;
    const good = t && t.leavesAt - now > LAST_CALL_SECONDS * 1000 && t.riders < FIELD_SIZE;
    // Several may be turned away at the same moment; they all go to the new one
    if (!good || (again && now - t.openedAt > 2000)) {
      this.count += 1;
      const leavesAt = now + OPEN_WAIT_SECONDS * 1000;
      this.table = { id: `${Math.round(leavesAt / 1000)}-${this.count % 100}`, leavesAt, course: this.count % COURSES.length, riders: 0, openedAt: now };
      void this.ctx.storage.put({ table: this.table, count: this.count });
      this.tellNow();
    }
    return this.table!;
  }

  /** An open race says how many riders it has; -1 once it is off. */
  async filled(id: string, riders: number) {
    if (this.table?.id !== id) return;
    if (riders <= 0) this.table = null;
    else this.table.riders = riders;
    void this.ctx.storage.put('table', this.table);
    this.tellNow();
  }

  // ---- friends' rooms

  async roomHas(code: string, here: number) {
    if (here > 0) this.sql.exec('INSERT OR REPLACE INTO rooms (code, here) VALUES (?, ?)', code, here);
    else this.sql.exec('DELETE FROM rooms WHERE code = ?', code);
  }

  async hereIn(codes: string[]): Promise<Record<string, number>> {
    return Object.fromEntries(codes.flatMap((code) => this.sql.exec<{ here: number }>('SELECT here FROM rooms WHERE code = ?', code).toArray().map((r) => [code, r.here])));
  }

  /** "Let us race", to everybody of a room who is not in it. Returns how many could be told. */
  async call(room: Invitation, from: string, present: string[]): Promise<number> {
    const members = await this.env.LEAGUE.getByName('league').membersOf(room.code);
    const told = await Promise.all(members.filter((id) => id !== from && !present.includes(id)).map((id) => this.reach(id, from, room, `${room.title || `Oda ${room.code}`} seni bekliyor. Dokun, katıl.`)));
    return told.filter(Boolean).length;
  }

  /** On the screen if the game is open there, otherwise on the phone. */
  private async reach(id: string, from: string, room: Invitation, body: string): Promise<boolean> {
    if (this.tie(id, from) === 'blocked') return false;
    const screens = this.socketsOf(id);
    for (const ws of screens) this.send(ws, { t: 'called', ...room });
    if (screens.length > 0) return true;
    if (!pushReady(this.env)) return false;
    const phones = this.sql.exec<{ token: string }>('SELECT token FROM phones WHERE rider = ?', id).toArray();
    const got = await Promise.all(phones.map(async ({ token }) => {
      const there = await tellPhone(this.env, token, `${room.by}: Yarış yapalım!`, body, room.code);
      if (!there) this.sql.exec('DELETE FROM phones WHERE token = ?', token);
      return there;
    }));
    return got.some(Boolean);
  }

  // ---- keeping order

  async silencedUntil(id: string): Promise<number> {
    const until = this.sql.exec<{ until: number }>('SELECT until FROM silenced WHERE rider = ?', id).toArray()[0]?.until ?? 0;
    return until > Date.now() ? until : 0;
  }

  /** Writes a complaint down. True when it is enough to take the line away; its author is silent for a day then. */
  async report(what: string, author: { id: string; name: string }, text: string, by: { id: string; name: string | null }): Promise<boolean> {
    if (author.id === by.id) return false;
    const now = Date.now();
    this.sql.exec('DELETE FROM reports WHERE at < ?', now - REPORT_AGE_MS);
    // A guest is anybody with a new phone key, so guests are heard but do not decide
    const counts = !by.name ? 0 : this.isMod(by.name) ? REPORTS_TO_HIDE : 1;
    this.sql.exec('INSERT OR REPLACE INTO reports (what, by, author, name, text, at, counts) VALUES (?, ?, ?, ?, ?, ?, ?)', what, by.id, author.id, author.name, text, now, counts);
    if (this.sql.exec<{ n: number }>('SELECT sum(counts) AS n FROM reports WHERE what = ?', what).one().n < REPORTS_TO_HIDE) return false;
    this.sql.exec('INSERT OR REPLACE INTO silenced (rider, until) VALUES (?, ?)', author.id, now + SILENCE_MS);
    return true;
  }

  private isMod(name: string | null) {
    return !!name && (this.env.MODERATORS ?? '').split(',').some((m) => m.trim() && sameName(m) === sameName(name));
  }

  /** A rider has deleted their name. */
  async forget(id: string) {
    const known = this.sql.exec<{ rider: string }>('SELECT rider FROM ties WHERE other = ?', id).toArray().map((t) => t.rider);
    const lines = this.sql.exec<{ id: number }>('SELECT id FROM chat WHERE rider = ?', id).toArray();
    this.sql.exec('DELETE FROM people WHERE id = ?', id);
    this.sql.exec('DELETE FROM ties WHERE rider = ?1 OR other = ?1', id);
    this.sql.exec('DELETE FROM chat WHERE rider = ?', id);
    this.sql.exec('DELETE FROM reports WHERE author = ?1 OR by = ?1', id);
    this.sql.exec('DELETE FROM phones WHERE rider = ?', id);
    for (const line of lines) this.broadcast({ t: 'gone', id: line.id });
    for (const ws of this.socketsOf(id)) ws.close(1000, 'left');
    for (const other of known) this.tellSocial(other);
  }

  // ---- the connection

  override async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 2000 || this.rateOf(ws) > 20) return ws.close(1008, 'too much');
    let m: HallAsk;
    try {
      m = JSON.parse(raw) as HallAsk;
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') return this.hello(ws, m);
    const me = guestOf(ws);
    if (!me) return;
    switch (m.t) {
      case 'say':
        return this.say(ws, me, m.text);
      case 'report': {
        const line = this.sql.exec<{ rider: string; name: string; text: string }>('SELECT rider, name, text FROM chat WHERE id = ?', Number(m.id)).toArray()[0];
        if (!line) return;
        if (await this.report(`chat:${m.id}`, { id: line.rider, name: line.name }, line.text, me)) {
          this.sql.exec('DELETE FROM chat WHERE id = ?', Number(m.id));
          this.broadcast({ t: 'gone', id: Number(m.id) });
        }
        return this.send(ws, { t: 'done', what: 'reported', name: line.name });
      }
      case 'phone': {
        const token = String(m.token ?? '');
        if (m.before) this.sql.exec('DELETE FROM phones WHERE token = ? AND rider = ?', String(m.before), me.id);
        if (!me.name || !/^[\w:-]{20,400}$/.test(token)) return;
        this.sql.exec('INSERT OR REPLACE INTO phones (token, rider, at) VALUES (?, ?, ?)', token, me.id, Date.now());
        this.sql.exec(`DELETE FROM phones WHERE rider = ?1 AND token NOT IN (SELECT token FROM phones WHERE rider = ?1 ORDER BY at DESC LIMIT ${PHONES})`, me.id);
        return;
      }
      case 'reports':
        return this.tellReports(ws, me);
      case 'forgive': {
        if (!me.mod) return;
        const author = this.sql.exec<{ author: string }>('SELECT author FROM reports WHERE what = ? LIMIT 1', String(m.what)).toArray()[0]?.author;
        if (author) this.sql.exec('DELETE FROM silenced WHERE rider = ?', author);
        this.sql.exec('DELETE FROM reports WHERE what = ?', String(m.what));
        return this.tellReports(ws, me);
      }
    }
    // What is left has to do with another rider
    const name = String(m.name ?? '').slice(0, 40);
    const other = await this.env.LEAGUE.getByName('league').find(name);
    if (!other || other.id === me.id) return this.send(ws, { t: 'done', what: 'nobody', name });
    if (m.t === 'accuse') {
      await this.report(`rider:${other.id}`, other, '', { ...me, name: null });
      return this.send(ws, { t: 'done', what: 'reported', name: other.name });
    }
    if (m.t === 'block') {
      this.meet(other);
      if (m.on) {
        this.setTie(me.id, other.id, 'blocked');
        // The other one's block stands, whatever we do
        if (this.tie(other.id, me.id) !== 'blocked') this.setTie(other.id, me.id, null);
      } else if (this.tie(me.id, other.id) === 'blocked') this.setTie(me.id, other.id, null);
      this.tellSocial(me.id);
      return this.tellSocial(other.id);
    }
    // Friendship is for those who have a name themselves
    if (!me.name) return;
    if (m.t === 'befriend') return this.befriend(ws, me, other);
    if (m.t === 'part') {
      for (const [a, b] of [[me.id, other.id], [other.id, me.id]]) if (this.tie(a, b) !== 'blocked') this.setTie(a, b, null);
      this.tellSocial(me.id);
      return this.tellSocial(other.id);
    }
    if (m.t === 'invite') {
      if (this.tie(me.id, other.id) !== 'friend' || !isCode(String(m.code))) return;
      const pair = `${me.id} ${other.id}`;
      if (Date.now() - (this.calls.get(pair) ?? 0) < INVITE_MS) return this.send(ws, { t: 'done', what: 'soon', name: other.name });
      if (this.calls.size > 5000) this.calls.clear();
      this.calls.set(pair, Date.now());
      const reached = await this.reach(other.id, me.id, { code: m.code, title: '', by: me.name }, `Seni ${m.code} kodlu odasına çağırıyor. Dokun, katıl.`);
      return this.send(ws, { t: 'done', what: reached ? 'invited' : 'away', name: other.name });
    }
  }

  private async hello(ws: WebSocket, m: Extract<HallAsk, { t: 'hello' }>) {
    const key = String(m.key ?? '').slice(0, 64);
    if (key.length < KEY_LENGTH || guestOf(ws)) return;
    const { id, name } = await this.env.LEAGUE.getByName('league').rider(key, '');
    if (guestOf(ws) || ws.readyState !== WebSocket.OPEN) return;
    const me: Guest = { id, name, mod: this.isMod(name) };
    // What the privacy page promises holds also when nobody writes or complains any more
    this.sql.exec('DELETE FROM chat WHERE at < ?', Date.now() - LINE_AGE_MS);
    this.sql.exec('DELETE FROM reports WHERE at < ?', Date.now() - REPORT_AGE_MS);
    ws.serializeAttachment(me);
    if (name) {
      const horse = HORSES.some((h) => h.id === m.horse) ? m.horse : HORSE_IDS[0];
      this.sql.exec('INSERT OR REPLACE INTO people (id, name, horse, seen) VALUES (?, ?, ?, ?)', id, name, horse, Date.now());
    }
    const lines = this.sql.exec<Line & Record<string, SqlStorageValue>>(`SELECT id, at, name, text FROM chat ORDER BY id DESC LIMIT ${LINES_SHOWN}`).toArray().reverse();
    this.send(ws, { t: 'welcome', name, mod: me.mod, push: pushReady(this.env), lines });
    this.send(ws, { t: 'social', ...this.socialOf(id) });
    if (name && this.socketsOf(id).length === 1) this.tellFriendsOf(id);
    this.tellNow();
  }

  private async say(ws: WebSocket, me: Guest, raw: string) {
    const no = (why: LineRefusal) => this.send(ws, { t: 'unsaid', why });
    if (!me.name) return no('guest');
    const line = cleanLine(raw);
    if ('why' in line) return no(line.why);
    if (await this.silencedUntil(me.id)) return no('silenced');
    if (tooFast(this.talk, me.id, line.text)) return no('fast');
    const at = Date.now();
    const { id } = this.sql.exec<{ id: number }>('INSERT INTO chat (at, rider, name, text) VALUES (?, ?, ?, ?) RETURNING id', at, me.id, me.name, line.text).one();
    this.sql.exec('DELETE FROM chat WHERE id <= ? OR at < ?', id - LINES_KEPT, at - LINE_AGE_MS);
    this.broadcast({ t: 'said', line: { id, at, name: me.name, text: line.text } });
  }

  override async webSocketClose(ws: WebSocket) {
    this.gone(ws);
  }

  override async webSocketError(ws: WebSocket) {
    this.gone(ws);
  }

  private gone(ws: WebSocket) {
    const me = guestOf(ws);
    ws.serializeAttachment(null);
    if (!me) return;
    if (me.name && this.socketsOf(me.id).length === 0) {
      this.sql.exec('UPDATE people SET seen = ? WHERE id = ?', Date.now(), me.id);
      this.tellFriendsOf(me.id);
    }
    this.tellNow();
  }

  // ---- friends

  private tie(rider: string, other: string) {
    return this.sql.exec<{ kind: string }>('SELECT kind FROM ties WHERE rider = ? AND other = ?', rider, other).toArray()[0]?.kind as 'asked' | 'friend' | 'blocked' | undefined;
  }

  private setTie(rider: string, other: string, kind: 'asked' | 'friend' | 'blocked' | null) {
    if (kind) this.sql.exec('INSERT OR REPLACE INTO ties (rider, other, kind) VALUES (?, ?, ?)', rider, other, kind);
    else this.sql.exec('DELETE FROM ties WHERE rider = ? AND other = ?', rider, other);
  }

  /** Somebody who has not been in the hall yet is written down, so that their name can be shown. */
  private meet(other: { id: string; name: string }) {
    this.sql.exec('INSERT INTO people (id, name, horse, seen) VALUES (?, ?, ?, 0) ON CONFLICT DO NOTHING', other.id, other.name, HORSE_IDS[0]);
  }

  private befriend(ws: WebSocket, me: Guest, other: { id: string; name: string }) {
    const mine = this.tie(me.id, other.id);
    if (mine === 'friend') return;
    const theirs = this.tie(other.id, me.id);
    this.meet(other);
    if (theirs === 'asked') {
      this.setTie(me.id, other.id, 'friend');
      this.setTie(other.id, me.id, 'friend');
    } else {
      const n = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM ties WHERE rider = ? AND kind <> 'blocked'", me.id).one().n;
      const now = Date.now();
      const recent = (this.asks.get(me.id) ?? []).filter((t) => now - t < 3_600_000);
      if (n >= FRIENDS || recent.length >= ASKS_PER_HOUR) return this.send(ws, { t: 'done', what: 'full', name: other.name });
      if (this.asks.size > 5000) this.asks.clear();
      this.asks.set(me.id, [...recent, now]);
      // Whoever has been blocked is not told so; the question just never arrives
      this.setTie(me.id, other.id, 'asked');
      this.send(ws, { t: 'done', what: 'asked', name: other.name });
    }
    this.tellSocial(me.id);
    this.tellSocial(other.id);
  }

  private socialOf(id: string) {
    const here = this.present();
    const list = (query: string): (Friend & { id: string })[] =>
      this.sql.exec<{ id: string; name: string; horse: string; seen: number }>(query, id).toArray().map((p) => ({ ...p, here: here.has(p.id) }));
    const shown = (all: (Friend & { id: string })[]) => all.map(({ name, horse, here, seen }) => ({ name, horse, here, seen }));
    const known = (kind: string) => list(`SELECT people.id, name, horse, seen FROM ties JOIN people ON people.id = ties.other WHERE rider = ? AND kind = '${kind}' ORDER BY seen DESC`);
    const asks = list("SELECT people.id, name, horse, seen FROM ties JOIN people ON people.id = ties.rider WHERE other = ? AND kind = 'asked' ORDER BY seen DESC LIMIT 50");
    return {
      friends: shown(known('friend').sort((a, b) => Number(b.here) - Number(a.here) || b.seen - a.seen)),
      asks: shown(asks.filter((p) => this.tie(id, p.id) !== 'blocked')),
      asked: known('asked').map((p) => p.name),
      blocked: known('blocked').map((p) => p.name),
    };
  }

  private tellSocial(id: string) {
    const screens = this.socketsOf(id);
    if (screens.length === 0) return;
    const social = this.socialOf(id);
    for (const ws of screens) this.send(ws, { t: 'social', ...social });
  }

  private tellFriendsOf(id: string) {
    const here = this.present();
    for (const { other } of this.sql.exec<{ other: string }>("SELECT other FROM ties WHERE rider = ? AND kind = 'friend'", id).toArray()) if (here.has(other)) this.tellSocial(other);
  }

  private tellReports(ws: WebSocket, me: Guest) {
    if (!me.mod) return;
    const reports = this.sql.exec<Report & Record<string, SqlStorageValue>>(
      `SELECT what, name, max(text) AS text, count(*) AS by, max(at) AS at, coalesce((SELECT until FROM silenced WHERE rider = author AND until > ?), 0) AS silenced
       FROM reports GROUP BY what ORDER BY at DESC LIMIT 50`, Date.now()
    ).toArray();
    this.send(ws, { t: 'reports', reports });
  }

  // ---- everybody

  private sockets() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  private socketsOf(id: string) {
    return this.sockets().filter((ws) => guestOf(ws)?.id === id);
  }

  private present() {
    return new Set(this.sockets().flatMap((ws) => guestOf(ws)?.id ?? []));
  }

  /** How many are here and which race is filling up; what changes at once is told at once. */
  private tellNow() {
    if (this.telling) return;
    this.telling = true;
    setTimeout(() => {
      this.telling = false;
      const now = Date.now();
      const t = this.table && this.table.riders > 0 && this.table.leavesAt - now > LAST_CALL_SECONDS * 1000 ? this.table : null;
      this.broadcast({ t: 'now', here: this.present().size, table: t && { riders: t.riders, leavesIn: t.leavesAt - now, course: t.course } });
    }, 250);
  }

  private broadcast(m: HallTell) {
    const text = JSON.stringify(m);
    for (const ws of this.sockets()) if (guestOf(ws)) sendText(ws, text);
  }

  private send(ws: WebSocket, m: HallTell) {
    sendText(ws, JSON.stringify(m));
  }

  private rateOf(ws: WebSocket) {
    const second = Math.floor(Date.now() / 1000);
    const r = this.rate.get(ws);
    if (r?.second === second) return ++r.count;
    this.rate.set(ws, { second, count: 1 });
    return 1;
  }
}

/** At most one line a second and twelve a minute, and not the same one twice. Also counts the line when it may go. */
export function tooFast(talk: Map<string, { at: number[]; last: string }>, id: string, text: string): boolean {
  const now = Date.now();
  const before = talk.get(id);
  const at = before?.at.filter((t) => now - t < 60_000) ?? [];
  const latest = at[at.length - 1] ?? 0;
  if (now - latest < 1000 || at.length >= 12 || (before?.last === text && now - latest < 20_000)) return true;
  if (talk.size > 2000) talk.clear();
  talk.set(id, { at: [...at, now], last: text });
  return false;
}

const guestOf = (ws: WebSocket) => (ws.deserializeAttachment() as Guest | null) ?? null;
function sendText(ws: WebSocket, text: string) {
  try {
    ws.send(text);
  } catch {
    // Already closing.
  }
}
