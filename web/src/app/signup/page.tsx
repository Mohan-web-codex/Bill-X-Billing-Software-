'use client';

import { useRouter } from 'next/navigation';
import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, Loader2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, authApi } from '@/lib/api';
import { setAuthTokens, setCachedUser, setOfflineStandaloneMode } from '@/lib/auth';

function evaluatePasswordStrength(pw: string) {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  const labels = ['Weak', 'Fair', 'Good', 'Strong', 'Very Strong'];
  const colors = ['bg-rose-500', 'bg-amber-500', 'bg-yellow-500', 'bg-emerald-500', 'bg-emerald-600'];
  return {
    score,
    label: labels[score] ?? 'Weak',
    color: colors[score] ?? 'bg-rose-500',
  };
}

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      toast.error('Password must be at least 8 characters long');
      return;
    }

    setLoading(true);
    try {
      setOfflineStandaloneMode(false);
      const res = await authApi.signup({ name, email, password });
      if (res.accessToken) {
        setAuthTokens(res.accessToken);
      }
      setCachedUser(res.user);
      setRecoveryCodes(res.recoveryCodes);
      toast.success('Account created! Save your one-time recovery codes.');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to create account';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  function handleCopyCodes() {
    if (!recoveryCodes) return;
    navigator.clipboard.writeText(recoveryCodes.join('\n'));
    setCopied(true);
    toast.success('Recovery codes copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  }

  function handleDownloadCodes() {
    if (!recoveryCodes) return;
    const blob = new Blob(
      [
        `Bill-X (Billix) One-Time Recovery Codes\nAccount: ${email}\nGenerated: ${new Date().toISOString()}\n\n${recoveryCodes.join('\n')}\n`,
      ],
      { type: 'text/plain;charset=utf-8' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'billix-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AuthShell
      topRightPrompt="Already have an account?"
      topRightLabel="Log in"
      topRightHref="/login"
    >
      <div className="space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create your store</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Start offline-first retail billing in under 60 seconds.
          </p>
        </div>

        <form onSubmit={handleSignup} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="signup-name" className="text-xs font-medium text-slate-600">
              Owner Name
            </Label>
            <Input
              id="signup-name"
              type="text"
              required
              minLength={2}
              placeholder="Karthik Subramanian"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-11 rounded-xl border-slate-200"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-email" className="text-xs font-medium text-slate-600">
              Email
            </Label>
            <Input
              id="signup-email"
              type="email"
              required
              placeholder="owner@store.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 rounded-xl border-slate-200"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-password" className="text-xs font-medium text-slate-600">
              Password
            </Label>
            <div className="relative">
              <Input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                placeholder="Min 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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

            {password.length > 0 && (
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
                  Strength: <span className="text-slate-800">{strength.label}</span>
                </p>
              </div>
            )}
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="h-12 w-full rounded-full bg-[#0B0B0D] text-sm font-semibold text-white hover:bg-slate-800"
          >
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Create Account
          </Button>
        </form>
      </div>

      <Dialog open={Boolean(recoveryCodes)} onOpenChange={() => undefined}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              Save Your Recovery Codes
            </DialogTitle>
            <DialogDescription>
              Each code can be used once to recover your account if you lose password access. They
              will not be shown again.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-4 font-mono text-sm">
            {(recoveryCodes ?? []).map((code) => (
              <div
                key={code}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-center font-semibold text-slate-800"
              >
                {code}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={handleCopyCodes} className="flex-1">
              {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              Copy All
            </Button>
            <Button type="button" variant="outline" onClick={handleDownloadCodes} className="flex-1">
              <Download className="mr-2 h-4 w-4" />
              Download .txt
            </Button>
          </div>

          <DialogFooter>
            <Button
              type="button"
              onClick={() => router.push('/onboarding')}
              className="w-full rounded-full bg-[#0B0B0D] text-white hover:bg-slate-800"
            >
              I Have Saved My Codes — Continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AuthShell>
  );
}
