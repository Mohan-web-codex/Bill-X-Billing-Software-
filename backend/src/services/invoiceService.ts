import {
  InvoiceStatus,
  PaymentMode,
  Prisma,
  StockReason,
  type Store,
} from '@prisma/client';
import {
  buildUpiUri,
  calculateCartTotals,
  formatInvoiceNumber,
  getIndianFiscalYearShort,
  type CartLineInput,
} from '@billix/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middleware/errorHandler';

export interface CreateInvoiceInput {
  storeId: string;
  terminalId: string;
  cashierId: string;
  idempotencyKey: string;
  paymentMode: PaymentMode;
  customerId?: string | null;
  cartDiscountPaise?: number;
  items: Array<{
    productId: string;
    quantity: string;
    lineDiscountPaise?: number;
  }>;
  createdAt?: string;
}

function buildOptionalUpiUri(store: Pick<Store, 'upiVpa' | 'name'>, paymentMode: PaymentMode, totalPaise: number, invoiceNumber: string): string | null {
  if (paymentMode !== PaymentMode.QR_ONLINE || totalPaise <= 0) {
    return null;
  }
  return buildUpiUri({
    vpa: store.upiVpa,
    payeeName: store.name,
    amountPaise: totalPaise,
    invoiceNumber,
  });
}

async function computeNextInvoiceNumber(
  tx: Prisma.TransactionClient,
  storeId: string,
  terminalId: string,
  terminalCode: string,
  createdAt: Date,
): Promise<string> {
  const fy = getIndianFiscalYearShort(createdAt);
  const prefix = `${terminalCode}-${fy}-`;
  const latest = await tx.invoice.findFirst({
    where: {
      storeId,
      terminalId,
      invoiceNumber: { startsWith: prefix },
    },
    orderBy: { invoiceNumber: 'desc' },
    select: { invoiceNumber: true },
  });

  let nextSeq = 1;
  if (latest) {
    const tail = latest.invoiceNumber.slice(prefix.length);
    const parsed = Number.parseInt(tail, 10);
    if (Number.isSafeInteger(parsed) && parsed >= 1) {
      nextSeq = parsed + 1;
    }
  }
  return formatInvoiceNumber({ terminalCode, fiscalYearShort: fy, sequence: nextSeq });
}

export async function createInvoiceTransaction(input: CreateInvoiceInput) {
  const existing = await prisma.invoice.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    include: {
      items: true,
      terminal: { select: { id: true, code: true, type: true } },
      customer: { select: { id: true, name: true, phone: true } },
      cashier: { select: { id: true, name: true, role: true } },
      store: { select: { id: true, name: true, upiVpa: true } },
    },
  });

  if (existing) {
    if (existing.storeId !== input.storeId) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key already used');
    }
    return {
      duplicate: true,
      invoice: existing,
      upiUri: buildOptionalUpiUri(
        existing.store,
        existing.paymentMode,
        existing.totalPaise,
        existing.invoiceNumber,
      ),
    };
  }

  const createdAt = input.createdAt ? new Date(input.createdAt) : new Date();
  const uniqueProductIds = Array.from(new Set(input.items.map((i) => i.productId)));

  const result = await prisma.$transaction(
    async (tx) => {
      const [store, terminal, customer] = await Promise.all([
        tx.store.findUnique({ where: { id: input.storeId } }),
        tx.terminal.findFirst({
          where: { id: input.terminalId, storeId: input.storeId },
        }),
        input.customerId
          ? tx.customer.findFirst({
              where: { id: input.customerId, storeId: input.storeId },
            })
          : Promise.resolve(null),
      ]);

      if (!store) {
        throw new AppError(404, 'STORE_NOT_FOUND', 'Store not found');
      }
      if (!terminal) {
        throw new AppError(404, 'TERMINAL_NOT_FOUND', 'Terminal not found in this store');
      }
      if (input.customerId && !customer) {
        throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found in this store');
      }

      // Row-level lock requested Product rows inside the transaction to serialize concurrent stock deductions
      await tx.$queryRaw`
        SELECT "id"
        FROM "Product"
        WHERE "storeId" = ${input.storeId}::uuid
          AND "id" = ANY(${uniqueProductIds}::uuid[])
        FOR UPDATE
      `;

      const [products, ledgerSums, invoiceNumber] = await Promise.all([
        tx.product.findMany({
          where: {
            storeId: input.storeId,
            id: { in: uniqueProductIds },
            isActive: true,
          },
        }),
        tx.stockLedger.groupBy({
          by: ['productId'],
          where: {
            storeId: input.storeId,
            productId: { in: uniqueProductIds },
          },
          _sum: { deltaQty: true },
        }),
        computeNextInvoiceNumber(
          tx,
          input.storeId,
          terminal.id,
          terminal.code,
          createdAt,
        ),
      ]);
      const productMap = new Map(products.map((p) => [p.id, p]));
      const stockMap = new Map<string, number>();
      for (const row of ledgerSums) {
        stockMap.set(row.productId, Number(row._sum.deltaQty ?? 0));
      }

      const qtyTotalsByProduct = new Map<string, number>();
      const cartLines: CartLineInput[] = [];

      for (const item of input.items) {
        const product = productMap.get(item.productId);
        if (!product) {
          throw new AppError(404, 'PRODUCT_NOT_FOUND', `Active product ${item.productId} not found`);
        }

        const qtyNum = Number(item.quantity);
        if (!product.allowDecimalQty && !Number.isInteger(qtyNum)) {
          throw new AppError(
            400,
            'FRACTIONAL_QTY_NOT_ALLOWED',
            `Product "${product.name}" only accepts whole-unit quantities`,
          );
        }

        const prevQty = qtyTotalsByProduct.get(product.id) ?? 0;
        const nextTotalQty = Number((prevQty + qtyNum).toFixed(3));
        qtyTotalsByProduct.set(product.id, nextTotalQty);

        cartLines.push({
          productId: product.id,
          name: product.name,
          sku: product.sku,
          hsnCode: product.hsnCode,
          unitPricePaise: product.sellingPricePaise,
          quantity: item.quantity,
          taxRateBps: product.taxRateBps,
          lineDiscountPaise: item.lineDiscountPaise ?? 0,
        });
      }

      for (const [productId, requiredQty] of qtyTotalsByProduct.entries()) {
        const available = stockMap.get(productId) ?? 0;
        if (available < requiredQty) {
          const prod = productMap.get(productId)!;
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `Insufficient stock for "${prod.name}". Available: ${available}, Requested: ${requiredQty}`,
          );
        }
      }

      const totals = calculateCartTotals({
        items: cartLines,
        taxMode: store.taxMode,
        supplyType: 'INTRA_STATE',
        cartDiscountPaise: input.cartDiscountPaise ?? 0,
        paymentMode: input.paymentMode,
      });

      const invoice = await tx.invoice.create({
        data: {
          storeId: input.storeId,
          terminalId: terminal.id,
          invoiceNumber,
          idempotencyKey: input.idempotencyKey,
          status: InvoiceStatus.COMPLETED,
          paymentMode: input.paymentMode,
          subtotalPaise: totals.subtotalPaise,
          taxPaise: totals.taxPaise,
          discountPaise: totals.discountPaise,
          totalPaise: totals.totalPaise,
          customerId: input.customerId ?? null,
          cashierId: input.cashierId,
          createdAt,
          syncedAt: new Date(),
          items: {
            create: totals.items.map((line) => {
              const prod = productMap.get(line.productId)!;
              return {
                productId: line.productId,
                itemNameSnapshot: line.name,
                skuSnapshot: line.sku,
                unitPricePaiseSnapshot: line.unitPricePaise,
                costPricePaiseSnapshot: prod.costPricePaise,
                taxRateBpsSnapshot: line.taxRateBps,
                quantity: new Prisma.Decimal(String(line.quantity)),
                lineTotalPaise: line.lineTotalPaise,
              };
            }),
          },
        },
        include: {
          items: true,
          terminal: { select: { id: true, code: true, type: true } },
          customer: { select: { id: true, name: true, phone: true } },
          cashier: { select: { id: true, name: true, role: true } },
          store: { select: { id: true, name: true, upiVpa: true } },
        },
      });

      const ledgerRows = Array.from(qtyTotalsByProduct.entries()).map(([productId, soldQty]) => ({
        storeId: input.storeId,
        productId,
        terminalId: terminal.id,
        deltaQty: new Prisma.Decimal((-soldQty).toFixed(3)),
        reason: StockReason.SALE,
        refInvoiceId: invoice.id,
        note: `Sale ${invoice.invoiceNumber}`,
        createdBy: input.cashierId,
      }));
      if (ledgerRows.length > 0) {
        await tx.stockLedger.createMany({ data: ledgerRows });
      }

      return {
        duplicate: false,
        invoice,
        upiUri: buildOptionalUpiUri(store, input.paymentMode, totals.totalPaise, invoiceNumber),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  return result;
}
