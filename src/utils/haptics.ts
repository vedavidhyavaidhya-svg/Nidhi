/**
 * Tactile haptic feedback patterns using the Web Vibration API (navigator.vibrate).
 * Gracefully no-ops on unsupported browsers or when disabled by user preference.
 */

export type HapticPatternName =
  | 'keypad'
  | 'backspace'
  | 'selection'
  | 'stepAdvance'
  | 'stepBack'
  | 'saveSuccess'
  | 'budgetWarning'
  | 'delete'
  | 'error';

const HAPTIC_PATTERNS: Record<HapticPatternName, number | number[]> = {
  // Short, crisp mechanical tick for numeric keypad digits & quick amounts
  keypad: 10,
  // Slightly firmer tap for backspace / clear
  backspace: 15,
  // Light confirmation tap for toggles, chips, and tabs
  selection: 12,
  // Distinct two-beat pulse for successful wizard step transition
  stepAdvance: [12, 32, 18],
  // Subtle single pulse for stepping back or jumping to a prior chip
  stepBack: 8,
  // Celebratory ascending three-beat pattern when an expense is saved to the ledger
  saveSuccess: [18, 42, 24, 42, 38],
  // Firm alert vibration when an expense exceeds safe-to-spend or triggers budget alert
  budgetWarning: [35, 45, 35, 45, 55],
  // Distinct double-tap warning for deleting an entry
  delete: [26, 36, 18],
  // Sharp buzz when an invalid action is attempted
  error: [30, 30, 30],
};

let hapticsEnabledState = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabledState = enabled;
}

export function isHapticsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function triggerHaptic(pattern: HapticPatternName): void {
  if (!hapticsEnabledState) return;
  if (!isHapticsSupported()) return;

  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    navigator.vibrate(HAPTIC_PATTERNS[pattern]);
  } catch {
    // Ignore browser security or runtime vibration errors silently
  }
}
