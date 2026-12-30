import { PushNotifications } from '@capacitor/push-notifications';
import { IS_APP } from '../utils/platform';
import { hall } from './HallClient';
import { cleanCode, isCode } from './protocol';

declare const __HAS_PUSH__: boolean;
/** Only in an app built with the key file of a Firebase project; without it, registering a phone would crash the app. */
const HAS_PUSH = IS_APP && typeof __HAS_PUSH__ !== 'undefined' && __HAS_PUSH__;
const TOKEN = 'horsetjk_phone_token';

const read = () => {
  try {
    return localStorage.getItem(TOKEN);
  } catch {
    return null;
  }
};

let listening = false;
async function register() {
  if (!listening) {
    listening = true;
    await PushNotifications.addListener('registration', ({ value }) => {
      const before = read();
      localStorage.setItem(TOKEN, value);
      hall.ask({ t: 'phone', token: value, before: before && before !== value ? before : undefined });
    });
    await PushNotifications.addListener('registrationError', ({ error }) => console.warn('push', error));
  }
  await PushNotifications.createChannel({ id: 'yaris', name: 'Yarış çağrıları', description: 'Odandakiler ve arkadaşların yarışa çağırınca', importance: 4, vibration: true });
  await PushNotifications.register();
}

export type Calls = 'none' | 'off' | 'on' | 'denied';
/** Whether this phone hears of calls while the game is closed. 'none' where that is impossible. */
export async function callsOnPhone(): Promise<Calls> {
  if (!HAS_PUSH) return 'none';
  const { receive } = await PushNotifications.checkPermissions();
  return receive === 'denied' ? 'denied' : receive === 'granted' && read() !== null ? 'on' : 'off';
}

export async function turnCalls(on: boolean): Promise<Calls> {
  if (!HAS_PUSH) return 'none';
  if (!on) {
    hall.ask({ t: 'phone', token: '', before: read() ?? undefined });
    localStorage.removeItem(TOKEN);
    return 'off';
  }
  const { receive } = await PushNotifications.requestPermissions();
  if (receive !== 'granted') return 'denied';
  localStorage.setItem(TOKEN, read() ?? '');
  await register();
  return 'on';
}

/** Google changes the address of a phone now and then, so the hall hears it again at every visit. */
export async function renewCalls() {
  if ((await callsOnPhone()) === 'on') await register();
}

/** A notification was tapped: the rider wants into that room. */
export function onCalledByPhone(run: (code: string) => void): () => void {
  if (!HAS_PUSH) return () => {};
  const tap = PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const code = cleanCode(String((notification.data as { oda?: unknown } | undefined)?.oda ?? ''));
    if (isCode(code)) run(code);
  });
  return () => void tap.then((h) => h.remove());
}
