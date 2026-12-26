import { useSyncExternalStore } from 'react';
import { AdMob, AdmobConsentStatus, InterstitialAdPluginEvents, MaxAdContentRating, RewardInterstitialAdPluginEvents } from '@capacitor-community/admob';
import { Capacitor } from '@capacitor/core';
import ids from '../../ads.json';
import { IS_APP } from './platform';

/**
 * Advertising, only in the Android app and never over a race:
 * - videos the player asks for, paid in tokens;
 * - now and then a full-screen ad on the way from the results back to a menu.
 * The ids live in ads.json. The rewarded unit is AdMob's "rewarded interstitial" format, and each
 * format has its own calls. Ids starting 3940256099942544 are Google's public test ads.
 */
export const REWARDS_PER_DAY = 6;
const RACES_BETWEEN = 3;
const MINUTES_BETWEEN = 4;
/** Newcomers race in peace. */
const FREE_RACES = 3;

// A build meant for trying out must never count views on real ads: AdMob closes accounts for that.
const trial = Boolean((Capacitor as { DEBUG?: boolean }).DEBUG);
const UNITS = trial ? { rewardedInterstitial: 'ca-app-pub-3940256099942544/5354046379', interstitial: 'ca-app-pub-3940256099942544/1033173712' } : ids;

interface Ledger {
  day: string;
  rewardsToday: number;
  races: number;
  racesSinceAd: number;
  lastAdAt: number;
}
const LEDGER_KEY = 'horsefun-ads';
const today = () => new Date().toLocaleDateString('sv');

function readLedger(): Ledger {
  const empty: Ledger = { day: today(), rewardsToday: 0, races: 0, racesSinceAd: 0, lastAdAt: 0 };
  try {
    const saved = { ...empty, ...(JSON.parse(localStorage.getItem(LEDGER_KEY) ?? '{}') as Partial<Ledger>) };
    return saved.day === empty.day ? saved : { ...saved, day: empty.day, rewardsToday: 0 };
  } catch {
    return empty;
  }
}
function write(change: Partial<Ledger>) {
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify({ ...readLedger(), ...change }));
  } catch {
    /* private browsing */
  }
}

/** Whether enough racing and enough time lie between two ads the player did not ask for. */
export function breakDue(l: Pick<Ledger, 'races' | 'racesSinceAd' | 'lastAdAt'>, now: number): boolean {
  return l.races > FREE_RACES && l.racesSinceAd >= RACES_BETWEEN && now - l.lastAdAt >= MINUTES_BETWEEN * 60_000;
}

interface State {
  /** A rewarded video is loaded and today's share is not used up. */
  rewardReady: boolean;
  rewardsLeft: number;
  /** An ad covers the game. */
  playing: boolean;
  /** The law where the player lives asks for a way back to the consent choices. */
  privacyChoices: boolean;
}
let loaded = { rewarded: false, interstitial: false };
let state: State = { rewardReady: false, rewardsLeft: REWARDS_PER_DAY, playing: false, privacyChoices: false };
const watchers = new Set<() => void>();
function set(change: Partial<State>) {
  const rewardsLeft = Math.max(0, REWARDS_PER_DAY - readLedger().rewardsToday);
  state = { ...state, ...change, rewardsLeft, rewardReady: loaded.rewarded && rewardsLeft > 0 };
  watchers.forEach((w) => w());
}
export const useAds = () =>
  useSyncExternalStore(
    (w) => {
      watchers.add(w);
      return () => void watchers.delete(w);
    },
    () => state
  );

// Non-personalised, and nothing beyond parental guidance: that also keeps betting and alcohol out.
const REQUEST = { npa: true, immersiveMode: true };
const retry = { rewarded: 0, interstitial: 0 };

function load(kind: 'rewarded' | 'interstitial') {
  const asked = kind === 'rewarded' ? AdMob.prepareRewardInterstitialAd({ ...REQUEST, adId: UNITS.rewardedInterstitial }) : AdMob.prepareInterstitial({ ...REQUEST, adId: UNITS.interstitial });
  asked.then(
    () => {
      retry[kind] = 0;
      loaded = { ...loaded, [kind]: true };
      set({});
      // A loaded ad goes stale after an hour
      window.setTimeout(() => !state.playing && loaded[kind] && load(kind), 55 * 60_000);
    },
    () => {
      loaded = { ...loaded, [kind]: false };
      set({});
      window.setTimeout(() => load(kind), Math.min(600_000, 30_000 * 2 ** retry[kind]++));
    }
  );
}

/** An ad that never reports its end must not keep the player waiting. */
const LOST_AFTER = 120_000;

let started = false;
/** Consent first where it is required, then the ads. Called once the opening is over. */
export async function startAds(): Promise<void> {
  if (!IS_APP || started) return;
  started = true;
  try {
    let consent = await AdMob.requestConsentInfo();
    if (consent.isConsentFormAvailable && consent.status === AdmobConsentStatus.REQUIRED) consent = await AdMob.showConsentForm();
    set({ privacyChoices: consent.privacyOptionsRequirementStatus === 'REQUIRED' });
    if (!consent.canRequestAds) return;
    await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.ParentalGuidance });
    load('rewarded');
    load('interstitial');
  } catch {
    // No connection at launch: the next launch tries again, the game does not need ads to run
    started = false;
  }
}

export const showPrivacyChoices = () => AdMob.showPrivacyOptionsForm().catch(() => {});

/** Runs an ad and settles when it is gone from the screen, whatever way it went. */
async function present<T>(kind: 'rewarded' | 'interstitial', gone: string, failed: string, show: () => Promise<T>): Promise<T | null> {
  loaded = { ...loaded, [kind]: false };
  set({ playing: true });
  let close = () => {};
  const closed = new Promise<void>((done) => (close = done));
  const listen = AdMob.addListener as unknown as (event: string, run: () => void) => Promise<{ remove: () => Promise<void> }>;
  const ears = await Promise.all([listen.call(AdMob, gone, close), listen.call(AdMob, failed, close)]);
  let result: T | null = null;
  try {
    result = await show();
    await Promise.race([closed, new Promise((done) => window.setTimeout(done, LOST_AFTER))]);
  } catch {
    // Closed too early or could not be shown
  }
  ears.forEach((e) => void e.remove());
  write({ lastAdAt: Date.now(), racesSinceAd: 0 });
  set({ playing: false });
  load(kind);
  return result;
}

/** The player asked for a video. True when it was watched to the reward. */
export async function watchForReward(): Promise<boolean> {
  if (!state.rewardReady || state.playing) return false;
  const reward = await present('rewarded', RewardInterstitialAdPluginEvents.Dismissed, RewardInterstitialAdPluginEvents.FailedToShow, () => AdMob.showRewardInterstitialAd({ adId: UNITS.rewardedInterstitial }));
  if (!reward) return false;
  write({ rewardsToday: readLedger().rewardsToday + 1 });
  set({});
  return true;
}

export function countRace() {
  const l = readLedger();
  write({ races: l.races + 1, racesSinceAd: l.racesSinceAd + 1 });
}

/** On the way out of the results. Settles at once when no ad is due. */
export async function breakBetweenRaces(): Promise<void> {
  // A second tap on the way out waits for good; the first one leads on
  if (state.playing) return new Promise(() => {});
  if (!loaded.interstitial || !breakDue(readLedger(), Date.now())) return;
  await present('interstitial', InterstitialAdPluginEvents.Dismissed, InterstitialAdPluginEvents.FailedToShow, () => AdMob.showInterstitial({ adId: UNITS.interstitial }));
}
