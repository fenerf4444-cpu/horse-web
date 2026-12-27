import { TrackConditionType, WeatherType } from '../types/game';

export const isRaining = (w: WeatherType) => w === 'light_rain' || isPouring(w) || w === 'night_rain';
export const isPouring = (w: WeatherType) => w === 'heavy_rain' || w === 'thunderstorm';
export const isDark = (w: WeatherType) => w === 'night' || w === 'night_rain';

export const WEATHER_NAMES: Record<WeatherType, string> = {
  sunny: 'Güneşli',
  partly_cloudy: 'Parçalı Bulutlu',
  overcast: 'Kapalı',
  light_rain: 'Yağmurlu',
  heavy_rain: 'Sağanak Yağış',
  thunderstorm: 'Gök Gürültülü Sağanak',
  foggy: 'Sisli',
  windy: 'Rüzgârlı',
  snow: 'Karlı',
  sunset: 'Gün Batımı',
  night: 'Gece Koşusu',
  night_rain: 'Yağmurlu Gece',
};

/** When the sun sets in Istanbul, by the clock of Türkiye, in the middle of each month. */
const SUNSET = [17.9, 18.6, 19.1, 19.75, 20.25, 20.6, 20.55, 20, 19.2, 18.4, 17.75, 17.6];
/** The further east, the earlier it is dark. */
const EARLIER: Record<string, number> = { sirinyer: -0.1, ankara: 0.25, yesiloba: 0.4, sanliurfa: 0.65, elazig: 0.7, diyarbakir: 0.75 };

/** "14:30" on "20261227" at this racecourse: day, the hour around sunset or night. */
export function lightAt(time: string, date: string, hippodromeId: string): 'day' | 'dusk' | 'dark' {
  const [h, m] = time.split(':').map(Number);
  const month = Number(date.replace(/\D/g, '').slice(4, 6)) || 1;
  if (!Number.isFinite(h)) return 'day';
  const after = h + (m || 0) / 60 - (SUNSET[month - 1] - (EARLIER[hippodromeId] ?? 0));
  return after > 0.3 ? 'dark' : after > -0.6 ? 'dusk' : 'day';
}

/** The going in the words of the Jockey Club, from dry to deep. */
export function goingOf(words: string): TrackConditionType | null {
  const low = words.toLocaleLowerCase('tr-TR').trim();
  if (!low) return null;
  if (/sulu|çamur|ağır|batak/.test(low)) return 'agir';
  if (/biraz yumuşak|nemli/.test(low)) return 'nemli';
  if (/ıslak|yumuşak/.test(low)) return 'islak';
  return 'iyi';
}

/** The weather in the words of the Jockey Club, under the light of the hour. */
export function weatherOf(words: string, light: 'day' | 'dusk' | 'dark'): WeatherType {
  const low = words.toLocaleLowerCase('tr-TR');
  const dark = light === 'dark';
  if (/kar(?!ış)/.test(low)) return 'snow';
  if (/gök ?gürültü|fırtına/.test(low)) return 'thunderstorm';
  if (/yağmur|yağış|çisele/.test(low)) return dark ? 'night_rain' : /(?<!hafif )sağanak|şiddetli|kuvvetli/.test(low) ? 'heavy_rain' : 'light_rain';
  if (/sis|pus/.test(low)) return 'foggy';
  if (dark) return 'night';
  if (/kapalı|çok bulut/.test(low)) return 'overcast';
  if (/rüzg/.test(low)) return 'windy';
  if (light === 'dusk') return 'sunset';
  return /bulut/.test(low) ? 'partly_cloudy' : 'sunny';
}

/** What rain or sun leaves behind where nobody has reported on the track. */
export const usualGoing = (w: WeatherType): TrackConditionType => (isPouring(w) ? 'agir' : isRaining(w) ? 'islak' : w === 'snow' || w === 'foggy' ? 'nemli' : 'iyi');
