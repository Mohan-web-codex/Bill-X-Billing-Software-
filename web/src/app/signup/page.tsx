'use client';

import { useRouter } from 'next/navigation';
import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, ShieldAlert } from 'lucide-react';
import { emailPasswordSignupSchema } from '@billix/shared';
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = emailPasswordSignupSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      setFieldErrors(extractZodFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      setOfflineStandaloneMode(false);
      const res = await authApi.signup(parsed.data);
      if (res.accessToken) {
        setAuthTokens(res.accessToken);
      }
      setCachedUser(res.user);
      setRecoveryCodes(res.recoveryCodes);
      toast.success('Account created! Save your one-time recovery codes.');
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors);
        setFormError(err.message);
      } else {
        setFormError('Unable to create account');
      }
    } finally {
      setLoading(false);
    }
  }

  function handleCopyCodes() {
    if (!recoveryCodes) return;
    navigator.clipboard.writeText(recoveryCodes.join('\n'));
    setCopied(true);
    toast.success('Recovery codes copied to clipboard');
    setTimeout(() => setCopied(false), 2500);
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
    setDownloaded(true);
    toast.success('Saved billix-recovery-codes.txt');
  }

  return (
    <AuthShell
      topRightPrompt="Already have an account?"
      topRightLabel="Log in"
      topRightHref="/login"
    >
      <div className="space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create your store</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Start offline-first retail billing in under 60 seconds.
          </p>
        </div>

        {formError && <InlineAlert variant="error" message={formError} />}

        <form noValidate onSubmit={handleSignup} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="signup-name" className="text-xs font-medium text-slate-600">
              Owner Name
            </Label>
            <Input
              id="signup-name"
              type="text"
              placeholder="Karthik Subramanian"
              value={name}
              aria-invalid={Boolean(fieldErrors.name)}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: '' }));
              }}
              className={fieldInputClass(Boolean(fieldErrors.name), 'h-11 rounded-xl')}
            />
            <FormFieldError error={fieldErrors.name} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-email" className="text-xs font-medium text-slate-600">
              Email
            </Label>
            <Input
              id="signup-email"
              type="email"
              placeholder="owner@store.in"
              value={email}
              aria-invalid={Boolean(fieldErrors.email)}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
              }}
              className={fieldInputClass(Boolean(fieldErrors.email), 'h-11 rounded-xl')}
            />
            <FormFieldError error={fieldErrors.email} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-password" className="text-xs font-medium text-slate-600">
              Password
            </Label>
            <div className="relative">
              <Input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Min 8 characters"
                value={password}
                aria-invalid={Boolean(fieldErrors.password)}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                }}
                className={fieldInputClass(Boolean(fieldErrors.password), 'h-11 rounded-xl pr-10')}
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
            <FormFieldError error={fieldErrors.password} />

            {password.length > 0 && (
              <div className="space-y-1 pt-1">
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className={`h-1.5 rounded-full transition-colors duration-200 ${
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
            loadingText="Creating account..."
            className="h-12 w-full rounded-full bg-[#141418] text-sm font-semibold text-white hover:bg-[#222026]"
          >
            Create Account
          </SubmitButton>
        </form>
      </div>

      <Dialog open={Boolean(recoveryCodes)} onOpenChange={() => undefined}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              Save Your Recovery Codes
            </DialogTitle>
            <DialogDescription>
              Each code works once if you ever lose access. Store them safely—they will not be
              shown again.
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
            <Button type="button" variant="outline" onClick={handleCopyCodes} className="flex-1 rounded-xl">
              {copied ? (
                <Check className="mr-2 h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="mr-2 h-4 w-4" />
              )}
              {copied ? 'Copied!' : 'Copy All'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadCodes}
              className="flex-1 rounded-xl"
            >
              {downloaded ? (
                <Check className="mr-2 h-4 w-4 text-emerald-600" />
              ) : (
                <Download className="mr-2 h-4 w-4" />
              )}
              {downloaded ? 'Downloaded' : 'Download .txt'}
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
