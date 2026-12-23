import { addPaise, assertNonNegativePaise, subtractPaise } from './money';
import { calculateLineTax, type LineTaxResult } from './tax';
import type { GstSupplyType, Paise, PaymentMode, TaxMode } from './types';

export interface CartLineInput {
  productId: string;
  name: string;
  sku: string;
  hsnCode: string;
  unitPricePaise: Paise;
  quantity: string | number;
  taxRateBps: number;
  lineDiscountPaise?: Paise;
}

export interface CalculatedCartLine extends LineTaxResult {
  productId: string;
  name: string;
  sku: string;
  hsnCode: string;
  unitPricePaise: Paise;
  quantity: string | number;
}

export interface GstSlabSummary {
  taxRateBps: number;
  taxablePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  taxPaise: Paise;
}

export interface CartCalculationInput {
  items: CartLineInput[];
  taxMode: TaxMode;
  supplyType?: GstSupplyType;
  cartDiscountPaise?: Paise;
  paymentMode: PaymentMode;
}

export interface CartCalculationResult {
  items: CalculatedCartLine[];
  paymentMode: PaymentMode;
  taxMode: TaxMode;
  supplyType: GstSupplyType;
  subtotalPaise: Paise;
  taxPaise: Paise;
  cgstTotalPaise: Paise;
  sgstTotalPaise: Paise;
  igstTotalPaise: Paise;
  lineDiscountTotalPaise: Paise;
  cartDiscountPaise: Paise;
  discountPaise: Paise;
  totalPaise: Paise;
  gstSlabs: GstSlabSummary[];
}

/**
 * Calculate cart & invoice totals in integer paise.
 * Enforces strictly CASH or QR_ONLINE payment mode (no split payments, no change calculator).
 */
export function calculateCartTotals(input: CartCalculationInput): CartCalculationResult {
  if (input.paymentMode !== 'CASH' && input.paymentMode !== 'QR_ONLINE') {
    throw new RangeError(`Unsupported paymentMode: ${String(input.paymentMode)}`);
  }

  const supplyType: GstSupplyType = input.supplyType ?? 'INTRA_STATE';
  const calculatedLines: CalculatedCartLine[] = [];
  const slabMap = new Map<number, GstSlabSummary>();

  let subtotalPaise = 0;
  let taxPaise = 0;
  let cgstTotalPaise = 0;
  let sgstTotalPaise = 0;
  let igstTotalPaise = 0;
  let lineDiscountTotalPaise = 0;
  let preCartDiscountTotal = 0;

  for (const item of input.items) {
    const line = calculateLineTax({
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
      taxRateBps: item.taxRateBps,
      taxMode: input.taxMode,
      supplyType,
      lineDiscountPaise: item.lineDiscountPaise,
    });

    calculatedLines.push({
      ...line,
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      hsnCode: item.hsnCode,
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
    });

    subtotalPaise = addPaise(subtotalPaise, line.basePaise);
    taxPaise = addPaise(taxPaise, line.taxPaise);
    cgstTotalPaise = addPaise(cgstTotalPaise, line.cgstPaise);
    sgstTotalPaise = addPaise(sgstTotalPaise, line.sgstPaise);
    igstTotalPaise = addPaise(igstTotalPaise, line.igstPaise);
    lineDiscountTotalPaise = addPaise(lineDiscountTotalPaise, line.discountPaise);
    preCartDiscountTotal = addPaise(preCartDiscountTotal, line.lineTotalPaise);

    const existing = slabMap.get(line.taxRateBps);
    if (existing) {
      existing.taxablePaise = addPaise(existing.taxablePaise, line.basePaise);
      existing.cgstPaise = addPaise(existing.cgstPaise, line.cgstPaise);
      existing.sgstPaise = addPaise(existing.sgstPaise, line.sgstPaise);
      existing.igstPaise = addPaise(existing.igstPaise, line.igstPaise);
      existing.taxPaise = addPaise(existing.taxPaise, line.taxPaise);
    } else {
      slabMap.set(line.taxRateBps, {
        taxRateBps: line.taxRateBps,
        taxablePaise: line.basePaise,
        cgstPaise: line.cgstPaise,
        sgstPaise: line.sgstPaise,
        igstPaise: line.igstPaise,
        taxPaise: line.taxPaise,
      });
    }
  }

  const requestedCartDiscount = assertNonNegativePaise(input.cartDiscountPaise ?? 0, 'cartDiscountPaise');
  const cartDiscountPaise = Math.min(requestedCartDiscount, preCartDiscountTotal);
  const totalPaise = subtractPaise(preCartDiscountTotal, cartDiscountPaise);
  const discountPaise = addPaise(lineDiscountTotalPaise, cartDiscountPaise);

  const gstSlabs = Array.from(slabMap.values()).sort((a, b) => a.taxRateBps - b.taxRateBps);

  return {
    items: calculatedLines,
    paymentMode: input.paymentMode,
    taxMode: input.taxMode,
    supplyType,
    subtotalPaise,
    taxPaise,
    cgstTotalPaise,
    sgstTotalPaise,
    igstTotalPaise,
    lineDiscountTotalPaise,
    cartDiscountPaise,
    discountPaise,
    totalPaise,
    gstSlabs,
  };
}
