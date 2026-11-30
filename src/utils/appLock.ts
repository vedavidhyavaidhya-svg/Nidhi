export interface AppLockConfig {
  enabled: boolean;
  salt: string;
  pinHash: string;
  autoLockSeconds: number;
  updatedAt: string;
}

const APP_LOCK_KEY_PREFIX = 'nidhi_app_lock_v1_';

function getStorageKey(uid: string): string {
  return `${APP_LOCK_KEY_PREFIX}${uid}`;
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`;
}

async function hashPin(pin: string, salt: string): Promise<string> {
  const input = `${salt}:${pin}:nidhi-pin-v1`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash for environments without SubtleCrypto
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function loadAppLockConfig(uid: string): AppLockConfig | null {
  if (!uid) return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppLockConfig>;
    if (
      typeof parsed.salt !== 'string' ||
      !parsed.salt ||
      typeof parsed.pinHash !== 'string' ||
      !parsed.pinHash
    ) {
      return null;
    }
    return {
      enabled: parsed.enabled !== false,
      salt: parsed.salt,
      pinHash: parsed.pinHash,
      autoLockSeconds:
        typeof parsed.autoLockSeconds === 'number' && parsed.autoLockSeconds >= 0
          ? parsed.autoLockSeconds
          : 30,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveAppLockConfig(uid: string, config: AppLockConfig): void {
  if (!uid) return;
  try {
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

export async function createOrUpdateAppPin(
  uid: string,
  pin: string,
  autoLockSeconds?: number
): Promise<AppLockConfig> {
  const existing = loadAppLockConfig(uid);
  const salt = generateSalt();
  const pinHash = await hashPin(pin, salt);
  const next: AppLockConfig = {
    enabled: true,
    salt,
    pinHash,
    autoLockSeconds:
      typeof autoLockSeconds === 'number'
        ? autoLockSeconds
        : existing?.autoLockSeconds ?? 30,
    updatedAt: new Date().toISOString(),
  };
  saveAppLockConfig(uid, next);
  return next;
}

export async function verifyAppPin(uid: string, pin: string): Promise<boolean> {
  const config = loadAppLockConfig(uid);
  if (!config) return false;
  const candidate = await hashPin(pin, config.salt);
  return candidate === config.pinHash;
}

export function setAppLockEnabled(uid: string, enabled: boolean): AppLockConfig | null {
  const existing = loadAppLockConfig(uid);
  if (!existing) return null;
  const next: AppLockConfig = {
    ...existing,
    enabled,
    updatedAt: new Date().toISOString(),
  };
  saveAppLockConfig(uid, next);
  return next;
}

export function setAppLockAutoTimeout(uid: string, autoLockSeconds: number): AppLockConfig | null {
  const existing = loadAppLockConfig(uid);
  if (!existing) return null;
  const next: AppLockConfig = {
    ...existing,
    autoLockSeconds: Math.max(0, autoLockSeconds),
    updatedAt: new Date().toISOString(),
  };
  saveAppLockConfig(uid, next);
  return next;
}

export function clearAppLockConfig(uid: string): void {
  if (!uid) return;
  try {
    window.localStorage.removeItem(getStorageKey(uid));
  } catch {
    // Ignore storage errors
  }
}
