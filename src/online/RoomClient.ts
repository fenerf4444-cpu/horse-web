import { ClientMessage, CODE_LETTERS, Placing, PROTOCOL, RaceCard, ROOM_CODE_LENGTH, ServerMessage } from './protocol';
import { riderKey, SERVER } from './identity';
import { RaceLink } from './RaceLink';

const PING_MS = 25_000;
const TABLES = 6;
const RETRIES = 7;

export type Room = Extract<ServerMessage, { t: 'room' }>;
export type Trouble = 'offline' | 'full' | 'version' | 'unknown' | 'elsewhere';

export interface RoomView {
  status: 'idle' | 'connecting' | 'lobby' | 'broken';
  /** The connection dropped and is being made again. */
  lost: boolean;
  room: Room | null;
  trouble: Trouble | null;
  /** Counts up each time somebody else was quicker with the horse asked for. */
  taken: number;
  /** The race being run or the last one, with the official order once it is known. */
  race: { card: RaceCard; seat: number; home: Map<number, number>; order: Placing[] | null; /** League points by index, once known; undefined when the race does not count. */ points?: Map<number, number> } | null;
}

const EMPTY: RoomView = { status: 'idle', lost: false, room: null, trouble: null, taken: 0, race: null };

export const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(ROOM_CODE_LENGTH)), (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join('');

type Door = { kind: 'open' } | { kind: 'friends'; code: string; create: boolean };

/** The connection to one room: keeps the seat over short breaks and turns "to the gates" into a race. */
export class RoomClient {
  view: RoomView = EMPTY;
  /** A race starts now. */
  onGo: (link: RaceLink, seat: number) => void = () => {};
  private readonly listeners = new Set<() => void>();
  private ws: WebSocket | null = null;
  private door: Door = { kind: 'open' };
  private who = { name: '', horse: '' };
  private table = 0;
  private tries = 0;
  private link: RaceLink | null = null;
  private offset = 0;
  private bestTrip = Infinity;
  private timers: number[] = [];

  constructor(private readonly server: string = SERVER, private readonly key: () => string = riderKey) {}

  readonly subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };
  readonly snapshot = () => this.view;

  serverNow = () => performance.timeOrigin + performance.now() + this.offset;

  join(door: Door, name: string, horse: string) {
    this.quit();
    this.door = door;
    this.who = { name, horse };
    this.table = 0;
    this.tries = 0;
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
    this.set(EMPTY);
  }

  pick(horse: string) {
    this.who.horse = horse;
    this.send({ t: 'pick', horse });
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
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  };

  private drop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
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
      ? back ? `/open?room=${back.code}` : `/open?table=${this.table}`
      : `/friends/${door.code}${back ? '?back=1' : door.create ? '?new=1' : ''}`;
    const ws = new WebSocket(this.server + path);
    this.ws = ws;
    // A phone that changes from Wi-Fi to mobile data can leave a connection hanging without an error
    this.after(8000, () => ws.readyState === WebSocket.CONNECTING && this.broken());
    ws.onopen = () => {
      this.send({ t: 'hello', v: PROTOCOL, key: this.key(), ...this.who });
      this.bestTrip = Infinity;
      for (let i = 0; i < 6; i++) this.after(i * 350, () => this.send({ t: 'clock', c: performance.now() }));
      const ping = () => {
        if (ws.readyState === WebSocket.OPEN) ws.send('ping');
        this.after(PING_MS, ping);
      };
      this.after(PING_MS, ping);
    };
    ws.onmessage = (e) => e.data !== 'pong' && this.hear(JSON.parse(e.data as string) as ServerMessage);
    ws.onclose = (e) => {
      if (e.reason !== 'moved') return this.broken();
      // The same rider has come in from another window; fighting over the seat would throw both out
      this.drop();
      this.set({ status: 'broken', trouble: 'elsewhere', lost: false, room: null });
    };
  }

  private after(ms: number, run: () => void) {
    this.timers.push(setTimeout(run, ms) as unknown as number);
  }

  private broken() {
    this.drop();
    if (this.tries >= RETRIES) {
      this.set({ status: 'broken', trouble: 'offline', lost: false, room: null });
      return;
    }
    this.set({ lost: this.view.room !== null });
    this.after(Math.min(6000, 400 * 2 ** this.tries++), () => this.connect());
  }

  private hear(m: ServerMessage) {
    const race = this.view.race;
    switch (m.t) {
      case 'clock': {
        const trip = performance.now() - m.c;
        if (trip < this.bestTrip) {
          this.bestTrip = trip;
          this.offset = m.now + trip / 2 - (performance.timeOrigin + performance.now());
        }
        break;
      }
      case 'room':
        this.tries = 0;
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
    if (this.door.kind === 'open' && (why === 'full' || why === 'racing') && !this.view.room && this.table < TABLES) {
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
      this.set({ status: 'broken', room: null, lost: false, trouble: why === 'version' ? 'version' : why === 'unknown' ? 'unknown' : why === 'full' ? 'full' : 'offline' });
    }
  }
}

/** The room outlives the screens: the lobby, the race and the result all look at this one. */
export const online = new RoomClient();
