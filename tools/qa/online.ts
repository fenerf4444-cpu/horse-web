/**
 * Runs a whole online race without pictures: several riders in one process against a local room server
 * (`cd online && bun run dev`), with the delay of a phone network in between.
 * `npx tsx tools/qa/online.ts` exits non-zero when the riders disagree about the race.
 */
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { newCode, RoomClient } from '../../src/online/RoomClient';
import { onlineRaceConfig } from '../../src/online/raceConfig';
import type { PlayerInputState } from '../../src/types/game';

const SERVER = process.env.ONLINE_SERVER ?? 'ws://127.0.0.1:8788';
const NativeSocket = globalThis.WebSocket;
/** A browser sends the address of its page along; the server lets nobody else in. */
class PhoneSocket extends NativeSocket {
  private live = { message: null as unknown, close: null as unknown };
  constructor(url: string) {
    super(url, { headers: { Origin: 'http://localhost' } } as never);
  }
  override set onmessage(cb: ((e: MessageEvent) => void) | null) {
    let queue: Promise<unknown> = Promise.resolve();
    this.live.message = cb;
    super.onmessage = cb && ((e) => {
      const due = performance.now() + 40 + Math.random() * 60;
      queue = queue.then(() => sleep(Math.max(0, due - performance.now()))).then(() => this.live.message === cb && cb(e));
    });
  }
  override set onclose(cb: ((e: CloseEvent) => void) | null) {
    this.live.close = cb;
    super.onclose = cb && ((e) => void setTimeout(() => this.live.close === cb && cb(e), 110));
  }
  override send(data: string) {
    setTimeout(() => this.readyState === 1 && super.send(data), 40);
  }
}
globalThis.WebSocket = PhoneSocket as never;

const failures: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`);
  if (!ok) failures.push(name);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, test: () => boolean, ms: number) {
  const end = performance.now() + ms;
  while (!test()) {
    if (performance.now() > end) throw new Error(`waited too long for: ${what}`);
    await sleep(20);
  }
}

class Rider {
  readonly client = new RoomClient(SERVER);
  sim: RaceSimulationEngine | null = null;
  frozen = false;
  private last = 0;
  private owed = 0;
  constructor(readonly name: string, private readonly steer: number, private readonly loadMs = 1500) {
    this.client.onGo = (link, seat) => {
      const sim = new RaceSimulationEngine({ ...onlineRaceConfig(link, seat), waitForVisualCooldown: true });
      setTimeout(() => {
        this.sim = sim;
        this.last = performance.now();
      }, this.loadMs);
    };
    setInterval(() => this.frame(), 16);
  }
  private frame() {
    const now = performance.now();
    if (!this.sim || this.frozen) return;
    this.owed += Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    while (this.owed >= FIXED_DT) {
      this.owed -= FIXED_DT;
      const me = this.sim.getPlayerHorse();
      const input: PlayerInputState = {
        steer: me.blockedAhead ? 0.8 : this.steer, rhythmJustPressed: false, sprintJustPressed: me.pace.stretch && me.sprint.activeBoostRemaining <= 0 && me.stamina > 12,
        easePaceHeld: !me.pace.stretch && me.pace.effort > me.pace.center + me.pace.half, pushHeld: me.pace.effort < me.pace.center, lookYaw: 0,
      } as PlayerInputState;
      this.sim.step(FIXED_DT, input);
    }
  }
}

async function main() {
  const code = newCode();
  const ali = new Rider('Ali', -0.2);
  const oya = new Rider('Öykü', -0.1, 2500);
  const can = new Rider('Can', 0, 17_000);
  const eda = new Rider('Eda', 0.1);
  ali.client.join({ kind: 'friends', code, create: true }, 'Ali', 'karayel');
  await until('the room', () => ali.client.view.status === 'lobby', 5000);
  for (const r of [oya, can, eda]) r.client.join({ kind: 'friends', code, create: false }, r.name, 'karayel');
  await until('everybody in the room', () => [ali, oya, can, eda].every((r) => r.client.view.room?.players.length === 4), 5000);
  const seated = ali.client.view.room!.players;
  check('everyone has a horse of their own', new Set(seated.map((p) => p.horse)).size === 4, seated.map((p) => `${p.name}:${p.horse}`).join(' '));
  oya.client.pick('karayel');
  await until('the refusal', () => oya.client.view.taken === 1, 3000);
  oya.client.pick('ribella');
  ali.client.course(3);
  await until('the choices', () => can.client.view.room!.course === 3 && can.client.view.room!.players.some((p) => p.horse === 'ribella'), 3000);

  const lost = new RoomClient(SERVER);
  lost.join({ kind: 'friends', code: code.startsWith('A') ? 'BBBBB' : 'AAAAA', create: false }, 'Kayıp', 'turbo');
  await until('the unknown room', () => lost.view.trouble === 'unknown', 5000);
  check('a wrong code is said to be wrong', true);

  oya.client.start();
  await sleep(400);
  check('only the owner of the room starts the race', oya.client.view.race === null);
  ali.client.start();
  await until('the start', () => [ali, oya, can, eda].every((r) => r.client.view.race !== null), 4000);
  await until('the gates', () => ali.sim?.phase === 'racing', 20_000);
  const gates = [ali, oya, eda].map((r) => r.sim!.raceTimeSec);
  check('the gates open together', Math.max(...gates) - Math.min(...gates) < 0.15, gates.map((g) => g.toFixed(2)).join(' '));
  await until('the late phone', () => can.sim?.phase === 'racing' && !can.client.view.lost && can.sim.raceTimeSec > 6, 12_000);
  await sleep(1500);
  const catchUp = ali.sim!.raceTimeSec - can.sim!.raceTimeSec;
  check('a phone that loads late catches up', Math.abs(catchUp) < 0.2, `${catchUp.toFixed(2)} s`);

  // How far apart are the pictures of the same race?
  let worst = 0;
  let sum = 0;
  let n = 0;
  const compare = (riders: Rider[]) => {
    for (const owner of riders) {
      const real = owner.sim!.getPlayerHorse();
      if (real.finished) continue;
      for (const other of riders) {
        const seen = other.sim!.horses[real.index];
        if (other === owner || seen.finished || other.sim!.phase !== 'racing') continue;
        const off = Math.abs(seen.distance + (owner.sim!.raceTimeSec - other.sim!.raceTimeSec) * real.speedMs - real.distance);
        worst = Math.max(worst, off);
        sum += off;
        n += 1;
      }
    }
  };
  let jump = 0;
  let before = ali.sim!.horses.map((h) => h.distance);
  let beforeT = ali.sim!.raceTimeSec;
  const watch = setInterval(() => {
    compare([ali, oya]);
    const now = ali.sim!.horses.map((h) => h.distance);
    const dt = ali.sim!.raceTimeSec - beforeT;
    if (dt > 0 && dt < 0.3) now.forEach((d, i) => { jump = Math.max(jump, Math.abs(d - before[i] - ali.sim!.horses[i].speedMs * dt) ); });
    before = now;
    beforeT = ali.sim!.raceTimeSec;
  }, 50);

  await sleep(5000);
  // A call comes in on the phone of the pacer
  ali.frozen = true;
  await sleep(6000);
  const others = oya.sim!.horses.filter((h) => !h.finished).every((h) => h.speedKmh > 30);
  check('the field gallops on without the pacer', others);
  ali.frozen = false;
  await sleep(2000);
  const back = oya.sim!.raceTimeSec - ali.sim!.raceTimeSec;
  check('the pacer is back in the race after the call', Math.abs(back) < 0.2, `${back.toFixed(2)} s`);
  // One connection breaks, one rider leaves for good
  (oya.client as unknown as { broken(): void }).broken();
  eda.client.quit();
  eda.frozen = true;
  await until('the broken connection', () => !oya.client.view.lost && oya.client.view.status === 'lobby', 8000);
  check('a broken connection is made again during the race', oya.client.view.room !== null);

  await until('the official result', () => [ali, oya, can].every((r) => r.client.view.race?.order), 150_000);
  clearInterval(watch);
  const orders = [ali, oya, can].map((r) => r.client.view.race!.order!.map((p) => p.index).join(','));
  check('everybody gets the same official order', new Set(orders).size === 1, orders[0]);
  const card = ali.client.view.race!.card;
  const official = ali.client.view.race!.order!;
  console.log(official.map((p, i) => `${i + 1}. ${card.field[p.index].name ?? card.field[p.index].horse} ${p.time?.toFixed(2) ?? '-'}`).join('\n'));
  check('every horse has a time, in the order of the places', official.every((p, i) => p.time !== null && (i === 0 || p.time >= official[i - 1].time!)));
  await sleep(10_000);
  for (const r of [ali, oya, can]) {
    const me = r.sim!.getPlayerHorse();
    const place = official.findIndex((p) => p.index === me.index) + 1;
    check(`${r.name} sees the official place on the own screen`, me.rank === place, `${me.rank} / ${place}`);
  }
  check('horses are seen where they are', sum / n < 0.5 , `mean ${(sum / n).toFixed(2)} m, worst ${worst.toFixed(2)} m, biggest jump ${jump.toFixed(2)} m`);
  await until('the room after the race', () => ali.client.view.room!.racing === false, 5000);
  check('the friends are still together for the next race', ali.client.view.room!.players.length === 3, ali.client.view.room!.players.map((p) => p.name).join(' '));

  // The open race, alone and ready at once
  const solo = new Rider('Solo', 0);
  solo.client.join({ kind: 'open' }, 'Solo', 'ribella');
  await until('the open room', () => solo.client.view.status === 'lobby', 8000);
  solo.client.ready(true);
  await until('the open race', () => solo.client.view.race !== null, 4000);
  const next = new Rider('Sonraki', 0);
  next.client.join({ kind: 'open' }, 'Sonraki', 'ribella');
  await until('the next table', () => next.client.view.status === 'lobby', 8000);
  check('whoever comes after the start gets a room of their own', next.client.view.room!.players.length === 1);
}
main().catch((e) => check(String(e), false)).then(() => process.exit(failures.length ? 1 : 0));
