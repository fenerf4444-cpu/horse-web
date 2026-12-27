/**
 * Formats a race duration in seconds as `M:SS.dd` (minute:second),
 * e.g. `0:58.12`, `1:24.38`, or `1:24.382` with `fractionDigits = 3`.
 */
export function formatRaceTime(
  seconds: number,
  fractionDigits: 1 | 2 | 3 = 2
): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const factor = Math.pow(10, fractionDigits);
  const roundedTotalUnits = Math.round(safe * factor);
  const totalWholeSeconds = Math.floor(roundedTotalUnits / factor);
  const fracUnits = roundedTotalUnits % factor;

  const minutes = Math.floor(totalWholeSeconds / 60);
  const remSeconds = totalWholeSeconds % 60;
  const secStr = String(remSeconds).padStart(2, '0');
  const fracStr = String(fracUnits).padStart(fractionDigits, '0');

  return `${minutes}:${secStr}.${fracStr} dk`;
}

/**
 * Formats a race duration in natural Turkish for spoken announcer summaries,
 * e.g. `1 dakika 24.38 saniye` or `58.12 saniye`.
 */
export function formatRaceTimeSpoken(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const roundedHundredths = Math.round(safe * 100);
  const totalWhole = Math.floor(roundedHundredths / 100);
  const hundredths = String(roundedHundredths % 100).padStart(2, '0');
  const minutes = Math.floor(totalWhole / 60);
  const remSec = totalWhole % 60;
  if (minutes <= 0) {
    return `${remSec}.${hundredths} saniye`;
  }
  return `${minutes} dakika ${remSec}.${hundredths} saniye`;
}

export function formatTurfMargin(gapSec: number): string {
  if (gapSec <= 0.001) return 'Birinci';
  // A horse's length goes by in about 0.16 seconds at racing speed
  const lengths = gapSec / 0.16;
  if (lengths < 0.08) return 'Burun Farkı';
  if (lengths < 0.2) return 'Baş Farkı';
  if (lengths < 0.38) return 'Boyun Farkı';
  if (lengths < 0.63) return 'Yarım Boy';
  if (lengths < 0.88) return '3/4 Boy';
  const halves = Math.round(lengths * 2) / 2;
  return `${String(halves).replace('.', ',')} Boy`;
}
