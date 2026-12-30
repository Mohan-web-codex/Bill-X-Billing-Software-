import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  DatabaseZap,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { LandingShowcase } from '@/components/landing/LandingShowcase';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const FEATURES = [
  {
    icon: WifiOff,
    title: 'Offline-First Web + Mobile Sync',
    description:
      'Sub-10ms local IndexedDB catalog search via Dexie.js. Keep billing seamlessly without internet—queued bills sync automatically via idempotency keys.',
    accent: 'bg-indigo-50 text-[#344ABF]',
  },
  {
    icon: QrCode,
    title: '1-Tap Cash & Dynamic UPI QR',
    description:
      'Zero split-payment clutter: tap Cash for instant 58mm/80mm print, or QR (Online) for an exact-amount UPI QR modal with Confirm & Print right below.',
    accent: 'bg-emerald-50 text-emerald-700',
  },
  {
    icon: Printer,
    title: 'Multi-Transport Thermal Print',
    description:
      'Pair USB, Wired LAN (TCP 9100), Bluetooth, or Wi-Fi thermal printers with customizable 58mm & 80mm English and Tamil receipt templates.',
    accent: 'bg-[#DBD3F5]/65 text-[#344ABF]',
  },
  {
    icon: DatabaseZap,
    title: 'Append-Only Ledger Inventory',
    description:
      'Every opening balance, purchase, sale, return, and void writes an immutable StockLedger entry with row-locked checkout and two-tier low-stock alerts.',
    accent: 'bg-purple-50 text-[#877FC1]',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#F5F6FA] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#222026] font-bold tracking-tight text-white">
              BX
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">Bill-X</span>
              <span className="ml-1.5 text-xs font-medium text-slate-500">by Billix</span>
            </div>
          </Link>

          <nav className="flex items-center gap-2.5">
            <Button asChild variant="ghost" className="rounded-xl text-slate-700 hover:text-slate-900">
              <Link href="/login">Sign In</Link>
            </Button>
            <Button
              asChild
              className="rounded-xl bg-[#222026] px-5 text-white hover:bg-slate-800"
            >
              <Link href="/signup">
                Get Started <ArrowRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pb-14 pt-14 lg:pb-20 lg:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="space-y-6 animate-billix-rise lg:col-span-7">
              <Badge className="rounded-full bg-[#DBD3F5]/70 px-3.5 py-1 text-xs font-semibold text-[#344ABF] hover:bg-[#DBD3F5]/85">
                Built for Indian Retail • INR Paise Engine • GST Ready
              </Badge>
              <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]">
                Fast Offline-First POS &amp; Multi-Terminal Billing.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                Engineered for high-volume supermarkets, kiranas, and retail counters. Scan
                barcodes in under 10ms, accept Cash or exact-amount UPI QR, reconcile shifts, and
                keep stock accounting audit-proof.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  asChild
                  size="lg"
                  className="h-12 rounded-xl bg-[#344ABF] px-7 text-sm font-semibold text-white shadow-sm hover:bg-[#2a3ca6]"
                >
                  <Link href="/signup">
                    Create Store Account <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="h-12 rounded-xl border-slate-300 bg-white px-7 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Link href="/login">Sign In to Terminal</Link>
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-medium text-slate-500">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  58mm &amp; 80mm USB / LAN / BT Print
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  English &amp; தமிழ் Bilingual Bills
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Offline Standalone Mode
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <LandingShowcase />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-20">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div
                    className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl ${feat.accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{feat.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{feat.description}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-6 rounded-3xl bg-[#222026] p-8 text-white sm:flex-row sm:items-center">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#DBD3F5]">
                <ShieldCheck className="h-4 w-4" /> Role-Based &amp; Audit-Safe
              </div>
              <h2 className="text-2xl font-bold tracking-tight">
                Ready for Web Counters &amp; Mobile Terminals
              </h2>
              <p className="max-w-xl text-sm text-slate-300">
                Owner, Manager PIN overrides, Cashier shifts, Khata ledger, and S3-backed JSON
                backups—all sharing one Neon PostgreSQL ledger.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-2 rounded-xl border border-white/15 px-3.5 py-2 text-xs text-slate-300 md:flex">
                <BarChart3 className="h-4 w-4 text-[#DBD3F5]" /> Month-Wise PDF Reports
              </div>
              <div className="hidden items-center gap-2 rounded-xl border border-white/15 px-3.5 py-2 text-xs text-slate-300 md:flex">
                <Smartphone className="h-4 w-4 text-[#DBD3F5]" /> Phase 2 Mobile Ready
              </div>
              <Button
                asChild
                size="lg"
                className="rounded-xl bg-white font-semibold text-[#222026] hover:bg-slate-100"
              >
                <Link href="/login">Launch POS</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
