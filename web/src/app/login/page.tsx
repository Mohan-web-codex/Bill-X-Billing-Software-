'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError, authApi } from '@/lib/api';
import {
  setAuthTokens,
  setCachedUser,
  setOfflineStandaloneMode,
  setTerminalContext,
} from '@/lib/auth';
import { seedStandaloneDemoData, STANDALONE_STORE_ID, STANDALONE_TERMINAL_ID } from '@/lib/db';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      setOfflineStandaloneMode(false);
      const res = await authApi.login({ email, password });
      if (res.accessToken) {
        setAuthTokens(res.accessToken);
      }
      setCachedUser(res.user);
      if (res.terminal) {
        setTerminalContext(res.terminal.id, res.terminal.code);
      }

      toast.success(`Welcome back, ${res.user.name}`);
      if (!res.store || !res.store.onboardingCompleted) {
        router.push('/onboarding');
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to sign in';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleRecoveryLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await authApi.recoverWithCode({
        email: recoveryEmail,
        code: recoveryCode,
      });
      toast.success(res.message);
      router.push('/reset-password');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Invalid recovery code';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleOAuth() {
    setOauthLoading(true);
    try {
      const res = await authApi.googleOAuthUrl(`${window.location.origin}/dashboard`);
      if (!res.enabled || !res.url) {
        toast.info('Google OAuth is not configured on this environment.');
        return;
      }
      window.location.href = res.url;
    } catch {
      toast.error('Unable to start Google sign-in');
    } finally {
      setOauthLoading(false);
    }
  }

  async function handleOfflineStandalone() {
    await seedStandaloneDemoData();
    setOfflineStandaloneMode(true);
    setAuthTokens('standalone-offline-token');
    setTerminalContext(STANDALONE_TERMINAL_ID, 'W1');
    setCachedUser({
      id: 'standalone-owner',
      authUserId: 'standalone-owner',
      email: 'offline@billix.local',
      name: 'Offline Operator',
      role: 'OWNER',
      storeId: STANDALONE_STORE_ID,
      hasManagerPin: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    toast.success('Offline Standalone Mode active (IndexedDB)');
    router.push('/billing');
  }

  return (
    <AuthShell
      topRightPrompt="Not registered?"
      topRightLabel="Create an account"
      topRightHref="/signup"
    >
      <div className="space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter your email to log in to your store account.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleGoogleOAuth}
          disabled={oauthLoading}
          className="h-11 w-full rounded-full border-slate-200 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          {oauthLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <svg className="mr-2.5 h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
          )}
          Log in with Google
        </Button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200" />
          <span className="mx-3 flex-shrink text-xs text-slate-400">Or log in with email</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <Tabs defaultValue="password" className="w-full">
          <TabsList className="grid w-full grid-cols-2 rounded-xl bg-slate-100 p-1">
            <TabsTrigger value="password" className="rounded-lg text-xs font-medium">
              Email &amp; Password
            </TabsTrigger>
            <TabsTrigger value="recovery" className="rounded-lg text-xs font-medium">
              <KeyRound className="mr-1.5 h-3.5 w-3.5" />
              Recovery Code
            </TabsTrigger>
          </TabsList>

          <TabsContent value="password" className="mt-4">
            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="login-email" className="text-xs font-medium text-slate-600">
                  Email
                </Label>
                <Input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="owner@store.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-11 rounded-xl border-slate-200"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password" className="text-xs font-medium text-slate-600">
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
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
              </div>

              <div className="flex justify-end">
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-slate-800 underline underline-offset-4 hover:text-[#344ABF]"
                >
                  Forgot password
                </Link>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="h-12 w-full rounded-full bg-[#0B0B0D] text-sm font-semibold text-white hover:bg-slate-800"
              >
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Log in
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="recovery" className="mt-4">
            <form onSubmit={handleRecoveryLogin} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="rec-email" className="text-xs font-medium text-slate-600">
                  Account Email
                </Label>
                <Input
                  id="rec-email"
                  type="email"
                  required
                  placeholder="owner@store.in"
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  className="h-11 rounded-xl border-slate-200"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rec-code" className="text-xs font-medium text-slate-600">
                  One-Time Recovery Code
                </Label>
                <Input
                  id="rec-code"
                  type="text"
                  required
                  placeholder="XXXX-XXXX"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  className="h-11 rounded-xl border-slate-200 font-mono uppercase"
                />
              </div>
              <Button
                type="submit"
                disabled={loading}
                className="h-12 w-full rounded-full bg-[#0B0B0D] text-sm font-semibold text-white hover:bg-slate-800"
              >
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Verify Recovery Code
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        <div className="border-t border-slate-100 pt-4">
          <Button
            type="button"
            variant="ghost"
            onClick={handleOfflineStandalone}
            className="h-10 w-full rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <WifiOff className="mr-2 h-3.5 w-3.5 text-amber-600" />
            Continue in Offline Standalone Mode
          </Button>
        </div>
      </div>
    </AuthShell>
  );
}
