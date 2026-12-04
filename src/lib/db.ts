import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  sqlitePragmasPromise?: Promise<void>;
};

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db;
}

export function ensureSqlitePragmas(): Promise<void> {
  if (!globalForPrisma.sqlitePragmasPromise) {
    globalForPrisma.sqlitePragmasPromise = (async () => {
      try {
        await db.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
        await db.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
        await db.$executeRawUnsafe('PRAGMA synchronous = NORMAL;');
        await db.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
      } catch (err) {
        globalForPrisma.sqlitePragmasPromise = undefined;
        console.warn('SQLite PRAGMA initialization skipped:', err);
      }
    })();
  }
  return globalForPrisma.sqlitePragmasPromise;
}

void ensureSqlitePragmas();
