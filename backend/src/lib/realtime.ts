import { getEnv } from '../config/env';

export interface LiveInvoiceRow {
  id: string;
  invoiceNumber: string;
  status: string;
  paymentMode: string;
  totalPaise: number;
  createdAt: Date;
}

export interface LiveStockRow {
  productId: string;
  stockQty: string;
  lastUpdatedAt: Date;
}

export interface SealedLiveQuery<Row = unknown> {
  capability: string;
  expiresAt: number;
  queryFingerprint: string;
  readonly __rowType?: Row;
}

interface RealtimeServerLike {
  seal<Row>(options: { query: unknown }): Promise<SealedLiveQuery<Row>>;
}

interface RealtimeServerModule {
  createRealtime(options: { secret: string; db: string; debugMode?: boolean }): RealtimeServerLike;
  rawSql<Row>(sql: string, params?: unknown[]): unknown;
  pgParam: {
    text(typeName: string, value: string): unknown;
  };
}

const dynamicEsmImport = new Function('specifier', 'return import(specifier)') as <T>(
  specifier: string,
) => Promise<T>;

let cachedModulePromise: Promise<RealtimeServerModule> | null = null;
let cachedServer: RealtimeServerLike | null = null;
let cachedSecret: string | null = null;

async function loadRealtimeServerModule(): Promise<RealtimeServerModule> {
  if (!cachedModulePromise) {
    cachedModulePromise = dynamicEsmImport<RealtimeServerModule>('@neon/realtime/server');
  }
  return cachedModulePromise;
}

function resolveDbName(): string {
  const dbUrl = getEnv().DATABASE_URL;
  if (!dbUrl) return 'neondb';
  try {
    const parsed = new URL(dbUrl);
    const name = parsed.pathname.replace(/^\//, '').trim();
    return name || 'neondb';
  } catch {
    return 'neondb';
  }
}

export function isRealtimeConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.NEON_REALTIME_URL && env.NEON_REALTIME_SECRET);
}

export async function getRealtimeServer(): Promise<RealtimeServerLike | null> {
  const env = getEnv();
  if (!env.NEON_REALTIME_SECRET) {
    return null;
  }
  if (!cachedServer || cachedSecret !== env.NEON_REALTIME_SECRET) {
    const mod = await loadRealtimeServerModule();
    cachedServer = mod.createRealtime({
      secret: env.NEON_REALTIME_SECRET,
      db: resolveDbName(),
      debugMode: env.NODE_ENV === 'development',
    });
    cachedSecret = env.NEON_REALTIME_SECRET;
  }
  return cachedServer;
}

export async function sealStoreStream(
  storeId: string,
  stream: 'invoices' | 'stock',
): Promise<SealedLiveQuery<LiveInvoiceRow> | SealedLiveQuery<LiveStockRow> | null> {
  const rt = await getRealtimeServer();
  if (!rt) return null;
  const mod = await loadRealtimeServerModule();

  if (stream === 'invoices') {
    const query = mod.rawSql<LiveInvoiceRow>(
      `SELECT "id", "invoiceNumber", "status", "paymentMode", "totalPaise", "createdAt"
       FROM "Invoice"
       WHERE "storeId" = $1
       ORDER BY "createdAt" DESC
       LIMIT 50`,
      [mod.pgParam.text('uuid', storeId)],
    );
    return rt.seal<LiveInvoiceRow>({ query });
  }

  const query = mod.rawSql<LiveStockRow>(
    `SELECT "productId", COALESCE(SUM("deltaQty"), 0)::text AS "stockQty", MAX("createdAt") AS "lastUpdatedAt"
     FROM "StockLedger"
     WHERE "storeId" = $1
     GROUP BY "productId"`,
    [mod.pgParam.text('uuid', storeId)],
  );
  return rt.seal<LiveStockRow>({ query });
}
