'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, authApi } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await authApi.forgotPassword(email);
      setSent(true);
      toast.success('Reset instructions sent if account exists.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to send reset request');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell topRightPrompt="Remembered it?" topRightLabel="Log in" topRightHref="/login">
      <div className="space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Forgot password</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter your account email and we will send a reset link.
          </p>
        </div>

        {sent ? (
          <div className="space-y-4 rounded-2xl bg-emerald-50 p-5 text-center text-emerald-900">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
            <p className="text-sm font-medium">
              If an account exists for <span className="font-semibold">{email}</span>, reset
              instructions are on the way.
            </p>
            <Button asChild variant="outline" className="w-full rounded-full">
              <Link href="/login">Return to Login</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="fp-email" className="text-xs font-medium text-slate-600">
                Email
              </Label>
              <Input
                id="fp-email"
                type="email"
                required
                placeholder="owner@store.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 rounded-xl border-slate-200"
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="h-12 w-full rounded-full bg-[#0B0B0D] text-sm font-semibold text-white hover:bg-slate-800"
            >
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send Reset Link
            </Button>

            <div className="text-center">
              <Link
                href="/login"
                className="inline-flex items-center text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Login
              </Link>
            </div>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
