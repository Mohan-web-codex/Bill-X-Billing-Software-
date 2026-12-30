'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ImagePlus,
  KeyRound,
  Loader2,
  Printer,
  Save,
  Shield,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  setManagerPinSchema,
  staffProfileCreateSchema,
  storeUpdateSchema,
  type BillPaperWidth,
  type SupportedLanguage,
  type TaxMode,
  type UserProfileDTO,
} from '@billix/shared';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  extractZodFieldErrors,
  fieldInputClass,
  FormFieldError,
  InlineAlert,
  SubmitButton,
} from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePos } from '@/components/pos/PosContext';
import { ThermalReceiptPreview } from '@/components/pos/ThermalReceipt';
import {
  ApiError,
  authApi,
  inventoryApi,
  settingsApi,
  staffApi,
  storageApi,
  storeApi,
} from '@/lib/api';
import { posDb, type StandaloneStoreConfig } from '@/lib/db';
import { useI18n } from '@/lib/i18n';

const SAMPLE_INVOICE = {
  invoiceNumber: 'W1-26-0042',
  createdAt: new Date().toISOString(),
  paymentMode: 'QR_ONLINE' as const,
  subtotalPaise: 32571,
  taxPaise: 1629,
  discountPaise: 0,
  totalPaise: 34200,
  customerName: 'Ramesh Provisionals',
  items: [
    {
      itemNameSnapshot: 'India Gate Basmati Rice 1kg',
      skuSnapshot: 'GRC-RICE-1KG',
      quantity: 2,
      unitPricePaiseSnapshot: 13500,
      lineTotalPaise: 27000,
    },
    {
      itemNameSnapshot: 'Loose White Sugar',
      skuSnapshot: 'GRC-SUGAR-LOOSE',
      quantity: 1.5,
      unitPricePaiseSnapshot: 4800,
      lineTotalPaise: 7200,
    },
  ],
};

export default function SettingsPage() {
  const { store, settings, user, isStandalone, refreshSession } = usePos();
  const { t, tBill, setAppLanguage, setBillLanguage } = useI18n();

  // Store Profile State
  const [storeName, setStoreName] = useState(store?.name ?? '');
  const [storeAddress, setStoreAddress] = useState(store?.address ?? '');
  const [storePhone, setStorePhone] = useState(store?.phone ?? '');
  const [storeUpi, setStoreUpi] = useState(store?.upiVpa ?? '');
  const [storeGstin, setStoreGstin] = useState(store?.gstin ?? '');
  const [taxMode, setTaxMode] = useState<TaxMode>(store?.taxMode ?? 'INCLUSIVE');
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(store?.logoUrl ?? null);

  // Bill Template & Languages State
  const [paperWidth, setPaperWidth] = useState<BillPaperWidth>(
    settings?.billPaperWidth ?? '80mm',
  );
  const [headerText, setHeaderText] = useState(settings?.billHeaderText ?? '');
  const [footerText, setFooterText] = useState(
    settings?.billFooterText ?? 'Thank you for shopping with us!',
  );
  const [showLogo, setShowLogo] = useState(settings?.showLogo ?? true);
  const [showGstin, setShowGstin] = useState(settings?.showGstin ?? true);
  const [showSku, setShowSku] = useState(settings?.showSku ?? false);
  const [selectedAppLang, setSelectedAppLang] = useState<SupportedLanguage>(
    settings?.appLanguage ?? 'en',
  );
  const [selectedBillLang, setSelectedBillLang] = useState<SupportedLanguage>(
    settings?.billLanguage ?? 'en',
  );
  const [syncEnabled, setSyncEnabled] = useState(settings?.syncEnabled ?? true);

  // Staff, PIN & Categories
  const [staffList, setStaffList] = useState<UserProfileDTO[]>([]);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'MANAGER' | 'CASHIER'>('CASHIER');
  const [newStaffPin, setNewStaffPin] = useState('');
  const [myPin, setMyPin] = useState('');
  const [categories, setCategories] = useState<
    Array<{ id: string; name: string; lowStockThreshold: number | null }>
  >([]);

  const [saving, setSaving] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileFormError, setProfileFormError] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [staffErrors, setStaffErrors] = useState<Record<string, string>>({});
  const canManage = user?.role === 'OWNER' || user?.role === 'MANAGER';

  useEffect(() => {
    if (store) {
      setStoreName(store.name);
      setStoreAddress(store.address);
      setStorePhone(store.phone);
      setStoreUpi(store.upiVpa);
      setStoreGstin(store.gstin ?? '');
      setTaxMode(store.taxMode);
    }
    if (settings) {
      setPaperWidth(settings.billPaperWidth);
      setHeaderText(settings.billHeaderText);
      setFooterText(settings.billFooterText);
      setShowLogo(settings.showLogo);
      setShowGstin(settings.showGstin);
      setShowSku(settings.showSku);
      setSelectedAppLang(settings.appLanguage);
      setSelectedBillLang(settings.billLanguage);
      setSyncEnabled(settings.syncEnabled);
    }
  }, [settings, store]);

  const loadAux = useCallback(async () => {
    if (!store?.id || isStandalone) return;
    try {
      const [catsRes, staffRes] = await Promise.all([
        inventoryApi.categories(),
        canManage ? staffApi.list() : Promise.resolve({ staff: [] }),
      ]);
      setCategories(catsRes.categories);
      setStaffList(staffRes.staff);
      if (store.logoUrl && store.logoUrl.startsWith('stores/')) {
        const dl = await storageApi.presignDownload(store.logoUrl).catch(() => null);
        if (dl?.downloadUrl) setLogoPreviewUrl(dl.downloadUrl);
      }
    } catch {
      // ignore offline
    }
  }, [canManage, isStandalone, store?.id, store?.logoUrl]);

  useEffect(() => {
    void loadAux();
  }, [loadAux]);

  async function uploadLogoFile(file: File) {
    if (isStandalone) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Only PNG, JPEG, or WebP logos are allowed (SVG blocked for security)');
      return;
    }
    setSaving(true);
    try {
      const presign = await storageApi.presignUpload({
        folder: 'logos',
        contentType: file.type,
        sizeBytes: file.size,
        filename: file.name,
      });
      const putRes = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error('S3 upload failed');
      await storeApi.update({ logoUrl: presign.key });
      const dl = await storageApi.presignDownload(presign.key);
      setLogoPreviewUrl(dl.downloadUrl);
      toast.success('Store logo uploaded to Neon Object Storage');
      await refreshSession();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Logo upload failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadLogoFile(file);
  }

  async function handleSaveStoreProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!store) return;
    setProfileFormError(null);
    const parsed = storeUpdateSchema.safeParse({
      name: storeName,
      address: storeAddress,
      phone: storePhone,
      upiVpa: storeUpi,
      gstin: storeGstin.trim() ? storeGstin.trim().toUpperCase() : null,
      taxMode,
    });
    if (!parsed.success) {
      setProfileErrors(extractZodFieldErrors(parsed.error));
      return;
    }
    setProfileErrors({});
    setSaving(true);
    try {
      if (isStandalone) {
        const meta = await posDb.syncMeta.get('standalone_store');
        const current = meta?.value as StandaloneStoreConfig;
        await posDb.syncMeta.put({
          key: 'standalone_store',
          value: {
            ...current,
            name: parsed.data.name ?? storeName,
            address: parsed.data.address ?? storeAddress,
            phone: parsed.data.phone ?? storePhone,
            upiVpa: parsed.data.upiVpa ?? storeUpi,
            gstin: parsed.data.gstin ?? null,
            taxMode,
          },
        });
      } else {
        await storeApi.update({
          name: parsed.data.name,
          address: parsed.data.address,
          phone: parsed.data.phone,
          upiVpa: parsed.data.upiVpa,
          gstin: parsed.data.gstin ?? null,
          taxMode,
        });
      }
      toast.success('Store profile saved');
      await refreshSession();
    } catch (err) {
      if (err instanceof ApiError) {
        setProfileErrors(err.fieldErrors);
        setProfileFormError(err.message);
      } else {
        setProfileFormError('Unable to save store profile');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      setAppLanguage(selectedAppLang);
      setBillLanguage(selectedBillLang);

      if (isStandalone) {
        const meta = await posDb.syncMeta.get('standalone_store');
        const current = meta?.value as StandaloneStoreConfig;
        await posDb.syncMeta.put({
          key: 'standalone_store',
          value: {
            ...current,
            settings: {
              billPaperWidth: paperWidth,
              billHeaderText: headerText,
              billFooterText: footerText,
              showLogo,
              showGstin,
              showSku,
              appLanguage: selectedAppLang,
              billLanguage: selectedBillLang,
              syncEnabled,
            },
          },
        });
      } else {
        await settingsApi.update({
          billPaperWidth: paperWidth,
          billHeaderText: headerText,
          billFooterText: footerText,
          showLogo,
          showGstin,
          showSku,
          appLanguage: selectedAppLang,
          billLanguage: selectedBillLang,
          syncEnabled,
        });
      }
      toast.success('Bill template & language preferences saved');
      await refreshSession();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to save settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    const parsed = staffProfileCreateSchema.safeParse({
      name: newStaffName,
      email: newStaffEmail,
      role: newStaffRole,
      ...(newStaffRole === 'MANAGER' && newStaffPin ? { managerPin: newStaffPin } : {}),
    });
    if (!parsed.success) {
      setStaffErrors(extractZodFieldErrors(parsed.error));
      return;
    }
    setStaffErrors({});
    setSaving(true);
    try {
      await staffApi.create(parsed.data);
      toast.success('Staff member added');
      setNewStaffName('');
      setNewStaffEmail('');
      setNewStaffPin('');
      await loadAux();
    } catch (err) {
      if (err instanceof ApiError) {
        setStaffErrors(err.fieldErrors);
        toast.error(err.message);
      } else {
        toast.error('Unable to add staff');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSetMyPin(e: React.FormEvent) {
    e.preventDefault();
    const parsed = setManagerPinSchema.safeParse({ pin: myPin });
    if (!parsed.success) {
      setPinError(parsed.error.issues[0]?.message || 'Manager PIN must be 4 to 6 digits');
      return;
    }
    setPinError(null);
    setSavingPin(true);
    try {
      await authApi.setPin(parsed.data.pin);
      setMyPin('');
      toast.success('Manager PIN updated');
    } catch (err) {
      setPinError(err instanceof ApiError ? err.message : 'Unable to update Manager PIN');
    } finally {
      setSavingPin(false);
    }
  }

  async function handleUpdateCategoryThreshold(id: string, val: string) {
    const threshold = val.trim() ? Number.parseInt(val, 10) : null;
    try {
      await inventoryApi.updateCategory(id, { lowStockThreshold: threshold });
      toast.success('Category low-stock threshold updated');
      await loadAux();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update threshold');
    }
  }

  async function handleExportBackup() {
    try {
      const payload = await settingsApi.exportBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billix-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('JSON backup exported');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Backup export failed');
    }
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text) as Record<string, unknown>;
      const res = await settingsApi.importBackup(payload);
      toast.success(
        `Restored ${res.restored.products ?? 0} product(s) and ${res.restored.categories ?? 0} category(ies)`,
      );
      await refreshSession();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Backup import failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('set.title')}</h1>
        <p className="text-sm text-slate-500">
          Store profile, live 58mm/80mm Bill Template Editor, bilingual UI/Bill languages, RBAC &amp;
          JSON backup
        </p>
      </div>

      <Tabs defaultValue="template" className="w-full">
        <TabsList className="flex flex-wrap rounded-xl border border-slate-200 bg-white p-1">
          <TabsTrigger value="template" className="rounded-lg text-xs font-semibold">
            <Printer className="mr-1.5 h-3.5 w-3.5" /> Bill Template &amp; Languages
          </TabsTrigger>
          <TabsTrigger value="profile" className="rounded-lg text-xs font-semibold">
            Store Profile &amp; Logo
          </TabsTrigger>
          <TabsTrigger value="alerts" className="rounded-lg text-xs font-semibold">
            <AlertTriangle className="mr-1.5 h-3.5 w-3.5" /> Low-Stock Rules
          </TabsTrigger>
          <TabsTrigger value="staff" className="rounded-lg text-xs font-semibold">
            <Shield className="mr-1.5 h-3.5 w-3.5" /> Staff &amp; PIN
          </TabsTrigger>
          <TabsTrigger value="backup" className="rounded-lg text-xs font-semibold">
            Backup &amp; Sync
          </TabsTrigger>
        </TabsList>

        {/* Live Bill Template Editor & Independent Languages */}
        <TabsContent value="template" className="mt-5">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="rounded-2xl border-slate-200 bg-white lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-lg font-bold">
                  Thermal Receipt &amp; Language Config
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveSettings} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">App Language (UI)</Label>
                      <select
                        value={selectedAppLang}
                        onChange={(e) => {
                          const lang = e.target.value as SupportedLanguage;
                          setSelectedAppLang(lang);
                          setAppLanguage(lang);
                        }}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="en">English (en)</option>
                        <option value="ta">தமிழ் (ta)</option>
                        <option value="hi">हिन्दी (hi)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Printed Bill Language</Label>
                      <select
                        value={selectedBillLang}
                        onChange={(e) => {
                          const lang = e.target.value as SupportedLanguage;
                          setSelectedBillLang(lang);
                          setBillLanguage(lang);
                        }}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="en">English (en)</option>
                        <option value="ta">தமிழ் (ta)</option>
                        <option value="hi">हिन्दी (hi)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Thermal Paper Width</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['58mm', '80mm'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setPaperWidth(w)}
                          className={`h-10 rounded-xl border text-xs font-bold ${
                            paperWidth === w
                              ? 'border-[#344ABF] bg-[#DBD3F5]/50 text-[#344ABF]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {w} Thermal Roll
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Receipt Header Banner</Label>
                    <Input
                      value={headerText}
                      onChange={(e) => setHeaderText(e.target.value)}
                      placeholder="BILLIX SUPER MART - CHENNAI"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Receipt Footer Note</Label>
                    <Input
                      value={footerText}
                      onChange={(e) => setFooterText(e.target.value)}
                      placeholder="Thank you for shopping with us!"
                    />
                  </div>

                  <div className="space-y-2.5 rounded-2xl bg-[#f6f7f9] p-4">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium">Show Store Logo</Label>
                      <Switch checked={showLogo} onCheckedChange={setShowLogo} />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium">Show GSTIN on Receipt</Label>
                      <Switch checked={showGstin} onCheckedChange={setShowGstin} />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium">Show Item SKU Code</Label>
                      <Switch checked={showSku} onCheckedChange={setShowSku} />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium">Enable Live Cloud Sync</Label>
                      <Switch checked={syncEnabled} onCheckedChange={setSyncEnabled} />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={saving || !canManage}
                    className="w-full rounded-xl bg-[#344ABF]"
                  >
                    {saving ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="mr-2 h-4 w-4" />
                    )}
                    Save Template &amp; Languages
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-200 bg-[#f6f7f9] lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-center text-sm font-bold text-slate-700">
                  Live {paperWidth} Bill Preview ({selectedBillLang.toUpperCase()})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ThermalReceiptPreview
                  invoice={SAMPLE_INVOICE}
                  store={{
                    name: storeName || 'Billix Super Mart',
                    address: storeAddress || '42 Anna Salai, Chennai',
                    phone: storePhone || '+919876543210',
                    gstin: storeGstin || '33AABCU9603R1ZM',
                    logoUrl: logoPreviewUrl,
                  }}
                  settings={{
                    billPaperWidth: paperWidth,
                    billHeaderText: headerText,
                    billFooterText: footerText,
                    showLogo,
                    showGstin,
                    showSku,
                  }}
                  tBill={tBill}
                />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Store Profile & S3 Logo */}
        <TabsContent value="profile" className="mt-5">
          <Card className="max-w-2xl rounded-2xl border-slate-200 bg-white">
            <CardHeader>
              <CardTitle className="text-lg font-bold">Store Profile &amp; S3 Logo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void uploadLogoFile(file);
                }}
                className={`flex items-center gap-4 rounded-2xl border-2 border-dashed p-4 transition-colors ${
                  dragActive
                    ? 'border-[#344ABF] bg-indigo-50/70'
                    : 'border-slate-200 bg-[#F5F6FA]'
                }`}
              >
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {logoPreviewUrl ? (
                    <img src={logoPreviewUrl} alt="Store Logo" className="h-full w-full object-contain" />
                  ) : (
                    <ImagePlus className="h-6 w-6 text-slate-400" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-slate-800">
                    Drag &amp; drop Store Logo or browse (PNG/JPG/WEBP ≤ 5 MB)
                  </p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={isStandalone || !canManage}
                    onChange={handleLogoUpload}
                    className="text-xs text-slate-600"
                  />
                </div>
              </div>

              {profileFormError && <InlineAlert variant="error" message={profileFormError} />}
              <form noValidate onSubmit={handleSaveStoreProfile} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs font-semibold text-slate-700">Store Name</Label>
                  <Input
                    value={storeName}
                    aria-invalid={Boolean(profileErrors.name)}
                    onChange={(e) => setStoreName(e.target.value)}
                    className={fieldInputClass(Boolean(profileErrors.name), 'rounded-xl')}
                  />
                  <FormFieldError error={profileErrors.name} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs font-semibold text-slate-700">Address</Label>
                  <Input
                    value={storeAddress}
                    aria-invalid={Boolean(profileErrors.address)}
                    onChange={(e) => setStoreAddress(e.target.value)}
                    className={fieldInputClass(Boolean(profileErrors.address), 'rounded-xl')}
                  />
                  <FormFieldError error={profileErrors.address} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Phone</Label>
                  <Input
                    value={storePhone}
                    aria-invalid={Boolean(profileErrors.phone)}
                    onChange={(e) => setStorePhone(e.target.value)}
                    className={fieldInputClass(Boolean(profileErrors.phone), 'rounded-xl tabular-nums')}
                  />
                  <FormFieldError error={profileErrors.phone} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">UPI VPA</Label>
                  <Input
                    value={storeUpi}
                    aria-invalid={Boolean(profileErrors.upiVpa)}
                    onChange={(e) => setStoreUpi(e.target.value)}
                    className={fieldInputClass(Boolean(profileErrors.upiVpa), 'rounded-xl')}
                  />
                  <FormFieldError error={profileErrors.upiVpa} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">GSTIN</Label>
                  <Input
                    value={storeGstin}
                    maxLength={15}
                    aria-invalid={Boolean(profileErrors.gstin)}
                    onChange={(e) => setStoreGstin(e.target.value.toUpperCase())}
                    className={fieldInputClass(Boolean(profileErrors.gstin), 'rounded-xl font-mono uppercase')}
                  />
                  <FormFieldError error={profileErrors.gstin} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Tax Mode</Label>
                  <select
                    value={taxMode}
                    onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-background px-3 text-sm"
                  >
                    <option value="INCLUSIVE">Tax Inclusive (MRP)</option>
                    <option value="EXCLUSIVE">Tax Exclusive (+GST)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <SubmitButton
                    loading={saving}
                    disabled={!canManage}
                    loadingText="Saving..."
                    className="rounded-xl bg-[#222026] text-white"
                  >
                    Save Store Profile
                  </SubmitButton>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2-Tier Low-Stock Rules */}
        <TabsContent value="alerts" className="mt-5">
          <Card className="max-w-2xl rounded-2xl border-slate-200 bg-white">
            <CardHeader>
              <CardTitle className="text-lg font-bold">
                Two-Tier Low-Stock Thresholds (Category Default)
              </CardTitle>
              <p className="text-xs text-slate-500">
                Products inherit their category threshold unless overridden per product in Inventory.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {categories.length === 0 ? (
                <p className="text-xs text-slate-400">No categories loaded.</p>
              ) : (
                categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between rounded-xl bg-[#f6f7f9] px-4 py-3"
                  >
                    <span className="text-sm font-semibold text-slate-900">{cat.name}</span>
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        defaultValue={cat.lowStockThreshold ?? 10}
                        onBlur={(e) => void handleUpdateCategoryThreshold(cat.id, e.target.value)}
                        className="h-8 w-24 bg-white text-center font-mono text-xs"
                      />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Staff RBAC & Manager PIN */}
        <TabsContent value="staff" className="mt-5">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="rounded-2xl border-slate-200 bg-white lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base font-bold">Set / Update My Manager PIN</CardTitle>
              </CardHeader>
              <CardContent>
                <form noValidate onSubmit={handleSetMyPin} className="space-y-3">
                  <Input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="4–6 digit numeric PIN"
                    value={myPin}
                    aria-invalid={Boolean(pinError)}
                    onChange={(e) => {
                      setMyPin(e.target.value);
                      if (pinError) setPinError(null);
                    }}
                    className={fieldInputClass(Boolean(pinError), 'rounded-xl font-mono')}
                  />
                  <FormFieldError error={pinError} />
                  <SubmitButton
                    loading={savingPin}
                    disabled={isStandalone}
                    loadingText="Updating PIN..."
                    className="w-full rounded-xl bg-[#222026] text-white"
                  >
                    <KeyRound className="mr-2 h-4 w-4" /> Update Manager PIN
                  </SubmitButton>
                </form>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-200 bg-white lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base font-bold">Staff Accounts (RBAC)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form noValidate onSubmit={handleAddStaff} className="space-y-2">
                  <div className="grid gap-2.5 sm:grid-cols-4">
                    <Input
                      placeholder="Name"
                      value={newStaffName}
                      aria-invalid={Boolean(staffErrors.name)}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      className={fieldInputClass(Boolean(staffErrors.name), 'rounded-xl')}
                    />
                    <Input
                      type="email"
                      placeholder="Email"
                      value={newStaffEmail}
                      aria-invalid={Boolean(staffErrors.email)}
                      onChange={(e) => setNewStaffEmail(e.target.value)}
                      className={fieldInputClass(Boolean(staffErrors.email), 'rounded-xl')}
                    />
                    <select
                      value={newStaffRole}
                      onChange={(e) => setNewStaffRole(e.target.value as 'MANAGER' | 'CASHIER')}
                      className="h-10 rounded-xl border border-slate-200 bg-background px-2 text-xs"
                    >
                      <option value="CASHIER">CASHIER</option>
                      <option value="MANAGER">MANAGER</option>
                    </select>
                    <SubmitButton
                      loading={saving}
                      disabled={isStandalone}
                      className="rounded-xl bg-[#344ABF] text-white"
                    >
                      <UserPlus className="mr-1 h-4 w-4" /> Add
                    </SubmitButton>
                  </div>
                  {(staffErrors.name || staffErrors.email) && (
                    <FormFieldError error={staffErrors.name || staffErrors.email} />
                  )}
                </form>

                <div className="space-y-2">
                  {staffList.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between rounded-xl bg-[#f6f7f9] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{member.name}</p>
                        <p className="text-slate-500">{member.email}</p>
                      </div>
                      <Badge variant="secondary">{member.role}</Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* JSON Backup Export / Import */}
        <TabsContent value="backup" className="mt-5">
          <Card className="max-w-xl rounded-2xl border-slate-200 bg-white">
            <CardHeader>
              <CardTitle className="text-lg font-bold">Full Store JSON Backup</CardTitle>
              <p className="text-xs text-slate-500">
                Export or restore categories, products, ledger quantities, customers, and settings.
              </p>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                disabled={isStandalone}
                onClick={() => void handleExportBackup()}
                className="rounded-xl bg-[#344ABF]"
              >
                <Download className="mr-2 h-4 w-4" /> Export JSON Backup
              </Button>
              <label className="inline-flex cursor-pointer items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Upload className="mr-2 h-4 w-4" /> Import JSON Backup
                <input
                  type="file"
                  accept="application/json"
                  disabled={isStandalone || user?.role !== 'OWNER'}
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </label>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
