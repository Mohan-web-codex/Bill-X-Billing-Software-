'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, authApi } from '@/lib/api';

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await authApi.resetPassword({ token, newPassword });
      toast.success('Password updated! Please log in.');
      router.push('/login');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to reset password');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="rp-token" className="text-xs font-medium text-slate-600">
          Reset Token
        </Label>
        <Input
          id="rp-token"
          type="text"
          required
          placeholder="Paste token from email"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          className="h-11 rounded-xl border-slate-200 font-mono text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rp-pass" className="text-xs font-medium text-slate-600">
          New Password
        </Label>
        <div className="relative">
          <Input
            id="rp-pass"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={8}
            placeholder="Min 8 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="h-11 rounded-xl border-slate-200 pr-10"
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
      </div>

      <Button
        type="submit"
        disabled={loading}
        className="h-12 w-full rounded-full bg-[#0B0B0D] text-sm font-semibold text-white hover:bg-slate-800"
      >
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Reset Password
      </Button>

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
