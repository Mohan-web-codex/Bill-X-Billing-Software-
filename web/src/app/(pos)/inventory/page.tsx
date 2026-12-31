'use client';

import { useSearchParams } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Download,
  Edit3,
  History,
  LayoutGrid,
  List,
  Loader2,
  PackagePlus,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import {
  formatINR,
  GST_SLABS_BPS,
  productCreateSchema,
  sanitizeCsvCell,
  toPaise,
  type UnitType,
} from '@billix/shared';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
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
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { BarcodeSvg } from '@/components/pos/BarcodeSvg';
import { usePos } from '@/components/pos/PosContext';
import { ApiError, inventoryApi } from '@/lib/api';
import { posDb, type LocalCategory, type LocalProduct } from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { syncPullStore } from '@/lib/sync';
import { useUnsavedChangesWarning } from '@/lib/use-unsaved-changes';

function InventoryContent() {
  const searchParams = useSearchParams();
  const { store, user, isStandalone, syncTick } = usePos();
  const { t } = useI18n();

  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(searchParams.get('lowStock') === 'true');
  const [categories, setCategories] = useState<LocalCategory[]>([]);
  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals & Drawers
  const [productDialog, setProductDialog] = useState<{ open: boolean; editing: LocalProduct | null }>({
    open: false,
    editing: null,
  });
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catThreshold, setCatThreshold] = useState('10');

  const [ledgerActionDialog, setLedgerActionDialog] = useState<{
    open: boolean;
    product: LocalProduct | null;
    mode: 'PURCHASE' | 'ADJUSTMENT';
  }>({ open: false, product: null, mode: 'PURCHASE' });
  const [deltaQty, setDeltaQty] = useState('');
  const [ledgerNote, setLedgerNote] = useState('');
  const [managerPin, setManagerPin] = useState('');

  const [historyDrawer, setHistoryDrawer] = useState<{
    open: boolean;
    product: LocalProduct | null;
    loading: boolean;
    entries: Array<{
      id: string;
      deltaQty: number;
      reason: string;
      note: string;
      createdAt: string;
      creator: { name: string; role: string };
      refInvoice: { invoiceNumber: string } | null;
    }>;
  }>({ open: false, product: null, loading: false, entries: [] });

  const [barcodeDialog, setBarcodeDialog] = useState<{
    open: boolean;
    product: LocalProduct | null;
  }>({ open: false, product: null });

  const [csvDialogOpen, setCsvDialogOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [productFieldErrors, setProductFieldErrors] = useState<Record<string, string>>({});
  const [productFormError, setProductFormError] = useState<string | null>(null);
  const [stickerCount, setStickerCount] = useState(6);

  // Product Form State
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formName, setFormName] = useState('');
  const [formUnitType, setFormUnitType] = useState<UnitType>('pcs');
  const [formAllowDecimal, setFormAllowDecimal] = useState(false);
  const [formCost, setFormCost] = useState('');
  const [formSelling, setFormSelling] = useState('');
  const [formMrp, setFormMrp] = useState('');
  const [formTaxBps, setFormTaxBps] = useState('500');
  const [formHsn, setFormHsn] = useState('1006');
  const [formBatch, setFormBatch] = useState('');
  const [formExpiryDate, setFormExpiryDate] = useState('');
  const [formBoxToUnit, setFormBoxToUnit] = useState('');
  const [stockBoxes, setStockBoxes] = useState('');
  const [stockBoxFactor, setStockBoxFactor] = useState('');
  const [formLowStockOverride, setFormLowStockOverride] = useState('');
  const [formOpeningQty, setFormOpeningQty] = useState('0');
  useUnsavedChangesWarning(productDialog.open && Boolean(formName.trim() || formSku.trim()));

  const canManage = user?.role === 'OWNER' || user?.role === 'MANAGER';

  const loadData = useCallback(async () => {
    if (!store?.id) return;
    setLoading(true);
    try {
      if (!isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
        await syncPullStore(store.id).catch(() => undefined);
      }
      const [cats, prods] = await Promise.all([
        posDb.categories.where('storeId').equals(store.id).toArray(),
        posDb.products.where('storeId').equals(store.id).toArray(),
      ]);
      setCategories(cats);
      setProducts(prods.filter((p) => p.isActive));
    } finally {
      setLoading(false);
    }
  }, [isStandalone, store?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncTick]);

  useEffect(() => {
    if (!formCategoryId && categories.length > 0) {
      setFormCategoryId(categories[0].id);
    }
  }, [categories, formCategoryId]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (lowStockOnly && p.currentStockQty > p.effectiveLowStockThreshold) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ? p.barcode.toLowerCase().includes(q) : false)
      );
    });
  }, [categoryFilter, lowStockOnly, products, search]);

  function openNewProductDialog() {
    setFormCategoryId(categories[0]?.id ?? '');
    setFormSku('');
    setFormBarcode('');
    setFormName('');
    setFormUnitType('pcs');
    setFormAllowDecimal(false);
    setFormCost('');
    setFormSelling('');
    setFormMrp('');
    setFormTaxBps('500');
    setFormHsn('1006');
    setFormBatch('');
    setFormExpiryDate('');
    setFormBoxToUnit('');
    setFormLowStockOverride('');
    setFormOpeningQty('0');
    setProductFieldErrors({});
    setProductFormError(null);
    setProductDialog({ open: true, editing: null });
  }

  function openEditProductDialog(prod: LocalProduct) {
    setFormCategoryId(prod.categoryId);
    setFormSku(prod.sku);
    setFormBarcode(prod.barcode ?? '');
    setFormName(prod.name);
    setFormUnitType(prod.unitType);
    setFormAllowDecimal(prod.allowDecimalQty);
    setFormCost((prod.costPricePaise / 100).toFixed(2));
    setFormSelling((prod.sellingPricePaise / 100).toFixed(2));
    setFormMrp((prod.mrpPaise / 100).toFixed(2));
    setFormTaxBps(String(prod.taxRateBps));
    setFormHsn(prod.hsnCode);
    setFormBatch(prod.batchNo ?? '');
    setFormExpiryDate(prod.expiryDate ? prod.expiryDate.slice(0, 10) : '');
    setFormBoxToUnit(prod.boxToUnitFactor ? String(prod.boxToUnitFactor) : '');
    setFormLowStockOverride(
      prod.lowStockThresholdOverride !== null ? String(prod.lowStockThresholdOverride) : '',
    );
    setProductFieldErrors({});
    setProductFormError(null);
    setProductDialog({ open: true, editing: prod });
  }

  const liveMarginPreview = useMemo(() => {
    try {
      const cost = toPaise(formCost || '0');
      const sell = toPaise(formSelling || '0');
      const profit = sell - cost;
      const pct = sell > 0 ? ((profit / sell) * 100).toFixed(1) : '0.0';
      return { cost, sell, profit, pct };
    } catch {
      return null;
    }
  }, [formCost, formSelling]);

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setProductFormError(null);
    if (!store?.id || !formCategoryId) {
      setProductFormError('Please select or create a category first');
      return;
    }

    let costPricePaise = 0;
    let sellingPricePaise = 0;
    let mrpPaise = 0;
    try {
      costPricePaise = toPaise(formCost || '0');
      sellingPricePaise = toPaise(formSelling || '0');
      mrpPaise = toPaise(formMrp || formSelling || '0');
    } catch {
      setProductFormError('Enter valid numeric prices in ₹');
      return;
    }

    const overrideVal = formLowStockOverride.trim()
      ? Number.parseInt(formLowStockOverride, 10)
      : null;

    const boxFactorNum = formBoxToUnit.trim() ? Number.parseInt(formBoxToUnit, 10) : null;
    const expiryIso = formExpiryDate.trim()
      ? new Date(`${formExpiryDate.trim()}T00:00:00.000Z`).toISOString()
      : null;

    const payload = {
      storeId: store.id,
      categoryId: formCategoryId,
      sku: formSku.trim().toUpperCase(),
      barcode: formBarcode.trim() || null,
      name: formName.trim(),
      unitType: formUnitType,
      allowDecimalQty: formAllowDecimal,
      boxToUnitFactor: boxFactorNum && Number.isFinite(boxFactorNum) && boxFactorNum > 1 ? boxFactorNum : null,
      costPricePaise,
      sellingPricePaise,
      mrpPaise,
      taxRateBps: Number(formTaxBps),
      hsnCode: formHsn.trim(),
      batchNo: formBatch.trim() || null,
      expiryDate: expiryIso,
      lowStockThresholdOverride: overrideVal,
    };

    const parsed = productCreateSchema.safeParse(payload);
    if (!parsed.success) {
      const errs = extractZodFieldErrors(parsed.error);
      setProductFieldErrors(errs);
      setProductFormError(Object.values(errs)[0] || 'Please fix the highlighted fields');
      return;
    }
    setProductFieldErrors({});
    setSubmitting(true);
    try {

      if (isStandalone || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const cat = categories.find((c) => c.id === formCategoryId);
        const now = new Date().toISOString();
        const id = productDialog.editing?.id ?? crypto.randomUUID();
        const opening = Number(formOpeningQty || '0');
        await posDb.products.put({
          id,
          storeId: store.id,
          categoryId: formCategoryId,
          categoryName: cat?.name ?? 'General',
          sku: formSku.trim().toUpperCase(),
          barcode: formBarcode.trim() || null,
          name: formName.trim(),
          unitType: formUnitType,
          allowDecimalQty: formAllowDecimal,
          boxToUnitFactor: payload.boxToUnitFactor,
          costPricePaise,
          sellingPricePaise,
          mrpPaise,
          taxRateBps: Number(formTaxBps),
          hsnCode: formHsn.trim(),
          batchNo: formBatch.trim() || null,
          expiryDate: expiryIso,
          lowStockThresholdOverride: overrideVal,
          effectiveLowStockThreshold: overrideVal ?? cat?.lowStockThreshold ?? 10,
          currentStockQty: productDialog.editing ? productDialog.editing.currentStockQty : opening,
          isActive: true,
          updatedAt: now,
        });
      } else if (productDialog.editing) {
        await inventoryApi.updateProduct(productDialog.editing.id, {
          categoryId: formCategoryId,
          sku: formSku.trim().toUpperCase(),
          barcode: formBarcode.trim() || null,
          name: formName.trim(),
          unitType: formUnitType,
          allowDecimalQty: formAllowDecimal,
          boxToUnitFactor: payload.boxToUnitFactor,
          costPricePaise,
          sellingPricePaise,
          mrpPaise,
          taxRateBps: Number(formTaxBps),
          hsnCode: formHsn.trim(),
          batchNo: formBatch.trim() || null,
          expiryDate: expiryIso,
          lowStockThresholdOverride: overrideVal,
        });
      } else {
        await inventoryApi.createProduct({
          storeId: store.id,
          categoryId: formCategoryId,
          sku: formSku.trim().toUpperCase(),
          barcode: formBarcode.trim() || null,
          name: formName.trim(),
          unitType: formUnitType,
          allowDecimalQty: formAllowDecimal,
          boxToUnitFactor: payload.boxToUnitFactor,
          costPricePaise,
          sellingPricePaise,
          mrpPaise,
          taxRateBps: Number(formTaxBps),
          hsnCode: formHsn.trim(),
          batchNo: formBatch.trim() || null,
          expiryDate: expiryIso,
          lowStockThresholdOverride: overrideVal,
          openingStockQty: Number(formOpeningQty || '0'),
        });
      }

      await loadData();
      toast.success(productDialog.editing ? 'Product updated' : 'Product added');
      setProductDialog({ open: false, editing: null });
    } catch (err) {
      if (err instanceof ApiError) {
        if (Object.keys(err.fieldErrors).length > 0) {
          setProductFieldErrors(err.fieldErrors);
        }
        setProductFormError(err.message);
      } else {
        setProductFormError('Unable to save product');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!store?.id) return;
    setSubmitting(true);
    try {
      const label = catName.trim();
      const threshold = catThreshold.trim() ? Number.parseInt(catThreshold, 10) : null;
      if (isStandalone) {
        await posDb.categories.put({
          id: crypto.randomUUID(),
          storeId: store.id,
          name: label,
          lowStockThreshold: threshold,
        });
      } else {
        const res = await inventoryApi.createCategory({
          storeId: store.id,
          name: label,
          lowStockThreshold: threshold,
        });
        await posDb.categories.put({
          id: res.category.id,
          storeId: store.id,
          name: res.category.name,
          lowStockThreshold: res.category.lowStockThreshold,
        });
      }
      await loadData();
      setCatName('');
      setCatDialogOpen(false);
      toast.success(`Category "${label}" created`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to create category');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLedgerSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!store?.id || !ledgerActionDialog.product) return;
    const prod = ledgerActionDialog.product;
    const numDelta = Number(deltaQty);
    if (!Number.isFinite(numDelta) || numDelta === 0) {
      toast.error('Enter a non-zero quantity');
      return;
    }
    setSubmitting(true);
    try {
      if (isStandalone) {
        await posDb.products.update(prod.id, {
          currentStockQty: Math.max(0, Number((prod.currentStockQty + numDelta).toFixed(3))),
        });
      } else {
        await inventoryApi.addLedgerEntry({
          storeId: store.id,
          productId: prod.id,
          deltaQty: deltaQty.trim(),
          reason: ledgerActionDialog.mode,
          note: ledgerNote.trim() || `${ledgerActionDialog.mode} via web`,
          ...(ledgerActionDialog.mode === 'ADJUSTMENT' ? { managerPin } : {}),
        });
      }
      toast.success('Stock ledger entry recorded');
      setLedgerActionDialog({ open: false, product: null, mode: 'PURCHASE' });
      setDeltaQty('');
      setLedgerNote('');
      setManagerPin('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Stock ledger update failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function openHistory(prod: LocalProduct) {
    setHistoryDrawer({ open: true, product: prod, loading: true, entries: [] });
    if (isStandalone) {
      setHistoryDrawer({ open: true, product: prod, loading: false, entries: [] });
      return;
    }
    try {
      const res = await inventoryApi.getLedger(prod.id);
      setHistoryDrawer({ open: true, product: prod, loading: false, entries: res.entries });
    } catch {
      setHistoryDrawer((s) => ({ ...s, loading: false }));
    }
  }

  async function handleCsvImport() {
    if (!csvText.trim()) return;
    setSubmitting(true);
    try {
      const res = await inventoryApi.importCsv(csvText);
      toast.success(`Imported ${res.importedCount} product(s)`);
      setCsvDialogOpen(false);
      setCsvText('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'CSV import failed');
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadCsvTemplate() {
    const sample = [
      'sku,barcode,name,category,unitType,costPricePaise,sellingPricePaise,mrpPaise,taxRateBps,hsnCode,openingStockQty',
      'RICE-1KG,8901234560012,Ponni Boiled Rice 1kg,Staples,kg,5200,6400,7000,500,1006,25',
      'TEA-250G,8901234560029,Filter Tea Dust 250g,Beverages,pack,9500,12000,13000,500,0902,18',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'billix-inventory-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportCsv() {
    if (products.length === 0) return;
    const headers = [
      'sku',
      'barcode',
      'name',
      'category',
      'unitType',
      'costPricePaise',
      'sellingPricePaise',
      'mrpPaise',
      'taxRateBps',
      'hsnCode',
      'currentStockQty',
    ];
    const rows = products.map((p) =>
      [
        p.sku,
        p.barcode ?? '',
        p.name,
        p.categoryName,
        p.unitType,
        p.costPricePaise,
        p.sellingPricePaise,
        p.mrpPaise,
        p.taxRateBps,
        p.hsnCode,
        p.currentStockQty,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'billix-inventory.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Toolbar matching inventory(stock)1.png */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('inv.title')}</h1>
          <p className="text-sm text-slate-500">
            Append-only StockLedger tracking • {products.length} active SKU(s)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCsvDialogOpen(true)}
            disabled={!canManage || isStandalone}
            className="h-9 rounded-xl bg-white text-xs font-semibold"
          >
            <Upload className="mr-1.5 h-3.5 w-3.5" /> Import
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="h-9 rounded-xl bg-white text-xs font-semibold"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export
          </Button>
          {canManage && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCatDialogOpen(true)}
                className="h-9 rounded-xl bg-white text-xs font-semibold"
              >
                + Category
              </Button>
              <Button
                size="sm"
                onClick={openNewProductDialog}
                className="h-9 rounded-xl bg-[#222026] px-4 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> {t('inv.addProduct')}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filters Bar matching inventory(stock).png */}
      <div className="billix-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, or barcode..."
              className="h-9 rounded-xl border-[#E4E7F1] bg-[#F5F6FA]/70 pl-9 text-xs focus-visible:bg-white"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E4E7F1] bg-[#FCFCFE] px-3 text-xs font-medium text-slate-700 focus:border-[#344ABF] focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setLowStockOnly((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              lowStockOnly
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-[#E4E7F1] bg-[#FCFCFE] text-slate-600 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Low Stock Only
          </button>
        </div>

        <div className="inline-flex rounded-xl bg-[#F5F6FA] p-1">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`rounded-lg p-1.5 transition-all ${viewMode === 'grid' ? 'bg-white text-[#222026] shadow-xs' : 'text-slate-500 hover:text-slate-700'}`}
            aria-label="Grid view"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`rounded-lg p-1.5 transition-all ${viewMode === 'table' ? 'bg-white text-[#222026] shadow-xs' : 'text-slate-500 hover:text-slate-700'}`}
            aria-label="Table view"
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Product List */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-52 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title="No products match the active filter"
          description="Try clearing your search or low-stock filter, or add your first SKU to start tracking stock."
          actionLabel={search || categoryFilter !== 'all' || lowStockOnly ? 'Reset Filters' : 'Add First Product'}
          onAction={() => {
            if (search || categoryFilter !== 'all' || lowStockOnly) {
              setSearch('');
              setCategoryFilter('all');
              setLowStockOnly(false);
            } else {
              openNewProductDialog();
            }
          }}
          className="bg-white"
        />
      ) : viewMode === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredProducts.map((prod) => {
            const isLow = prod.currentStockQty <= prod.effectiveLowStockThreshold;
            const daysToExpiry = prod.expiryDate
              ? Math.ceil((new Date(prod.expiryDate).getTime() - Date.now()) / 86_400_000)
              : null;
            return (
              <div
                key={prod.id}
                className="flex flex-col justify-between rounded-[20px] border border-[#E4E7F1] bg-[#FCFCFE] p-4 shadow-[0_2px_10px_rgba(30,28,36,0.03)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[#344ABF]/35 hover:bg-white hover:shadow-[0_8px_22px_rgba(30,28,36,0.06)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge
                        variant="secondary"
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                          prod.currentStockQty <= 0
                            ? 'bg-rose-50 text-rose-700'
                            : isLow
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-[#E9EDFC] text-[#344ABF]'
                        }`}
                      >
                        Qty: {prod.currentStockQty} {prod.unitType}
                      </Badge>
                      {daysToExpiry !== null && daysToExpiry <= 30 && (
                        <Badge
                          variant="secondary"
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            daysToExpiry <= 0
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {daysToExpiry <= 0 ? 'Expired' : `Exp ${daysToExpiry}d`}
                        </Badge>
                      )}
                    </div>
                    <span className="font-mono text-[10px] font-medium text-slate-400">
                      GST {(prod.taxRateBps / 100).toFixed(0)}%
                    </span>
                  </div>

                  <h3 className="mt-3 line-clamp-2 text-sm font-bold text-[#141418]">
                    {prod.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {prod.categoryName} • <span className="font-mono">{prod.sku}</span>
                  </p>

                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono text-lg font-bold tabular-nums text-[#141418]">
                      {formatINR(prod.sellingPricePaise)}
                    </span>
                    {prod.mrpPaise > prod.sellingPricePaise && (
                      <span className="font-mono text-xs tabular-nums text-[#9E9E9E] line-through">
                        {formatINR(prod.mrpPaise)}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">
                    Cost: {formatINR(prod.costPricePaise)} • Alert &le;{' '}
                    {prod.effectiveLowStockThreshold}
                    {prod.lowStockThresholdOverride !== null ? ' (override)' : ''}
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-4 gap-1.5 border-t border-[#EAECF3] pt-3">
                  {canManage && (
                    <Button
                      variant="outline"
                      size="sm"
                      title="Stock-In Purchase"
                      onClick={() => {
                        setDeltaQty('10');
                        setStockBoxes('');
                        setStockBoxFactor(prod.boxToUnitFactor ? String(prod.boxToUnitFactor) : '');
                        setLedgerNote('Purchase restock');
                        setLedgerActionDialog({ open: true, product: prod, mode: 'PURCHASE' });
                      }}
                      className="h-8 rounded-lg px-1.5 text-[11px]"
                    >
                      <PackagePlus className="h-3.5 w-3.5 text-emerald-600" />
                    </Button>
                  )}
                  {canManage && (
                    <Button
                      variant="outline"
                      size="sm"
                      title="PIN-Gated Stock Adjust"
                      onClick={() => {
                        setDeltaQty('-1');
                        setLedgerNote('Damaged / Audit adjustment');
                        setManagerPin('');
                        setLedgerActionDialog({ open: true, product: prod, mode: 'ADJUSTMENT' });
                      }}
                      className="h-8 rounded-lg px-1.5 text-[11px]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-amber-600" />
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    title="Stock Ledger History"
                    onClick={() => void openHistory(prod)}
                    className="h-8 rounded-lg px-1.5 text-[11px]"
                  >
                    <History className="h-3.5 w-3.5 text-[#344ABF]" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    title="Barcode Sticker"
                    onClick={() => setBarcodeDialog({ open: true, product: prod })}
                    className="h-8 rounded-lg px-1.5 text-[11px]"
                  >
                    <Barcode className="h-3.5 w-3.5 text-slate-700" />
                  </Button>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEditProductDialog(prod)}
                      className="col-span-4 mt-1 h-7 rounded-lg text-[11px] text-slate-600 hover:bg-slate-100"
                    >
                      <Edit3 className="mr-1 h-3 w-3" /> Edit Details
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="text-right">Selling</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredProducts.map((prod) => (
                <TableRow key={prod.id}>
                  <TableCell>
                    <p className="font-semibold text-slate-900">{prod.name}</p>
                    <p className="font-mono text-xs text-slate-400">
                      {prod.sku} {prod.barcode ? `• ${prod.barcode}` : ''}
                    </p>
                  </TableCell>
                  <TableCell className="text-xs">{prod.categoryName}</TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    {formatINR(prod.costPricePaise)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs font-bold">
                    {formatINR(prod.sellingPricePaise)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge
                      variant="secondary"
                      className={
                        prod.currentStockQty <= prod.effectiveLowStockThreshold
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-emerald-50 text-emerald-700'
                      }
                    >
                      {prod.currentStockQty} {prod.unitType}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => void openHistory(prod)}>
                        <History className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setBarcodeDialog({ open: true, product: prod })}
                      >
                        <Barcode className="h-4 w-4" />
                      </Button>
                      {canManage && (
                        <Button variant="ghost" size="sm" onClick={() => openEditProductDialog(prod)}>
                          <Edit3 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create / Edit Product Modal */}
      <Dialog
        open={productDialog.open}
        onOpenChange={(open) => setProductDialog((s) => ({ ...s, open }))}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {productDialog.editing ? 'Edit Product Metadata' : 'Add New Product'}
            </DialogTitle>
            <DialogDescription>
              Stock quantities are always managed via append-only StockLedger entries.
            </DialogDescription>
          </DialogHeader>
          {productFormError && <InlineAlert variant="error" message={productFormError} />}
          <form noValidate onSubmit={handleSaveProduct} className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs font-semibold text-slate-700">Product Name *</Label>
              <Input
                value={formName}
                aria-invalid={Boolean(productFieldErrors.name)}
                onChange={(e) => {
                  setFormName(e.target.value);
                  if (productFieldErrors.name) setProductFieldErrors((p) => ({ ...p, name: '' }));
                }}
                className={fieldInputClass(Boolean(productFieldErrors.name), 'rounded-xl')}
              />
              <FormFieldError error={productFieldErrors.name} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Category *</Label>
              <select
                value={formCategoryId}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-background px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <FormFieldError error={productFieldErrors.categoryId} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">SKU *</Label>
              <Input
                value={formSku}
                aria-invalid={Boolean(productFieldErrors.sku)}
                onChange={(e) => {
                  setFormSku(e.target.value.toUpperCase());
                  if (productFieldErrors.sku) setProductFieldErrors((p) => ({ ...p, sku: '' }));
                }}
                className={fieldInputClass(Boolean(productFieldErrors.sku), 'rounded-xl font-mono uppercase')}
              />
              <FormFieldError error={productFieldErrors.sku} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Barcode (EAN-13 / Code128)</Label>
              <Input
                value={formBarcode}
                onChange={(e) => setFormBarcode(e.target.value)}
                className="rounded-xl font-mono"
              />
              <FormFieldError error={productFieldErrors.barcode} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Unit &amp; Decimal</Label>
              <div className="flex gap-2">
                <select
                  value={formUnitType}
                  onChange={(e) => setFormUnitType(e.target.value as UnitType)}
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-background px-2 text-sm"
                >
                  <option value="pcs">pcs</option>
                  <option value="kg">kg</option>
                  <option value="L">L</option>
                  <option value="m">m</option>
                </select>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={formAllowDecimal}
                    onChange={(e) => setFormAllowDecimal(e.target.checked)}
                  />
                  Loose/Dec
                </label>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Cost Price (₹) *</Label>
              <Input
                type="number"
                step="0.01"
                value={formCost}
                onChange={(e) => setFormCost(e.target.value)}
                className="rounded-xl font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Selling Price (₹) *</Label>
              <Input
                type="number"
                step="0.01"
                value={formSelling}
                onChange={(e) => setFormSelling(e.target.value)}
                className="rounded-xl font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">MRP (₹) *</Label>
              <Input
                type="number"
                step="0.01"
                value={formMrp}
                onChange={(e) => setFormMrp(e.target.value)}
                className="rounded-xl font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">GST Slab</Label>
              <select
                value={formTaxBps}
                onChange={(e) => setFormTaxBps(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-background px-3 text-sm"
              >
                {GST_SLABS_BPS.map((bps) => (
                  <option key={bps} value={bps}>
                    {(bps / 100).toFixed(0)}% GST
                  </option>
                ))}
              </select>
            </div>
            {liveMarginPreview && (formCost || formSelling) && (
              <div className="flex items-center justify-between rounded-xl bg-[#F5F6FA] px-3.5 py-2 text-xs sm:col-span-2">
                <span className="font-medium text-slate-600">Live Gross Margin Preview</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    liveMarginPreview.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {liveMarginPreview.profit >= 0 ? '+' : ''}
                  {formatINR(liveMarginPreview.profit)} ({liveMarginPreview.pct}%)
                </span>
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">HSN Code *</Label>
              <Input
                value={formHsn}
                aria-invalid={Boolean(productFieldErrors.hsnCode)}
                onChange={(e) => {
                  setFormHsn(e.target.value);
                  if (productFieldErrors.hsnCode) {
                    setProductFieldErrors((p) => ({ ...p, hsnCode: '' }));
                  }
                }}
                className={fieldInputClass(Boolean(productFieldErrors.hsnCode), 'rounded-xl font-mono')}
              />
              <FormFieldError error={productFieldErrors.hsnCode} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Batch No (Optional)</Label>
              <Input
                placeholder="e.g. B-2612"
                value={formBatch}
                onChange={(e) => setFormBatch(e.target.value)}
                className="rounded-xl font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Expiry Date (Optional)</Label>
              <Input
                type="date"
                value={formExpiryDate}
                onChange={(e) => setFormExpiryDate(e.target.value)}
                className="rounded-xl font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Box-to-Unit Factor</Label>
              <Input
                type="number"
                min={2}
                placeholder="e.g. 12 pcs/box"
                value={formBoxToUnit}
                onChange={(e) => setFormBoxToUnit(e.target.value)}
                className="rounded-xl font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Low-Stock Override (Optional)</Label>
              <Input
                type="number"
                placeholder="Uses category default"
                value={formLowStockOverride}
                onChange={(e) => setFormLowStockOverride(e.target.value)}
                className="rounded-xl font-mono"
              />
            </div>
            {!productDialog.editing && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Opening Stock Qty</Label>
                <Input
                  type="number"
                  step="0.001"
                  value={formOpeningQty}
                  onChange={(e) => setFormOpeningQty(e.target.value)}
                  className="rounded-xl font-mono tabular-nums"
                />
              </div>
            )}
            <DialogFooter className="pt-2 sm:col-span-2">
              <SubmitButton
                loading={submitting}
                loadingText="Saving..."
                className="h-11 w-full rounded-xl bg-[#344ABF] text-white hover:bg-[#2a3ca6]"
              >
                {productDialog.editing ? 'Save Changes' : 'Create Product'}
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* New Category Modal */}
      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent className="sm:max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle>New Category</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateCategory} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Category Name *</Label>
              <Input required value={catName} onChange={(e) => setCatName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Default Low-Stock Threshold</Label>
              <Input
                type="number"
                value={catThreshold}
                onChange={(e) => setCatThreshold(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={submitting} className="w-full rounded-xl bg-[#222026]">
              Create Category
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Stock-In / PIN-Gated Adjustment Modal */}
      <Dialog
        open={ledgerActionDialog.open}
        onOpenChange={(open) => setLedgerActionDialog((s) => ({ ...s, open }))}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {ledgerActionDialog.mode === 'PURCHASE'
                ? 'Stock-In (Purchase)'
                : 'Stock Adjustment (Manager PIN)'}
            </DialogTitle>
            <DialogDescription>{ledgerActionDialog.product?.name}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleLedgerSubmit} className="space-y-3.5">
            {ledgerActionDialog.mode === 'PURCHASE' && (
              <div className="rounded-xl border border-[#E4E7F1] bg-[#F5F6FA] p-3">
                <p className="text-[11px] font-semibold text-slate-700">
                  Box-to-Unit Helper (Optional)
                </p>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  <Input
                    type="number"
                    min={1}
                    placeholder="Boxes"
                    value={stockBoxes}
                    onChange={(e) => {
                      const b = e.target.value;
                      setStockBoxes(b);
                      const f = Number(stockBoxFactor || '0');
                      const bNum = Number(b || '0');
                      if (bNum > 0 && f > 0) setDeltaQty(String(Number((bNum * f).toFixed(3))));
                    }}
                    className="h-8 rounded-lg bg-white text-xs font-mono"
                  />
                  <Input
                    type="number"
                    min={1}
                    placeholder="Units/Box"
                    value={stockBoxFactor}
                    onChange={(e) => {
                      const f = e.target.value;
                      setStockBoxFactor(f);
                      const fNum = Number(f || '0');
                      const bNum = Number(stockBoxes || '0');
                      if (bNum > 0 && fNum > 0) setDeltaQty(String(Number((bNum * fNum).toFixed(3))));
                    }}
                    className="h-8 rounded-lg bg-white text-xs font-mono"
                  />
                  <div className="flex items-center justify-end font-mono text-xs font-bold text-[#344ABF]">
                    = {deltaQty || '0'} {ledgerActionDialog.product?.unitType}
                  </div>
                </div>
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-xs">
                Quantity Delta ({ledgerActionDialog.mode === 'PURCHASE' ? 'positive' : '+/-'})
              </Label>
              <Input
                required
                type="number"
                step="0.001"
                value={deltaQty}
                onChange={(e) => setDeltaQty(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Reason / Note</Label>
              <Input
                required
                value={ledgerNote}
                onChange={(e) => setLedgerNote(e.target.value)}
              />
            </div>
            {ledgerActionDialog.mode === 'ADJUSTMENT' && (
              <div className="space-y-1">
                <Label className="text-xs">Manager PIN *</Label>
                <Input
                  required
                  type="password"
                  maxLength={6}
                  placeholder="4–6 digit Manager PIN"
                  value={managerPin}
                  onChange={(e) => setManagerPin(e.target.value)}
                />
              </div>
            )}
            <Button type="submit" disabled={submitting} className="w-full rounded-xl bg-[#344ABF]">
              Append StockLedger Entry
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Stock Ledger History Drawer */}
      <Sheet
        open={historyDrawer.open}
        onOpenChange={(open) => setHistoryDrawer((s) => ({ ...s, open }))}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Stock Ledger Timeline</SheetTitle>
            <p className="text-xs text-slate-500">
              {historyDrawer.product?.name} • Current:{' '}
              <span className="font-mono font-bold text-slate-900">
                {historyDrawer.product?.currentStockQty} {historyDrawer.product?.unitType}
              </span>
            </p>
          </SheetHeader>
          <div className="mt-5">
            {historyDrawer.loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : historyDrawer.entries.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">
                No server ledger entries loaded for this item.
              </p>
            ) : (
              <div className="relative space-y-4 border-l-2 border-slate-200 pl-4">
                {historyDrawer.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="relative rounded-xl border border-slate-200 bg-[#F5F6FA] p-3 text-xs"
                  >
                    <span
                      className={`absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-white ${
                        entry.deltaQty >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block rounded-full bg-[#222026] px-2 py-0.5 text-[10px] font-bold text-white">
                          {entry.reason}
                        </span>
                        <p className="mt-1 font-medium text-slate-800">
                          {entry.note || 'Ledger update'}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {new Date(entry.createdAt).toLocaleString('en-IN')} • {entry.creator.name}
                          {entry.refInvoice ? ` • ${entry.refInvoice.invoiceNumber}` : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
                          entry.deltaQty >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {entry.deltaQty >= 0 ? `+${entry.deltaQty}` : entry.deltaQty}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Printable Barcode Sticker Sheet Modal */}
      <Dialog
        open={barcodeDialog.open}
        onOpenChange={(open) => setBarcodeDialog((s) => ({ ...s, open }))}
      >
        <DialogContent className="rounded-2xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Printable Barcode Sticker Sheet</DialogTitle>
            <DialogDescription>
              Preview and print A4/thermal sticker labels for {barcodeDialog.product?.name}
            </DialogDescription>
          </DialogHeader>
          {barcodeDialog.product && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">Stickers per sheet</span>
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  {[2, 4, 6].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setStickerCount(cnt)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        stickerCount === cnt
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      {cnt}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid max-h-[380px] grid-cols-2 gap-3 overflow-y-auto rounded-2xl bg-[#F5F6FA] p-3">
                {Array.from({ length: stickerCount }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col items-center space-y-1 rounded-xl border border-dashed border-slate-300 bg-white p-3 text-center"
                  >
                    <p className="text-[10px] font-bold uppercase text-slate-500">
                      {store?.name}
                    </p>
                    <p className="line-clamp-1 text-xs font-bold text-slate-900">
                      {barcodeDialog.product!.name}
                    </p>
                    <BarcodeSvg
                      value={barcodeDialog.product!.barcode || barcodeDialog.product!.sku}
                    />
                    <p className="font-mono text-[10px] text-slate-500">
                      {barcodeDialog.product!.barcode || barcodeDialog.product!.sku}
                    </p>
                    <p className="font-mono text-xs font-bold tabular-nums text-slate-900">
                      MRP {formatINR(barcodeDialog.product!.mrpPaise)} •{' '}
                      {formatINR(barcodeDialog.product!.sellingPricePaise)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              onClick={() => window.print()}
              className="w-full rounded-xl bg-[#222026] text-white hover:bg-slate-800"
            >
              <Printer className="mr-2 h-4 w-4" /> Print {stickerCount} Sticker(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CSV Import Modal */}
      <Dialog open={csvDialogOpen} onOpenChange={setCsvDialogOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle>Import Products via CSV</DialogTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadCsvTemplate}
                className="h-7 rounded-lg text-[11px]"
              >
                <Download className="mr-1 h-3 w-3" /> Sample CSV
              </Button>
            </div>
            <DialogDescription>
              Required headers: sku, name, category, sellingPricePaise, costPricePaise, hsnCode
            </DialogDescription>
          </DialogHeader>
          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="sku,name,category,costPricePaise,sellingPricePaise,hsnCode,openingStockQty"
            className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
          />
          <DialogFooter>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void handleCsvImport()}
              className="w-full rounded-xl bg-[#344ABF]"
            >
              Import CSV Rows
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white" />}>
      <InventoryContent />
    </Suspense>
  );
}
