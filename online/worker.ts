/**
 * The room server of the online race: one Durable Object per room, on Cloudflare's free plan.
 * It never simulates a horse. It seats the players, sends everybody to the gates by one clock, passes the riders'
 * reports on and writes down who came home when. See online/README.md for how to deploy it and what the free plan carries.
 */
import { DurableObject } from 'cloudflare:workers';
import { Dress, OWN_ID, readDress } from '../src/data/ownHorse';
import { KEY_LENGTH, LEAGUE_RIDERS, pointsFor } from '../src/online/league';
import {
  CODE_LETTERS, COURSES, ClientMessage, FIELD_SIZE, HORSE_IDS, HorseReport, LOADING_SECONDS, Line, LineRefusal, Member, News, OLDEST_PROTOCOL, PROTOCOL, Placing, ROOM_CODE_LENGTH, RaceCard, ServerMessage,
  cleanCode, cleanName, cleanTitle, isCode,
} from '../src/online/protocol';
import { HORSES } from '../src/data/roster';
import { formatRaceTime } from '../src/utils/timeFormat';
import { cleanLine } from '../src/online/social';
import { Google, googleReady, googleReturn, googleStart } from './google';
import { Hall, HallEnv, tooFast } from './hall';
import { hash, League, Score } from './league';

export { Hall, League };

interface Env extends Google, HallEnv {
  ROOMS: DurableObjectNamespace<Room>;
  HALL: DurableObjectNamespace<Hall>;
  LEAGUE: DurableObjectNamespace<League>;
}

const ORIGINS = [/^https:\/\/([a-z0-9-]+\.)?(horsetjk|playhorsefun)\.pages\.dev$/, /^https?:\/\/localhost(:\d+)?$/, /^https?:\/\/127\.0\.0\.1(:\d+)?$/, /^capacitor:\/\/localhost$/];

/** Everything that is counted; anything else sent here is dropped. */
const COUNTED = new Set([
  'open', 'open_new', 'back_d1', 'back_d7', 'first_offer', 'first_start', 'first_go', 'first_finish', 'first_skip',
  'daily_start', 'daily_finish', 'daily_share', 'ghost_open', 'ghost_finish',
  'left_title', 'left_hub', 'left_career', 'left_racing', 'left_daily', 'left_online', 'left_other',
]);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') ?? '';
    const known = ORIGINS.some((o) => o.test(origin));
    if (url.pathname === '/olcum') {
      if (request.method === 'GET') return Response.json(await env.LEAGUE.getByName('league').counts(), { headers: { 'Cache-Control': 'no-store' } });
      const name = known && request.method === 'POST' && Number(request.headers.get('Content-Length')) < 40 ? await request.text() : '';
      if (COUNTED.has(name)) await env.LEAGUE.getByName('league').count(name);
      return new Response(null, { status: 204 });
    }
    if (known && request.method === 'POST' && url.pathname.startsWith('/league/')) return league(request, env, url.pathname.slice(8), origin);
    if (request.method === 'GET' && url.pathname === '/google') return googleStart(url, env, ORIGINS);
    if (request.method === 'GET' && url.pathname === '/google/back') return googleReturn(url, env, ORIGINS);
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('horsetjk online', { status: url.pathname === '/' ? 200 : 426 });
    if (!known) return new Response('Origin not allowed', { status: 403 });

    if (url.pathname === '/hall') return env.HALL.getByName('hall').fetch(request);
    const params = new URLSearchParams();
    let name: string;
    if (url.pathname === '/open') {
      // A rider whose connection broke asks for the same race again; anybody else gets the one that is filling up
      const back = /^\d{1,12}-\d{1,2}$/.exec(url.searchParams.get('room') ?? '')?.[0];
      const seat = back ? { id: back } : await env.HALL.getByName('hall').seat(Number(url.searchParams.get('table')) > 0);
      name = `open-${seat.id}`;
      params.set('open', seat.id);
      if ('leavesAt' in seat) {
        params.set('leaves', String(seat.leavesAt));
        params.set('course', String(seat.course));
      }
    } else {
      const code = cleanCode(url.pathname.replace(/^\/friends\//, ''));
      if (!url.pathname.startsWith('/friends/') || !isCode(code)) return new Response('No such room', { status: 404 });
      name = `friends-${code}`;
      params.set('code', code);
      for (const how of ['new', 'back']) if (url.searchParams.has(how)) params.set(how, '1');
    }
    return env.ROOMS.getByName(name).fetch(new Request(`https://room/?${params}`, request));
  },
} satisfies ExportedHandler<Env>;

/** Usernames and the table. The key travels in the body, so it never ends up in an address or a log. */
async function league(request: Request, env: Env, what: string, origin: string): Promise<Response> {
  const answer = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' } });
  const text = await request.text();
  let ask: { key?: unknown; name?: unknown; all?: unknown; course?: unknown; code?: unknown; ticket?: unknown; secret?: unknown };
  try {
    ask = text.length < 500 ? JSON.parse(text) ?? {} : {};
  } catch {
    ask = {};
  }
  const key = String(ask.key ?? '');
  if (key.length < KEY_LENGTH || key.length > 64) return answer({ why: 'key' }, 400);
  const book = env.LEAGUE.getByName('league');
  if (what === 'name') return answer(await book.claim(key, ask.name, request.headers.get('CF-Connecting-IP') ?? ''));
  if (what === 'table') return answer(await book.table(key, ask.all === true));
  if (what === 'career') return answer(await book.career(key, ask.name));
  if (what === 'course') return COURSES[Number(ask.course)] ? answer(await book.course(key, Number(ask.course))) : answer({ why: 'course' }, 400);
  if (what === 'records') return answer(await book.records(key));
  if (what === 'rooms') {
    const rooms = await book.rooms(key);
    const here = await env.HALL.getByName('hall').hereIn(rooms.map((r) => r.code)).catch(() => ({}) as Record<string, number>);
    return answer(rooms.map((r) => ({ ...r, here: here[r.code] ?? 0 })));
  }
  if (what === 'hide') {
    await book.hideRoom(key, cleanCode(String(ask.code ?? '')));
    return answer({});
  }
  if (what === 'ways') return answer({ google: googleReady(env), linked: googleReady(env) && (await book.linked(key)) });
  if (what === 'google') return answer(await book.google(key, String(ask.ticket ?? ''), String(ask.secret ?? '')));
  if (what === 'leave') {
    const { id, rooms } = await book.leave(key);
    await Promise.all([env.HALL.getByName('hall').forget(id), ...rooms.map((code) => env.ROOMS.getByName(`friends-${code}`).forget(id))]);
    return answer({});
  }
  return answer({ why: 'path' }, 404);
}

/** Kept with the connection, so it survives the room falling asleep. */
interface Seat {
  key: string;
  /** Who the league knows them as, whichever phone they hold. */
  id?: string;
  seat: number;
  name: string;
  horse: string;
  dress?: Dress;
  ready: boolean;
  /** Has a username, so races count for the league. */
  league?: boolean;
}

interface Race extends RaceCard {
  pacer: number;
  home: Record<number, number>;
  /** Seats whose horses run on without their rider: walked out, or not heard from for too long. */
  gone: number[];
  /** Those of them who walked out themselves; the others may come back. */
  left: number[];
  /** Who may come back into the race after a lost connection: the rider's key and seat. */
  riders: Record<string, number>;
  /** The riders with a username: seat and id. */
  named?: Record<number, string>;
  /** The seats that ride for the league; empty when there are too few of them. */
  league: number[];
  /** The race is ended by then at the latest. */
  deadline: number;
  /** When a rider whose connection broke counts as gone. */
  waitUntil: number | null;
  /** When the race may end after riders were given up; the pacer first says how their horses fared. */
  settleAt: number | null;
  ended: boolean;
  /** Kept for riders who come back too late to have heard it. */
  result: Extract<ServerMessage, { t: 'end' }> | null;
}

interface RoomState {
  open: boolean;
  code: string;
  course: number;
  /** The seat that may start a friends' room. */
  owner: number;
  /** The id of the rider who made a friends' room; it is theirs again whenever they come back. */
  founder: string;
  leavesAt: number | null;
  races: number;
  race: Race | null;
  /** Since when nobody is here. */
  emptyAt: number | null;
  /** Points the league has not confirmed yet. */
  owed: { id: string; scores: Score[] }[];
  payAt: number;
  payTries: number;
  /** Where the riders of an open race meet again, once somebody has asked for it. */
  again?: { code: string; by: string };
}

/** The chat of a friends' room. The author's id stays here; the phones only get the name. */
interface Talk {
  next: number;
  lines: (Line & { rider: string })[];
}

/** What a friends' room remembers while nobody is in it. Only riders with a username are written down. */
interface Book {
  title: string;
  members: Record<string, Member>;
}

/** More than this in a second is not passed on: a phone coming out of a dead spot sends its backlog all at once. */
const MAX_MESSAGES_PER_SECOND = 30;
const FLOOD_PER_SECOND = 300;
/** A pacer that says nothing for this long is replaced by the next rider heard from. */
const PACER_SILENCE_MS = 2000;
/** How long the race waits for a rider whose connection broke. */
const COME_BACK_MS = 20_000;
/** An empty room stays for a while: whoever sends the code around in another app has lost the connection by then. */
const KEEP_FRIENDS_MS = 15 * 60_000;
const KEEP_OPEN_MS = 3 * 60_000;
/** A friends' room with members lasts this long after the last visit. */
const KEEP_MEMBERS_MS = 365 * 86_400_000;
const MEMBERS = 60;
const LINES_KEPT = 100;
/** The members of a room are called once in this time at most. */
const CALL_MS = 90_000;
const PAY_TRIES = 12;
/** The fastest anyone can average, metres per second; a quicker time is not believed. */
const FASTEST = 19.5;
const SLOWEST = 9;
/** No horse is faster than this at any moment, metres per second. */
const TOP_SPEED = 25;

export class Room extends DurableObject<Env> {
  private room: RoomState | null = null;
  private book: Book = { title: '', members: {} };
  private talk: Talk = { next: 1, lines: [] };
  private readonly talkers = new Map<string, { at: number[]; last: string }>();
  private calledAt = 0;
  /** What the hall was last told about how many are here. */
  private counted = -2;
  /** Only needed while horses are running, and then the room is awake. */
  private readonly last = new Map<number, { at: number; report: HorseReport }>();
  /** When each rider's phone last said something about the race. */
  private readonly heard = new Map<number, number>();
  private pacerHeard = 0;
  private readonly rate = new WeakMap<WebSocket, { second: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      const room = await ctx.storage.get<RoomState>('room');
      this.book = (await ctx.storage.get<Book>('book')) ?? this.book;
      this.talk = (await ctx.storage.get<Talk>('talk')) ?? this.talk;
      // A room from before the last update of the server lacks what has been added since
      this.room = room ? { ...room, founder: room.founder ?? '', emptyAt: room.emptyAt ?? null, owed: room.owed ?? [], payAt: room.payAt ?? 0, payTries: room.payTries ?? 0 } : null;
      if (this.room?.race) this.room.race = { ...this.room.race, left: this.room.race.left ?? [], waitUntil: this.room.race.waitUntil ?? null, settleAt: this.room.race.settleAt ?? null, result: this.room.race.result ?? null };
    });
  }

  override async fetch(request: Request): Promise<Response> {
    const q = new URL(request.url).searchParams;
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const open = q.get('open');
    const code = open ?? q.get('code') ?? '';
    if (!this.room) {
      if (open ? !(Number(q.get('leaves')) > Date.now()) : !q.has('new') && !q.has('back')) {
        this.refuse(server, 'unknown');
        return new Response(null, { status: 101, webSocket: client });
      }
      const leavesAt = q.has('leaves') ? Number(q.get('leaves')) : null;
      this.room = {
        open: !!open, code, owner: 0, founder: '', leavesAt, races: 0, race: null, emptyAt: Date.now(), owed: [], payAt: 0, payTries: 0,
        course: Number(q.get('course')) || 0,
      };
      this.save();
      this.plan();
    } else if (!open && q.has('new') && (this.seats().length > 0 || Object.keys(this.book.members).length > 0)) {
      this.refuse(server, 'busy');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const rate = this.rateOf(ws);
    if (typeof raw !== 'string' || raw.length > 4000 || rate > FLOOD_PER_SECOND) {
      ws.close(1008, 'too much');
      return;
    }
    let m: ClientMessage;
    try {
      m = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }
    if (!m || typeof m !== 'object' || !this.room) return;
    if (m.t === 'clock') return this.send(ws, { t: 'clock', c: Number(m.c), now: Date.now() });
    if (m.t === 'hello') return this.hello(ws, m);
    const me = seatOf(ws);
    if (!me) return;
    const room = this.room;
    const race = room.race && !room.race.ended ? room.race : null;
    switch (m.t) {
      case 's':
        if (race && m.r === race.no && rate <= MAX_MESSAGES_PER_SECOND) this.passOn(ws, me, race, m);
        break;
      case 'home':
        if (race && m.r === race.no && Array.isArray(m.h)) this.home(me, race, m.h);
        break;
      case 'leave':
        // Whoever is home already has ridden the race to the end
        if (race && this.ridingStill(race, me.seat) && !race.left.includes(me.seat)) {
          race.left.push(me.seat);
          if (!race.gone.includes(me.seat)) race.gone.push(me.seat);
          this.save();
          this.tellPacer(race);
          this.maybeEnd(race);
        }
        break;
      case 'pick':
        {
          const dress = readDress(m.dress);
          if (race || !canRide(m.horse, dress)) break;
          if (this.seats().some((s) => s.seat !== me.seat && isTaken(s, m.horse))) this.send(ws, { t: 'taken' });
          else this.update(ws, { ...me, horse: m.horse, dress });
        }
        break;
      case 'ready':
        if (race || (room.open && room.race)) break;
        this.update(ws, { ...me, ready: m.on === true });
        if (room.open && this.seats().every((s) => s.ready)) this.go();
        break;
      case 'course':
        if (race || room.open || me.seat !== room.owner || !COURSES[m.course]) break;
        room.course = m.course;
        this.save();
        this.tell();
        break;
      case 'title':
        if (room.open || !me.league || room.founder !== me.id) break;
        this.book.title = cleanTitle(m.title);
        this.saveBook();
        this.ctx.waitUntil(this.env.LEAGUE.getByName('league').room(room.code, this.book.title, null).catch(() => {}));
        break;
      case 'say':
        if (!room.open) await this.say(ws, me, m.text);
        break;
      case 'report':
        await this.report(ws, me, Number(m.id));
        break;
      case 'call':
        await this.call(ws, me);
        break;
      case 'again':
        if (!room.open || !room.race?.ended) break;
        if (!room.again) {
          const code = await this.freeCode();
          // Several may have pressed the button meanwhile
          room.again ??= { code, by: me.name };
        }
        this.save();
        this.broadcast({ t: 'again', ...room.again });
        break;
      case 'start':
        if (!race && !room.open && me.seat === room.owner) this.go();
        break;
    }
  }

  override async webSocketClose(ws: WebSocket) {
    await this.left(ws);
  }

  override async webSocketError(ws: WebSocket) {
    await this.left(ws);
  }

  /** Time to leave, to give up on a rider or a race, to pay the league again, or to clear an empty room away. */
  override async alarm() {
    const room = this.room;
    if (!room) return;
    const now = Date.now();
    if (room.owed.length > 0 && now >= room.payAt) await this.pay();
    const race = this.running();
    const nobody = this.seats().length === 0;
    if (race) {
      if (now >= race.deadline) this.end(race);
      else if (race.waitUntil !== null && now >= race.waitUntil) {
        race.waitUntil = null;
        this.giveUp(race, this.missing(race));
      } else if (race.settleAt !== null && now >= race.settleAt) {
        race.settleAt = null;
        this.maybeEnd(race);
      }
    } else if (room.open && !room.race && room.leavesAt !== null && now >= room.leavesAt && !nobody) this.go();
    else if (nobody && now >= this.clearAt(room)) return this.clear();
    this.save();
    this.plan();
  }

  private running(): Race | null {
    const race = this.room?.race;
    return race && !race.ended ? race : null;
  }

  private clearAt(room: RoomState) {
    if (room.owed.length > 0) return Infinity;
    return (room.emptyAt ?? Date.now()) + (room.open ? KEEP_OPEN_MS : Object.keys(this.book.members).length > 0 ? KEEP_MEMBERS_MS : KEEP_FRIENDS_MS);
  }

  /** There is one alarm: it is set to whatever comes first. */
  private plan() {
    const room = this.room;
    if (!room) return;
    const race = this.running();
    const due: number[] = [];
    if (race) due.push(race.deadline, race.waitUntil ?? Infinity, race.settleAt ?? Infinity);
    else if (this.seats().length === 0) due.push(this.clearAt(room));
    else if (room.open && !room.race && room.leavesAt !== null) due.push(room.leavesAt);
    if (room.owed.length > 0) due.push(room.payAt);
    const next = Math.min(...due);
    void (Number.isFinite(next) ? this.ctx.storage.setAlarm(next) : this.ctx.storage.deleteAlarm());
  }

  /** Riders still out on the course without a connection. */
  private missing(race: Race) {
    const here = this.seats().map((s) => s.seat);
    return race.field.flatMap((f) => (f.seat !== null && !here.includes(f.seat) && !race.gone.includes(f.seat) && this.ridingStill(race, f.seat) ? [f.seat] : []));
  }

  /** The horses of these riders run on with the pacer. */
  private giveUp(race: Race, seats: number[]) {
    if (seats.length === 0) return;
    race.gone.push(...seats);
    if (this.seats().length === 0) return this.maybeEnd(race);
    race.settleAt = Date.now() + 1500;
    this.save();
    this.tellPacer(race);
    this.plan();
  }

  /** A rider given up on is back, unless the horse is home already. */
  private backIn(race: Race, seat: number) {
    if (!race.gone.includes(seat) || race.left.includes(seat) || !this.ridingStill(race, seat)) return;
    race.gone = race.gone.filter((s) => s !== seat);
    this.save();
    this.tellPacer(race);
  }

  private async hello(ws: WebSocket, m: Extract<ClientMessage, { t: 'hello' }>) {
    const room = this.room!;
    if (!(m.v >= OLDEST_PROTOCOL && m.v <= PROTOCOL)) return this.refuse(ws, 'version');
    const key = String(m.key ?? '').slice(0, 64);
    if (key.length < KEY_LENGTH || seatOf(ws)) return;
    // Without the league the race goes on, it just does not count
    const who = await this.env.LEAGUE.getByName('league').rider(key, String(m.name ?? '').slice(0, 40)).catch(async () => ({ id: await hash(key), name: null, taken: false }));
    if (this.room !== room || seatOf(ws) || ws.readyState !== WebSocket.OPEN) return;
    const race = this.running();
    const last = room.race;

    // The same rider on a new connection takes the old seat again, also from another phone that shares the name
    const before = this.sockets().find((s) => {
      const other = s === ws ? null : seatOf(s);
      return !!other && (other.key === key || other.id === who.id);
    });
    const rode = last ? last.riders[key] ?? Object.entries(last.named ?? {}).filter(([, id]) => id === who.id).map(([seat]) => Number(seat))[0] : undefined;
    let me = before ? seatOf(before)! : null;
    if (before) {
      before.serializeAttachment(null);
      before.close(1000, 'moved');
    } else if (last && (race || room.open)) {
      const seat = rode;
      const entry = seat === undefined ? undefined : last.field.find((f) => f.seat === seat);
      if (entry) me = { key, seat: seat!, name: entry.name ?? '', horse: entry.horse, dress: entry.dress, ready: false, league: who.name !== null };
    }
    if (me) {
      me = { ...me, id: who.id };
      ws.serializeAttachment(me);
      this.arrived(me);
      if (race) {
        this.heard.set(me.seat, Date.now());
        this.backIn(race, me.seat);
        if (!race.gone.includes(me.seat)) this.send(ws, this.goMessage(race));
      } else if (last?.result && rode !== undefined) this.send(ws, last.result);
      return;
    }
    if (room.open && last) return this.refuse(ws, 'racing');

    // Friends may come in while a race is on and wait inside; the riders' own seats and horses stay theirs
    const seats = [...this.seats(), ...(race?.field.flatMap((f) => (f.seat === null ? [] : [{ seat: f.seat, horse: f.horse }])) ?? [])];
    const seat = firstFree(FIELD_SIZE, (i) => seats.some((s) => s.seat === i));
    if (seat === null) return this.refuse(ws, 'full');
    const dress = readDress(m.dress);
    const horse = canRide(m.horse, dress) && !seats.some((s) => isTaken(s, m.horse)) ? m.horse : HORSE_IDS.find((h) => !seats.some((s) => s.horse === h))!;
    const mine: Seat = { key, id: who.id, seat, name: who.name ?? cleanName(who.taken ? '' : m.name, seat), horse, dress: dress && { ...dress, own: horse === OWN_ID ? dress.own : undefined }, ready: false, league: who.name !== null };
    ws.serializeAttachment(mine);
    this.arrived(mine);
    if (last?.result && rode !== undefined) this.send(ws, last.result);
  }

  private arrived(me: Seat) {
    const room = this.room!;
    const { seat, id } = me;
    // Rooms from before the last update of the server wrote the key down
    if (!room.founder || room.founder === me.key) room.founder = id!;
    if (room.founder === id || this.seats().length === 1) room.owner = seat;
    room.emptyAt = null;
    const race = this.running();
    if (race && this.missing(race).length === 0) race.waitUntil = null;
    this.save();
    this.plan();
    this.tell();
    if (room.open) {
      if (room.again) this.broadcast({ t: 'again', ...room.again });
      if (!room.race && this.seats().length === FIELD_SIZE) this.go();
      return;
    }
    this.enrol(me);
    for (const ws of this.sockets()) if (seatOf(ws)?.seat === seat) this.send(ws, { t: 'chat', lines: this.talk.lines.map(({ id, at, name, text }) => ({ id, at, name, text })) });
  }

  private async say(ws: WebSocket, me: Seat, raw: string) {
    const no = (why: LineRefusal) => this.send(ws, { t: 'unsaid', why });
    if (!me.league) return no('guest');
    const line = cleanLine(raw);
    if ('why' in line) return no(line.why);
    if (await this.hall().silencedUntil(me.id!).catch(() => 0)) return no('silenced');
    if (tooFast(this.talkers, me.id!, line.text)) return no('fast');
    this.write(me.id!, me.name, line.text);
  }

  private write(rider: string, name: string, text: string) {
    const line = { id: this.talk.next++, at: Date.now(), name, text };
    this.talk.lines = [...this.talk.lines, { ...line, rider }].slice(-LINES_KEPT);
    void this.ctx.storage.put('talk', this.talk);
    this.broadcast({ t: 'said', line });
  }

  private async report(ws: WebSocket, me: Seat, id: number) {
    const line = this.talk.lines.find((l) => l.id === id);
    if (!line?.name) return;
    const enough = await this.hall().report(`${this.room!.code}:${id}`, { id: line.rider, name: line.name }, line.text, { id: me.id!, name: me.league ? me.name : null });
    if (enough) this.unsay((l) => l.id === id);
    this.send(ws, { t: 'reported' });
  }

  private unsay(which: (l: Talk['lines'][number]) => boolean) {
    const out = this.talk.lines.filter(which);
    if (out.length === 0) return;
    this.talk.lines = this.talk.lines.filter((l) => !which(l));
    void this.ctx.storage.put('talk', this.talk);
    for (const { id } of out) this.broadcast({ t: 'gone', id });
  }

  private async call(ws: WebSocket, me: Seat) {
    const room = this.room!;
    if (room.open || !me.league) return;
    const now = Date.now();
    if (now - this.calledAt < CALL_MS) return this.send(ws, { t: 'told', members: null });
    this.calledAt = now;
    this.write('', '', `${me.name} herkesi yarışa çağırdı.`);
    const members = await this.hall().call({ code: room.code, title: this.book.title, by: me.name }, me.id!, this.seats().map((s) => s.id!)).catch(() => 0);
    this.send(ws, { t: 'told', members });
  }

  private hall() {
    return this.env.HALL.getByName('hall');
  }

  /** A code nobody has a room under. */
  private async freeCode(): Promise<string> {
    for (;;) {
      const code = Array.from(crypto.getRandomValues(new Uint32Array(ROOM_CODE_LENGTH)), (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join('');
      if (await this.env.ROOMS.getByName(`friends-${code}`).isFree()) return code;
    }
  }

  async isFree(): Promise<boolean> {
    return this.room === null;
  }

  /** Writes a rider into the book of a friends' room, where they stay after they have gone. */
  private enrol({ id, name, horse, league }: Seat) {
    const { members } = this.book;
    if (league) {
      const known = members[id!];
      members[id!] = { ...(known ?? { races: 0, wins: 0, points: 0, bests: {} }), name, horse, seen: Date.now() };
      const ids = Object.keys(members);
      // Whoever holds a record of the room is the last to be forgotten
      if (ids.length > MEMBERS) {
        const holders = new Set(COURSES.map((_, c) => this.roomRecord(c)?.id));
        const idle = ids.filter((m) => m !== id).sort((a, b) => Number(holders.has(a)) - Number(holders.has(b)) || members[a].seen - members[b].seen)[0];
        delete members[idle];
      }
      this.ctx.waitUntil(this.env.LEAGUE.getByName('league').room(this.room!.code, this.book.title, id!).catch(() => {}));
    }
    this.saveBook();
  }

  private roomRecord(course: number) {
    let best: { id: string; name: string; time: number } | undefined;
    for (const [id, m] of Object.entries(this.book.members)) {
      const time = m.bests[course];
      if (time !== undefined && (!best || time < best.time)) best = { id, name: m.name, time };
    }
    return best;
  }

  private saveBook() {
    void this.ctx.storage.put('book', this.book);
    const members = Object.values(this.book.members).sort((a, b) => b.points - a.points || b.wins - a.wins || b.races - a.races || b.seen - a.seen);
    for (const ws of this.sockets()) {
      const me = seatOf(ws);
      if (me) this.send(ws, { t: 'book', title: this.book.title, yours: !!me.league && this.room?.founder === me.id, members });
    }
  }

  /** A rider has deleted their name: this room must not show it any longer either. */
  async forget(id: string) {
    this.unsay((l) => l.rider === id);
    if (!this.book.members[id]) return;
    delete this.book.members[id];
    this.saveBook();
    this.plan();
  }

  private go() {
    const room = this.room!;
    const seats = this.seats();
    if (seats.length === 0) return;
    const taken = seats.map((s) => s.horse);
    const spare = shuffled(HORSE_IDS.filter((h) => !taken.includes(h))).slice(0, FIELD_SIZE - seats.length);
    this.last.clear();
    this.heard.clear();
    room.races += 1;
    room.leavesAt = null;
    this.count();
    const startAt = Date.now() + LOADING_SECONDS * 1000;
    const league = seats.filter((s) => s.league).map((s) => s.seat);
    room.race = {
      no: room.races,
      seed: 1 + Math.floor(Math.random() * 1_000_000),
      course: room.course,
      startAt,
      deadline: startAt + (COURSES[room.course].distance / SLOWEST + 30) * 1000,
      riders: Object.fromEntries(seats.map((s) => [s.key, s.seat])),
      named: Object.fromEntries(seats.filter((s) => s.league).map((s) => [s.seat, s.id ?? ''])),
      league: league.length >= LEAGUE_RIDERS ? league : [],
      field: shuffled([
        ...seats.map((s) => ({ horse: s.horse, seat: s.seat as number | null, name: s.name as string | null, dress: s.dress })),
        ...spare.map((horse) => ({ horse, seat: null, name: null })),
      ]),
      pacer: Math.min(...seats.map((s) => s.seat)),
      home: {}, gone: [], left: [], waitUntil: null, settleAt: null, ended: false, result: null,
    };
    this.pacerHeard = room.race.startAt;
    this.save();
    this.plan();
    this.broadcast(this.goMessage(room.race));
  }

  private goMessage(race: Race): ServerMessage {
    const { no, seed, course, startAt, field } = race;
    return { t: 'go', now: Date.now(), pacer: race.pacer, gone: race.gone, race: { no, seed, course, startAt, field } };
  }

  private passOn(ws: WebSocket, me: Seat, race: Race, m: Extract<ClientMessage, { t: 's' }>) {
    if (!Array.isArray(m.h) || !Number.isFinite(m.c)) return;
    const now = Date.now();
    this.heard.set(me.seat, now);
    this.backIn(race, me.seat);
    if (me.seat === race.pacer) this.pacerHeard = now;
    else if (now - Math.max(this.pacerHeard, race.startAt) > PACER_SILENCE_MS && !race.gone.includes(me.seat) && this.ridingStill(race, me.seat)) {
      race.pacer = me.seat;
      this.pacerHeard = now;
      this.tellPacer(race);
    }
    const h = m.h.slice(0, FIELD_SIZE).filter((x) => Array.isArray(x) && x.length === 9 && x.every(Number.isFinite) && this.owns(me, race, x[0]) && this.believable(race, x, m.c));
    this.noticeSilence(race, now);
    if (h.length === 0) return;
    for (const report of h) this.last.set(report[0], { at: m.c, report });
    const text = JSON.stringify({ t: 's', r: race.no, c: m.c, h } satisfies ServerMessage);
    for (const other of this.sockets()) {
      const seat = other === ws ? undefined : seatOf(other)?.seat;
      if (seat !== undefined && race.field.some((f) => f.seat === seat)) safeSend(other, text);
    }
  }

  private believable(race: Race, [index, distance, speed]: HorseReport, at: number) {
    if (at > (Date.now() - race.startAt) / 1000 + 2 || speed < 0 || speed > TOP_SPEED || distance < 0 || distance > at * TOP_SPEED + 10) return false;
    const before = this.last.get(index);
    return !before || at <= before.at || distance <= before.report[1] + (at - before.at) * TOP_SPEED + 60;
  }

  /** A phone can vanish without its connection ever closing; the others do not wait for it until the deadline. */
  private noticeSilence(race: Race, now: number) {
    if (now < race.startAt + COME_BACK_MS) return;
    this.giveUp(race, race.field.flatMap(({ seat }) =>
      seat !== null && !race.gone.includes(seat) && this.ridingStill(race, seat) && now - Math.max(this.heard.get(seat) ?? 0, race.startAt) > COME_BACK_MS ? [seat] : []));
  }

  private tellPacer(race: Race) {
    this.broadcast({ t: 'pacer', r: race.no, seat: race.pacer, gone: race.gone });
  }

  private owns(me: Seat, race: Race, index: number) {
    const entry = race.field[index];
    if (!entry) return false;
    const ridden = entry.seat !== null && !race.gone.includes(entry.seat);
    return ridden ? entry.seat === me.seat : me.seat === race.pacer;
  }

  private ridingStill(race: Race, seat: number) {
    const index = race.field.findIndex((f) => f.seat === seat);
    return index >= 0 && race.home[index] === undefined;
  }

  private home(me: Seat, race: Race, list: [number, number][]) {
    const quickest = COURSES[race.course].distance / FASTEST;
    const elapsed = (Date.now() - race.startAt) / 1000;
    const fresh: [number, number][] = [];
    for (const pair of list.slice(0, FIELD_SIZE)) {
      if (!Array.isArray(pair)) continue;
      const [index, time] = pair;
      if (!Number.isFinite(time) || !this.owns(me, race, index) || race.home[index] !== undefined) continue;
      // Nobody flies home from far out on the course
      const seen = this.last.get(index);
      if (seen && COURSES[race.course].distance - seen.report[1] > Math.max(0, time - seen.at) * TOP_SPEED + 60) continue;
      // The pacer may work out its last horses ahead of time, a rider's own finish has to have happened
      if (time < quickest || (race.field[index].seat === me.seat && time > elapsed + 1.5)) continue;
      race.home[index] = Math.round(time * 1000) / 1000;
      fresh.push([index, race.home[index]]);
    }
    if (fresh.length === 0) return;
    this.save();
    this.broadcast({ t: 'home', r: race.no, h: fresh });
    this.maybeEnd(race);
  }

  /** The race is over once every rider is home or has gone. */
  private maybeEnd(race: Race) {
    if (race.ended) return;
    if (race.field.every((f, i) => f.seat === null || race.home[i] !== undefined || race.gone.includes(f.seat))) this.end(race);
  }

  private end(race: Race) {
    const room = this.room!;
    race.ended = true;
    const distance = COURSES[race.course].distance;
    const home = race.field.flatMap((_, index) => (race.home[index] === undefined ? [] : [{ index, time: race.home[index] }]));
    home.sort((a, b) => a.time - b.time);
    // Horses still out on the course are placed and timed by when they would get home from where they were last seen
    const out = race.field.flatMap((_, index) => {
      if (race.home[index] !== undefined) return [];
      const seen = this.last.get(index);
      return [{ index, due: seen ? seen.at + (distance - seen.report[1]) / Math.max(12, seen.report[2]) : Infinity }];
    });
    out.sort((a, b) => a.due - b.due);
    const order: Placing[] = [...home];
    let previous = home[home.length - 1]?.time ?? 0;
    for (const { index, due } of out) {
      previous = Math.max(previous + 0.02, due);
      order.push({ index, time: Number.isFinite(due) ? Math.round(previous * 1000) / 1000 : null });
    }
    race.result = { t: 'end', r: race.no, order, points: this.score(race, order) };
    this.broadcast(race.result);
    if (!room.open) this.write('', '', this.howItWent(race, order));
    for (const ws of this.sockets()) {
      const s = seatOf(ws);
      if (s) ws.serializeAttachment({ ...s, ready: false });
    }
    this.last.clear();
    this.adoptOwner();
    if (this.seats().length === 0) room.emptyAt ??= Date.now();
    this.save();
    this.plan();
    this.tell();
  }

  /** What the chat of the room says about a race: how the riders came in. */
  private howItWent(race: Race, order: Placing[]) {
    const came = order.flatMap(({ index, time }, i) => {
      const { name, seat } = race.field[index];
      return name === null || seat === null ? [] : [race.gone.includes(seat) || time === null ? `${name} bitirmedi` : `${i + 1}. ${name} ${clockOf(time)}`];
    });
    return `${COURSES[race.course].name}: ${came.join(', ')}`;
  }

  /** Points go to whoever rode the race to the end; who left gets a race without points. Careers and records count every race. */
  private score(race: Race, order: Placing[]): [number, number][] | undefined {
    // A room that was racing while the server was updated only knows who rides for the league
    const named = race.named ?? Object.fromEntries(race.league.map((s) => [s, '']));
    const seats = Object.keys(named).map(Number);
    if (seats.length === 0) return undefined;
    const counts = race.league.length > 0;
    const scores = seats.map((seat) => {
      const place = order.findIndex((p) => race.field[p.index].seat === seat) + 1;
      const { index } = order[place - 1];
      const time = race.gone.includes(seat) ? null : race.home[index] ?? null;
      const points = time === null || !counts ? 0 : pointsFor(place);
      return { index, points, won: points > 0 && place === 1, seat, horse: race.field[index].horse, place, time };
    });
    const riders = Object.keys(race.riders).length;
    const keys = new Map(Object.entries(race.riders).map(([key, seat]) => [seat, key]));
    const room = this.room!;
    room.owed.push({ id: `${this.ctx.id}-${race.no}-${race.startAt}`, scores: scores.map(({ seat, horse, points, won, index, place, time }) => ({ key: keys.get(seat)!, horse, points, won, run: { course: race.course, place, time, riders, counts, index } })) });
    room.payAt = Date.now();
    room.payTries = 0;
    const news = room.open ? [] : this.writeBook(race, scores.map((s) => ({ ...s, id: named[s.seat] })));
    this.ctx.waitUntil(this.pay(news, race.no).then(() => this.plan()));
    return counts ? scores.map(({ index, points }) => [index, points]) : undefined;
  }

  /** What the race changes in a friends' room: races, points and the best times of its members. */
  private writeBook(race: Race, scores: { id: string; index: number; points: number; place: number; time: number | null; horse: string }[]): News[] {
    const before = this.roomRecord(race.course);
    for (const s of scores) {
      const m = this.book.members[s.id];
      if (!m) continue;
      m.races += 1;
      m.points += s.points;
      m.horse = s.horse;
      m.seen = Date.now();
      if (s.time === null) continue;
      if (s.place === 1) m.wins += 1;
      m.bests[race.course] = Math.min(m.bests[race.course] ?? Infinity, s.time);
    }
    this.saveBook();
    const after = this.roomRecord(race.course);
    this.ctx.waitUntil(this.env.LEAGUE.getByName('league').room(this.room!.code, this.book.title, null).catch(() => {}));
    if (!after || (before && after.time >= before.time)) return [];
    const index = scores.find((s) => s.id === after.id)!.index;
    return [{ index, kind: 'room', before: before && { name: before.name, time: before.time } }];
  }

  /** Hands the points in until the league has them; it counts every race once, however often it is told. */
  private async pay(news: News[] = [], race = 0) {
    const room = this.room;
    if (!room) return;
    try {
      while (room.owed.length > 0) {
        const { id, scores } = room.owed[0];
        const told = await this.env.LEAGUE.getByName('league').award(id, scores);
        if (race && id === `${this.ctx.id}-${race}-${room.race?.startAt}`) news = [...news, ...told];
        room.owed = room.owed.filter((o) => o.id !== id);
      }
    } catch (error) {
      console.error('league', error);
      room.payTries += 1;
      room.payAt = Date.now() + Math.min(3_600_000, 5000 * 2 ** room.payTries);
      if (room.payTries >= PAY_TRIES) room.owed = [];
    }
    if (news.length > 0) this.broadcast({ t: 'news', r: race, news });
    this.save();
  }

  private async left(ws: WebSocket) {
    const me = seatOf(ws);
    ws.serializeAttachment(null);
    if (!this.room) return;
    if (me) {
      this.adoptOwner();
      this.tell();
    }
    const race = this.running();
    // In a race the empty saddle is kept for a while: the rider may come back
    if (race && this.missing(race).length > 0) race.waitUntil ??= Date.now() + COME_BACK_MS;
    if (this.seats().length === 0) this.room.emptyAt ??= Date.now();
    this.save();
    this.plan();
  }

  private async clear() {
    if (!this.room!.open) await this.env.LEAGUE.getByName('league').roomGone(this.room!.code).catch(() => {});
    this.room = null;
    this.book = { title: '', members: {} };
    this.talk = { next: 1, lines: [] };
    for (const ws of this.sockets()) ws.close(1000, 'empty');
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private adoptOwner() {
    const room = this.room!;
    const seats = this.seats();
    if (seats.length > 0 && !seats.some((s) => s.seat === room.owner)) {
      room.owner = Math.min(...seats.map((s) => s.seat));
      this.save();
    }
  }

  private update(ws: WebSocket, seat: Seat) {
    ws.serializeAttachment(seat);
    this.tell();
  }

  /** The hall shows how an open race fills up and which rooms have somebody in them. */
  private count() {
    const room = this.room!;
    const n = room.open && room.race ? -1 : this.seats().length;
    if (n === this.counted) return;
    this.counted = n;
    this.ctx.waitUntil((room.open ? this.hall().filled(room.code, n) : this.hall().roomHas(room.code, n)).catch(() => {}));
  }

  /** Everybody gets the room as it is now. */
  private tell() {
    const room = this.room;
    if (!room) return;
    this.count();
    const players = this.seats().sort((a, b) => a.seat - b.seat).map(({ seat, name, horse, dress, ready }) => ({ seat, name, horse, dress, ready }));
    for (const ws of this.sockets()) {
      const me = seatOf(ws);
      if (me) this.send(ws, { t: 'room', you: me.seat, open: room.open, code: room.code, stable: true, owner: room.owner, course: room.course, leavesAt: room.leavesAt, racing: !!room.race && !room.race.ended, players });
    }
  }

  private sockets() {
    return this.ctx.getWebSockets();
  }

  private seats(): Seat[] {
    return this.sockets().flatMap((ws) => (ws.readyState === WebSocket.OPEN ? seatOf(ws) ?? [] : []));
  }

  private broadcast(m: ServerMessage) {
    const text = JSON.stringify(m);
    for (const ws of this.sockets()) if (seatOf(ws)) safeSend(ws, text);
  }

  private send(ws: WebSocket, m: ServerMessage) {
    safeSend(ws, JSON.stringify(m));
  }

  private refuse(ws: WebSocket, why: Extract<ServerMessage, { t: 'refused' }>['why']) {
    this.send(ws, { t: 'refused', why });
    ws.close(1000, why);
  }

  private save() {
    if (this.room) void this.ctx.storage.put('room', this.room);
  }

  /** Messages of this connection within the present second. */
  private rateOf(ws: WebSocket) {
    const second = Math.floor(Date.now() / 1000);
    const r = this.rate.get(ws);
    if (r?.second === second) return ++r.count;
    this.rate.set(ws, { second, count: 1 });
    return 1;
  }
}

const clockOf = (seconds: number) => formatRaceTime(seconds).replace(' dk', '');
const seatOf = (ws: WebSocket) => (ws.deserializeAttachment() as Seat | null) ?? null;
/** Any horse of the stable, or a home-bred one that came along with its papers. */
const canRide = (id: unknown, dress: Dress | undefined): id is string => HORSES.some((h) => h.id === id) || (id === OWN_ID && !!dress?.own);
/** There is one Karayel in a race, but everybody can bring a horse of their own. */
const isTaken = (s: { horse: string }, horse: string) => horse !== OWN_ID && s.horse === horse;

function safeSend(ws: WebSocket, text: string) {
  try {
    ws.send(text);
  } catch {
    // Already closing; webSocketClose takes the seat away.
  }
}

function firstFree(n: number, taken: (i: number) => boolean) {
  for (let i = 0; i < n; i++) if (!taken(i)) return i;
  return null;
}

function shuffled<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
