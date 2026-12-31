'use client';

import { formatINR } from '@billix/shared';
import type { AnalyticsOverviewResponse } from './api';

function pdfMoney(paise: number): string {
  return `Rs. ${formatINR(paise, { symbol: false })}`;
}

export async function exportAnalyticsPdf(params: {
  storeName: string;
  storeAddress?: string;
  gstin?: string | null;
  analytics: AnalyticsOverviewResponse;
}) {
  const { storeName, storeAddress, gstin, analytics } = params;
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(34, 32, 38);
  doc.rect(0, 0, 210, 36, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text(storeName, 14, 14);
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
    doc.text(storeAddress.slice(0, 95), 14, 29);
  }
  doc.setFontSize(8);
  doc.setTextColor(180, 180, 195);
  doc.text(`Generated ${new Date().toLocaleDateString('en-IN')}`, 196, 14, { align: 'right' });

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(12);
  doc.text('Executive KPI Summary', 14, 46);

  autoTable(doc, {
    startY: 50,
    margin: { left: 14, right: 14 },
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
    styles: { fontSize: 9, cellPadding: 2.5, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: 'bold' },
      1: { cellWidth: 58 },
      2: { cellWidth: 69 },
    },
  });

  const afterKpiY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;

  doc.setFontSize(12);
  doc.text('Top Purchased Products', 14, afterKpiY + 10);

  autoTable(doc, {
    startY: afterKpiY + 14,
    margin: { left: 14, right: 14 },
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
    styles: { fontSize: 8.5, cellPadding: 2.2, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 64 },
      1: { cellWidth: 34 },
      2: { cellWidth: 20, halign: 'right' },
      3: { cellWidth: 32, halign: 'right' },
      4: { cellWidth: 32, halign: 'right' },
    },
  });

  const afterTopY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 185;
  if (analytics.lowStockItems.length > 0) {
    const startLowY = afterTopY > 240 ? 20 : afterTopY + 10;
    if (afterTopY > 240) {
      doc.addPage();
    }
    doc.setFontSize(12);
    doc.text('Low-Stock & Reorder Summary', 14, startLowY);
    autoTable(doc, {
      startY: startLowY + 4,
      margin: { left: 14, right: 14 },
      head: [['Product', 'Category', 'Current Stock', 'Threshold']],
      body: analytics.lowStockItems.slice(0, 12).map((item) => [
        item.name,
        item.categoryName,
        String(item.currentStockQty),
        String(item.threshold),
      ]),
      headStyles: { fillColor: [180, 83, 9] },
      styles: { fontSize: 8.5, cellPadding: 2.2, overflow: 'linebreak' },
      columnStyles: {
        0: { cellWidth: 74 },
        1: { cellWidth: 50 },
        2: { cellWidth: 30, halign: 'right' },
        3: { cellWidth: 28, halign: 'right' },
      },
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Bill-X (Billix) Executive Analytics • Cash vs QR Two-Mode POS • Page ${i} of ${pageCount}`,
      14,
      290,
    );
  }

  const safeLabel = analytics.period.label.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`billix-analytics-${safeLabel}.pdf`);
}
