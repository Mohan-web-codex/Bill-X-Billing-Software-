import 'dotenv/config';
import argon2 from 'argon2';
import { Prisma, PrismaClient, StockReason, TaxMode, TerminalType, UnitType, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

const DEMO_IDS = {
  ownerProfile: '10000000-0000-4000-8000-000000000001',
  store: '20000000-0000-4000-8000-000000000001',
  terminalW1: '30000000-0000-4000-8000-000000000001',
  customerRamesh: '40000000-0000-4000-8000-000000000001',
} as const;

interface SeedProduct {
  sku: string;
  barcode: string;
  name: string;
  categoryName: string;
  unitType: UnitType;
  allowDecimalQty: boolean;
  boxToUnitFactor: number | null;
  costPricePaise: number;
  sellingPricePaise: number;
  mrpPaise: number;
  taxRateBps: number;
  hsnCode: string;
  openingQty: string;
}

const CATEGORIES = [
  { name: 'Groceries & Staples', lowStockThreshold: 10 },
  { name: 'Beverages', lowStockThreshold: 12 },
  { name: 'Dairy & Bakery', lowStockThreshold: 8 },
  { name: 'Snacks & Confectionery', lowStockThreshold: 15 },
  { name: 'Personal & Home Care', lowStockThreshold: 10 },
] as const;

const PRODUCTS: SeedProduct[] = [
  {
    sku: 'GRC-RICE-1KG',
    barcode: '8901001000011',
    name: 'India Gate Basmati Rice 1kg',
    categoryName: 'Groceries & Staples',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: 20,
    costPricePaise: 11200,
    sellingPricePaise: 13500,
    mrpPaise: 14500,
    taxRateBps: 500,
    hsnCode: '100630',
    openingQty: '40.000',
  },
  {
    sku: 'GRC-SUGAR-LOOSE',
    barcode: '8901001000028',
    name: 'Loose White Sugar (per kg)',
    categoryName: 'Groceries & Staples',
    unitType: 'kg',
    allowDecimalQty: true,
    boxToUnitFactor: null,
    costPricePaise: 4100,
    sellingPricePaise: 4800,
    mrpPaise: 5200,
    taxRateBps: 500,
    hsnCode: '170199',
    openingQty: '75.500',
  },
  {
    sku: 'GRC-TOOR-LOOSE',
    barcode: '8901001000035',
    name: 'Toor Dal Unpolished (per kg)',
    categoryName: 'Groceries & Staples',
    unitType: 'kg',
    allowDecimalQty: true,
    boxToUnitFactor: null,
    costPricePaise: 14200,
    sellingPricePaise: 16800,
    mrpPaise: 18000,
    taxRateBps: 0,
    hsnCode: '071360',
    openingQty: '50.000',
  },
  {
    sku: 'GRC-OIL-1L',
    barcode: '8901001000042',
    name: 'Fortune Sunlite Sunflower Oil 1L',
    categoryName: 'Groceries & Staples',
    unitType: 'L',
    allowDecimalQty: false,
    boxToUnitFactor: 12,
    costPricePaise: 12800,
    sellingPricePaise: 14900,
    mrpPaise: 16500,
    taxRateBps: 500,
    hsnCode: '151219',
    openingQty: '36.000',
  },
  {
    sku: 'BEV-TEA-250G',
    barcode: '8901002000018',
    name: 'Tata Tea Gold 250g',
    categoryName: 'Beverages',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: 24,
    costPricePaise: 12400,
    sellingPricePaise: 15000,
    mrpPaise: 16000,
    taxRateBps: 500,
    hsnCode: '090230',
    openingQty: '30.000',
  },
  {
    sku: 'BEV-COF-50G',
    barcode: '8901002000025',
    name: 'Bru Instant Coffee 50g',
    categoryName: 'Beverages',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: 24,
    costPricePaise: 9500,
    sellingPricePaise: 11500,
    mrpPaise: 12500,
    taxRateBps: 1800,
    hsnCode: '210111',
    openingQty: '24.000',
  },
  {
    sku: 'DRY-BUTTER-100G',
    barcode: '8901003000015',
    name: 'Amul Pasteurised Butter 100g',
    categoryName: 'Dairy & Bakery',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: 20,
    costPricePaise: 5100,
    sellingPricePaise: 5800,
    mrpPaise: 6000,
    taxRateBps: 1200,
    hsnCode: '040510',
    openingQty: '25.000',
  },
  {
    sku: 'DRY-MILK-500ML',
    barcode: '8901003000022',
    name: 'Aavin Full Cream Milk 500ml',
    categoryName: 'Dairy & Bakery',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: null,
    costPricePaise: 2700,
    sellingPricePaise: 3000,
    mrpPaise: 3000,
    taxRateBps: 0,
    hsnCode: '040120',
    openingQty: '40.000',
  },
  {
    sku: 'SNK-PARLEG-800G',
    barcode: '8901004000012',
    name: 'Parle-G Gold Biscuits 800g',
    categoryName: 'Snacks & Confectionery',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: 12,
    costPricePaise: 7600,
    sellingPricePaise: 9000,
    mrpPaise: 9500,
    taxRateBps: 1800,
    hsnCode: '190531',
    openingQty: '48.000',
  },
  {
    sku: 'SNK-MAGGI-280G',
    barcode: '8901004000029',
    name: 'Maggi 2-Minute Noodles 4-Pack',
    categoryName: 'Snacks & Confectionery',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: 16,
    costPricePaise: 4800,
    sellingPricePaise: 5600,
    mrpPaise: 6000,
    taxRateBps: 1800,
    hsnCode: '190230',
    openingQty: '60.000',
  },
  {
    sku: 'HOM-DOVE-100G',
    barcode: '8901005000019',
    name: 'Dove Cream Beauty Bar 100g',
    categoryName: 'Personal & Home Care',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: 24,
    costPricePaise: 5200,
    sellingPricePaise: 6500,
    mrpPaise: 7000,
    taxRateBps: 1800,
    hsnCode: '340111',
    openingQty: '36.000',
  },
  {
    sku: 'HOM-SURF-1KG',
    barcode: '8901005000026',
    name: 'Surf Excel Easy Wash 1kg',
    categoryName: 'Personal & Home Care',
    unitType: 'pcs',
    allowDecimalQty: false,
    boxToUnitFactor: 12,
    costPricePaise: 11000,
    sellingPricePaise: 13200,
    mrpPaise: 14500,
    taxRateBps: 1800,
    hsnCode: '340290',
    openingQty: '24.000',
  },
];

async function main() {
  const devManagerPinHash = await argon2.hash('2580', { type: argon2.argon2id });
  const ownerAuthUserId = process.env.SEED_OWNER_AUTH_ID ?? 'seed-owner-neon-auth-id';

  const owner = await prisma.userProfile.upsert({
    where: { email: 'owner@billix.local' },
    update: {
      name: 'Billix Demo Owner',
      role: UserRole.OWNER,
    },
    create: {
      id: DEMO_IDS.ownerProfile,
      authUserId: ownerAuthUserId,
      email: 'owner@billix.local',
      name: 'Billix Demo Owner',
      role: UserRole.OWNER,
      managerPinHash: devManagerPinHash,
    },
  });

  const store = await prisma.store.upsert({
    where: { id: DEMO_IDS.store },
    update: {
      name: 'Billix Super Mart',
      onboardingCompleted: true,
    },
    create: {
      id: DEMO_IDS.store,
      ownerId: owner.id,
      name: 'Billix Super Mart',
      address: '42 Anna Salai, Teynampet, Chennai, Tamil Nadu 600018',
      phone: '+919876543210',
      gstin: '33AABCU9603R1ZM',
      upiVpa: 'billixmart@okaxis',
      currency: 'INR',
      taxMode: TaxMode.INCLUSIVE,
      defaultTerminalPrefix: 'W',
      onboardingCompleted: true,
    },
  });

  const terminal = await prisma.terminal.upsert({
    where: {
      storeId_code: {
        storeId: store.id,
        code: 'W1',
      },
    },
    update: {},
    create: {
      id: DEMO_IDS.terminalW1,
      storeId: store.id,
      code: 'W1',
      type: TerminalType.WEB,
    },
  });

  await prisma.storeSettings.upsert({
    where: { storeId: store.id },
    update: {},
    create: {
      storeId: store.id,
      billPaperWidth: 'W80MM',
      billHeaderText: 'BILLIX SUPER MART - CHENNAI',
      billFooterText: 'Thank you for shopping with us! Goods once sold cannot be returned without bill.',
      showLogo: true,
      showGstin: true,
      showSku: false,
      appLanguage: 'en',
      billLanguage: 'en',
      syncEnabled: true,
    },
  });

  const categoryIdByName = new Map<string, string>();
  for (const cat of CATEGORIES) {
    const saved = await prisma.category.upsert({
      where: {
        storeId_name: {
          storeId: store.id,
          name: cat.name,
        },
      },
      update: {
        lowStockThreshold: cat.lowStockThreshold,
      },
      create: {
        storeId: store.id,
        name: cat.name,
        lowStockThreshold: cat.lowStockThreshold,
      },
    });
    categoryIdByName.set(cat.name, saved.id);
  }

  for (const item of PRODUCTS) {
    const categoryId = categoryIdByName.get(item.categoryName);
    if (!categoryId) {
      throw new Error(`Missing category for product ${item.sku}`);
    }

    const product = await prisma.product.upsert({
      where: {
        storeId_sku: {
          storeId: store.id,
          sku: item.sku,
        },
      },
      update: {
        name: item.name,
        sellingPricePaise: item.sellingPricePaise,
        mrpPaise: item.mrpPaise,
        taxRateBps: item.taxRateBps,
      },
      create: {
        storeId: store.id,
        categoryId,
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        unitType: item.unitType,
        allowDecimalQty: item.allowDecimalQty,
        boxToUnitFactor:
          item.boxToUnitFactor !== null ? new Prisma.Decimal(item.boxToUnitFactor) : null,
        costPricePaise: item.costPricePaise,
        sellingPricePaise: item.sellingPricePaise,
        mrpPaise: item.mrpPaise,
        taxRateBps: item.taxRateBps,
        hsnCode: item.hsnCode,
        isActive: true,
      },
    });

    const existingOpening = await prisma.stockLedger.findFirst({
      where: {
        storeId: store.id,
        productId: product.id,
        reason: StockReason.OPENING,
      },
      select: { id: true },
    });

    if (!existingOpening) {
      await prisma.stockLedger.create({
        data: {
          storeId: store.id,
          productId: product.id,
          terminalId: terminal.id,
          deltaQty: new Prisma.Decimal(item.openingQty),
          reason: StockReason.OPENING,
          note: 'Initial seed opening stock',
          createdBy: owner.id,
        },
      });
    }
  }

  await prisma.customer.upsert({
    where: {
      storeId_phone: {
        storeId: store.id,
        phone: '+919840012345',
      },
    },
    update: {},
    create: {
      id: DEMO_IDS.customerRamesh,
      storeId: store.id,
      name: 'Ramesh Provisionals',
      phone: '+919840012345',
      creditBalancePaise: 0,
    },
  });

  console.log(`Seeded store "${store.name}" with ${PRODUCTS.length} products and opening stock.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
