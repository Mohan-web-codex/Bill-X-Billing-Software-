'use client';

import Link from 'next/link';
import React from 'react';

interface AuthShellProps {
  topRightPrompt: string;
  topRightLabel: string;
  topRightHref: string;
  children: React.ReactNode;
}

export function AuthShell({
  topRightPrompt,
  topRightLabel,
  topRightHref,
  children,
}: AuthShellProps) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0A3B2B] text-slate-900">
      {/* Subtle geometric backdrop accents matching weblogin.png */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -left-24 h-96 w-[65%] rotate-[-6deg] rounded-3xl bg-[#0D4A36]/75"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[-6%] top-[18%] h-80 w-80 rotate-12 rounded-3xl bg-[#0D4A36]/65"
      />

      <header className="relative z-10 flex items-center justify-between px-6 py-5 sm:px-10">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="text-xl font-black tracking-tight text-[#D4F54C] transition-opacity group-hover:opacity-90">
            BILL-X
          </span>
          <span className="hidden rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-white/75 sm:inline-block">
            Retail POS
          </span>
        </Link>
        <div className="flex items-center gap-2 text-sm text-white/85">
          <span className="hidden sm:inline">{topRightPrompt}</span>
          <Link
            href={topRightHref}
            className="font-semibold text-white underline decoration-white/40 underline-offset-4 transition-colors hover:text-[#D4F54C] hover:decoration-[#D4F54C]"
          >
            {topRightLabel}
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8">
        <div className="animate-billix-rise w-full max-w-[440px] rounded-[28px] border border-white/15 bg-[#FCFCFE] p-7 shadow-[0_24px_60px_rgba(3,20,14,0.34)] sm:p-10">
          {children}
        </div>
      </main>
    </div>
  );
}
