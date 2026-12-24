'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, authApi, storeApi } from '@/lib/api';
import {
  getAccessToken,
  isOfflineStandaloneMode,
  setCachedUser,
  setTerminalContext,
} from '@/lib/auth';
import { syncPullStore } from '@/lib/sync';

export default function OnboardingPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [upiVpa, setUpiVpa] = useState('');
  const [gstin, setGstin] = useState('');

  useEffect(() => {
    let active = true;
    async function checkSession() {
      if (isOfflineStandaloneMode()) {
        router.replace('/dashboard');
        return;
      }
      const token = getAccessToken();
      if (!token) {
        router.replace('/login');
        return;
      }
      try {
        const me = await authApi.me();
        if (!active) return;
        setCachedUser(me.user);
        if (me.store?.onboardingCompleted) {
          if (me.terminal) setTerminalContext(me.terminal.id, me.terminal.code);
          router.replace('/dashboard');
          return;
        }
      } catch {
        if (active) router.replace('/login');
        return;
      } finally {
        if (active) setChecking(false);
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await storeApi.onboarding({
        name,
        address,
        phone,
        upiVpa,
        gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
      });

      setTerminalContext(res.terminal.id, res.terminal.code);
      const me = await authApi.me().catch(() => null);
      if (me?.user) setCachedUser(me.user);
      await syncPullStore(res.store.id).catch(() => undefined);

      toast.success(`Store "${res.store.name}" is ready on Terminal ${res.terminal.code}!`);
      router.push('/dashboard');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to save store details');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7f9] px-4 py-12">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200/90 bg-white p-8 shadow-xl shadow-slate-200/50 sm:p-10">
        {checking ? (
          <div className="space-y-4">
            <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-4 w-72 animate-pulse rounded bg-slate-100" />
            <div className="space-y-3 pt-4">
              <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#222026] text-white">
                <Store className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Set up your store
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  One quick step to configure Terminal W1, GST billing, and instant UPI QR.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ob-name" className="text-xs font-semibold text-slate-700">
                  Store Name *
                </Label>
                <Input
                  id="ob-name"
                  required
                  minLength={2}
                  placeholder="Billix Super Mart"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-11 rounded-xl border-slate-200"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ob-address" className="text-xs font-semibold text-slate-700">
                  Store Address *
                </Label>
                <Input
                  id="ob-address"
                  required
                  minLength={5}
                  placeholder="42 Anna Salai, Teynampet, Chennai 600018"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="h-11 rounded-xl border-slate-200"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-phone" className="text-xs font-semibold text-slate-700">
                    Phone *
                  </Label>
                  <Input
                    id="ob-phone"
                    required
                    placeholder="+919876543210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="h-11 rounded-xl border-slate-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ob-upi" className="text-xs font-semibold text-slate-700">
                    UPI VPA *
                  </Label>
                  <Input
                    id="ob-upi"
                    required
                    placeholder="store@okaxis"
                    value={upiVpa}
                    onChange={(e) => setUpiVpa(e.target.value)}
                    className="h-11 rounded-xl border-slate-200"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ob-gstin" className="text-xs font-semibold text-slate-700">
                  GSTIN <span className="font-normal text-slate-400">(Optional)</span>
                </Label>
                <Input
                  id="ob-gstin"
                  maxLength={15}
                  placeholder="33AABCU9603R1ZM"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  className="h-11 rounded-xl border-slate-200 font-mono uppercase"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="mt-2 h-12 w-full rounded-xl bg-[#344ABF] text-sm font-semibold text-white hover:bg-[#2a3ca6]"
              >
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Launch POS Dashboard <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
