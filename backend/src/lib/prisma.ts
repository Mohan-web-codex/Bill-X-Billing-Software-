import { PrismaClient } from '@prisma/client';
import { getEnv } from '../config/env';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: getEnv().NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    transactionOptions: {
      maxWait: 15_000,
      timeout: 30_000,
    },
  });

if (getEnv().NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
