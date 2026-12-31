import { StakesTier, TrackConditionType, WeatherType } from '../types/game';

export function computePreferenceRewardMultiplier(
  stakesTier: StakesTier,
  weatherOverride: WeatherType | 'official',
  officialWeather?: WeatherType,
  trackCondition?: TrackConditionType
): number {
  const stakesMult = stakesTier === 'legendary' ? 1.65 : stakesTier === 'elite' ? 1.3 : 1.0;
  let weatherBonus = 0;
  if (trackCondition === 'agir' || weatherOverride === 'heavy_rain' || weatherOverride === 'thunderstorm') {
    weatherBonus = 0.25;
  } else if (
    trackCondition === 'islak' ||
    weatherOverride === 'light_rain' ||
    weatherOverride === 'night_rain' ||
    weatherOverride === 'snow' ||
    weatherOverride === 'night' ||
    weatherOverride === 'foggy'
  ) {
    weatherBonus = 0.15;
  } else if (trackCondition === 'nemli') {
    weatherBonus = 0.08;
  } else if (weatherOverride !== 'official' && weatherOverride !== officialWeather) {
    weatherBonus = 0.05;
  }
  return Math.round((stakesMult + weatherBonus) * 100) / 100;
}
