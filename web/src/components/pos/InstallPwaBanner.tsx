'use client';

import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'billix_pwa_install_dismissed';

export function InstallPwaBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    const isDismissed = window.localStorage.getItem(DISMISS_KEY) === '1';
    setDismissed(isDismissed);

    function onBeforeInstall(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  if (!deferredPrompt || dismissed) return null;

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  }

  function handleDismiss() {
    setDismissed(true);
    window.localStorage.setItem(DISMISS_KEY, '1');
  }

  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/75 px-4 py-2.5 text-xs text-indigo-950">
      <div className="min-w-0">
        <p className="font-semibold">Install Billix POS on this counter</p>
        <p className="truncate text-[11px] text-indigo-700">
          Launch full-screen from desktop or tablet home screen with offline Dexie catalog.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          onClick={() => void handleInstall()}
          className="h-8 rounded-xl bg-[#344ABF] px-3 text-xs font-semibold text-white hover:bg-[#2a3ca6]"
        >
          <Download className="mr-1.5 h-3.5 w-3.5" /> Install Billix POS
        </Button>
        <button
          type="button"
          aria-label="Dismiss install banner"
          onClick={handleDismiss}
          className="rounded-lg p-1 text-indigo-500 hover:bg-indigo-100 hover:text-indigo-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
