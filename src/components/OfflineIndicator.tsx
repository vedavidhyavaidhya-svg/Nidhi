import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[75] max-w-[398px] w-[calc(100%-2rem)] px-3.5 py-2 rounded-full bg-m3-warning-container border border-m3-warning/40 text-m3-warning shadow-lg flex items-center justify-center gap-2 text-xs font-semibold"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" strokeWidth={2.3} />
      <span className="truncate">Offline mode — using cached data</span>
    </div>
  );
}
