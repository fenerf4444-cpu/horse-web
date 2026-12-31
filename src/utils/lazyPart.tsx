import React, { lazy, Suspense, useState } from 'react';

/**
 * A part of the game that is fetched the first time it is shown, so that the menu opens without it.
 * Once fetched (see warmUp) it is drawn at once, with no placeholder.
 */
const parts: (() => Promise<unknown>)[] = [];

export function lazyPart<P extends object>(load: () => Promise<React.ComponentType<P>>, waiting: React.ReactNode = <Waiting />) {
  let ready: React.ComponentType<P> | null = null;
  let pending: Promise<{ default: React.ComponentType<P> }> | null = null;
  const fetchPart = () =>
    (pending ??= load().then(
      (part) => {
        ready = part;
        return { default: part };
      },
      (error) => {
        pending = null;
        throw error;
      }
    ));
  parts.push(fetchPart);
  const Later = lazy(() => fetchPart().catch(reloadOnce));
  return function Part(props: P) {
    // Decided once per appearance: swapping the two later would build the screen again
    const [Now] = useState<React.ComponentType<P> | null>(() => ready);
    const Any = (Now ?? Later) as React.ComponentType<P>;
    return (
      <Suspense fallback={waiting}>
        <Any {...props} />
      </Suspense>
    );
  };
}

/** A new version of the site takes the old files away; the page then has to be opened again. Once, so it can never loop. */
function reloadOnce(error: unknown): Promise<never> {
  try {
    if (navigator.onLine && !sessionStorage.getItem('horsefun_reloaded')) {
      sessionStorage.setItem('horsefun_reloaded', '1');
      location.reload();
      return new Promise<never>(() => {});
    }
  } catch {
    // No storage: better to fail than to reload for ever
  }
  throw error;
}

/** Fetches every part, one after the other, while the player is still looking at the menu. */
export async function warmUp() {
  for (const fetchPart of parts) {
    await new Promise((done) => setTimeout(done, 60));
    try {
      await fetchPart();
    } catch {
      return; // No connection: each part is tried again when it is asked for
    }
  }
}

function Waiting() {
  return (
    <div role="status" className="w-full h-full min-h-[40dvh] flex items-center justify-center bg-[#101c34] text-amber-200 text-sm font-extrabold">
      Yükleniyor…
    </div>
  );
}
