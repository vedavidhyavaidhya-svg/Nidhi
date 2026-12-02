import { registerSW } from 'virtual:pwa-register';
import { sendSystemNotification } from './notifications';

const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const MIN_FOREGROUND_CHECK_GAP_MS = 30 * 1000;

let activeRegistration: ServiceWorkerRegistration | null = null;
let triggerSwUpdate: ((reloadPage?: boolean) => Promise<void>) | null = null;
let initialized = false;
let lastCheckAt = 0;

function safeCheckRegistration(force = false): Promise<boolean> {
  if (!activeRegistration) return Promise.resolve(false);
  const now = Date.now();
  if (!force && now - lastCheckAt < MIN_FOREGROUND_CHECK_GAP_MS) {
    return Promise.resolve(false);
  }
  lastCheckAt = now;
  return activeRegistration
    .update()
    .then(() => true)
    .catch(() => false);
}

/**
 * Initializes PWA service worker auto-updates so installed phones and browsers
 * automatically detect new builds on reopen, focus, reconnect, notify the user,
 * and reload cleanly once the new service worker activates.
 */
export function initPwaAutoUpdate(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (!('serviceWorker' in navigator)) return;

  const hadController = Boolean(navigator.serviceWorker.controller);
  let hasReloaded = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only reload when replacing an existing active controller (not on first install)
    if (!hadController || hasReloaded) return;
    hasReloaded = true;
    void sendSystemNotification(
      'Nidhi · App Updated',
      'A new version of Nidhi has been installed with the latest changes.',
      { tag: 'nidhi-app-updated', url: '/' }
    );
    window.setTimeout(() => {
      window.location.reload();
    }, 350);
  });

  triggerSwUpdate = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      activeRegistration = registration;

      // Immediate check on launch
      void safeCheckRegistration(true);

      // Periodic check while the app remains open
      window.setInterval(() => {
        if (navigator.onLine) {
          void safeCheckRegistration(true);
        }
      }, UPDATE_CHECK_INTERVAL_MS);
    },
    onNeedRefresh() {
      void sendSystemNotification(
        'Nidhi · App Update Ready',
        'Updating Nidhi to the latest version.',
        { tag: 'nidhi-app-updated', url: '/' }
      );
      if (triggerSwUpdate) {
        void triggerSwUpdate(true);
      }
    },
  });

  const handleForegroundCheck = () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void safeCheckRegistration(false);
    }
  };

  document.addEventListener('visibilitychange', handleForegroundCheck);
  window.addEventListener('focus', () => {
    if (navigator.onLine) {
      void safeCheckRegistration(false);
    }
  });
  window.addEventListener('online', () => {
    void safeCheckRegistration(true);
  });
}

export type ManualUpdateStatus = 'updating' | 'up_to_date' | 'unsupported';

/**
 * Manually checks for a newer service worker build and triggers activation/reload if found.
 */
export async function checkForAppUpdate(): Promise<ManualUpdateStatus> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }

  try {
    const reg = activeRegistration || (await navigator.serviceWorker.getRegistration());
    if (!reg) {
      return 'up_to_date';
    }
    activeRegistration = reg;

    if (reg.waiting) {
      if (triggerSwUpdate) {
        void triggerSwUpdate(true);
      } else {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      return 'updating';
    }

    await reg.update();

    if (reg.installing || reg.waiting) {
      const incoming = reg.installing || reg.waiting;
      if (incoming) {
        incoming.addEventListener('statechange', () => {
          if (incoming.state === 'installed' && navigator.serviceWorker.controller) {
            if (triggerSwUpdate) {
              void triggerSwUpdate(true);
            } else {
              window.location.reload();
            }
          }
        });
      }
      return 'updating';
    }

    return 'up_to_date';
  } catch {
    return 'up_to_date';
  }
}
