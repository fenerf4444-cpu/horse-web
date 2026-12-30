import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { IS_APP } from './platform';

let enabled = true;
export const setHaptics = (on: boolean) => {
  enabled = on;
};

/** Short taps under about 20 ms do not turn the motor of many phones at all. */
const PULSE = { tap: 22, beat: 14, grit: 16, whip: 38, bump: 34, deep: [20, 30, 24, 30, 60], trouble: [45, 40, 45] };

/** One light buzz in the hand. The app asks the phone for its own soft tick; a browser can only switch the motor on and off. */
export function buzz(kind: keyof typeof PULSE) {
  if (!enabled) return;
  if (IS_APP && kind !== 'trouble') {
    void Haptics.impact({ style: kind === 'whip' || kind === 'bump' || kind === 'deep' ? ImpactStyle.Medium : ImpactStyle.Light }).catch(() => {});
    return;
  }
  navigator.vibrate?.(PULSE[kind]);
}
