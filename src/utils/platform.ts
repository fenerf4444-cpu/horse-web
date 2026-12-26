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

export const leaveApp = () => void NativeApp.exitApp();

/** Hands a picture to the phone's own share sheet; a web view can neither share nor download it by itself. */
export async function shareFromApp(dataUrl: string, fileName: string, title: string, text: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({ path: fileName, data: dataUrl.slice(dataUrl.indexOf(',') + 1), directory: Directory.Cache });
  await Share.share({ title, text, files: [uri] });
}
