import { ClientMessage, CODE_LETTERS, Line, LineRefusal, Member, News, Placing, PROTOCOL, RaceCard, ROOM_CODE_LENGTH, ServerMessage } from './protocol';
import { onlineHorseId, type Dress } from '../data/ownHorse';
import { riderKey, SERVER } from './identity';
import { RaceLink } from './RaceLink';

const PING_MS = 25_000;
/** In a race a dead connection has to be noticed sooner. */
const RACE_PING_MS = 6000;
/** A living connection answers within this time. */
const ANSWER_MS = 5000;
const TABLES = 20;
/** For how long a lost connection is tried again before the player is told. */
const PATIENCE_MS = 60_000;
/** More than this still waiting to go out means the network has stalled: reports would only be old news. */
const BACKLOG_BYTES = 3000;
/** A room left without meaning to can be gone back to for this long. */
const REMEMBER_MS = 12 * 60_000;
const LAST_ROOM = 'horsetjk_last_room';

export type Room = Extract<ServerMessage, { t: 'room' }>;
export type Trouble = 'offline' | 'server' | 'closed' | 'full' | 'version' | 'unknown' | 'elsewhere';

export interface RoomView {
  status: 'idle' | 'connecting' | 'lobby' | 'broken';
  /** The connection dropped and is being made again. */
  lost: boolean;
  room: Room | null;
  trouble: Trouble | null;
  /** Counts up each time somebody else was quicker with the horse asked for. */
  taken: number;
  /** The race being run or the last one, with the official order once it is known. */
  race: { card: RaceCard; seat: number; home: Map<number, number>; order: Placing[] | null; /** League points by index, once known; undefined when the race does not count. */ points?: Map<number, number>; /** Best times set in it. */ news?: News[] } | null;
  /** What a friends' room remembers: its name and everybody who belongs to it. */
  book: { title: string; yours: boolean; members: Member[] } | null;
  /** The chat of a friends' room. */
  lines: Line[];
  /** The last line that has been looked at, or was there before we came. */
  seen: number;
  /** Why the last line did not go out; counts up so that the same reason twice is news. */
  unsaid: { why: LineRefusal; n: number } | null;
  /** What came of the last call to the members, or of a report. */
  told: { members: number | null; n: number } | null;
  reported: number;
  /** Somebody wants to ride against the same people again, in this room. */
  again: { code: string; by: string } | null;
}

const EMPTY: RoomView = { status: 'idle', lost: false, room: null, trouble: null, taken: 0, race: null, book: null, lines: [], seen: 0, unsaid: null, told: null, reported: 0, again: null };

export const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(ROOM_CODE_LENGTH)), (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join('');

type Door = { kind: 'open'; /** The very race to come back to. */ room?: string } | { kind: 'friends'; code: string; create: boolean; /** Go in, and make the room if nobody has yet. */ meet?: boolean };

/** The room this phone was in when the app was closed or the connection lost, if it can still be gone back to. */
export function lastRoom(): Door | null {
  try {
    const { door, at } = JSON.parse(localStorage.getItem(LAST_ROOM) ?? 'null') as { door: Door; at: number };
    return Date.now() - at < REMEMBER_MS ? door : null;
  } catch {
    return null;
  }
}
function remember(door: Door | null) {
  try {
    if (door) localStorage.setItem(LAST_ROOM, JSON.stringify({ door, at: Date.now() }));
    else localStorage.removeItem(LAST_ROOM);
  } catch {
    // Without storage there is no way back after closing the app, nothing more.
  }
}

/** The connection to one room: keeps the seat over short breaks and turns "to the gates" into a race. */
export class RoomClient {
  view: RoomView = EMPTY;
  /** A race starts now. */
  onGo: (link: RaceLink, seat: number) => void = () => {};
  private readonly listeners = new Set<() => void>();
  private ws: WebSocket | null = null;
  private door: Door = { kind: 'open' };
  private who: { name: string; horse: string; dress?: Dress } = { name: '', horse: '' };
  private table = 0;
  private tries = 0;
  /** When the connection was lost that is being made again. */
  private lostAt = 0;
  private heardAt = 0;
  private pingedAt = 0;
  private link: RaceLink | null = null;
  private offset = 0;
  private bestTrip = Infinity;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(private readonly server: string = SERVER, private readonly key: () => string = riderKey) {
    if (typeof document === 'undefined') return;
    // Out of another app, out of a pocket, or from Wi-Fi to mobile data: look at once whether the line still stands
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.wake());
    window.addEventListener('online', this.wake);
  }

  readonly subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };
  readonly snapshot = () => this.view;

  serverNow = () => performance.timeOrigin + performance.now() + this.offset;

  join(door: Door, name: string, horse: string, dress?: Dress) {
    this.quit();
    this.door = door;
    this.who = { name, horse: onlineHorseId(horse), dress };
    this.table = 0;
    this.tries = 0;
    this.lostAt = 0;
    this.offset = 0;
    this.set({ ...EMPTY, status: 'connecting', race: null });
    this.connect();
  }

  get nickname() {
    return this.who.name;
  }

  quit() {
    if (this.view === EMPTY && !this.ws) return;
    this.drop();
    this.link = null;
    remember(null);
    this.set(EMPTY);
  }

  /** The app is in front again or the network is back. */
  readonly wake = () => {
    const { status, room, trouble } = this.view;
    if (status === 'idle' || (status === 'broken' && !(room && (trouble === 'offline' || trouble === 'server')))) return;
    this.tries = 0;
    this.lostAt = 0;
    if (this.ws?.readyState !== WebSocket.OPEN) {
      this.set({ status: room ? 'lobby' : 'connecting', lost: room !== null, trouble: null });
      this.connect();
      return;
    }
    // The clock of a sleeping phone may have stood still
    this.compareClocks();
    this.ping();
  };

  pick(horse: string, dress?: Dress) {
    this.who = { ...this.who, horse, dress };
    this.send({ t: 'pick', horse, dress });
  }
  ready(on: boolean) {
    this.send({ t: 'ready', on });
  }
  course(course: number) {
    this.send({ t: 'course', course });
  }
  start() {
    this.send({ t: 'start' });
  }
  title(title: string) {
    this.send({ t: 'title', title });
  }
  say(text: string) {
    this.send({ t: 'say', text });
  }
  read() {
    const last = this.view.lines[this.view.lines.length - 1]?.id ?? 0;
    if (last > this.view.seen) this.set({ seen: last });
  }
  report(id: number) {
    this.send({ t: 'report', id });
  }
  /** Calls the members of the room who are not in it. */
  call() {
    this.send({ t: 'call' });
  }
  /** Asks the riders of the open race just run for another one. */
  again() {
    this.send({ t: 'again' });
  }
  /** Out of the race; the seat in the room stays. */
  leaveRace() {
    this.link = null;
    this.send({ t: 'leave' });
  }

  private set(next: Partial<RoomView>) {
    this.view = { ...this.view, ...next };
    for (const cb of this.listeners) cb();
  }

  private readonly send = (m: ClientMessage) => {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    if (m.t === 's' && this.ws.bufferedAmount > BACKLOG_BYTES) return;
    this.ws.send(JSON.stringify(m));
  };

  private compareClocks() {
    for (let i = 0; i < 6; i++) this.after(i * 350, () => this.send({ t: 'clock', c: performance.now() }));
  }

  /** Asks for a sign of life; a line that stays silent is given up and made again. */
  private ping() {
    const ws = this.ws;
    if (ws?.readyState !== WebSocket.OPEN) return;
    this.pingedAt = performance.now();
    ws.send('ping');
    const asked = this.pingedAt;
    this.after(ANSWER_MS, () => ws === this.ws && this.heardAt < asked && this.broken());
  }

  private get racing() {
    return this.link !== null && !this.view.race?.order;
  }

  private drop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close(1000);
    }
  }

  private connect() {
    this.drop();
    const { door, view } = this;
    const back = view.room;
    const path = door.kind === 'open'
      ? back || door.room ? `/open?room=${back?.code ?? door.room}` : `/open?table=${this.table}`
      : `/friends/${door.code}${back || door.meet ? '?back=1' : door.create ? '?new=1' : ''}`;
    const ws = new WebSocket(this.server + path);
    this.ws = ws;
    // A phone that changes from Wi-Fi to mobile data can leave a connection hanging without an error
    this.after(8000, () => ws.readyState === WebSocket.CONNECTING && this.broken());
    ws.onopen = () => {
      this.send({ t: 'hello', v: PROTOCOL, key: this.key(), ...this.who });
      this.bestTrip = Infinity;
      this.compareClocks();
      // Nothing at all after the greeting is a dead line, too
      this.heardAt = 0;
      this.after(ANSWER_MS * 2, () => ws === this.ws && this.heardAt === 0 && this.broken());
      const beat = () => {
        if (performance.now() - this.pingedAt >= (this.racing ? RACE_PING_MS : PING_MS)) this.ping();
        this.after(1000, beat);
      };
      this.pingedAt = performance.now();
      beat();
    };
    ws.onmessage = (e) => {
      this.heardAt = performance.now();
      if (e.data !== 'pong') this.hear(JSON.parse(e.data as string) as ServerMessage);
    };
    ws.onclose = (e) => {
      if (e.reason !== 'moved') return this.broken();
      // The same rider has come in from another window; fighting over the seat would throw both out
      this.drop();
      remember(null);
      this.set({ status: 'broken', trouble: 'elsewhere', lost: false, room: null });
    };
  }

  private after(ms: number, run: () => void) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      run();
    }, ms);
    this.timers.add(id);
  }

  private broken() {
    this.drop();
    const now = performance.now();
    if (this.tries === 0) this.lostAt = now;
    // The room stays in mind: as soon as the network is back we go in again
    if (now - this.lostAt > (this.view.room ? PATIENCE_MS : PATIENCE_MS / 4)) {
      this.set({ status: 'broken', trouble: navigator.onLine === false ? 'offline' : 'server', lost: false });
      return;
    }
    this.set({ lost: this.view.room !== null });
    // Spread out, so that a whole room does not knock at the same moment after a hiccup of the server
    this.after(Math.min(5000, 300 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6), () => this.connect());
  }

  private hear(m: ServerMessage) {
    const race = this.view.race;
    switch (m.t) {
      case 'clock': {
        const trip = performance.now() - m.c;
        const offset = m.now + trip / 2 - (performance.timeOrigin + performance.now());
        // The quickest answer is the most exact one; a slower one counts only if it proves our clock wrong
        if (trip < this.bestTrip || Math.abs(offset - this.offset) > trip / 2 + 20) {
          this.bestTrip = trip;
          this.offset = offset;
        }
        break;
      }
      case 'room':
        this.tries = 0;
        remember(m.open ? { kind: 'open', room: m.code } : { kind: 'friends', code: m.code, create: false });
        this.set({ status: 'lobby', lost: false, room: m, trouble: null });
        break;
      case 'go':
        if (race?.card.startAt === m.race.startAt) {
          this.link?.setPacer(m.pacer, m.gone);
          this.link?.repeat();
        } else if (this.view.room) {
          // Until the clocks have been compared, "now" is as good as it gets
          if (this.bestTrip === Infinity) this.offset = m.now - (performance.timeOrigin + performance.now());
          const seat = this.view.room.you;
          this.link = new RaceLink(m.race, seat, m.pacer, m.gone, this.serverNow, this.send);
          this.set({ race: { card: m.race, seat, home: new Map(), order: null } });
          this.onGo(this.link, seat);
        }
        break;
      case 's':
        if (this.link?.card.no === m.r) this.link.hear(m.c, m.h);
        break;
      case 'pacer':
        if (this.link?.card.no === m.r) this.link.setPacer(m.seat, m.gone);
        break;
      case 'home':
        if (this.link?.card.no === m.r) this.link.hearHome(m.h);
        if (race?.card.no === m.r) this.set({ race: { ...race, home: new Map([...race.home, ...m.h]) } });
        break;
      case 'end':
        if (race?.card.no === m.r) this.set({ race: { ...race, order: m.order, points: m.points && new Map(m.points) } });
        break;
      case 'book':
        this.set({ book: { title: m.title, yours: m.yours, members: m.members } });
        break;
      case 'news':
        if (race?.card.no === m.r) this.set({ race: { ...race, news: [...(race.news ?? []), ...m.news] } });
        break;
      case 'chat':
        this.set({ lines: m.lines, seen: this.view.seen || (m.lines[m.lines.length - 1]?.id ?? 0) });
        break;
      case 'said':
        this.set({ lines: [...this.view.lines, m.line].slice(-100) });
        break;
      case 'gone':
        this.set({ lines: this.view.lines.filter((l) => l.id !== m.id) });
        break;
      case 'unsaid':
        this.set({ unsaid: { why: m.why, n: (this.view.unsaid?.n ?? 0) + 1 } });
        break;
      case 'told':
        this.set({ told: { members: m.members, n: (this.view.told?.n ?? 0) + 1 } });
        break;
      case 'reported':
        this.set({ reported: this.view.reported + 1 });
        break;
      case 'again':
        this.set({ again: { code: m.code, by: m.by } });
        break;
      case 'taken':
        this.set({ taken: this.view.taken + 1 });
        break;
      case 'refused':
        this.refused(m.why);
        break;
    }
  }

  private refused(why: Extract<ServerMessage, { t: 'refused' }>['why']) {
    this.drop();
    if (this.door.kind === 'open' && !this.door.room && (why === 'full' || why === 'racing') && !this.view.room && this.table < TABLES) {
      this.table += 1;
      this.connect();
    } else if (this.door.kind === 'friends' && why === 'busy') {
      // The code we made up is in use: take another
      this.door = { ...this.door, code: newCode() };
      this.connect();
    } else if (this.door.kind === 'friends' && why === 'racing') {
      // Friends are out on the course: wait at the door
      this.set({ status: 'connecting' });
      this.after(4000, () => this.connect());
    } else {
      remember(null);
      const trouble: Trouble = why === 'version' || why === 'full' ? why : why === 'unknown' && this.door.kind === 'friends' && !this.view.room ? 'unknown' : 'closed';
      this.set({ status: 'broken', room: null, lost: false, trouble });
    }
  }
}

/** The room outlives the screens: the lobby, the race and the result all look at this one. */
export const online = new RoomClient();
