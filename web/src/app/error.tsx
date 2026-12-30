'use client';

import Link from 'next/link';
import React, { useEffect } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unhandled Billix application error:', error);
    }
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F6FA] px-4 py-12 text-slate-900">
      <div className="w-full max-w-lg rounded-[28px] border border-rose-200/80 bg-white p-8 shadow-xl shadow-slate-200/50 sm:p-10">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-rose-600">
              Temporary Interruption
            </p>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Something went wrong in Bill-X
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">
          {error.message || 'An unexpected UI or network issue interrupted this screen.'} Any
          offline bills queued in IndexedDB remain intact.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            type="button"
            onClick={() => reset()}
            className="h-11 rounded-xl bg-[#222026] px-5 text-sm font-semibold text-white hover:bg-[#322f38]"
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry Screen
          </Button>
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Home className="h-4 w-4" />
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
