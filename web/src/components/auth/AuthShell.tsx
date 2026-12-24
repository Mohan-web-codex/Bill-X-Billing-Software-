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
        <Link href="/" className="flex items-center gap-2">
          <span className="text-xl font-black tracking-tight text-[#D4F54C]">BILL-X</span>
        </Link>
        <div className="flex items-center gap-2 text-sm text-white/85">
          <span className="hidden sm:inline">{topRightPrompt}</span>
          <Link
            href={topRightHref}
            className="font-semibold text-white underline underline-offset-4 hover:text-[#D4F54C]"
          >
            {topRightLabel}
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-[440px] rounded-[28px] bg-white p-8 shadow-2xl shadow-black/25 sm:p-10">
          {children}
        </div>
      </main>
    </div>
  );
}
