import type { Line, LineRefusal } from './protocol';
import { IS_APP } from '../utils/platform';
import { riderKey, SERVER } from './identity';
import type { HallAsk, HallTell, Invitation, OpenTable, Report, Social } from './social';

const PING_MS = 25_000;
const ANSWER_MS = 6000;

export interface HallView {
  /** Connected and greeted. */
  open: boolean;
  /** The name the server knows this phone by; null for a guest. */
  name: string | null;
  /** Keeps order in the chats. */
  mod: boolean;
  /** The server can reach phones whose game is closed. */
  push: boolean;
  here: number;
  /** The open race filling up; `leavesAt` in the time of performance.now(). */
  table: (Omit<OpenTable, 'leavesIn'> & { leavesAt: number }) | null;
  lines: Line[];
  /** Lines of others since the chat was last looked at. */
  unread: number;
  unsaid: { why: LineRefusal; n: number } | null;
  social: Social;
  /** Calls into a room that wait for an answer, the latest last. */
  calls: Invitation[];
  /** The outcome of the last thing done to another rider. */
  done: { what: Extract<HallTell, { t: 'done' }>['what']; name: string; n: number } | null;
  reports: Report[] | null;
}

const NOBODY: Social = { friends: [], asks: [], asked: [], blocked: [] };
const EMPTY: HallView = { open: false, name: null, mod: false, push: false, here: 0, table: null, lines: [], unread: 0, unsaid: null, social: NOBODY, calls: [], done: null, reports: null };

/** The connection to the hall, open for as long as the online part of the game is on the screen. */
export class HallClient {
  view: HallView = EMPTY;
  private readonly listeners = new Set<() => void>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private ws: WebSocket | null = null;
  private wanted = false;
  private horse = '';
  private tries = 0;
  private heardAt = 0;
  private reading = false;

  constructor(private readonly server: string = SERVER, private readonly key: () => string = riderKey) {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') return this.wake();
      if (!IS_APP || !this.wanted) return;
      // From here on calls have to come as notifications, and the hall only sends those to riders who are not there
      this.drop();
      this.set({ open: false, table: null });
    });
    window.addEventListener('online', this.wake);
  }

  readonly subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };
  readonly snapshot = () => this.view;

  enter(horse: string) {
    this.horse = horse;
    if (this.wanted) return;
    this.wanted = true;
    this.tries = 0;
    this.connect();
  }

  leave() {
    this.wanted = false;
    this.drop();
    this.view = EMPTY;
    this.tell();
  }

  /** The rider has got a name, or given it up: the hall has to hear who we are now. */
  again() {
    if (!this.wanted) return;
    this.set({ ...EMPTY, lines: this.view.lines });
    this.connect();
  }

  readonly wake = () => {
    if (!this.wanted) return;
    this.tries = 0;
    if (this.ws?.readyState === WebSocket.OPEN) this.ping();
    else this.connect();
  };

  readonly ask = (m: HallAsk) => {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  };

  /** The chat is on the screen, so nothing in it counts as unread. */
  read(on: boolean) {
    this.reading = on;
    if (on && this.view.unread) this.set({ unread: 0 });
  }

  answered(call: Invitation) {
    this.set({ calls: this.view.calls.filter((c) => c !== call) });
  }

  private set(next: Partial<HallView>) {
    this.view = { ...this.view, ...next };
    this.tell();
  }

  private tell() {
    for (const cb of this.listeners) cb();
  }

  private after(ms: number, run: () => void) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      run();
    }, ms);
    this.timers.add(id);
  }

  private drop() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    ws.close(1000);
  }

  private connect() {
    this.drop();
    const ws = new WebSocket(`${this.server}/hall`);
    this.ws = ws;
    this.after(8000, () => ws.readyState === WebSocket.CONNECTING && this.broken());
    ws.onopen = () => {
      this.ask({ t: 'hello', key: this.key(), horse: this.horse });
      const beat = () => {
        this.ping();
        this.after(PING_MS, beat);
      };
      this.after(PING_MS, beat);
    };
    ws.onmessage = (e) => {
      this.heardAt = performance.now();
      if (e.data !== 'pong') this.hear(JSON.parse(e.data as string) as HallTell);
    };
    ws.onclose = () => this.broken();
  }

  private ping() {
    const ws = this.ws;
    if (ws?.readyState !== WebSocket.OPEN) return;
    const asked = performance.now();
    ws.send('ping');
    this.after(ANSWER_MS, () => ws === this.ws && this.heardAt < asked && this.broken());
  }

  /** The hall is never worth a warning: races go on without it, so it is just tried again, ever less often. */
  private broken() {
    this.drop();
    if (this.view.open) this.set({ open: false, table: null });
    this.after(Math.min(60_000, 800 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6), () => this.connect());
  }

  private hear(m: HallTell) {
    const v = this.view;
    switch (m.t) {
      case 'welcome': {
        this.tries = 0;
        const last = v.lines[v.lines.length - 1]?.id ?? Infinity;
        const missed = this.reading ? 0 : m.lines.filter((l) => l.id > last).length;
        return this.set({ open: true, name: m.name, mod: m.mod, push: m.push, lines: m.lines, unread: v.unread + missed });
      }
      case 'now':
        return this.set({ here: m.here, table: m.table && { riders: m.table.riders, course: m.table.course, leavesAt: performance.now() + m.table.leavesIn } });
      case 'said':
        return this.set({ lines: [...v.lines, m.line].slice(-100), unread: v.unread + (this.reading || m.line.name === v.name || v.social.blocked.includes(m.line.name) ? 0 : 1) });
      case 'gone':
        return this.set({ lines: v.lines.filter((l) => l.id !== m.id) });
      case 'unsaid':
        return this.set({ unsaid: { why: m.why, n: (v.unsaid?.n ?? 0) + 1 } });
      case 'social':
        return this.set({ social: { friends: m.friends, asks: m.asks, asked: m.asked, blocked: m.blocked } });
      case 'called':
        return this.set({ calls: [...v.calls.filter((c) => c.code !== m.code), { code: m.code, title: m.title, by: m.by }].slice(-3) });
      case 'done':
        return this.set({ done: { what: m.what, name: m.name, n: (v.done?.n ?? 0) + 1 } });
      case 'reports':
        return this.set({ reports: m.reports });
    }
  }
}

export const hall = new HallClient();
