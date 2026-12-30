'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { resetPasswordSchema } from '@billix/shared';
import { toast } from 'sonner';
import { AuthShell } from '@/components/auth/AuthShell';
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

function evalStrength(pw: string) {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  const labels = ['Weak', 'Fair', 'Good', 'Strong', 'Very Strong'];
  const colors = ['bg-rose-500', 'bg-amber-500', 'bg-yellow-500', 'bg-emerald-500', 'bg-emerald-600'];
  return { score, label: labels[score] ?? 'Weak', color: colors[score] ?? 'bg-rose-500' };
}

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const strength = useMemo(() => evalStrength(newPassword), [newPassword]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = resetPasswordSchema.safeParse({ token, newPassword });
    if (!parsed.success) {
      setFieldErrors(extractZodFieldErrors(parsed.error));
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      await authApi.resetPassword(parsed.data);
      toast.success('Password updated! Please log in.');
      router.push('/login');
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors);
        setFormError(err.message);
      } else {
        setFormError('Unable to reset password');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      {formError && <InlineAlert variant="error" message={formError} />}
      {!token && (
        <InlineAlert
          variant="warning"
          message="Open the reset link from your email, or paste the reset token below."
        />
      )}

      <div className="space-y-1.5">
        <Label htmlFor="rp-token" className="text-xs font-medium text-slate-600">
          Reset Token
        </Label>
        <Input
          id="rp-token"
          type="text"
          placeholder="Paste token from email"
          value={token}
          aria-invalid={Boolean(fieldErrors.token)}
          onChange={(e) => {
            setToken(e.target.value);
            if (fieldErrors.token) setFieldErrors((p) => ({ ...p, token: '' }));
          }}
          className={fieldInputClass(Boolean(fieldErrors.token), 'h-11 rounded-xl font-mono text-xs')}
        />
        <FormFieldError error={fieldErrors.token} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rp-pass" className="text-xs font-medium text-slate-600">
          New Password
        </Label>
        <div className="relative">
          <Input
            id="rp-pass"
            type={showPassword ? 'text' : 'password'}
            placeholder="Min 8 characters"
            value={newPassword}
            aria-invalid={Boolean(fieldErrors.newPassword)}
            onChange={(e) => {
              setNewPassword(e.target.value);
              if (fieldErrors.newPassword) setFieldErrors((p) => ({ ...p, newPassword: '' }));
            }}
            className={fieldInputClass(Boolean(fieldErrors.newPassword), 'h-11 rounded-xl pr-10')}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <FormFieldError error={fieldErrors.newPassword} />

        {newPassword.length > 0 && (
          <div className="space-y-1 pt-1">
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className={`h-1.5 rounded-full transition-colors ${
                    strength.score >= idx ? strength.color : 'bg-slate-200'
                  }`}
                />
              ))}
            </div>
            <p className="text-[11px] font-medium text-slate-500">
              Strength: <span className="font-semibold text-slate-800">{strength.label}</span>
            </p>
          </div>
        )}
      </div>

      <SubmitButton
        loading={loading}
        loadingText="Updating password..."
        className="h-12 w-full rounded-full bg-[#0B0B0D] text-sm font-semibold text-white hover:bg-slate-800"
      >
        Reset Password
      </SubmitButton>

      <div className="text-center">
        <Link href="/login" className="text-xs font-medium text-slate-500 hover:text-slate-900">
          Back to Login
        </Link>
      </div>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell topRightPrompt="Ready to sign in?" topRightLabel="Log in" topRightHref="/login">
      <div className="space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Set new password</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter your reset token and choose a strong password.
          </p>
        </div>
        <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-slate-100" />}>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </AuthShell>
  );
}
