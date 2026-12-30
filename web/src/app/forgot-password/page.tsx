'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, RefreshCw } from 'lucide-react';
import { forgotPasswordSchema } from '@billix/shared';
import { toast } from 'sonner';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import {
  extractZodFieldErrors,
  fieldInputClass,
  FormFieldError,
  InlineAlert,
  SubmitButton,
} from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, authApi } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => setCooldownSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  async function sendResetRequest() {
    setFormError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldErrors(extractZodFieldErrors(parsed.error));
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      await authApi.forgotPassword(parsed.data.email);
      setSent(true);
      setCooldownSeconds(45);
      toast.success('Reset instructions sent if account exists.');
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors);
        setFormError(err.message);
      } else {
        setFormError('Unable to send reset request');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await sendResetRequest();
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
            <Button
              type="button"
              variant="outline"
              disabled={loading || cooldownSeconds > 0}
              onClick={() => void sendResetRequest()}
              className="w-full rounded-full"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {cooldownSeconds > 0 ? `Resend in ${cooldownSeconds}s` : 'Resend Reset Link'}
            </Button>
            <Button asChild variant="outline" className="w-full rounded-full">
              <Link href="/login">Return to Login</Link>
            </Button>
          </div>
        ) : (
          <form noValidate onSubmit={handleSubmit} className="space-y-4">
            {formError && <InlineAlert variant="error" message={formError} />}

            <div className="space-y-1.5">
              <Label htmlFor="fp-email" className="text-xs font-medium text-slate-600">
                Email
              </Label>
              <Input
                id="fp-email"
                type="email"
                placeholder="owner@store.in"
                value={email}
                aria-invalid={Boolean(fieldErrors.email)}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors({});
                }}
                className={fieldInputClass(Boolean(fieldErrors.email), 'h-11 rounded-xl')}
              />
              <FormFieldError error={fieldErrors.email} />
            </div>

            <SubmitButton
              loading={loading}
              loadingText="Sending reset link..."
              className="h-12 w-full rounded-full bg-[#141418] text-sm font-semibold text-white hover:bg-[#222026]"
            >
              Send Reset Link
            </SubmitButton>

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
