import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { goBack } from './backStack';

/** True inside the Android app, false on the web site. */
export const IS_APP = Capacitor.isNativePlatform();

/** The app carries its own pages, so the live racing programme has to come from the site. */
const API_ORIGIN = IS_APP ? 'https://playhorsefun.pages.dev' : '';
export const apiUrl = (path: string) => `${API_ORIGIN}${path}`;

/** The phone's back button and the trip to the background, which the web page never hears about inside the app. */
export function connectPhone(onBackground: () => void): () => void {
  if (!IS_APP) return () => {};
  const back = NativeApp.addListener('backButton', () => goBack());
  const state = NativeApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) onBackground();
  });
  return () => {
    void back.then((h) => h.remove());
    void state.then((h) => h.remove());
  };
}

/** The phone's browser hands the rider back to the app after signing in with Google; on the web the page itself is opened again. */
export function onSignedIn(run: (ticket: string) => void): () => void {
  if (!IS_APP) return () => {};
  const link = NativeApp.addListener('appUrlOpen', ({ url }) => {
    const ticket = /^horsefun:\/\/google\?google=([\w-]+)$/.exec(url)?.[1];
    if (ticket) run(ticket);
  });
  return () => void link.then((h) => h.remove());
}

export const leaveApp = () => void NativeApp.exitApp();

const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** A film is too big to cross over to the phone's side in one go, so it goes a few megabytes at a time. Returns where it lies. */
async function writeInPieces(blob: Blob, path: string): Promise<string> {
  // Divisible by three, so that the pieces join up without a seam in base64
  const PIECE = 3 * 1024 * 1024;
  const at = { path, directory: Directory.Cache };
  for (let from = 0; from === 0 || from < blob.size; from += PIECE) {
    const url = await asDataUrl(blob.slice(from, from + PIECE));
    const data = url.slice(url.indexOf(',') + 1);
    if (from === 0) await Filesystem.writeFile({ ...at, data });
    else await Filesystem.appendFile({ ...at, data });
  }
  return (await Filesystem.getUri(at)).uri;
}

/** Shares a file through the phone, or saves it where the browser cannot share files. */
export async function shareFile(blob: Blob, fileName: string, title: string, text: string): Promise<'shared' | 'saved' | 'closed'> {
  try {
    if (IS_APP) {
      await Share.share({ title, text, files: [await writeInPieces(blob, fileName)] });
      return 'shared';
    }
    const file = new File([blob], fileName, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    }
  } catch (e) {
    // Closing the share sheet without choosing anything also lands here, and needs no message.
    if (IS_APP || (e as Error).name === 'AbortError') return 'closed';
  }
  saveFile(blob, fileName);
  return 'saved';
}

export function saveFile(blob: Blob, fileName: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Hands a picture to the phone's own share sheet; a web view can neither share nor download it by itself. */
export async function shareFromApp(dataUrl: string, fileName: string, title: string, text: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({ path: fileName, data: dataUrl.slice(dataUrl.indexOf(',') + 1), directory: Directory.Cache });
  await Share.share({ title, text, files: [uri] });
}
