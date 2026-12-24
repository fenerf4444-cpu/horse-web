import { useEffect, useRef } from 'react';

/**
 * The phone's back button, the back swipe and the browser's back arrow all step to the previous
 * menu of the game instead of leaving the site.
 *
 * The page keeps a few spare history entries ahead of its first one. Each "back" uses one up and
 * is handed to whatever is open on top. Browsers skip entries that were added without the player
 * touching the page, so the spares are only topped up from a tap or a key press.
 */
const SPARE = 6;

type Handler = () => void;

const open: { run: Handler }[] = [];
let root: () => boolean = () => false;
let onLastExit: Handler = () => {};
let index = 0;
let jumping = false;
let installed = false;

const indexOf = (state: unknown): number => {
  const n = (state as { back?: unknown } | null)?.back;
  return typeof n === 'number' ? n : 0;
};

function topUp() {
  if (jumping) return;
  while (index < SPARE) window.history.pushState({ back: ++index }, '');
}

function onPop(e: PopStateEvent) {
  const next = indexOf(e.state);
  const wentBack = next < index;
  index = next;
  if (jumping) {
    jumping = false;
    return;
  }
  if (!wentBack) return;
  goBack();
}

/** One step back: closes the top window or returns to the previous menu. */
export function goBack() {
  const top = open[open.length - 1];
  if (top) {
    top.run();
    return;
  }
  if (root()) return;
  // Nothing left to close on the first screen: say so, and let only the next press leave.
  onLastExit();
  if (index > 0) {
    jumping = true;
    window.history.go(-index);
  }
}

/** Installed once by the app. `handler` returns false when there is no menu left to go back to. */
export function useRootBack(handler: () => boolean, lastExit: Handler) {
  root = handler;
  onLastExit = lastExit;
  useEffect(() => {
    if (installed) return;
    installed = true;
    index = indexOf(window.history.state);
    window.addEventListener('popstate', onPop);
    window.addEventListener('click', topUp, true);
    window.addEventListener('pointerup', topUp, true);
    window.addEventListener('keydown', topUp, true);
  }, []);
}

/** While `active`, a back press runs `handler` instead of leaving the current menu. */
export function useBack(active: boolean, handler: Handler) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!active) return;
    const entry = { run: () => latest.current() };
    open.push(entry);
    return () => {
      open.splice(open.indexOf(entry), 1);
    };
  }, [active]);
}

/** Render it inside a window or an inner step: back closes that window for as long as it is on screen. */
export function OnBack({ run }: { run: Handler }) {
  useBack(true, run);
  return null;
}
