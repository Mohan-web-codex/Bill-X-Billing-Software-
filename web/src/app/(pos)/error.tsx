'use client';

import Link from 'next/link';
import React from 'react';
import { RefreshCw, ShoppingCart, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function PosErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto my-10 max-w-xl rounded-[24px] border border-amber-200/80 bg-white p-8 shadow-sm">
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          <WifiOff className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            POS view paused or backend unreachable
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {error.message ||
              'Cloud sync or Neon server wake took too long. Queued bills are still safe in local Dexie storage.'}
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button
          type="button"
          onClick={() => reset()}
          className="h-10 rounded-xl bg-[#344ABF] px-4 text-xs font-semibold text-white hover:bg-[#2a3ca6]"
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Reconnect &amp; Retry
        </Button>
        <Link
          href="/billing"
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F5F6FA] px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          Continue on Billing Counter
        </Link>
      </div>
    </div>
  );
}
