'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Phone,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { buildUpiUri, storeOnboardingSchema, type TaxMode } from '@billix/shared';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import {
  extractZodFieldErrors,
  fieldInputClass,
  FormFieldError,
  InlineAlert,
  SubmitButton,
} from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, authApi, storeApi } from '@/lib/api';
import {
  getAccessToken,
  getCachedUser,
  isOfflineStandaloneMode,
  setCachedUser,
  setTerminalContext,
} from '@/lib/auth';
import { cn } from '@/lib/utils';

type OnboardingField = 'name' | 'address' | 'phone' | 'upiVpa' | 'gstin';

export default function OnboardingPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [upiVpa, setUpiVpa] = useState('');
  const [gstin, setGstin] = useState('');
  const [taxMode, setTaxMode] = useState<TaxMode>('INCLUSIVE');
  const [previewWidth, setPreviewWidth] = useState<'58mm' | '80mm'>('80mm');

  const [touched, setTouched] = useState<Partial<Record<OnboardingField, boolean>>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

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
      } catch (err) {
        if (!active) return;
        const status = err instanceof ApiError ? err.status : 0;
        if (status === 401 || !navigator.onLine) {
          if (status === 401) {
            router.replace('/login');
            return;
          }
        }
      } finally {
        if (active) setChecking(false);
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, [router]);

  function buildPayload(overrides?: Partial<Record<OnboardingField, string>>) {
    const curName = overrides?.name ?? name;
    const curAddress = overrides?.address ?? address;
    const curPhone = overrides?.phone ?? phone;
    const curUpi = overrides?.upiVpa ?? upiVpa;
    const curGstin = overrides?.gstin ?? gstin;

    return {
      name: curName,
      address: curAddress,
      phone: curPhone,
      upiVpa: curUpi,
      gstin: curGstin.trim() ? curGstin.trim().toUpperCase() : null,
      taxMode,
    };
  }

  function validateSingleField(field: OnboardingField, nextValue?: string) {
    const payload = buildPayload(nextValue !== undefined ? { [field]: nextValue } : undefined);
    const parsed = storeOnboardingSchema.safeParse(payload);
    if (parsed.success) {
      setFieldErrors((prev) => {
        if (!prev[field]) return prev;
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
      return;
    }
    const errs = extractZodFieldErrors(parsed.error);
    setFieldErrors((prev) => {
      const copy = { ...prev };
      if (errs[field]) {
        copy[field] = errs[field];
      } else {
        delete copy[field];
      }
      return copy;
    });
  }

  const liveUpiPreview = useMemo(() => {
    const cleanVpa = upiVpa.trim() || 'store@okaxis';
    const cleanName = name.trim() || 'Billix Super Mart';
    try {
      return buildUpiUri({
        vpa: cleanVpa,
        payeeName: cleanName,
        amountPaise: 34200,
        invoiceNumber: 'W1-26-0001',
      });
    } catch {
      return null;
    }
  }, [name, upiVpa]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setTouched({ name: true, address: true, phone: true, upiVpa: true, gstin: true });

    const payload = buildPayload();
    const parsed = storeOnboardingSchema.safeParse(payload);
    if (!parsed.success) {
      const errs = extractZodFieldErrors(parsed.error);
      setFieldErrors(errs);
      setFormError(Object.values(errs)[0] || 'Please fix the highlighted fields');
      return;
    }

    setSubmitting(true);
    try {
      const res = await storeApi.onboarding({
        name: parsed.data.name,
        address: parsed.data.address,
        phone: parsed.data.phone,
        upiVpa: parsed.data.upiVpa,
        gstin: parsed.data.gstin ?? null,
        taxMode: parsed.data.taxMode,
      });

      setTerminalContext(res.terminal.id, res.terminal.code);
      const cached = getCachedUser();
      if (cached) {
        setCachedUser({ ...cached, storeId: res.store.id });
      }

      toast.success(`Store "${res.store.name}" is ready on Terminal ${res.terminal.code}!`);
      router.push('/dashboard');
    } catch (err) {
      if (err instanceof ApiError) {
        if (Object.keys(err.fieldErrors).length > 0) {
          setFieldErrors(err.fieldErrors);
        }
        setFormError(err.message);
      } else {
        setFormError('Unable to save store details');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F6FA] px-4 py-8 text-slate-900 sm:px-6 lg:py-14">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#222026] text-sm font-bold text-white">
              BX
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">Bill-X</span>
              <span className="ml-2 text-xs text-slate-500">Store Onboarding</span>
            </div>
          </div>
          <Badge className="rounded-full bg-[#DBD3F5]/70 px-3 py-1 text-xs font-semibold text-[#344ABF] hover:bg-[#DBD3F5]/70">
            1-Step Setup • Terminal W1
          </Badge>
        </div>

        <div className="overflow-hidden rounded-[28px] border border-slate-200/90 bg-white shadow-xl shadow-slate-200/60">
          {checking ? (
            <div className="grid gap-8 p-8 lg:grid-cols-12 lg:p-10">
              <div className="space-y-4 lg:col-span-7">
                <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-100" />
                <div className="h-4 w-80 animate-pulse rounded bg-slate-100" />
                <div className="space-y-3 pt-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
                  ))}
                </div>
              </div>
              <div className="h-96 animate-pulse rounded-2xl bg-slate-100 lg:col-span-5" />
            </div>
          ) : (
            <div className="grid lg:grid-cols-12">
              {/* Left Column: Store Setup Form */}
              <div className="p-6 sm:p-8 lg:col-span-7 lg:p-10">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#222026] text-white">
                    <Store className="h-5 w-5" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                      Configure your retail store
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                      Used on thermal 58mm/80mm bills, GST summaries, and instant UPI QR.
                    </p>
                  </div>
                </div>

                {formError && (
                  <InlineAlert
                    variant="error"
                    message={formError}
                    className="mt-5"
                  />
                )}

                <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="ob-name" className="text-xs font-semibold text-slate-700">
                      Store Name <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="ob-name"
                      name="name"
                      placeholder="Billix Super Mart"
                      value={name}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? 'ob-name-err' : undefined}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (touched.name || fieldErrors.name) {
                          validateSingleField('name', e.target.value);
                        }
                      }}
                      onBlur={() => {
                        setTouched((t) => ({ ...t, name: true }));
                        validateSingleField('name');
                      }}
                      className={fieldInputClass(Boolean(fieldErrors.name), 'h-11 rounded-xl')}
                    />
                    <FormFieldError id="ob-name-err" error={fieldErrors.name} />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="ob-address" className="text-xs font-semibold text-slate-700">
                      Store Address <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="ob-address"
                      name="address"
                      placeholder="42 Anna Salai, Teynampet, Chennai 600018"
                      value={address}
                      aria-invalid={Boolean(fieldErrors.address)}
                      aria-describedby={fieldErrors.address ? 'ob-address-err' : undefined}
                      onChange={(e) => {
                        setAddress(e.target.value);
                        if (touched.address || fieldErrors.address) {
                          validateSingleField('address', e.target.value);
                        }
                      }}
                      onBlur={() => {
                        setTouched((t) => ({ ...t, address: true }));
                        validateSingleField('address');
                      }}
                      className={fieldInputClass(Boolean(fieldErrors.address), 'h-11 rounded-xl')}
                    />
                    <FormFieldError id="ob-address-err" error={fieldErrors.address} />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="ob-phone" className="text-xs font-semibold text-slate-700">
                          Mobile Number <span className="text-rose-500">*</span>
                        </Label>
                        <span className="flex items-center gap-1 text-[11px] font-medium text-slate-400">
                          <Phone className="h-3 w-3" /> +91 • starts with 6–9
                        </span>
                      </div>
                      <Input
                        id="ob-phone"
                        name="phone"
                        inputMode="tel"
                        placeholder="9876543210 or +919876543210"
                        value={phone}
                        aria-invalid={Boolean(fieldErrors.phone)}
                        aria-describedby={fieldErrors.phone ? 'ob-phone-err' : undefined}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          if (touched.phone || fieldErrors.phone) {
                            validateSingleField('phone', e.target.value);
                          }
                        }}
                        onBlur={() => {
                          setTouched((t) => ({ ...t, phone: true }));
                          validateSingleField('phone');
                        }}
                        className={fieldInputClass(
                          Boolean(fieldErrors.phone),
                          'h-11 rounded-xl tabular-nums',
                        )}
                      />
                      <FormFieldError id="ob-phone-err" error={fieldErrors.phone} />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="ob-upi" className="text-xs font-semibold text-slate-700">
                          Merchant UPI ID <span className="text-rose-500">*</span>
                        </Label>
                        <span className="text-[11px] font-medium text-slate-400">
                          e.g. shop@okaxis
                        </span>
                      </div>
                      <Input
                        id="ob-upi"
                        name="upiVpa"
                        placeholder="store@okaxis"
                        value={upiVpa}
                        aria-invalid={Boolean(fieldErrors.upiVpa)}
                        aria-describedby={fieldErrors.upiVpa ? 'ob-upi-err' : undefined}
                        onChange={(e) => {
                          setUpiVpa(e.target.value);
                          if (touched.upiVpa || fieldErrors.upiVpa) {
                            validateSingleField('upiVpa', e.target.value);
                          }
                        }}
                        onBlur={() => {
                          setTouched((t) => ({ ...t, upiVpa: true }));
                          validateSingleField('upiVpa');
                        }}
                        className={fieldInputClass(Boolean(fieldErrors.upiVpa), 'h-11 rounded-xl')}
                      />
                      <FormFieldError id="ob-upi-err" error={fieldErrors.upiVpa} />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="ob-gstin" className="text-xs font-semibold text-slate-700">
                          GSTIN <span className="font-normal text-slate-400">(Optional)</span>
                        </Label>
                        <span className="font-mono text-[11px] text-slate-400">
                          {gstin.trim().length > 0
                            ? `${gstin.trim().length}/15`
                            : 'Blank = Non-GST'}
                        </span>
                      </div>
                      <Input
                        id="ob-gstin"
                        name="gstin"
                        maxLength={15}
                        placeholder="33AABCU9603R1ZM"
                        value={gstin}
                        aria-invalid={Boolean(fieldErrors.gstin)}
                        aria-describedby={fieldErrors.gstin ? 'ob-gstin-err' : undefined}
                        onChange={(e) => {
                          const upper = e.target.value.toUpperCase();
                          setGstin(upper);
                          if (touched.gstin || fieldErrors.gstin) {
                            validateSingleField('gstin', upper);
                          }
                        }}
                        onBlur={() => {
                          setTouched((t) => ({ ...t, gstin: true }));
                          validateSingleField('gstin');
                        }}
                        className={fieldInputClass(
                          Boolean(fieldErrors.gstin),
                          'h-11 rounded-xl font-mono uppercase',
                        )}
                      />
                      <FormFieldError id="ob-gstin-err" error={fieldErrors.gstin} />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">
                        Default GST Pricing Mode
                      </Label>
                      <div className="grid h-11 grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
                        {(['INCLUSIVE', 'EXCLUSIVE'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setTaxMode(mode)}
                            className={cn(
                              'rounded-lg text-xs font-semibold transition-all',
                              taxMode === mode
                                ? 'bg-white text-[#222026] shadow-sm'
                                : 'text-slate-500 hover:text-slate-800',
                            )}
                          >
                            {mode === 'INCLUSIVE' ? 'MRP Inclusive' : 'Tax Exclusive'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2">
                    <SubmitButton
                      loading={submitting}
                      loadingText="Creating store & Terminal W1..."
                      className="h-12 w-full rounded-xl bg-[#344ABF] text-sm font-semibold text-white shadow-sm hover:bg-[#2a3ca6]"
                    >
                      Launch POS Dashboard <ArrowRight className="ml-2 h-4 w-4" />
                    </SubmitButton>
                  </div>
                </form>

                <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4 text-xs text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Auto-creates Terminal W1
                  </span>
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#344ABF]" />
                    Editable anytime in Settings
                  </span>
                </div>
              </div>

              {/* Right Column: Live Receipt Header & UPI QR Preview */}
              <div className="flex flex-col justify-between border-t border-slate-100 bg-[#222026] p-6 text-white sm:p-8 lg:col-span-5 lg:border-l lg:border-t-0">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#DBD3F5]">
                      <Sparkles className="h-3.5 w-3.5" /> Live Bill Preview
                    </span>
                    <div className="inline-flex rounded-full bg-white/10 p-0.5 font-mono text-[10px]">
                      {(['58mm', '80mm'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setPreviewWidth(w)}
                          className={cn(
                            'rounded-full px-2.5 py-0.5 font-semibold transition-colors',
                            previewWidth === w
                              ? 'bg-white text-[#222026]'
                              : 'text-slate-300 hover:text-white',
                          )}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    className={cn(
                      'mx-auto w-full rounded-2xl bg-white p-5 font-mono text-[11px] text-slate-900 shadow-lg transition-all',
                      previewWidth === '58mm' ? 'max-w-[248px]' : 'max-w-full',
                    )}
                  >
                    <div className="border-b border-dashed border-slate-300 pb-3 text-center">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {name.trim() || 'Billix Super Mart'}
                      </p>
                      <p className="mt-0.5 line-clamp-2 break-words text-[10px] text-slate-500">
                        {address.trim() || '42 Anna Salai, Teynampet, Chennai 600018'}
                      </p>
                      <p className="mt-0.5 text-[10px] tabular-nums text-slate-600">
                        Ph: {phone.trim() || '+91 98765 43210'}
                      </p>
                      {gstin.trim() && (
                        <p className="mt-0.5 text-[10px] font-semibold text-slate-700">
                          GSTIN: {gstin.trim().toUpperCase()}
                        </p>
                      )}
                    </div>

                    <div className="my-2.5 space-y-1 border-b border-dashed border-slate-300 pb-2.5 text-[10px]">
                      <div className="flex justify-between text-slate-500">
                        <span>TAX INVOICE</span>
                        <span className="font-bold text-slate-800">W1-26-0001</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Basmati Rice 1kg × 2</span>
                        <span className="tabular-nums font-semibold">₹270.00</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Loose Sugar 1.5kg</span>
                        <span className="tabular-nums font-semibold">₹72.00</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>GRAND TOTAL ({taxMode === 'INCLUSIVE' ? 'INCL.' : 'EXCL.'} GST)</span>
                      <span className="tabular-nums text-[#344ABF]">₹342.00</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center gap-4">
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-white p-2">
                      {liveUpiPreview ? (
                        <QRCodeSVG value={liveUpiPreview} size={80} level="M" />
                      ) : (
                        <QrCode className="h-10 w-10 text-slate-300" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-[#DBD3F5]">Dynamic UPI QR</p>
                      <p className="truncate font-mono text-xs font-bold text-white">
                        {upiVpa.trim() || 'store@okaxis'}
                      </p>
                      <p className="text-[11px] leading-relaxed text-slate-300">
                        Every QR bill generates an exact-amount NPCI QR code so cashiers never
                        enter amounts manually.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
