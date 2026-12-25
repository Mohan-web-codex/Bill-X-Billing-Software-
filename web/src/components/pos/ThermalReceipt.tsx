'use client';

import React from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatINR, type BillPaperWidth, type PaymentMode } from '@billix/shared';
import type { StoreDTO, StoreSettingsDTO } from '@/lib/api';

export interface PrintableInvoiceData {
  invoiceNumber: string;
  createdAt: string;
  paymentMode: PaymentMode;
  status?: string;
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
  customerName?: string | null;
  items: Array<{
    itemNameSnapshot: string;
    skuSnapshot?: string;
    quantity: number | string;
    unitPricePaiseSnapshot: number;
    taxRateBpsSnapshot?: number;
    lineTotalPaise: number;
  }>;
}

export function ThermalReceiptPreview({
  invoice,
  store,
  settings,
  tBill,
}: {
  invoice: PrintableInvoiceData;
  store: Pick<StoreDTO, 'name' | 'address' | 'phone' | 'gstin' | 'logoUrl'>;
  settings: Pick<
    StoreSettingsDTO,
    'billPaperWidth' | 'billHeaderText' | 'billFooterText' | 'showLogo' | 'showGstin' | 'showSku'
  >;
  tBill: (key: string) => string;
}) {
  const widthClass = settings.billPaperWidth === '58mm' ? 'max-w-[230px]' : 'max-w-[310px]';

  return (
    <div
      className={`mx-auto w-full ${widthClass} rounded-xl border border-dashed border-slate-300 bg-white p-4 font-mono text-[11px] leading-relaxed text-slate-900 shadow-sm`}
    >
      <div className="space-y-0.5 border-b border-dashed border-slate-300 pb-2.5 text-center">
        {settings.showLogo && store.logoUrl && (
          <img
            src={store.logoUrl}
            alt={store.name}
            className="mx-auto mb-1 h-10 w-10 rounded object-contain"
          />
        )}
        <p className="text-sm font-bold tracking-tight">{store.name}</p>
        {settings.billHeaderText && (
          <p className="text-[10px] font-semibold uppercase text-slate-600">
            {settings.billHeaderText}
          </p>
        )}
        <p className="text-[10px] text-slate-600">{store.address}</p>
        <p className="text-[10px] text-slate-600">Ph: {store.phone}</p>
        {settings.showGstin && store.gstin && (
          <p className="text-[10px] font-semibold">GSTIN: {store.gstin}</p>
        )}
      </div>

      <div className="my-2 space-y-0.5 border-b border-dashed border-slate-300 pb-2 text-[10px]">
        <p className="text-center font-bold">{tBill('receipt.taxInvoice')}</p>
        <div className="flex justify-between">
          <span>{tBill('receipt.billNo')}:</span>
          <span className="font-bold">{invoice.invoiceNumber}</span>
        </div>
        <div className="flex justify-between">
          <span>{tBill('receipt.date')}:</span>
          <span>{new Date(invoice.createdAt).toLocaleString('en-IN')}</span>
        </div>
        <div className="flex justify-between">
          <span>{tBill('receipt.paymentMode')}:</span>
          <span className="font-bold">{invoice.paymentMode}</span>
        </div>
        {invoice.customerName && (
          <div className="flex justify-between">
            <span>Customer:</span>
            <span>{invoice.customerName}</span>
          </div>
        )}
      </div>

      <div className="border-b border-dashed border-slate-300 pb-2">
        <div className="grid grid-cols-12 border-b border-slate-200 pb-1 text-[10px] font-bold">
          <span className="col-span-6">{tBill('receipt.item')}</span>
          <span className="col-span-2 text-right">{tBill('receipt.qty')}</span>
          <span className="col-span-4 text-right">{tBill('receipt.amount')}</span>
        </div>
        <div className="mt-1 space-y-1">
          {invoice.items.map((item, idx) => (
            <div key={`${item.itemNameSnapshot}-${idx}`}>
              <div className="grid grid-cols-12 text-[10px]">
                <span className="col-span-6 truncate font-medium">{item.itemNameSnapshot}</span>
                <span className="col-span-2 text-right">{item.quantity}</span>
                <span className="col-span-4 text-right">{formatINR(item.lineTotalPaise)}</span>
              </div>
              {settings.showSku && item.skuSnapshot && (
                <p className="text-[9px] text-slate-500">SKU: {item.skuSnapshot}</p>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-2 space-y-0.5 text-[10px]">
        <div className="flex justify-between">
          <span>{tBill('receipt.subtotal')}</span>
          <span>{formatINR(invoice.subtotalPaise)}</span>
        </div>
        <div className="flex justify-between">
          <span>{tBill('receipt.gst')}</span>
          <span>{formatINR(invoice.taxPaise)}</span>
        </div>
        {invoice.discountPaise > 0 && (
          <div className="flex justify-between">
            <span>{tBill('receipt.discount')}</span>
            <span>-{formatINR(invoice.discountPaise)}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-dashed border-slate-300 pt-1 text-xs font-bold">
          <span>{tBill('receipt.total')}</span>
          <span>{formatINR(invoice.totalPaise)}</span>
        </div>
      </div>

      <p className="mt-3 border-t border-dashed border-slate-300 pt-2 text-center text-[10px] text-slate-600">
        {settings.billFooterText || tBill('receipt.thankYou')}
      </p>
    </div>
  );
}

export function printThermalReceipt(params: {
  invoice: PrintableInvoiceData;
  store: Pick<StoreDTO, 'name' | 'address' | 'phone' | 'gstin'>;
  paperWidth: BillPaperWidth;
  headerText: string;
  footerText: string;
  showGstin: boolean;
  showSku: boolean;
  tBill: (key: string) => string;
}) {
  if (typeof window === 'undefined') return;
  const { invoice, store, paperWidth, headerText, footerText, showGstin, showSku, tBill } = params;
  const mmWidth = paperWidth === '58mm' ? '58mm' : '80mm';

  const rowsHtml = invoice.items
    .map(
      (it) => `
      <tr>
        <td>${escapeHtml(it.itemNameSnapshot)}${showSku && it.skuSnapshot ? `<br/><small>${escapeHtml(it.skuSnapshot)}</small>` : ''}</td>
        <td style="text-align:right">${escapeHtml(String(it.quantity))}</td>
        <td style="text-align:right">${escapeHtml(formatINR(it.lineTotalPaise))}</td>
      </tr>`,
    )
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(invoice.invoiceNumber)}</title>
  <style>
    @page { size: ${mmWidth} auto; margin: 2mm; }
    body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; width: ${mmWidth}; margin: 0 auto; padding: 6px; font-size: 11px; color: #000; }
    .center { text-align: center; }
    .line { border-top: 1px dashed #333; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th, td { padding: 2px 0; vertical-align: top; }
    .tot { font-weight: bold; font-size: 13px; }
  </style>
</head>
<body>
  <div class="center">
    <div style="font-size:14px;font-weight:bold">${escapeHtml(store.name)}</div>
    ${headerText ? `<div>${escapeHtml(headerText)}</div>` : ''}
    <div style="font-size:10px">${escapeHtml(store.address)}</div>
    <div style="font-size:10px">Ph: ${escapeHtml(store.phone)}</div>
    ${showGstin && store.gstin ? `<div style="font-size:10px">GSTIN: ${escapeHtml(store.gstin)}</div>` : ''}
  </div>
  <div class="line"></div>
  <div class="center" style="font-weight:bold">${escapeHtml(tBill('receipt.taxInvoice'))}</div>
  <div>${escapeHtml(tBill('receipt.billNo'))}: <b>${escapeHtml(invoice.invoiceNumber)}</b></div>
  <div>${escapeHtml(tBill('receipt.date'))}: ${escapeHtml(new Date(invoice.createdAt).toLocaleString('en-IN'))}</div>
  <div>${escapeHtml(tBill('receipt.paymentMode'))}: <b>${escapeHtml(invoice.paymentMode)}</b></div>
  <div class="line"></div>
  <table>
    <thead>
      <tr>
        <th style="text-align:left">${escapeHtml(tBill('receipt.item'))}</th>
        <th style="text-align:right">${escapeHtml(tBill('receipt.qty'))}</th>
        <th style="text-align:right">${escapeHtml(tBill('receipt.amount'))}</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="line"></div>
  <div>${escapeHtml(tBill('receipt.subtotal'))}: <span style="float:right">${escapeHtml(formatINR(invoice.subtotalPaise))}</span></div>
  <div>${escapeHtml(tBill('receipt.gst'))}: <span style="float:right">${escapeHtml(formatINR(invoice.taxPaise))}</span></div>
  ${invoice.discountPaise > 0 ? `<div>${escapeHtml(tBill('receipt.discount'))}: <span style="float:right">-${escapeHtml(formatINR(invoice.discountPaise))}</span></div>` : ''}
  <div class="line"></div>
  <div class="tot">${escapeHtml(tBill('receipt.total'))}: <span style="float:right">${escapeHtml(formatINR(invoice.totalPaise))}</span></div>
  <div class="line"></div>
  <div class="center" style="font-size:10px">${escapeHtml(footerText || tBill('receipt.thankYou'))}</div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=420,height=640');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 200);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadInvoicePdf(
  invoice: PrintableInvoiceData,
  store: Pick<StoreDTO, 'name' | 'address' | 'phone' | 'gstin'>,
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFontSize(16);
  doc.text(store.name, 14, 18);
  doc.setFontSize(9.5);
  doc.text(store.address, 14, 24);
  doc.text(`Ph: ${store.phone}${store.gstin ? ` • GSTIN: ${store.gstin}` : ''}`, 14, 29);

  doc.setFontSize(12);
  doc.text(`Tax Invoice: ${invoice.invoiceNumber}`, 14, 40);
  doc.setFontSize(9.5);
  doc.text(
    `Date: ${new Date(invoice.createdAt).toLocaleString('en-IN')} • Mode: ${invoice.paymentMode}`,
    14,
    46,
  );

  autoTable(doc, {
    startY: 52,
    head: [['Item', 'Qty', 'Rate', 'Amount']],
    body: invoice.items.map((it) => [
      it.itemNameSnapshot,
      String(it.quantity),
      `Rs. ${formatINR(it.unitPricePaiseSnapshot, { symbol: false })}`,
      `Rs. ${formatINR(it.lineTotalPaise, { symbol: false })}`,
    ]),
    headStyles: { fillColor: [34, 32, 38] },
  });

  const endY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;
  doc.setFontSize(10);
  doc.text(`Subtotal: Rs. ${formatINR(invoice.subtotalPaise, { symbol: false })}`, 140, endY + 10);
  doc.text(`GST Tax: Rs. ${formatINR(invoice.taxPaise, { symbol: false })}`, 140, endY + 16);
  if (invoice.discountPaise > 0) {
    doc.text(`Discount: -Rs. ${formatINR(invoice.discountPaise, { symbol: false })}`, 140, endY + 22);
  }
  doc.setFontSize(12);
  doc.text(`Total: Rs. ${formatINR(invoice.totalPaise, { symbol: false })}`, 140, endY + 30);

  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export function buildWhatsAppShareUrl(
  invoice: PrintableInvoiceData,
  store: Pick<StoreDTO, 'name'>,
): string {
  const lines = [
    `*${store.name}* — Invoice ${invoice.invoiceNumber}`,
    `Date: ${new Date(invoice.createdAt).toLocaleString('en-IN')}`,
    `Payment: ${invoice.paymentMode}`,
    '',
    ...invoice.items.map(
      (it) => `• ${it.itemNameSnapshot} × ${it.quantity} = ${formatINR(it.lineTotalPaise)}`,
    ),
    '',
    `*Grand Total: ${formatINR(invoice.totalPaise)}*`,
    'Thank you for shopping with us!',
  ];
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}
