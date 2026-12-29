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
  const widthClass =
    settings.billPaperWidth === '58mm'
      ? 'max-w-[235px] thermal-receipt-58'
      : 'max-w-[315px] thermal-receipt-80';

  return (
    <div
      className={`mx-auto w-full ${widthClass} rounded-xl border border-dashed border-slate-300 bg-white p-4 font-mono text-[11px] leading-relaxed text-slate-900 shadow-sm tabular-nums`}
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
  const fontSize = paperWidth === '58mm' ? '10px' : '11px';

  const rowsHtml = invoice.items
    .map(
      (it) => `
      <tr>
        <td style="padding-right:4px">${escapeHtml(it.itemNameSnapshot)}${showSku && it.skuSnapshot ? `<br/><small style="color:#555">${escapeHtml(it.skuSnapshot)}</small>` : ''}</td>
        <td style="text-align:right;font-variant-numeric:tabular-nums">${escapeHtml(String(it.quantity))}</td>
        <td style="text-align:right;font-variant-numeric:tabular-nums">${escapeHtml(formatINR(it.lineTotalPaise))}</td>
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
    @media print {
      html, body { width: ${mmWidth}; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
    body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; width: ${mmWidth}; margin: 0 auto; padding: 6px; font-size: ${fontSize}; color: #000; font-variant-numeric: tabular-nums; }
    .center { text-align: center; }
    .line { border-top: 1px dashed #333; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; font-size: ${paperWidth === '58mm' ? '9.5px' : '10.5px'}; }
    th, td { padding: 2px 0; vertical-align: top; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    .tot { font-weight: bold; font-size: ${paperWidth === '58mm' ? '12px' : '13px'}; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="center">
    <div style="font-size:${paperWidth === '58mm' ? '13px' : '14px'};font-weight:bold">${escapeHtml(store.name)}</div>
    ${headerText ? `<div>${escapeHtml(headerText)}</div>` : ''}
    <div style="font-size:9.5px">${escapeHtml(store.address)}</div>
    <div style="font-size:9.5px">Ph: ${escapeHtml(store.phone)}</div>
    ${showGstin && store.gstin ? `<div style="font-size:9.5px;font-weight:bold">GSTIN: ${escapeHtml(store.gstin)}</div>` : ''}
  </div>
  <div class="line"></div>
  <div class="center" style="font-weight:bold">${escapeHtml(tBill('receipt.taxInvoice'))}</div>
  <div class="row"><span>${escapeHtml(tBill('receipt.billNo'))}:</span><b>${escapeHtml(invoice.invoiceNumber)}</b></div>
  <div class="row"><span>${escapeHtml(tBill('receipt.date'))}:</span><span>${escapeHtml(new Date(invoice.createdAt).toLocaleString('en-IN'))}</span></div>
  <div class="row"><span>${escapeHtml(tBill('receipt.paymentMode'))}:</span><b>${escapeHtml(invoice.paymentMode)}</b></div>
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
  <div class="row"><span>${escapeHtml(tBill('receipt.subtotal'))}</span><span>${escapeHtml(formatINR(invoice.subtotalPaise))}</span></div>
  <div class="row"><span>${escapeHtml(tBill('receipt.gst'))}</span><span>${escapeHtml(formatINR(invoice.taxPaise))}</span></div>
  ${invoice.discountPaise > 0 ? `<div class="row"><span>${escapeHtml(tBill('receipt.discount'))}</span><span>-${escapeHtml(formatINR(invoice.discountPaise))}</span></div>` : ''}
  <div class="line"></div>
  <div class="tot"><span>${escapeHtml(tBill('receipt.total'))}</span><span>${escapeHtml(formatINR(invoice.totalPaise))}</span></div>
  <div class="line"></div>
  <div class="center" style="font-size:9.5px">${escapeHtml(footerText || tBill('receipt.thankYou'))}</div>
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
