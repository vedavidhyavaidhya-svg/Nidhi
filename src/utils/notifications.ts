export type SystemNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

const LAST_SEEN_KEY_PREFIX = 'nidhi_last_seen_expense_at_';
const EXT_NOTIF_ENABLED_KEY = 'nidhi_ext_notifications_enabled_v1';
const EXT_NOTIF_BANNER_DISMISSED_KEY = 'nidhi_ext_notif_banner_dismissed_v1';

export function isSystemNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function isIOSBrowserNotStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  return isIOS && !isStandalone;
}

export function getSystemNotificationPermission(): SystemNotificationPermission {
  if (!isSystemNotificationSupported()) return 'unsupported';
  return window.Notification.permission;
}

export function getExternalNotificationsEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(EXT_NOTIF_ENABLED_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setExternalNotificationsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(EXT_NOTIF_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function isNotificationBannerDismissed(): boolean {
  try {
    return window.localStorage.getItem(EXT_NOTIF_BANNER_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function dismissNotificationBanner(): void {
  try {
    window.localStorage.setItem(EXT_NOTIF_BANNER_DISMISSED_KEY, 'true');
  } catch {
    // Ignore storage errors
  }
}

export async function requestSystemNotificationPermission(): Promise<SystemNotificationPermission> {
  if (!isSystemNotificationSupported()) return 'unsupported';
  try {
    const result = await window.Notification.requestPermission();
    if (result === 'granted') {
      setExternalNotificationsEnabled(true);
    }
    return result;
  } catch {
    return window.Notification.permission;
  }
}

export interface ExternalNotificationOptions {
  tag?: string;
  url?: string;
  force?: boolean;
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const direct = await navigator.serviceWorker.getRegistration();
    if (direct && typeof direct.showNotification === 'function') return direct;

    // Wait briefly for SW ready if registration is still activating
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
    ]);
    if (ready && typeof ready.showNotification === 'function') return ready;
  } catch {
    // Fall back to Window Notification API
  }
  return null;
}

export async function sendSystemNotification(
  title: string,
  body: string,
  options?: ExternalNotificationOptions | string
): Promise<boolean> {
  const opts: ExternalNotificationOptions =
    typeof options === 'string' ? { tag: options } : options || {};

  if (!isSystemNotificationSupported() || window.Notification.permission !== 'granted') {
    return false;
  }
  if (!opts.force && !getExternalNotificationsEnabled()) {
    return false;
  }

  const targetUrl = opts.url || '/?open=ledger';
  const swOptions: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: opts.tag,
    renotify: Boolean(opts.tag),
    vibrate: [120, 60, 120],
    data: { url: targetUrl },
  };

  try {
    const reg = await getActiveServiceWorkerRegistration();
    if (reg) {
      await reg.showNotification(title, swOptions);
      return true;
    }
  } catch {
    // Fall back to Window Notification API below
  }

  try {
    const notif = new window.Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: opts.tag,
    });
    notif.onclick = () => {
      window.focus();
      window.dispatchEvent(new CustomEvent('nidhi:open-ledger'));
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

const LAST_SEEN_ACTIVITY_KEY_PREFIX = 'nidhi_last_seen_activity_at_';

export function getLastSeenExpenseTimestamp(uid: string): string | null {
  try {
    return window.localStorage.getItem(`${LAST_SEEN_KEY_PREFIX}${uid}`);
  } catch {
    return null;
  }
}

export function setLastSeenExpenseTimestamp(uid: string, isoTimestamp: string): void {
  try {
    if (!isoTimestamp) return;
    window.localStorage.setItem(`${LAST_SEEN_KEY_PREFIX}${uid}`, isoTimestamp);
  } catch {
    // Ignore storage errors
  }
}

export function getLastSeenActivityTimestamp(uid: string): string | null {
  try {
    return window.localStorage.getItem(`${LAST_SEEN_ACTIVITY_KEY_PREFIX}${uid}`);
  } catch {
    return null;
  }
}

export function setLastSeenActivityTimestamp(uid: string, isoTimestamp: string): void {
  try {
    if (!isoTimestamp) return;
    window.localStorage.setItem(`${LAST_SEEN_ACTIVITY_KEY_PREFIX}${uid}`, isoTimestamp);
  } catch {
    // Ignore storage errors
  }
}
