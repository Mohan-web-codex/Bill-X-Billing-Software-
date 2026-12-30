'use client';

import React from 'react';
import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function BackendWakeBanner({
  visible,
  waking,
  message,
  onRetry,
}: {
  visible: boolean;
  waking?: boolean;
  message: string | null;
  onRetry: () => void;
}) {
  if (!visible && !message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950"
    >
      <div className="flex items-center gap-2.5">
        {waking ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-700" />
        ) : (
          <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
        )}
        <span className="font-medium">
          {message ||
            'Waking cloud server / offline mode active — bills stay safe locally and will sync cleanly.'}
        </span>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={onRetry}
        className="h-7 rounded-lg border-amber-300 bg-white px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
      >
        <RefreshCw className="mr-1 h-3 w-3" />
        Retry Connection
      </Button>
    </div>
  );
}
