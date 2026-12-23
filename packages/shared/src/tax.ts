import {
  assertNonNegativePaise,
  divideRoundHalfUp,
  multiplyPaiseByQty,
  percentageOfPaise,
  subtractPaise,
} from './money';
import type { GstSupplyType, Paise, TaxMode } from './types';

export const GST_SLABS_BPS = [0, 500, 1200, 1800, 2800, 4000] as const;

export interface LineTaxInput {
  unitPricePaise: Paise;
  quantity: string | number;
  taxRateBps: number;
  taxMode: TaxMode;
  supplyType?: GstSupplyType;
  lineDiscountPaise?: Paise;
}

export interface LineTaxResult {
  grossPreDiscountPaise: Paise;
  discountPaise: Paise;
  basePaise: Paise;
  taxPaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  lineTotalPaise: Paise;
  taxRateBps: number;
}

/** Validate 4, 6, or 8-digit HSN or SAC code. */
export function isValidHsnOrSac(code: string): boolean {
  return /^\d{4}(\d{2})?(\d{2})?$/.test(code.trim());
}

/**
 * Calculate line-level GST in integer paise supporting both tax-inclusive and
 * tax-exclusive pricing, as well as CGST+SGST (intra-state) vs IGST (inter-state).
 */
export function calculateLineTax(input: LineTaxInput): LineTaxResult {
  const unitPricePaise = assertNonNegativePaise(input.unitPricePaise, 'unitPricePaise');
  if (!Number.isSafeInteger(input.taxRateBps) || input.taxRateBps < 0 || input.taxRateBps > 10000) {
    throw new RangeError(`taxRateBps must be between 0 and 10000, received: ${input.taxRateBps}`);
  }

  const supplyType: GstSupplyType = input.supplyType ?? 'INTRA_STATE';
  const grossPreDiscountPaise = multiplyPaiseByQty(unitPricePaise, input.quantity);
  const requestedDiscount = assertNonNegativePaise(input.lineDiscountPaise ?? 0, 'lineDiscountPaise');
  const discountPaise = Math.min(requestedDiscount, grossPreDiscountPaise);
  const netAmountPaise = subtractPaise(grossPreDiscountPaise, discountPaise);

  let basePaise: Paise;
  let taxPaise: Paise;
  let lineTotalPaise: Paise;

  if (input.taxMode === 'INCLUSIVE') {
    lineTotalPaise = netAmountPaise;
    basePaise = divideRoundHalfUp(
      BigInt(lineTotalPaise) * 10000n,
      BigInt(10000 + input.taxRateBps),
    );
    taxPaise = subtractPaise(lineTotalPaise, basePaise);
  } else {
    basePaise = netAmountPaise;
    taxPaise = percentageOfPaise(basePaise, input.taxRateBps);
    lineTotalPaise = basePaise + taxPaise;
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;

  if (supplyType === 'INTER_STATE') {
    igstPaise = taxPaise;
  } else {
    cgstPaise = Math.floor(taxPaise / 2);
    sgstPaise = taxPaise - cgstPaise;
  }

  return {
    grossPreDiscountPaise,
    discountPaise,
    basePaise,
    taxPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    lineTotalPaise,
    taxRateBps: input.taxRateBps,
  };
}
