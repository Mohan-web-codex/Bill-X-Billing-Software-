import Link from 'next/link';
import { ArrowLeft, Home, ShoppingCart } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F6FA] px-4 py-12 text-slate-900">
      <div className="w-full max-w-lg rounded-[28px] border border-slate-200/90 bg-white p-8 shadow-xl shadow-slate-200/50 sm:p-10">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#222026] text-sm font-bold text-white">
            BX
          </div>
          <span className="rounded-full bg-[#DBD3F5]/60 px-3 py-1 font-mono text-xs font-semibold text-[#344ABF]">
            404 • Route Not Found
          </span>
        </div>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          This counter screen does not exist
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-500">
          The page URL may have moved or been mistyped. Your queued offline bills and store catalog
          remain safely saved in this browser.
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            href="/billing"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#222026] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#322f38]"
          >
            <ShoppingCart className="h-4 w-4" />
            Open Billing Register
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Analytics Overview
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-[#344ABF] hover:bg-[#DBD3F5]/30"
          >
            <Home className="h-4 w-4" />
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
