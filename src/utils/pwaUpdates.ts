import { registerSW } from 'virtual:pwa-register';

declare const __APP_BUILD_ID__: string;

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const MIN_FOREGROUND_CHECK_GAP_MS = 20 * 1000;

export interface PwaUpdateState {
  updateAvailable: boolean;
  isApplying: boolean;
}

type UpdateListener = (state: PwaUpdateState) => void;

let activeRegistration: ServiceWorkerRegistration | null = null;
let triggerSwUpdate: ((reloadPage?: boolean) => Promise<void>) | null = null;
let initialized = false;
let lastCheckAt = 0;
let userInitiatedReload = false;

let state: PwaUpdateState = {
  updateAvailable: false,
  isApplying: false,
};

const listeners = new Set<UpdateListener>();

function emitState(): void {
  const snapshot: PwaUpdateState = { ...state };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function markUpdateAvailable(): void {
  if (state.updateAvailable) return;
  state = { ...state, updateAvailable: true };
  emitState();
}

export function getPwaUpdateState(): PwaUpdateState {
  return { ...state };
}

export function subscribeToPwaUpdate(listener: UpdateListener): () => void {
  listeners.add(listener);
  listener({ ...state });
  return () => {
    listeners.delete(listener);
  };
}

function watchInstallingWorker(worker: ServiceWorker | null): void {
  if (!worker) return;
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      markUpdateAvailable();
    }
  });
}

async function checkRemoteVersionManifest(): Promise<boolean> {
  if (!import.meta.env.PROD || typeof __APP_BUILD_ID__ !== 'string' || !__APP_BUILD_ID__) {
    return false;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return false;
    const data = (await res.json()) as { buildId?: unknown };
    if (typeof data.buildId === 'string' && data.buildId && data.buildId !== __APP_BUILD_ID__) {
      markUpdateAvailable();
      return true;
    }
  } catch {
    // Ignore offline / transient fetch errors
  }
  return false;
}

async function safeCheckForUpdates(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && now - lastCheckAt < MIN_FOREGROUND_CHECK_GAP_MS) {
    return state.updateAvailable;
  }
  lastCheckAt = now;

  if (activeRegistration?.waiting) {
    markUpdateAvailable();
    return true;
  }

  let found = false;

  if (activeRegistration) {
    try {
      await activeRegistration.update();
      if (activeRegistration.waiting) {
        markUpdateAvailable();
        found = true;
      } else if (activeRegistration.installing) {
        watchInstallingWorker(activeRegistration.installing);
      }
    } catch {
      // Ignore transient SW check errors
    }
  }

  const versionChanged = await checkRemoteVersionManifest();
  return found || versionChanged || state.updateAvailable;
}

/**
 * Initializes PWA service worker update monitoring so whenever a new build
 * is deployed, the app surfaces a mandatory in-app update modal immediately.
 */
export function initPwaAutoUpdate(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if ('serviceWorker' in navigator) {
    let hasReloaded = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!userInitiatedReload || hasReloaded) return;
      hasReloaded = true;
      window.location.reload();
    });

    triggerSwUpdate = registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        activeRegistration = registration;

        if (registration.waiting) {
          markUpdateAvailable();
        }
        if (registration.installing) {
          watchInstallingWorker(registration.installing);
        }

        registration.addEventListener('updatefound', () => {
          watchInstallingWorker(registration.installing);
        });

        // Immediate check on launch
        void safeCheckForUpdates(true);

        // Periodic background check while open
        window.setInterval(() => {
          if (navigator.onLine) {
            void safeCheckForUpdates(true);
          }
        }, UPDATE_CHECK_INTERVAL_MS);
      },
      onNeedRefresh() {
        markUpdateAvailable();
      },
    });
  } else {
    void checkRemoteVersionManifest();
  }

  const handleForegroundCheck = () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void safeCheckForUpdates(false);
    }
  };

  document.addEventListener('visibilitychange', handleForegroundCheck);
  window.addEventListener('focus', () => {
    if (navigator.onLine) {
      void safeCheckForUpdates(false);
    }
  });
  window.addEventListener('online', () => {
    void safeCheckForUpdates(true);
  });
}

/**
 * Applies the pending update when the user taps "Update Now" in the mandatory modal.
 */
export async function applyPwaUpdate(): Promise<void> {
  if (typeof window === 'undefined' || state.isApplying) return;

  state = { ...state, isApplying: true };
  emitState();
  userInitiatedReload = true;

  try {
    if ('serviceWorker' in navigator) {
      const reg = activeRegistration || (await navigator.serviceWorker.getRegistration());
      if (reg) {
        activeRegistration = reg;

        if (!reg.waiting) {
          try {
            await reg.update();
          } catch {
            // Proceed to fallback reload
          }
        }

        if (reg.waiting) {
          if (triggerSwUpdate) {
            void triggerSwUpdate(true);
          } else {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          // Safety fallback in case controllerchange doesn't fire within 2.5s
          window.setTimeout(() => {
            window.location.reload();
          }, 2500);
          return;
        }
      }
    }

    // Fallback when update was detected via version.json without a waiting SW
    if ('caches' in window) {
      try {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      } catch {
        // Ignore cache clear failures
      }
    }
    window.location.reload();
  } catch {
    window.location.reload();
  }
}

export type ManualUpdateStatus = 'updating' | 'up_to_date' | 'unsupported';

/**
 * Manually checks for a newer app build. If found, triggers the mandatory update modal.
 */
export async function checkForAppUpdate(): Promise<ManualUpdateStatus> {
  if (typeof window === 'undefined') {
    return 'unsupported';
  }

  try {
    if ('serviceWorker' in navigator && !activeRegistration) {
      activeRegistration = (await navigator.serviceWorker.getRegistration()) || null;
    }

    const found = await safeCheckForUpdates(true);
    if (found) {
      return 'updating';
    }

    if (activeRegistration?.installing) {
      watchInstallingWorker(activeRegistration.installing);
      return 'updating';
    }

    return 'up_to_date';
  } catch {
    return 'up_to_date';
  }
}
