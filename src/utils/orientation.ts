/**
 * Turning the phone turns the picture. A lock on "any" makes Android read the sensor itself, whatever the rotation switch of the
 * phone says; it only holds in full screen. iPhones do not offer this and go by their own switch.
 */
export function followPhone() {
  const orientation = screen.orientation as (ScreenOrientation & { lock?: (to: string) => Promise<void> }) | undefined;
  orientation?.lock?.('any').catch(() => {});
}
