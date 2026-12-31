import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addPaise,
  buildEscPosReceiptBytes,
  buildUpiUri,
  calculateCartTotals,
  calculateLineTax,
  createInvoiceSchema,
  formatBilingualReceipt,
  formatINR,
  formatInvoiceNumber,
  getIndianFiscalYearShort,
  isValidHsnOrSac,
  multiplyPaiseByQty,
  paiseToRupeeString,
  printerDeviceCreateSchema,
  productCreateSchema,
  receiptTemplateCreateSchema,
  storeOnboardingSchema,
  toPaise,
} from '../index';

describe('integer-paise money utilities', () => {
  it('converts rupee strings accurately without float drift', () => {
    assert.equal(toPaise('19.99'), 1999);
    assert.equal(toPaise('0.1'), 10);
    assert.equal(toPaise('1000'), 100000);
    assert.equal(paiseToRupeeString(1999), '19.99');
  });

  it('multiplies integer paise by fractional kg/L quantities exactly', () => {
    // 1.250 kg at ₹85.00/kg = 10625 paise (₹106.25)
    assert.equal(multiplyPaiseByQty(8500, '1.25'), 10625);
    // 0.333 kg at ₹100.00/kg = 3330 paise (₹33.30)
    assert.equal(multiplyPaiseByQty(10000, '0.333'), 3330);
    assert.equal(addPaise(10625, 3330), 13955);
  });

  it('formats INR with Indian digit grouping', () => {
    assert.equal(formatINR(12345678), '₹1,23,456.78');
    assert.equal(formatINR(500), '₹5.00');
  });
});

describe('GST tax & cart engine', () => {
  it('preserves exact total = base + tax in INCLUSIVE mode with CGST/SGST split', () => {
    const line = calculateLineTax({
      unitPricePaise: 10000, // ₹100.00 inclusive of 18% GST
      quantity: 1,
      taxRateBps: 1800,
      taxMode: 'INCLUSIVE',
      supplyType: 'INTRA_STATE',
    });

    assert.equal(line.lineTotalPaise, 10000);
    assert.equal(line.basePaise + line.taxPaise, line.lineTotalPaise);
    assert.equal(line.cgstPaise + line.sgstPaise, line.taxPaise);
    assert.equal(line.igstPaise, 0);
  });

  it('computes IGST in EXCLUSIVE inter-state mode', () => {
    const line = calculateLineTax({
      unitPricePaise: 20000,
      quantity: 2,
      taxRateBps: 1200,
      taxMode: 'EXCLUSIVE',
      supplyType: 'INTER_STATE',
    });

    assert.equal(line.basePaise, 40000);
    assert.equal(line.taxPaise, 4800);
    assert.equal(line.igstPaise, 4800);
    assert.equal(line.cgstPaise, 0);
    assert.equal(line.sgstPaise, 0);
    assert.equal(line.lineTotalPaise, 44800);
  });

  it('aggregates cart totals & slabs strictly with CASH or QR_ONLINE', () => {
    const result = calculateCartTotals({
      taxMode: 'INCLUSIVE',
      paymentMode: 'QR_ONLINE',
      cartDiscountPaise: 500,
      items: [
        {
          productId: '11111111-1111-4111-8111-111111111111',
          name: 'Basmati Rice 1kg',
          sku: 'RICE-1KG',
          hsnCode: '1006',
          unitPricePaise: 12000,
          quantity: 2,
          taxRateBps: 500,
        },
        {
          productId: '22222222-2222-4222-8222-222222222222',
          name: 'Tata Tea Gold 250g',
          sku: 'TEA-250G',
          hsnCode: '0902',
          unitPricePaise: 15000,
          quantity: 1,
          taxRateBps: 500,
        },
      ],
    });

    assert.equal(result.totalPaise, 38500);
    assert.equal(result.discountPaise, 500);
    assert.equal(result.gstSlabs.length, 1);
    assert.equal(isValidHsnOrSac('100630'), true);
  });
});

describe('invoice formatter, UPI URI & Zod schemas', () => {
  it('formats terminal-prefixed invoice numbers and Indian FY', () => {
    assert.equal(getIndianFiscalYearShort(new Date('2026-04-01T00:00:00Z')), '26');
    assert.equal(getIndianFiscalYearShort(new Date('2027-01-15T00:00:00Z')), '26');
    assert.equal(
      formatInvoiceNumber({ terminalCode: 'W1', fiscalYearShort: '26', sequence: 1 }),
      'W1-26-0001',
    );
    assert.equal(
      formatInvoiceNumber({ terminalCode: 'M1', fiscalYearShort: '26', sequence: 42 }),
      'M1-26-0042',
    );
  });

  it('builds valid UPI URI from integer paise', () => {
    const uri = buildUpiUri({
      vpa: 'billix@upi',
      payeeName: 'Billix Super Mart',
      amountPaise: 38550,
      invoiceNumber: 'W1-26-0001',
    });
    assert.ok(uri.startsWith('upi://pay?'));
    const parsed = new URL(uri);
    assert.equal(parsed.searchParams.get('pa'), 'billix@upi');
    assert.equal(parsed.searchParams.get('am'), '385.50');
    assert.equal(parsed.searchParams.get('cu'), 'INR');
  });

  it('rejects unsupported payment modes in createInvoiceSchema', () => {
    const invalid = createInvoiceSchema.safeParse({
      storeId: '11111111-1111-4111-8111-111111111111',
      terminalId: '22222222-2222-4222-8222-222222222222',
      idempotencyKey: 'idem-key-123456',
      paymentMode: 'SPLIT',
      items: [
        {
          productId: '33333333-3333-4333-8333-333333333333',
          quantity: 1,
        },
      ],
    });
    assert.equal(invalid.success, false);
  });

  it('coerces blank optional fields and normalizes Indian phone formats in storeOnboardingSchema', () => {
    const valid = storeOnboardingSchema.safeParse({
      name: 'Sri Murugan Traders',
      address: '12 Main Rd',
      phone: '98765 43210',
      upiVpa: 'murugan@okaxis',
      gstin: '   ',
    });
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(valid.data.phone, '+919876543210');
      assert.equal(valid.data.gstin, undefined);
    }

    const withLeadingZero = storeOnboardingSchema.safeParse({
      name: 'Sri Murugan Traders',
      address: '12 Main Rd',
      phone: '09876543210',
      upiVpa: 'murugan@okaxis',
      gstin: '',
    });
    assert.equal(withLeadingZero.success, true);
    if (withLeadingZero.success) {
      assert.equal(withLeadingZero.data.phone, '+919876543210');
    }
  });

  it('rejects 9-digit phone, invalid UPI ID, and invalid GSTIN with readable messages', () => {
    const invalid = storeOnboardingSchema.safeParse({
      name: 'Shop',
      address: '123 Street',
      phone: '123456789',
      upiVpa: 'invalid-upi',
      gstin: 'BADGST',
    });
    assert.equal(invalid.success, false);
    if (!invalid.success) {
      const msgMap = Object.fromEntries(invalid.error.issues.map((i) => [i.path.join('.'), i.message]));
      assert.equal(msgMap.phone, 'Enter a valid 10-digit mobile number starting with 6–9');
      assert.equal(msgMap.upiVpa, 'Enter a valid UPI ID like shop@upi');
      assert.equal(msgMap.gstin, 'GSTIN must be 15 characters (e.g. 33AABCU9603R1ZM)');
    }
  });

  it('coerces blank optional barcode and hsnCode cleanly in productCreateSchema', () => {
    const parsed = productCreateSchema.safeParse({
      storeId: '11111111-1111-4111-8111-111111111111',
      categoryId: '22222222-2222-4222-8222-222222222222',
      sku: 'RICE-1KG',
      barcode: '   ',
      name: 'Basmati Rice',
      costPricePaise: 10000,
      sellingPricePaise: 12000,
      mrpPaise: 13000,
      taxRateBps: 500,
      hsnCode: '',
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.barcode, undefined);
      assert.equal(parsed.data.hsnCode, '1006');
    }
  });

  it('maintains exact paise invariants on odd GST rounding and builds fractional UPI URIs', () => {
    const oddInclusive = calculateLineTax({
      unitPricePaise: 101,
      quantity: '1.333',
      taxRateBps: 500,
      taxMode: 'INCLUSIVE',
      supplyType: 'INTRA_STATE',
    });
    assert.equal(oddInclusive.basePaise + oddInclusive.taxPaise, oddInclusive.lineTotalPaise);
    assert.equal(oddInclusive.cgstPaise + oddInclusive.sgstPaise, oddInclusive.taxPaise);

    const uri = buildUpiUri({
      vpa: 'shop@upi',
      payeeName: 'Shop & Co',
      amountPaise: 50,
    });
    const parsed = new URL(uri);
    assert.equal(parsed.searchParams.get('am'), '0.50');
    assert.equal(parsed.searchParams.get('tn'), 'Billix POS Payment');
  });

  it('formats bilingual English & Tamil 58mm/80mm receipts and generates valid ESC/POS bytes', () => {
    const receiptTa = formatBilingualReceipt({
      store: {
        name: 'Sri Murugan Mart',
        address: '12 Anna Salai, Chennai',
        phone: '+919876543210',
        gstin: '33AABCU9603R1ZM',
        upiVpa: 'murugan@okaxis',
      },
      template: {
        language: 'ta',
        paperWidth: '58mm',
        headerTitle: 'ஸ்ரீ முருகன் மார்ட்',
        subHeader: 'சில்லறை வரி ரசீது',
        showGstin: true,
        showHsn: true,
        showTaxBreakup: true,
        showUpiQr: true,
        footerText: 'நன்றி! மீண்டும் வருக!',
      },
      invoice: {
        invoiceNumber: 'W1-26-0009',
        createdAt: '2026-12-30T10:15:00.000Z',
        paymentMode: 'QR_ONLINE',
        subtotalPaise: 12857,
        taxPaise: 643,
        discountPaise: 0,
        totalPaise: 13500,
        items: [
          {
            itemNameSnapshot: 'Basmati Rice 1kg',
            skuSnapshot: 'RICE-1KG',
            hsnCode: '1006',
            quantity: 1,
            unitPricePaiseSnapshot: 13500,
            lineTotalPaise: 13500,
          },
        ],
      },
    });
    assert.equal(receiptTa.language, 'ta');
    assert.equal(receiptTa.paperWidth, '58mm');
    assert.equal(receiptTa.labels.taxInvoice, 'வரி ரசீது');
    assert.ok(receiptTa.upiUri?.startsWith('upi://pay?'));
    assert.equal(receiptTa.itemRows[0]?.hsn, '1006');

    const escPosBytes = buildEscPosReceiptBytes(receiptTa, {
      autoCut: true,
      openCashDrawer: true,
    });
    assert.equal(escPosBytes[0], 0x1b);
    assert.equal(escPosBytes[1], 0x40); // ESC @ init
    assert.ok(escPosBytes.length > 80);
    // Contains drawer kick ESC p (0x1b, 0x70) and paper cut GS V (0x1d, 0x56)
    const hexStr = Buffer.from(escPosBytes).toString('hex');
    assert.ok(hexStr.includes('1b70'), 'expected ESC p cash drawer command');
    assert.ok(hexStr.includes('1d56'), 'expected GS V auto-cut command');
  });

  it('validates PrinterDevice & ReceiptTemplate schemas (en/ta only, USB/LAN/BT/WiFi)', () => {
    const validLan = printerDeviceCreateSchema.safeParse({
      name: 'Counter LAN 80mm',
      connectionType: 'WIRED_LAN',
      paperWidth: '80mm',
      address: '192.168.1.25',
      port: 9100,
    });
    assert.equal(validLan.success, true);

    const invalidPort = printerDeviceCreateSchema.safeParse({
      name: 'Bad Printer',
      connectionType: 'WIFI',
      paperWidth: '58mm',
      port: 70000,
    });
    assert.equal(invalidPort.success, false);

    const validTaTemplate = receiptTemplateCreateSchema.safeParse({
      name: 'Tamil Thermal 58mm',
      language: 'ta',
      paperWidth: '58mm',
      headerTitle: 'தமிழ் பில்',
    });
    assert.equal(validTaTemplate.success, true);

    const invalidLang = receiptTemplateCreateSchema.safeParse({
      name: 'Unsupported Hindi',
      language: 'hi',
      paperWidth: '80mm',
      headerTitle: 'Store',
    });
    assert.equal(invalidLang.success, false);
  });
});
