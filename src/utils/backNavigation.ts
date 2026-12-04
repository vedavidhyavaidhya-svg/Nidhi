import { useEffect, useRef, useSyncExternalStore } from 'react';

interface BackHandlerEntry {
  id: number;
  onBack: () => void;
}

let nextId = 1;
const handlerStack: BackHandlerEntry[] = [];
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBackStackCount(): number {
  return handlerStack.length;
}

export function useBackStackCount(): number {
  return useSyncExternalStore(subscribe, getBackStackCount, getBackStackCount);
}

/**
 * Invokes the topmost registered back handler (LIFO).
 * Returns true if a handler was present and invoked.
 */
export function invokeTopBackHandler(): boolean {
  if (handlerStack.length === 0) return false;
  const top = handlerStack[handlerStack.length - 1];
  top.onBack();
  return true;
}

/**
 * Registers a LIFO back-navigation handler while `active` is true.
 * Uses a ref for `onBack` so handler updates (e.g. step changes inside a wizard)
 * do not churn the stack or alter stack ordering.
 */
export function useBackHandler(active: boolean, onBack: () => void): void {
  const callbackRef = useRef(onBack);
  callbackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const id = nextId++;
    const entry: BackHandlerEntry = {
      id,
      onBack: () => callbackRef.current(),
    };
    handlerStack.push(entry);
    notifyListeners();

    return () => {
      const idx = handlerStack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        handlerStack.splice(idx, 1);
        notifyListeners();
      }
    };
  }, [active]);
}
