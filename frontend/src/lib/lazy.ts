import { type ComponentType, lazy } from "react";

const KEY = "astrofix-reloaded-at";

/**
 * Reloads the page once, for when part of the site failed to download (a shaky phone connection,
 * or a new version deployed while the page was open). Returns false, without reloading, when the
 * page was reloaded moments ago or the browser blocks storage, so a lasting failure never loops.
 */
export function reloadOnce(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 15_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** Like React's lazy(), but a page whose code fails to download reloads once instead of leaving a blank screen. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((error: unknown) => {
      if (reloadOnce()) return new Promise<never>(() => {}); // keep showing "loading" until the reload
      throw error; // the error screen in main.tsx takes over
    }),
  );
}
