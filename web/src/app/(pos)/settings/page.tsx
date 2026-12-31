'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  Download,
  FileText,
  ImagePlus,
  KeyRound,
  Loader2,
  Plus,
  Printer,
  Save,
  Shield,
  Trash2,
  Upload,
  Usb,
  UserPlus,
  Wifi,
  Cable,
} from 'lucide-react';
import {
  printerDeviceCreateSchema,
  receiptTemplateCreateSchema,
  setManagerPinSchema,
  staffProfileCreateSchema,
  storeUpdateSchema,
  type BillPaperWidth,
  type PrinterConnectionType,
  type ReceiptTemplateDTO,
  type SecurityAuditLogDTO,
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
import { printFormattedReceipt, ThermalReceiptPreview } from '@/components/pos/ThermalReceipt';
import {
  ApiError,
  authApi,
  inventoryApi,
  printersApi,
  settingsApi,
  staffApi,
  storageApi,
  storeApi,
  templatesApi,
} from '@/lib/api';
import { posDb, type StandaloneStoreConfig } from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { useUnsavedChangesWarning } from '@/lib/use-unsaved-changes';
import {
  executeRealTimePrint,
  pairBluetoothPrinterDevice,
  pairUsbPrinterDevice,
} from '@/lib/printer-engine';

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
  const {
    store,
    settings,
    user,
    isStandalone,
    printers,
    activePrinter,
    templates,
    activeTemplate,
    refreshSession,
    refreshPrintConfig,
  } = usePos();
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
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLogDTO[]>([]);
  const canManage = user?.role === 'OWNER' || user?.role === 'MANAGER';
  const hasUnsavedProfile = Boolean(
    store &&
      (storeName !== store.name ||
        storeAddress !== store.address ||
        storePhone !== store.phone ||
        storeUpi !== store.upiVpa ||
        storeGstin !== (store.gstin ?? '') ||
        taxMode !== store.taxMode),
  );
  useUnsavedChangesWarning(hasUnsavedProfile);

  // Manageable Printer Device State
  const [printerName, setPrinterName] = useState('');
  const [printerMedium, setPrinterMedium] = useState<PrinterConnectionType>('USB');
  const [printerPaper, setPrinterPaper] = useState<BillPaperWidth>('80mm');
  const [printerAddress, setPrinterAddress] = useState('');
  const [printerPort, setPrinterPort] = useState('9100');
  const [printerAutoCut, setPrinterAutoCut] = useState(true);
  const [printerDrawer, setPrinterDrawer] = useState(false);
  const [printerDefault, setPrinterDefault] = useState(false);
  const [printerErrors, setPrinterErrors] = useState<Record<string, string>>({});
  const [busyPrinterId, setBusyPrinterId] = useState<string | null>(null);

  // Custom Editable Bilingual Template Studio State
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('Main Counter 80mm');
  const [tplLang, setTplLang] = useState<SupportedLanguage>('en');
  const [tplWidth, setTplWidth] = useState<BillPaperWidth>('80mm');
  const [tplHeaderTitle, setTplHeaderTitle] = useState('');
  const [tplSubHeader, setTplSubHeader] = useState('GST Retail Tax Invoice');
  const [tplFooterText, setTplFooterText] = useState('Thank you for shopping with us!');
  const [tplShowLogo, setTplShowLogo] = useState(true);
  const [tplShowGstin, setTplShowGstin] = useState(true);
  const [tplShowHsn, setTplShowHsn] = useState(false);
  const [tplShowTaxBreakup, setTplShowTaxBreakup] = useState(true);
  const [tplShowUpiQr, setTplShowUpiQr] = useState(true);
  const [tplIsDefault, setTplIsDefault] = useState(true);
  const [tplErrors, setTplErrors] = useState<Record<string, string>>({});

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

  useEffect(() => {
    if (activeTemplate && editingTemplateId === null) {
      setEditingTemplateId(activeTemplate.id);
      setTplName(activeTemplate.name);
      setTplLang(activeTemplate.language);
      setTplWidth(activeTemplate.paperWidth);
      setTplHeaderTitle(activeTemplate.headerTitle);
      setTplSubHeader(activeTemplate.subHeader);
      setTplFooterText(activeTemplate.footerText);
      setTplShowLogo(activeTemplate.showLogo);
      setTplShowGstin(activeTemplate.showGstin);
      setTplShowHsn(activeTemplate.showHsn);
      setTplShowTaxBreakup(activeTemplate.showTaxBreakup);
      setTplShowUpiQr(activeTemplate.showUpiQr);
      setTplIsDefault(activeTemplate.isDefault);
    }
  }, [activeTemplate, editingTemplateId]);

  const loadAux = useCallback(async () => {
    if (!store?.id || isStandalone) return;
    try {
      const [catsRes, staffRes, logsRes] = await Promise.all([
        inventoryApi.categories(),
        canManage ? staffApi.list() : Promise.resolve({ staff: [] }),
        canManage ? settingsApi.listAuditLogs().catch(() => ({ logs: [] })) : Promise.resolve({ logs: [] }),
      ]);
      setCategories(catsRes.categories);
      setStaffList(staffRes.staff);
      setAuditLogs(logsRes.logs);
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
      e.target.value = '';
    }
  }

  async function handleAddPrinter(e: React.FormEvent) {
    e.preventDefault();
    const parsed = printerDeviceCreateSchema.safeParse({
      name: printerName,
      connectionType: printerMedium,
      paperWidth: printerPaper,
      address: printerAddress || undefined,
      port: Number(printerPort) || 9100,
      autoCut: printerAutoCut,
      openCashDrawer: printerDrawer,
      isDefault: printerDefault,
      isActive: true,
    });
    if (!parsed.success) {
      setPrinterErrors(extractZodFieldErrors(parsed.error));
      return;
    }
    setPrinterErrors({});
    setSaving(true);
    try {
      if (isStandalone) {
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        if (parsed.data.isDefault) {
          const all = await posDb.printers.where('storeId').equals(store?.id ?? '').toArray();
          for (const p of all) {
            await posDb.printers.update(p.id, { isDefault: false });
          }
        }
        await posDb.printers.put({
          id,
          storeId: store?.id ?? '',
          name: parsed.data.name,
          connectionType: parsed.data.connectionType,
          paperWidth: parsed.data.paperWidth,
          address: parsed.data.address ?? null,
          port: parsed.data.port,
          autoCut: parsed.data.autoCut,
          openCashDrawer: parsed.data.openCashDrawer,
          isDefault: parsed.data.isDefault || printers.length === 0,
          isActive: true,
          lastTestedAt: null,
          lastStatus: null,
          createdAt: now,
          updatedAt: now,
        });
      } else {
        await printersApi.create(parsed.data);
      }
      toast.success(`Printer "${parsed.data.name}" added`);
      setPrinterName('');
      setPrinterAddress('');
      await refreshPrintConfig();
    } catch (err) {
      if (err instanceof ApiError) {
        setPrinterErrors(err.fieldErrors);
        toast.error(err.message);
      } else {
        toast.error('Unable to add printer');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handlePairHardware(printer: typeof printers[number]) {
    if (!store?.id) return;
    setBusyPrinterId(printer.id);
    try {
      const info =
        printer.connectionType === 'USB'
          ? await pairUsbPrinterDevice(store.id, printer.id)
          : await pairBluetoothPrinterDevice(store.id, printer.id);
      if (!isStandalone) {
        await printersApi.update(printer.id, { address: info.addressLabel }).catch(() => undefined);
      } else {
        await posDb.printers.update(printer.id, { address: info.addressLabel });
      }
      toast.success(`Paired ${info.deviceName} (${info.addressLabel})`);
      await refreshPrintConfig();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Browser hardware pairing cancelled');
    } finally {
      setBusyPrinterId(null);
    }
  }

  async function handleTestPrinter(printer: typeof printers[number]) {
    if (!store) return;
    setBusyPrinterId(printer.id);
    try {
      const outcome = await executeRealTimePrint({
        printer,
        template: activeTemplate,
        store,
        settings,
        isTest: true,
        isStandalone,
        onSystemPrintFallback: (receipt) => printFormattedReceipt(receipt),
      });
      toast.success(outcome.message);
      await refreshPrintConfig();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Test print failed');
    } finally {
      setBusyPrinterId(null);
    }
  }

  async function handleSaveCustomTemplate(e: React.FormEvent) {
    e.preventDefault();
    const parsed = receiptTemplateCreateSchema.safeParse({
      name: tplName,
      language: tplLang,
      paperWidth: tplWidth,
      headerTitle: tplHeaderTitle,
      subHeader: tplSubHeader,
      showLogo: tplShowLogo,
      showGstin: tplShowGstin,
      showHsn: tplShowHsn,
      showTaxBreakup: tplShowTaxBreakup,
      showUpiQr: tplShowUpiQr,
      footerText: tplFooterText,
      isDefault: tplIsDefault,
    });
    if (!parsed.success) {
      setTplErrors(extractZodFieldErrors(parsed.error));
      return;
    }
    setTplErrors({});
    setSaving(true);
    try {
      if (isStandalone) {
        const now = new Date().toISOString();
        const id = editingTemplateId && editingTemplateId !== 'new' ? editingTemplateId : crypto.randomUUID();
        if (parsed.data.isDefault) {
          const all = await posDb.receiptTemplates.where('storeId').equals(store?.id ?? '').toArray();
          for (const tpl of all) {
            await posDb.receiptTemplates.update(tpl.id, { isDefault: false });
          }
        }
        await posDb.receiptTemplates.put({
          id,
          storeId: store?.id ?? '',
          ...parsed.data,
          createdAt: now,
          updatedAt: now,
        });
        setEditingTemplateId(id);
      } else if (editingTemplateId && editingTemplateId !== 'new') {
        const res = await templatesApi.update(editingTemplateId, parsed.data);
        setEditingTemplateId(res.template.id);
      } else {
        const res = await templatesApi.create(parsed.data);
        setEditingTemplateId(res.template.id);
      }
      toast.success(`Template "${parsed.data.name}" saved (${parsed.data.language.toUpperCase()})`);
      await refreshPrintConfig();
    } catch (err) {
      if (err instanceof ApiError) {
        setTplErrors(err.fieldErrors);
        toast.error(err.message);
      } else {
        toast.error('Unable to save template');
      }
    } finally {
      setSaving(false);
    }
  }

  function selectTemplateForEdit(tpl: ReceiptTemplateDTO) {
    setEditingTemplateId(tpl.id);
    setTplName(tpl.name);
    setTplLang(tpl.language);
    setTplWidth(tpl.paperWidth);
    setTplHeaderTitle(tpl.headerTitle);
    setTplSubHeader(tpl.subHeader);
    setTplFooterText(tpl.footerText);
    setTplShowLogo(tpl.showLogo);
    setTplShowGstin(tpl.showGstin);
    setTplShowHsn(tpl.showHsn);
    setTplShowTaxBreakup(tpl.showTaxBreakup);
    setTplShowUpiQr(tpl.showUpiQr);
    setTplIsDefault(tpl.isDefault);
    setTplErrors({});
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('set.title')}</h1>
        <p className="text-sm text-slate-500">
          Multi-transport printers, custom English &amp; Tamil bill templates, store profile, RBAC
          &amp; JSON backup
        </p>
      </div>

      <Tabs defaultValue="template" className="w-full">
        <TabsList className="flex flex-wrap rounded-xl border border-slate-200 bg-white p-1">
          <TabsTrigger value="template" className="rounded-lg text-xs font-semibold">
            <FileText className="mr-1.5 h-3.5 w-3.5" /> Bill Template &amp; Languages
          </TabsTrigger>
          <TabsTrigger value="printers" className="rounded-lg text-xs font-semibold">
            <Printer className="mr-1.5 h-3.5 w-3.5" /> Printers &amp; Devices
          </TabsTrigger>
          <TabsTrigger value="profile" className="rounded-lg text-xs font-semibold">
            Store Profile &amp; Logo
          </TabsTrigger>
          <TabsTrigger value="alerts" className="rounded-lg text-xs font-semibold">
            <AlertTriangle className="mr-1.5 h-3.5 w-3.5" /> Low-Stock Rules
          </TabsTrigger>
          <TabsTrigger value="staff" className="rounded-lg text-xs font-semibold">
            <Shield className="mr-1.5 h-3.5 w-3.5" /> Staff, PIN &amp; Audit
          </TabsTrigger>
          <TabsTrigger value="backup" className="rounded-lg text-xs font-semibold">
            Backup &amp; Sync
          </TabsTrigger>
        </TabsList>

        {/* Printers & Multi-Transport Devices */}
        <TabsContent value="printers" className="mt-5">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="rounded-2xl border-slate-200 bg-white lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base font-bold">Add &amp; Pair Printer Device</CardTitle>
              </CardHeader>
              <CardContent>
                <form noValidate onSubmit={handleAddPrinter} className="space-y-3.5">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Printer Name</Label>
                    <Input
                      placeholder="e.g. Counter Epson TM-T82"
                      value={printerName}
                      aria-invalid={Boolean(printerErrors.name)}
                      onChange={(e) => {
                        setPrinterName(e.target.value);
                        if (printerErrors.name) setPrinterErrors((p) => ({ ...p, name: '' }));
                      }}
                      className={fieldInputClass(Boolean(printerErrors.name), 'rounded-xl')}
                    />
                    <FormFieldError error={printerErrors.name} />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Connection Medium</Label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(
                        [
                          { id: 'USB', label: 'USB', icon: Usb },
                          { id: 'WIRED_LAN', label: 'Wired LAN', icon: Cable },
                          { id: 'BLUETOOTH', label: 'Bluetooth', icon: Bluetooth },
                          { id: 'WIFI', label: 'Wi-Fi IP', icon: Wifi },
                          { id: 'SYSTEM_PRINT', label: 'System Print', icon: Printer },
                        ] as const
                      ).map((m) => {
                        const Icon = m.icon;
                        const active = printerMedium === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPrinterMedium(m.id)}
                            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                              active
                                ? 'border-[#344ABF] bg-[#DBD3F5]/50 text-[#344ABF]'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {(printerMedium === 'WIRED_LAN' || printerMedium === 'WIFI') && (
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2 space-y-1">
                        <Label className="text-xs font-semibold">Printer IP / Host</Label>
                        <Input
                          placeholder="192.168.1.50"
                          value={printerAddress}
                          aria-invalid={Boolean(printerErrors.address)}
                          onChange={(e) => setPrinterAddress(e.target.value)}
                          className={fieldInputClass(Boolean(printerErrors.address), 'rounded-xl font-mono')}
                        />
                        <FormFieldError error={printerErrors.address} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Port</Label>
                        <Input
                          type="number"
                          value={printerPort}
                          onChange={(e) => setPrinterPort(e.target.value)}
                          className="rounded-xl font-mono"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Roll Width</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['58mm', '80mm'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setPrinterPaper(w)}
                          className={`h-9 rounded-xl border text-xs font-bold ${
                            printerPaper === w
                              ? 'border-[#344ABF] bg-[#DBD3F5]/50 text-[#344ABF]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {w} Roll
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 rounded-2xl bg-[#f6f7f9] p-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium">Auto-Cut Paper (ESC/POS)</Label>
                      <Switch checked={printerAutoCut} onCheckedChange={setPrinterAutoCut} />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium">Kick Cash Drawer</Label>
                      <Switch checked={printerDrawer} onCheckedChange={setPrinterDrawer} />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium">Set as Default Printer</Label>
                      <Switch checked={printerDefault} onCheckedChange={setPrinterDefault} />
                    </div>
                  </div>

                  <SubmitButton
                    loading={saving}
                    disabled={!canManage}
                    className="w-full rounded-xl bg-[#222026] text-white"
                  >
                    <Plus className="mr-1.5 h-4 w-4" /> Add Printer Device
                  </SubmitButton>
                </form>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-200 bg-white lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base font-bold">
                  Configured Thermal &amp; System Printers ({printers.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {printers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F5F6FA] p-6 text-center text-xs text-slate-500">
                    No printers configured yet — checkout defaults smoothly to 58mm/80mm System Print. Add USB, Wired LAN, Bluetooth, or Wi-Fi printers on the left.
                  </div>
                ) : (
                  printers.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F5F6FA]/70 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-slate-900">{p.name}</span>
                          <Badge className="rounded-full bg-[#DBD3F5]/60 text-[10px] font-bold text-[#344ABF]">
                            {p.connectionType}
                          </Badge>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {p.paperWidth}
                          </Badge>
                          {p.isDefault && (
                            <Badge className="rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700">
                              <CheckCircle2 className="mr-1 h-3 w-3" /> Default
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {p.address ? `${p.address}${p.connectionType === 'WIRED_LAN' || p.connectionType === 'WIFI' ? `:${p.port}` : ''}` : 'System Print / On-demand pairing'}
                          {p.lastStatus ? ` • Status: ${p.lastStatus}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(p.connectionType === 'USB' || p.connectionType === 'BLUETOOTH') && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyPrinterId === p.id}
                            onClick={() => void handlePairHardware(p)}
                            className="h-8 rounded-lg text-xs"
                          >
                            Pair {p.connectionType === 'USB' ? 'USB' : 'BT'}
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyPrinterId === p.id}
                          onClick={() => void handleTestPrinter(p)}
                          className="h-8 rounded-lg bg-[#344ABF] text-xs text-white"
                        >
                          {busyPrinterId === p.id ? (
                            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                          ) : (
                            <Printer className="mr-1 h-3 w-3" />
                          )}
                          Test Print
                        </Button>
                        {!p.isDefault && canManage && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              if (isStandalone) {
                                for (const item of printers) {
                                  await posDb.printers.update(item.id, { isDefault: item.id === p.id });
                                }
                              } else {
                                await printersApi.setDefault(p.id);
                              }
                              toast.success(`${p.name} set as default`);
                              await refreshPrintConfig();
                            }}
                            className="h-8 rounded-lg text-xs"
                          >
                            Set Default
                          </Button>
                        )}
                        {canManage && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              if (isStandalone) {
                                await posDb.printers.delete(p.id);
                              } else {
                                await printersApi.delete(p.id);
                              }
                              toast.success(`Removed ${p.name}`);
                              await refreshPrintConfig();
                            }}
                            className="h-8 rounded-lg text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Live Bill Template & Bilingual English/Tamil Studio */}
        <TabsContent value="template" className="mt-5">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <Card className="rounded-2xl border-slate-200 bg-white">
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <CardTitle className="text-base font-bold">
                    Custom Bilingual Receipt Templates (EN / TA)
                  </CardTitle>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingTemplateId('new');
                      setTplName('Tamil Counter 58mm');
                      setTplLang('ta');
                      setTplWidth('58mm');
                      setTplHeaderTitle(storeName);
                      setTplSubHeader('சில்லறை விற்பனை வரி ரசீது');
                      setTplFooterText('வாங்கியதற்கு நன்றி! மீண்டும் வருக!');
                      setTplIsDefault(false);
                      setTplErrors({});
                    }}
                    className="h-8 rounded-lg text-xs"
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> New Template
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  {templates.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {templates.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => selectTemplateForEdit(tpl)}
                          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            editingTemplateId === tpl.id
                              ? 'border-[#344ABF] bg-[#DBD3F5]/60 text-[#344ABF]'
                              : 'border-slate-200 bg-[#F5F6FA] text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span>{tpl.name}</span>
                          <span className="font-mono text-[10px] uppercase opacity-75">
                            {tpl.language}•{tpl.paperWidth}
                          </span>
                          {tpl.isDefault && <span className="text-[10px] text-emerald-700">★</span>}
                        </button>
                      ))}
                    </div>
                  )}

                  <form noValidate onSubmit={handleSaveCustomTemplate} className="space-y-3.5">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-xs font-semibold">Template Name</Label>
                        <Input
                          value={tplName}
                          aria-invalid={Boolean(tplErrors.name)}
                          onChange={(e) => setTplName(e.target.value)}
                          className={fieldInputClass(Boolean(tplErrors.name), 'rounded-xl')}
                        />
                        <FormFieldError error={tplErrors.name} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Bill Language</Label>
                        <select
                          aria-label="Template Bill Language"
                          value={tplLang}
                          onChange={(e) => setTplLang(e.target.value as SupportedLanguage)}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
                        >
                          <option value="en">English (en)</option>
                          <option value="ta">தமிழ் (ta)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Header Title</Label>
                        <Input
                          value={tplHeaderTitle}
                          onChange={(e) => setTplHeaderTitle(e.target.value)}
                          placeholder={storeName || 'Store Banner'}
                          className="rounded-xl"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Sub-header / Tagline</Label>
                        <Input
                          value={tplSubHeader}
                          onChange={(e) => setTplSubHeader(e.target.value)}
                          placeholder="GST Retail Tax Invoice"
                          className="rounded-xl"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {(['58mm', '80mm'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setTplWidth(w)}
                          className={`h-9 rounded-xl border text-xs font-bold ${
                            tplWidth === w
                              ? 'border-[#344ABF] bg-[#DBD3F5]/50 text-[#344ABF]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {w} Roll Format
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Footer Message</Label>
                      <Input
                        value={tplFooterText}
                        onChange={(e) => setTplFooterText(e.target.value)}
                        className="rounded-xl"
                      />
                    </div>

                    <div className="grid gap-2 rounded-2xl bg-[#f6f7f9] p-3.5 sm:grid-cols-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Show Logo</Label>
                        <Switch checked={tplShowLogo} onCheckedChange={setTplShowLogo} />
                      </div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Show GSTIN</Label>
                        <Switch checked={tplShowGstin} onCheckedChange={setTplShowGstin} />
                      </div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Show HSN Code</Label>
                        <Switch checked={tplShowHsn} onCheckedChange={setTplShowHsn} />
                      </div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">CGST/SGST Breakup</Label>
                        <Switch checked={tplShowTaxBreakup} onCheckedChange={setTplShowTaxBreakup} />
                      </div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Show UPI QR on Print</Label>
                        <Switch checked={tplShowUpiQr} onCheckedChange={setTplShowUpiQr} />
                      </div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Default Template</Label>
                        <Switch checked={tplIsDefault} onCheckedChange={setTplIsDefault} />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <SubmitButton
                        loading={saving}
                        disabled={!canManage}
                        className="flex-1 rounded-xl bg-[#222026] text-white"
                      >
                        <Save className="mr-1.5 h-4 w-4" /> Save Custom Template
                      </SubmitButton>
                      {store && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() =>
                            void executeRealTimePrint({
                              printer: activePrinter,
                              template: {
                                id: editingTemplateId ?? 'preview',
                                storeId: store.id,
                                name: tplName,
                                language: tplLang,
                                paperWidth: tplWidth,
                                headerTitle: tplHeaderTitle,
                                subHeader: tplSubHeader,
                                showLogo: tplShowLogo,
                                showGstin: tplShowGstin,
                                showHsn: tplShowHsn,
                                showTaxBreakup: tplShowTaxBreakup,
                                showUpiQr: tplShowUpiQr,
                                footerText: tplFooterText,
                                isDefault: tplIsDefault,
                                createdAt: new Date().toISOString(),
                                updatedAt: new Date().toISOString(),
                              },
                              store,
                              settings,
                              isTest: true,
                              isStandalone,
                              onSystemPrintFallback: (r) => printFormattedReceipt(r),
                            }).then((o) => toast.success(o.message))
                          }
                          className="rounded-xl"
                        >
                          <Printer className="mr-1.5 h-4 w-4" /> Test Print
                        </Button>
                      )}
                      {editingTemplateId && editingTemplateId !== 'new' && templates.length > 1 && canManage && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={async () => {
                            if (isStandalone) {
                              await posDb.receiptTemplates.delete(editingTemplateId);
                            } else {
                              await templatesApi.delete(editingTemplateId);
                            }
                            setEditingTemplateId(null);
                            toast.success('Template deleted');
                            await refreshPrintConfig();
                          }}
                          className="rounded-xl text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </form>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-slate-200 bg-white">
                <CardHeader>
                  <CardTitle className="text-base font-bold">
                    App UI &amp; Store Default Language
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
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {(['58mm', '80mm'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setPaperWidth(w)}
                          className={`h-9 rounded-xl border text-xs font-bold ${
                            paperWidth === w
                              ? 'border-[#344ABF] bg-[#DBD3F5]/50 text-[#344ABF]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {w} Thermal Roll
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between rounded-xl bg-[#f6f7f9] px-3.5 py-2.5">
                      <Label className="text-xs font-medium">Enable Live Cloud Sync</Label>
                      <Switch checked={syncEnabled} onCheckedChange={setSyncEnabled} />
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
            </div>

            <Card className="h-fit rounded-2xl border-slate-200 bg-[#f6f7f9] lg:sticky lg:top-20 lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-center text-sm font-bold text-slate-700">
                  Live {tplWidth || paperWidth} Bill Preview ({tplLang.toUpperCase()})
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
                    billPaperWidth: tplWidth || paperWidth,
                    billHeaderText: tplHeaderTitle || headerText,
                    billFooterText: tplFooterText || footerText,
                    showLogo: tplShowLogo,
                    showGstin: tplShowGstin,
                    showSku,
                  }}
                  language={tplLang}
                  subHeader={tplSubHeader}
                  showHsn={tplShowHsn}
                  showTaxBreakup={tplShowTaxBreakup}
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

            {canManage && !isStandalone && (
              <Card className="rounded-2xl border-slate-200 bg-white lg:col-span-12">
                <CardHeader>
                  <CardTitle className="text-base font-bold">
                    Immutable Security Audit Log ({auditLogs.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-slate-400">No audit events recorded yet.</p>
                  ) : (
                    <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                      {auditLogs.slice(0, 30).map((log) => (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f6f7f9] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {log.action}
                            </Badge>
                            <span className="font-medium text-slate-800">{log.resourceType}</span>
                            {log.actorProfile && (
                              <span className="text-slate-500">by {log.actorProfile.name}</span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-slate-400">
                            {new Date(log.createdAt).toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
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
