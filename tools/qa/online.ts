/**
 * Runs a whole online race without pictures: several riders in one process against a local room server
 * (`cd online && bun run dev`), with the delay of a phone network in between.
 * `npx tsx tools/qa/online.ts` exits non-zero when the riders disagree about the race.
 */
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import type { Dress } from '../../src/data/ownHorse';
import { HORSES } from '../../src/data/roster';
import { RIDEABLE_IDS } from '../../src/online/protocol';
import { Career, CourseBoard, LeagueTable, MyRoom, pointsFor } from '../../src/online/league';
import { HallClient } from '../../src/online/HallClient';
import { newCode, RoomClient } from '../../src/online/RoomClient';
import { onlineRaceConfig } from '../../src/online/raceConfig';
import type { PlayerInputState } from '../../src/types/game';

const SERVER = process.env.ONLINE_SERVER ?? 'ws://127.0.0.1:8788';
const NativeSocket = globalThis.WebSocket;
/** A browser sends the address of its page along; the server lets nobody else in. */
class PhoneSocket extends NativeSocket {
  /** The line is dead, but nobody has told either end. */
  dead = false;
  private live = { message: null as unknown, close: null as unknown };
  constructor(url: string) {
    super(url, { headers: { Origin: 'http://localhost' } } as never);
  }
  override set onmessage(cb: ((e: MessageEvent) => void) | null) {
    let queue: Promise<unknown> = Promise.resolve();
    this.live.message = cb;
    super.onmessage = cb && ((e) => {
      if (this.dead) return;
      const due = performance.now() + 40 + Math.random() * 60;
      queue = queue.then(() => sleep(Math.max(0, due - performance.now()))).then(() => this.live.message === cb && cb(e));
    });
  }
  override set onclose(cb: ((e: CloseEvent) => void) | null) {
    this.live.close = cb;
    super.onclose = cb && ((e) => void setTimeout(() => this.live.close === cb && cb(e), 110));
  }
  override send(data: string) {
    setTimeout(() => !this.dead && this.readyState === 1 && super.send(data), 40);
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
  readonly key: string = crypto.randomUUID();
  readonly client = new RoomClient(SERVER, () => this.key);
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

async function league<T>(what: string, body: object): Promise<T> {
  const answer = await fetch(`${SERVER.replace(/^ws/, 'http')}/league/${what}`, { method: 'POST', headers: { Origin: 'http://localhost' }, body: JSON.stringify(body) });
  return (await answer.json()) as T;
}
const claim = (key: string, name: string) => league<{ name?: string; why?: string }>('name', { key, name });
/** Riders with a username; they are taken out of the league again at the end, also on the live server. */
const named: Rider[] = [];

async function main() {
  const code = newCode();
  const ali = new Rider('Ali', -0.2);
  const oya = new Rider('Öykü', -0.1, 2500);
  const can = new Rider('Can', 0, 17_000);
  const eda = new Rider('Eda', 0.1);
  const tag = newCode().slice(0, 4).toLowerCase();
  const names = new Map([[ali, `Alış ${tag}`], [oya, `Öykü ${tag}`], [eda, `Eda ${tag}`]]);
  for (const [r, name] of names) {
    named.push(r);
    const got = await claim(r.key, name);
    check(`${r.name} gets a username`, got.name === name, got.name ?? got.why);
  }
  check('a username cannot be changed', (await claim(ali.key, 'Bambaska')).name === names.get(ali));
  check('nobody gets the name of another, however it is written', (await claim(can.key, `ALIS${tag.toUpperCase()}`)).why === 'taken');
  check('a foul or tiny name is refused', (await claim(can.key, 'orospu')).why === 'rude' && (await claim(can.key, 'x ')).why === 'short');
  ali.client.join({ kind: 'friends', code, create: true }, 'Ali', 'karayel');
  await until('the room', () => ali.client.view.status === 'lobby', 5000);
  for (const r of [oya, can, eda]) r.client.join({ kind: 'friends', code, create: false }, r === can ? names.get(ali)! : r.name, 'karayel');
  await until('everybody in the room', () => [ali, oya, can, eda].every((r) => r.client.view.room?.players.length === 4), 5000);
  const seated = ali.client.view.room!.players;
  check('the server takes every horse of the roster', HORSES.every((h) => RIDEABLE_IDS.includes(h.id)) && RIDEABLE_IDS.length === HORSES.length, `${RIDEABLE_IDS.length} of ${HORSES.length}`);
  check('everyone has a horse of their own', new Set(seated.map((p) => p.horse)).size === 4, seated.map((p) => `${p.name}:${p.horse}`).join(' '));
  oya.client.pick('karayel');
  await until('the refusal', () => oya.client.view.taken === 1, 3000);
  oya.client.pick('ribella');
  ali.client.course(3);
  await until('the choices', () => can.client.view.room!.course === 3 && can.client.view.room!.players.some((p) => p.horse === 'ribella'), 3000);

  const lost = new RoomClient(SERVER, () => crypto.randomUUID());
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
  const off = { calm: { worst: 0, sum: 0, n: 0 }, cut: { worst: 0, sum: 0, n: 0 } };
  /** Until then somebody has just been away: the computer rode on in their place, so the pictures may differ for a moment. */
  let unsettled = 0;
  const compare = (riders: Rider[]) => {
    if (riders.some((r) => r.frozen || r.client.view.lost || r.client.view.status !== 'lobby')) unsettled = performance.now() + 3000;
    const tally = performance.now() < unsettled ? off.cut : off.calm;
    for (const owner of riders) {
      const real = owner.sim!.getPlayerHorse();
      if (real.finished) continue;
      for (const other of riders) {
        const seen = other.sim!.horses[real.index];
        if (other === owner || seen.finished || other.sim!.phase !== 'racing') continue;
        const metres = Math.abs(seen.distance + (owner.sim!.raceTimeSec - other.sim!.raceTimeSec) * real.speedMs - real.distance);
        tally.worst = Math.max(tally.worst, metres);
        tally.sum += metres;
        tally.n += 1;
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
  const placeOf = (r: Rider) => official.findIndex((p) => card.field[p.index].seat === r.client.view.race!.seat) + 1;
  check('riders are called by their username, and nobody borrows one', seated.some((p) => p.name === names.get(ali)) && seated.filter((p) => p.name === names.get(ali)).length === 1 && seated.some((p) => /^Jokey \d+$/.test(p.name)));
  await sleep(1500);
  for (const r of [ali, oya]) {
    const place = placeOf(r);
    const { me } = await league<LeagueTable>('table', { key: r.key });
    check(`${r.name} gets the points of place ${place}`, me?.points === pointsFor(place) && me.races === 1 && me.wins === (place === 1 ? 1 : 0), `${me?.points}`);
    check(`${r.name} is told so after the race`, r.client.view.race!.points?.get(card.field.findIndex((f) => f.name === names.get(r))) === pointsFor(place));
  }
  const quit = await league<LeagueTable>('table', { key: eda.key, all: true });
  check('who leaves the race gets nothing', quit.me?.points === 0 && quit.me.races === 1);
  check('a rider without a username is not in the league', (await league<LeagueTable>('table', { key: can.key })).me === null && official.length === 10);
  const table = await league<LeagueTable>('table', { key: ali.key });
  check('the table runs from most points to fewest', table.top.every((r, i) => i === 0 || r.points <= table.top[i - 1].points) && table.riders >= 3);
  // What the race leaves behind: the room's book, careers and course records
  const book = ali.client.view.book!;
  const riding = [ali, oya].map((r) => ({ r, name: names.get(r)!, time: official.find((p) => card.field[p.index].seat === r.client.view.race!.seat)!.time! })).sort((a, b) => a.time - b.time);
  const [quick, slow] = riding;
  check('the room writes down its members with a username and their times', book.members.length === 3 && riding.every((x) => book.members.find((m) => m.name === x.name)?.bests[card.course] === x.time), JSON.stringify(book.members));
  check('who left has a race in the book but no time', (() => { const m = book.members.find((x) => x.name === names.get(eda)); return m?.races === 1 && Object.keys(m.bests).length === 0; })());
  const news = ali.client.view.race!.news ?? [];
  const quickIndex = card.field.findIndex((f) => f.name === quick.name);
  check('everybody hears of the record of the room', news.some((n) => n.kind === 'room' && n.index === quickIndex && !n.before) && JSON.stringify(news) === JSON.stringify(oya.client.view.race!.news), JSON.stringify(news));
  const board = await league<CourseBoard>('course', { key: slow.r.key, course: card.course });
  check('the course board has both, the quicker first', board.top.findIndex((t) => t.name === quick.name) < board.top.findIndex((t) => t.name === slow.name) && board.me?.time === slow.time);
  const life = await league<Career>('career', { key: can.key, name: quick.name });
  check('a career can be looked up by name', life.races === 1 && life.runs[0].time === quick.time && life.runs[0].riders === 4 && life.bests[0].course === card.course && life.podiums === (placeOf(quick.r) <= 3 ? 1 : 0), JSON.stringify(life.runs));
  ali.client.title('Bizim  <b>Ahır');
  await until('the name of the room', () => ali.client.view.book!.title !== '', 3000);
  oya.client.title('Oya nin');
  await sleep(600);
  check('the founder names the room, nobody else', oya.client.view.book!.title === 'Bizim bAhır' && ali.client.view.book!.yours && !oya.client.view.book!.yours, oya.client.view.book!.title);
  await sleep(8500);
  for (const r of [ali, oya, can]) {
    const me = r.sim!.getPlayerHorse();
    const place = official.findIndex((p) => p.index === me.index) + 1;
    check(`${r.name} sees the official place on the own screen`, me.rank === place, `${me.rank} / ${place}`);
  }
  check('horses are seen where they are', off.calm.n > 500 && off.calm.sum / off.calm.n < 0.3, `${(['calm', 'cut'] as const).map((k) => `${k}: mean ${(off[k].sum / off[k].n).toFixed(2)} m, worst ${off[k].worst.toFixed(2)} m of ${off[k].n}`).join('; ')}; biggest jump ${jump.toFixed(2)} m`);
  await until('the room after the race', () => ali.client.view.room!.racing === false, 5000);
  check('the friends are still together for the next race', ali.client.view.room!.players.length === 3, ali.client.view.room!.players.map((p) => p.name).join(' '));

  // Everybody goes home; the room and its book are still there
  for (const r of [ali, oya, can]) r.client.quit();
  await sleep(700);
  const listed = (await league<MyRoom[]>('rooms', { key: oya.key })).find((r) => r.code === code);
  check('the room is on the list of its members', listed?.members === 3 && listed.title === 'Bizim bAhır', JSON.stringify(listed));
  oya.client.join({ kind: 'friends', code, create: false }, 'Öykü', 'ribella');
  await until('the old room', () => oya.client.view.book !== null, 5000);
  check('the records stand when somebody comes back', oya.client.view.book!.members.find((m) => m.name === quick.name)?.bests[card.course] === quick.time);
  const thief = new RoomClient(SERVER, () => crypto.randomUUID());
  thief.join({ kind: 'friends', code, create: true }, 'Yeni', 'turbo');
  await until('another code', () => thief.view.status === 'lobby', 6000);
  check('a new room never lands in one that has members', thief.view.room!.code !== code);
  thief.quit();
  await league('hide', { key: oya.key, code });
  check('a room can be taken off the list', !(await league<MyRoom[]>('rooms', { key: oya.key })).some((r) => r.code === code));
  await league('leave', { key: eda.key });
  await until('the forgotten member', () => oya.client.view.book!.members.length === 2, 4000);
  check('who deletes their name is gone from the room, too', !oya.client.view.book!.members.some((m) => m.name === names.get(eda)));
  oya.client.quit();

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
const bred = (name: string, coat: string, trained: number[], more: object = {}) => ({
  look: { mane: 'net', forelock: 'long', tie: 2 }, gear: { charm: 'gear_charm_nazar' }, ...more,
  own: { name, coat, blaze: true, socks: [true, false, false, true], style: 'stalker', trip: 'middle', ground: 'turf', trained },
}) as unknown as Dress;

/** Everything that goes wrong on real phones, in a second room at the same time. */
async function rough() {
  const code = newCode();
  const socketOf = (r: Rider) => (r.client as unknown as { ws: PhoneSocket }).ws;
  const host = new Rider('Hasan', 0);
  host.client.join({ kind: 'friends', code, create: true }, 'Hasan', 'own_horse', bred('Yıldırım', 'kir', [10, 10, 10, 10, 10, 10]));
  await until('the room of the host', () => host.client.view.status === 'lobby', 5000);
  // The host sends the code around in another app and loses the connection meanwhile
  socketOf(host).close();
  (host.client as unknown as { drop(): void }).drop();
  await sleep(1000);
  const guest = new Rider('Gül', 0);
  guest.client.join({ kind: 'friends', code, create: false }, 'Gül', 'own_horse', bred('Zümrüt', 'al', [999, -4, 'x' as never], { gear: { charm: '<b>', saddle: 'gear_x' }, look: { mane: 'none' } }));
  await until('the guest', () => guest.client.view.status === 'lobby', 5000);
  check('a room waits for its friends while the host is in another app', guest.client.view.room!.players.length === 1);
  host.client.wake();
  await until('the host again', () => guest.client.view.room!.players.length === 2, 5000);
  await sleep(300);
  check('the host is the owner again after coming back', host.client.view.room!.owner === host.client.view.room!.you && guest.client.view.room!.owner === host.client.view.room!.you);

  const mute = new Rider('Mert', 0);
  mute.client.join({ kind: 'friends', code, create: false }, 'Mert', 'kafkasli');
  // A phone that still has the version before this one
  const old = new PhoneSocket(`${SERVER}/friends/${code}`);
  let greeted = '';
  old.onmessage = (e) => { greeted ||= String(e.data); };
  old.onopen = () => old.send(JSON.stringify({ t: 'hello', v: 2, key: crypto.randomUUID(), name: 'Eski', horse: 'karayel' }));
  await until('the older phone', () => greeted !== '', 5000);
  check('a phone on the version before may still come in', greeted.includes('"t":"room"'), greeted.slice(0, 60));
  old.close();
  // The older phone may still be counted for a moment, so it has to be these three
  await until('the third rider', () => mute.client.view.status === 'lobby' && ['Hasan', 'Gül', 'Mert'].every((n) => host.client.view.room!.players.some((p) => p.name === n)) && host.client.view.room!.players.length === 3, 8000);
  host.client.start();
  await until('the second race', () => [host, guest, mute].every((r) => r.client.view.race), 5000);
  const card = host.client.view.race!.card;
  const indexOf = (r: Rider) => card.field.findIndex((f) => f.seat === r.client.view.race!.seat);
  const [mount, other] = [host, guest].map((r) => card.field[indexOf(r)]);
  check('two riders bring their own horses into one race', mount.horse === 'own_horse' && other.horse === 'own_horse' && mount.dress?.own?.name === 'Yıldırım' && other.dress?.own?.name === 'Zümrüt');
  check('what a phone says about its horse is put right', other.dress?.own?.trained.join() === '10,0,0,0,0,0' && !other.dress.gear.charm, JSON.stringify(other.dress));
  await until('the gates of the second race', () => host.sim?.phase === 'racing' && guest.sim?.phase === 'racing', 20_000);

  const own = [host, guest].map((r) => r.sim!.horses[indexOf(host)]);
  check('everybody sees the same own horse', own[0].id === own[1].id && own[0].profile.visuals.coatHex === own[1].profile.visuals.coatHex && JSON.stringify(own[0].effectiveStats) === JSON.stringify(own[1].effectiveStats) && own.every((h) => h.profile.look?.mane === 'net'), `${own[0].id} ${own[0].profile.look?.mane}`);
  const parts = [host, guest].map((r) => JSON.stringify([r.sim!.story.shape, r.sim!.story.runaway, [...r.sim!.story.gate]]));
  const ridden = card.field.flatMap((f, i) => (f.seat === null ? [] : [host.sim!.horses[i].id]));
  check('the story of the race is the same everywhere and leaves the riders alone', parts[0] === parts[1] && !ridden.some((id) => host.sim!.story.gate.has(id) || host.sim!.story.runaway === id), parts[0]);

  const late = new Rider('Lale', 0);
  late.client.join({ kind: 'friends', code, create: false }, 'Lale', 'turbo');
  await until('the late friend', () => late.client.view.status === 'lobby', 5000);
  const waiting = late.client.view.room!;
  check('a friend who comes during the race waits inside, on a free horse', waiting.racing && late.client.view.race === null && !card.field.some((f) => f.seat === waiting.you || (f.seat !== null && f.horse === waiting.players.find((p) => p.seat === waiting.you)!.horse)));

  // The line of the guest dies without a word
  await sleep(3000);
  socketOf(guest).dead = true;
  const died = performance.now();
  await until('the notice of the dead line', () => socketOf(guest)?.dead === false && !guest.client.view.lost && guest.client.view.status === 'lobby', 25_000);
  check('a dead line is noticed and made again', true, `${((performance.now() - died) / 1000).toFixed(1)} s`);
  // A backlog arrives at once
  const h = host.sim!.getPlayerHorse();
  for (let i = 0; i < 90; i++) socketOf(host).send(JSON.stringify({ t: 's', r: card.no, c: host.sim!.raceTimeSec, h: [[indexOf(host), h.distance, h.speedMs, h.lane, 0, 50, 50, 0, 0]] }));
  // Somebody tries to fly home
  socketOf(host).send(JSON.stringify({ t: 'home', r: card.no, h: [[indexOf(host), host.sim!.raceTimeSec]] }));
  await sleep(1500);
  check('a backlog of reports does not throw a rider out', !host.client.view.lost && host.client.view.room!.players.some((p) => p.name === 'Hasan'));
  check('nobody is home from far out on the course', !guest.client.view.race!.home.has(indexOf(host)));
  // This phone is gone altogether, and its connection never closes
  mute.frozen = true;
  mute.sim = null;
  socketOf(mute).dead = true;
  (mute.client as unknown as { timers: Set<never>; broken(): void }).broken = () => {};

  // The connection breaks shortly before the post and comes back after the result
  await until('the last furlong', () => guest.sim!.getPlayerHorse().finished, 150_000);
  (guest.client as unknown as { drop(): void }).drop();
  await until('the second result', () => !!host.client.view.race?.order, 60_000);
  const over = host.sim!.raceTimeSec;
  check('a vanished phone does not hold up the result', over < 150, `${over.toFixed(0)} s`);
  await sleep(1500);
  guest.client.wake();
  await until('the result for the one who was away', () => !!guest.client.view.race?.order, 6000);
  check('who was away at the end gets the same result', JSON.stringify(guest.client.view.race!.order) === JSON.stringify(host.client.view.race!.order));
}

/** The hall: open races that fill up, chat, friends and calls. */
async function social() {
  const tag = newCode().slice(0, 4).toLowerCase();
  const riders = await Promise.all(['Ada', 'Bora', 'Cem', 'Defne'].map(async (n) => {
    const r = new Rider(`${n} ${tag}`, 0);
    named.push(r);
    await claim(r.key, r.name);
    const hall = new HallClient(SERVER, () => r.key);
    hall.enter('turbo');
    return Object.assign(r, { hall });
  }));
  const [ada, bora, cem, defne] = riders;
  const guest = Object.assign(new Rider('Konuk', 0), { hall: null as unknown as HallClient });
  guest.hall = new HallClient(SERVER, () => guest.key);
  guest.hall.enter('turbo');
  const halls = [...riders, guest].map((r) => r.hall);
  await until('the hall', () => halls.every((h) => h.view.open), 6000);

  // Public chat
  const line = `Merhaba ${tag}`;
  ada.hall.ask({ t: 'say', text: `  ${line}  ` });
  await until('the first line', () => halls.every((h) => h.view.lines.some((l) => l.text === line && l.name === ada.name)), 4000);
  check('everybody reads the public chat, also guests', guest.hall.view.unread >= 1 && ada.hall.view.unread === 0);
  const refused = async (h: HallClient, text: string) => {
    const n = h.view.unsaid?.n ?? 0;
    h.ask({ t: 'say', text });
    await until(`the refusal of "${text}"`, () => (h.view.unsaid?.n ?? 0) > n, 3000);
    return h.view.unsaid!.why;
  };
  check('guests cannot write', (await refused(guest.hall, 'selam')) === 'guest');
  check('foul lines, links and telephone numbers stay out', [await refused(bora.hall, 'siktir git'), await refused(bora.hall, 'gel www.x.com'), await refused(bora.hall, '0532 111 22 33')].join() === 'rude,link,link');
  cem.hall.ask({ t: 'say', text: 'bir' });
  check('nobody floods the chat', (await refused(cem.hall, 'iki')) === 'fast');
  const bad = ada.hall.view.lines.find((l) => l.text === line)!;
  for (const h of [guest.hall, bora.hall, bora.hall, cem.hall]) h.ask({ t: 'report', id: bad.id });
  await sleep(900);
  check('two riders, a guest and a double click do not take a line away', guest.hall.view.lines.some((l) => l.id === bad.id));
  defne.hall.ask({ t: 'report', id: bad.id });
  await until('the reported line', () => halls.every((h) => !h.view.lines.some((l) => l.id === bad.id)), 4000);
  check('the third complaint takes the line away and silences its author', (await refused(ada.hall, 'tekrar ben')) === 'silenced');

  // Friends
  bora.hall.ask({ t: 'befriend', name: cem.name.toUpperCase() });
  await until('the question', () => cem.hall.view.social.asks.some((f) => f.name === bora.name), 4000);
  await until('the question on the side of who asks', () => bora.hall.view.social.asked.includes(cem.name), 4000);
  check('who asks sees the question waiting', true);
  cem.hall.ask({ t: 'befriend', name: bora.name });
  await until('the friendship', () => [bora, cem].every((r) => r.hall.view.social.friends.length === 1), 4000);
  check('friends see each other online', bora.hall.view.social.friends[0].here && cem.hall.view.social.asks.length === 0);
  cem.hall.ask({ t: 'block', name: ada.name, on: true });
  await until('the block', () => cem.hall.view.social.blocked.includes(ada.name), 4000);
  ada.hall.ask({ t: 'befriend', name: cem.name });
  await until('the unheard question', () => ada.hall.view.social.asked.includes(cem.name), 4000);
  check('a blocked rider does not get through', cem.hall.view.social.asks.length === 0);
  ada.hall.ask({ t: 'invite', name: bora.name, code: 'AAAAA' });
  bora.hall.ask({ t: 'invite', name: cem.name, code: 'BBBBB' });
  await until('the invitation', () => cem.hall.view.calls.length > 0, 4000);
  check('friends can call each other into a room, strangers cannot', cem.hall.view.calls[0].code === 'BBBBB' && cem.hall.view.calls[0].by === bora.name && bora.hall.view.calls.length === 0);

  // A room of their own: members, chat, call
  const code = newCode();
  bora.client.join({ kind: 'friends', code, create: true }, bora.name, 'turbo');
  await until('the room of Bora', () => bora.client.view.status === 'lobby', 5000);
  for (const r of [cem, defne, ada]) r.client.join({ kind: 'friends', code, create: false }, r.name, 'turbo');
  await until('the members', () => bora.client.view.book?.members.length === 4, 6000);
  cem.client.say('Rövanş ne zaman?');
  await until('the line in the room', () => bora.client.view.lines.some((l) => l.name === cem.name), 4000);
  ada.client.say('duyuyor musunuz');
  await until('the silence in the room', () => ada.client.view.unsaid !== null, 4000);
  check('who is silenced is silent in rooms, too', ada.client.view.unsaid!.why === 'silenced');
  for (const r of [cem, defne, ada]) r.client.quit();
  // The room tells the hall once it has noticed the others leave; on the live server that can take longer than a moment
  const here = async () => (await league<MyRoom[]>('rooms', { key: cem.key })).find((r) => r.code === code)?.here;
  let inRoom = await here();
  for (const end = performance.now() + 8000; inRoom !== 1 && performance.now() < end; inRoom = await here()) await sleep(300);
  check('a member sees who is in the room', inRoom === 1, `${inRoom}`);
  await league('hide', { key: defne.key, code });
  bora.client.call();
  await until('the call', () => cem.hall.view.calls.some((c) => c.code === code && c.by === bora.name), 4000);
  await until('the count', () => bora.client.view.told !== null, 4000);
  check('a call reaches the members who still want to hear of the room', bora.client.view.told!.members === 2 && defne.hall.view.calls.length === 0, `${bora.client.view.told!.members}`);
  bora.client.call();
  await until('the second call', () => bora.client.view.told!.n === 2, 4000);
  check('members are not called over and over', bora.client.view.told!.members === null);
  cem.client.join({ kind: 'friends', code, create: false }, cem.name, 'turbo');
  await until('the chat of before', () => cem.client.view.lines.length >= 2, 5000);
  check('the chat is still there after coming back', cem.client.view.lines[0].text === 'Rövanş ne zaman?');
  for (const r of [bora, cem]) r.client.quit();

  // Open races: no code, off when full, and the next one for whoever comes too late
  const crowd = Array.from({ length: 11 }, (_, i) => new Rider(`Yolcu ${i + 1}`, 0));
  crowd[0].client.join({ kind: 'open' }, 'Yolcu 1', 'turbo');
  await until('the first of the crowd', () => crowd[0].client.view.status === 'lobby', 6000);
  await until('the open race in the hall', () => guest.hall.view.table !== null, 4000);
  const wait = guest.hall.view.table!.leavesAt - performance.now();
  check('the hall shows the race that fills up', wait > 20_000 && wait <= 30_000, `${Math.round(wait / 1000)} s`);
  for (const r of crowd.slice(1)) {
    r.client.join({ kind: 'open' }, r.name, 'turbo');
    await sleep(120);
  }
  await until('the full race', () => crowd.filter((r) => r.client.view.race !== null).length === 10, 8000);
  await until('a seat for the eleventh', () => crowd.every((r) => r.client.view.status === 'lobby'), 6000);
  const last = crowd.find((r) => r.client.view.race === null)!;
  check('ten riders start at once, the eleventh waits for the next race', last.client.view.room!.players.length === 1 && crowd.filter((r) => r !== last).every((r) => r.client.view.race!.card.field.every((f) => f.seat !== null)));
  const left = last.client.view.room!.leavesAt! - last.client.serverNow();
  bora.client.join({ kind: 'open' }, bora.name, 'turbo');
  await until('company', () => last.client.view.room!.players.length === 2, 6000);
  await until('the race after half a minute', () => last.client.view.race !== null, 32_000);
  check('two riders start after half a minute, bots on the other horses', left <= 30_000 && last.client.view.race!.card.field.filter((f) => f.seat === null).length === 8);
  for (const r of crowd) if (r !== last) r.client.quit();
  await until('the end of the open race', () => !!last.client.view.race?.order && !!bora.client.view.race?.order, 170_000);
  bora.client.again();
  last.client.again();
  await until('the rematch', () => [last, bora].every((r) => r.client.view.again), 4000);
  const meet = bora.client.view.again!.code;
  check('both hear of the same room for another race', meet === last.client.view.again!.code);
  for (const r of [last, bora]) r.client.join({ kind: 'friends', code: meet, create: false, meet: true }, r.name, 'turbo');
  await until('the riders together again', () => [last, bora].every((r) => r.client.view.room?.players.length === 2), 6000);
  check('they meet again in a room of their own', bora.client.view.room!.code === meet && !bora.client.view.room!.open);
  await league('leave', { key: cem.key });
  await until('the lost friend', () => bora.hall.view.social.friends.length === 0, 4000);
  check('who deletes their name leaves no friends and no lines behind', !bora.hall.view.lines.some((l) => l.name === cem.name));
  for (const h of halls) h.leave();
}
Promise.all([main(), rough(), social()]).catch((e) => check(String(e), false)).then(async () => {
  for (const r of named) await league('leave', { key: r.key });
  if (named.length) check('who leaves the league is gone from it', (await league<LeagueTable>('table', { key: named[0].key, all: true })).me === null);
}).catch((e) => check(String(e), false)).then(() => process.exit(failures.length ? 1 : 0));
