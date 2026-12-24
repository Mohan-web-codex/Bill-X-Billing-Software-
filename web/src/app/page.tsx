import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f6f7f9] px-6 py-16">
      <div className="max-w-2xl text-center space-y-6">
        <Badge variant="secondary" className="px-3 py-1 text-xs font-medium">
          Bill-X / Billix Retail POS
        </Badge>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Offline-First Retail POS &amp; Multi-Terminal Billing
        </h1>
        <p className="text-base text-slate-600 sm:text-lg">
          Sub-10ms local catalog search, instant Cash &amp; dynamic UPI QR checkout, append-only stock ledger, and month-wise GST analytics.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button asChild size="lg">
            <Link href="/login">Sign In</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/signup">Create Store</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
