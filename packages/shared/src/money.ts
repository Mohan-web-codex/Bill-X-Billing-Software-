import type { Paise } from './types';

/** Assert that a monetary value is a safe integer in paise (never float). */
export function assertPaise(value: number, label = 'amountPaise'): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer in paise, received: ${value}`);
  }
  return value;
}

/** Assert that a monetary value is a non-negative safe integer in paise. */
export function assertNonNegativePaise(value: number, label = 'amountPaise'): Paise {
  assertPaise(value, label);
  if (value < 0) {
    throw new RangeError(`${label} must be non-negative, received: ${value}`);
  }
  return value;
}

/**
 * Convert a rupee string or number (max 2 decimal places) to integer paise
 * using exact decimal string parsing (never floating-point multiplication).
 */
export function toPaise(rupeesInput: string | number): Paise {
  const raw =
    typeof rupeesInput === 'number'
      ? Number.isFinite(rupeesInput)
        ? rupeesInput.toFixed(2)
        : ''
      : rupeesInput.trim();

  if (!raw || !/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new RangeError(`Invalid INR rupee amount: "${String(rupeesInput)}"`);
  }

  const isNegative = raw.startsWith('-');
  const unsigned = isNegative ? raw.slice(1) : raw;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const total = Number(wholePart) * 100 + Number(paddedFrac);
  const signed = isNegative ? -total : total;
  return assertPaise(signed === 0 ? 0 : signed, 'toPaise');
}

/** Convert integer paise into an exact fixed-2-decimal rupee string (e.g. "123.45"). */
export function paiseToRupeeString(paise: Paise): string {
  assertPaise(paise, 'paiseToRupeeString');
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

export function addPaise(...values: Paise[]): Paise {
  let sum = 0;
  for (const v of values) {
    assertPaise(v, 'addPaise operand');
    sum += v;
    assertPaise(sum, 'addPaise sum');
  }
  return sum;
}

export function subtractPaise(minuend: Paise, subtrahend: Paise): Paise {
  assertPaise(minuend, 'minuend');
  assertPaise(subtrahend, 'subtrahend');
  return assertPaise(minuend - subtrahend, 'subtractPaise');
}

/**
 * Parse a decimal quantity (up to 3 decimal places, e.g. kg/L/m) into
 * integer milli-units (1.250 kg -> 1250) without floating-point drift.
 */
export function parseQtyMilliUnits(qty: string | number): number {
  const raw =
    typeof qty === 'number'
      ? Number.isFinite(qty)
        ? qty.toString()
        : ''
      : qty.trim();

  if (!raw || !/^\d+(\.\d{1,3})?$/.test(raw)) {
    throw new RangeError(`Quantity must be a non-negative decimal with at most 3 decimal places: "${String(qty)}"`);
  }

  const [whole = '0', frac = ''] = raw.split('.');
  const milli = Number(whole) * 1000 + Number(frac.padEnd(3, '0'));
  if (!Number.isSafeInteger(milli)) {
    throw new RangeError(`Quantity exceeds safe integer range: "${String(qty)}"`);
  }
  return milli;
}

/** BigInt half-away-from-zero division: round(numerator / denominator). */
export function divideRoundHalfUp(numerator: bigint, denominator: bigint): Paise {
  if (denominator <= 0n) {
    throw new RangeError('Denominator must be positive');
  }
  const absNum = numerator < 0n ? -numerator : numerator;
  const rounded = (absNum + denominator / 2n) / denominator;
  const signed = numerator < 0n ? -rounded : rounded;
  const result = Number(signed);
  return assertPaise(result === 0 ? 0 : result, 'divideRoundHalfUp');
}

/** Multiply integer unit price (paise) by quantity (up to 3 decimals) with exact integer math. */
export function multiplyPaiseByQty(unitPaise: Paise, qty: string | number): Paise {
  assertPaise(unitPaise, 'unitPaise');
  const milliQty = parseQtyMilliUnits(qty);
  return divideRoundHalfUp(BigInt(unitPaise) * BigInt(milliQty), 1000n);
}

/** Compute basis-point percentage of integer paise (e.g. 1800 bps = 18%). */
export function percentageOfPaise(paise: Paise, bps: number): Paise {
  assertPaise(paise, 'paise');
  if (!Number.isSafeInteger(bps) || bps < 0) {
    throw new RangeError(`bps must be a non-negative integer, received: ${bps}`);
  }
  return divideRoundHalfUp(BigInt(paise) * BigInt(bps), 10000n);
}

function groupIndianDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

/** Format integer paise as Indian Rupee currency string (e.g. "₹1,23,456.78"). */
export function formatINR(
  paise: Paise,
  options: { symbol?: boolean; grouping?: boolean } = {},
): string {
  const { symbol = true, grouping = true } = options;
  assertPaise(paise, 'formatINR');
  const isNegative = paise < 0;
  const abs = Math.abs(paise);
  const wholeStr = String(Math.floor(abs / 100));
  const fracStr = String(abs % 100).padStart(2, '0');
  const formattedWhole = grouping ? groupIndianDigits(wholeStr) : wholeStr;
  const prefix = `${isNegative ? '-' : ''}${symbol ? '₹' : ''}`;
  return `${prefix}${formattedWhole}.${fracStr}`;
}
