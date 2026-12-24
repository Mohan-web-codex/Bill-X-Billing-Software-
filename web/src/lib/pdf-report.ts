'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatINR } from '@billix/shared';
import type { AnalyticsOverviewResponse } from './api';

function pdfMoney(paise: number): string {
  return `Rs. ${formatINR(paise, { symbol: false })}`;
}

export function exportAnalyticsPdf(params: {
  storeName: string;
  storeAddress?: string;
  gstin?: string | null;
  analytics: AnalyticsOverviewResponse;
}) {
  const { storeName, storeAddress, gstin, analytics } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(34, 32, 38);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(storeName, 14, 15);
  doc.setFontSize(9.5);
  doc.setTextColor(219, 211, 245);
  doc.text(
    `Analytics Report • Period: ${analytics.period.label}${gstin ? ` • GSTIN: ${gstin}` : ''}`,
    14,
    22,
  );
  if (storeAddress) {
    doc.setFontSize(8.5);
    doc.setTextColor(200, 200, 210);
    doc.text(storeAddress.slice(0, 95), 14, 28);
  }

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(12);
  doc.text('Executive KPI Summary', 14, 44);

  autoTable(doc, {
    startY: 48,
    head: [['Metric', 'Value', 'Notes']],
    body: [
      ['Monthly / Period Sales', pdfMoney(analytics.kpis.totalSalesPaise), 'Net of credit notes'],
      [
        'Gross Profit & Margin',
        `${pdfMoney(analytics.kpis.grossProfitPaise)} (${analytics.kpis.grossMarginPct}%)`,
        'Snapshotted COGS basis',
      ],
      ['Total Orders', String(analytics.kpis.totalOrders), 'Completed & partial-return bills'],
      ['Average Order Value', pdfMoney(analytics.kpis.averageOrderValuePaise), 'Per non-voided invoice'],
      [
        'Cash Tender',
        pdfMoney(analytics.paymentSplit.cashPaise),
        `${analytics.paymentSplit.cashCount} order(s)`,
      ],
      [
        'QR (Online) Tender',
        pdfMoney(analytics.paymentSplit.qrPaise),
        `${analytics.paymentSplit.qrCount} order(s)`,
      ],
      ['Low-Stock Items', String(analytics.kpis.lowStockCount), 'Active SKU threshold alerts'],
    ],
    headStyles: { fillColor: [52, 74, 191] },
    styles: { fontSize: 9 },
  });

  const afterKpiY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 115;

  doc.setFontSize(12);
  doc.text('Top Purchased Products', 14, afterKpiY + 10);

  autoTable(doc, {
    startY: afterKpiY + 14,
    head: [['Product', 'SKU', 'Qty Sold', 'Revenue', 'Profit']],
    body:
      analytics.mostPurchased.length > 0
        ? analytics.mostPurchased.slice(0, 12).map((p) => [
            p.name,
            p.sku,
            String(p.qtySold),
            pdfMoney(p.revenuePaise),
            pdfMoney(p.profitPaise),
          ])
        : [['No sales in selected period', '-', '0', 'Rs. 0.00', 'Rs. 0.00']],
    headStyles: { fillColor: [34, 32, 38] },
    styles: { fontSize: 8.5 },
  });

  const afterTopY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180;
  if (analytics.lowStockItems.length > 0) {
    doc.setFontSize(12);
    doc.text('Low-Stock & Dead Stock Summary', 14, afterTopY + 10);
    autoTable(doc, {
      startY: afterTopY + 14,
      head: [['Product', 'Category', 'Current Stock', 'Threshold']],
      body: analytics.lowStockItems.slice(0, 10).map((item) => [
        item.name,
        item.categoryName,
        String(item.currentStockQty),
        String(item.threshold),
      ]),
      headStyles: { fillColor: [180, 83, 9] },
      styles: { fontSize: 8.5 },
    });
  }

  const safeLabel = analytics.period.label.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`billix-analytics-${safeLabel}.pdf`);
}
