'use client';

import React from 'react';
import { Keyboard } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const SHORTCUT_ITEMS = [
  { keys: ['F2'], title: 'Focus Search / Barcode', desc: 'Jump straight to product & barcode search in Billing' },
  { keys: ['F4'], title: 'Hold / Park Bill', desc: 'Save the current cart on terminal & cloud' },
  { keys: ['F8'], title: 'Cash Checkout & Print', desc: 'Finalize Cash bill and print immediately' },
  { keys: ['F9'], title: 'QR (Online) Checkout', desc: 'Open exact-amount UPI QR modal with Confirm & Print' },
  { keys: ['F10'], title: 'Reprint Last Bill', desc: 'Dispatch last finalized receipt to active printer' },
  { keys: ['Ctrl', 'K'], title: 'Command Palette', desc: 'Quick jump between POS pages and actions' },
  { keys: ['?'], title: 'Keyboard Shortcuts', desc: 'Toggle this counter shortcuts cheat-sheet' },
  { keys: ['Esc'], title: 'Close Active Dialog', desc: 'Dismiss modals, drawers, or quick-jump palette' },
];

export function ShortcutsModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-2xl border-slate-200 bg-white">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Keyboard className="h-5 w-5 text-[#344ABF]" />
            POS Counter Shortcuts
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Designed for fast keyboard &amp; USB barcode counter operation. Hotkeys stay inactive
            while typing inside text fields.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-[#F5F6FA]/60">
          {SHORTCUT_ITEMS.map((item) => (
            <div
              key={item.title}
              className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs"
            >
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{item.title}</p>
                <p className="truncate text-[11px] text-slate-500">{item.desc}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800 shadow-sm"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
