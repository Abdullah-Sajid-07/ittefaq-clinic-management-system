import { DBSchema, IDBPDatabase, openDB } from 'idb';
import {
  CachedAuthProfile,
  ConflictLogItem,
  Patient,
  PurchaseRecord,
  SaleReceipt,
  StockItem,
  SyncQueueItem,
} from '../types/clinic';

export const DEFAULT_CLINIC_ID = 'ittefaq-homeo-main';

const LEGACY_PATIENTS_KEY = 'ittefaq_homeo_patients_v2';
const LEGACY_STOCK_KEY = 'ittefaq_homeo_stock_v2';
const LEGACY_SALES_KEY = 'ittefaq_homeo_sales_v1';

interface ClinicDbSchema extends DBSchema {
  patients: {
    key: string;
    value: Patient;
  };
  stock: {
    key: string;
    value: StockItem;
  };
  sales: {
    key: string;
    value: SaleReceipt;
  };
  purchases: {
    key: string;
    value: PurchaseRecord;
  };
  syncQueue: {
    key: string;
    value: SyncQueueItem;
    indexes: {
      by_status: string;
      by_createdAtMs: number;
    };
  };
  conflicts: {
    key: string;
    value: ConflictLogItem;
  };
  meta: {
    key: string;
    value: {
      key: string;
      value: unknown;
    };
  };
}

const DB_NAME = 'ittefaq_homeo_db_v1';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<ClinicDbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<ClinicDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<ClinicDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('patients')) {
          db.createObjectStore('patients', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('stock')) {
          db.createObjectStore('stock', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('sales')) {
          db.createObjectStore('sales', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('purchases')) {
          db.createObjectStore('purchases', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          const store = db.createObjectStore('syncQueue', { keyPath: 'id' });
          store.createIndex('by_status', 'status');
          store.createIndex('by_createdAtMs', 'createdAtMs');
        }
        if (!db.objectStoreNames.contains('conflicts')) {
          db.createObjectStore('conflicts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

function readLegacyArray<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}

export interface HydratedClinicState {
  patients: Patient[];
  stock: StockItem[];
  sales: SaleReceipt[];
  purchases: PurchaseRecord[];
  syncQueue: SyncQueueItem[];
  conflicts: ConflictLogItem[];
  clinicId: string;
  lastSyncedAtMs: number | null;
  cachedAuth: CachedAuthProfile | null;
}

export async function initAndLoadLocalDb(): Promise<HydratedClinicState> {
  const db = await getDb();
  await requestPersistentStorage();

  const migratedMeta = await db.get('meta', 'migrated_v1');
  if (!migratedMeta) {
    const legacyPatients = readLegacyArray<Patient>(LEGACY_PATIENTS_KEY);
    const legacyStock = readLegacyArray<StockItem>(LEGACY_STOCK_KEY);
    const legacySales = readLegacyArray<SaleReceipt>(LEGACY_SALES_KEY);

    const existingPatientsCount = await db.count('patients');
    const existingStockCount = await db.count('stock');
    const existingSalesCount = await db.count('sales');

    const tx = db.transaction(
      ['patients', 'stock', 'sales', 'syncQueue', 'meta'],
      'readwrite'
    );
    const now = Date.now();

    if (existingPatientsCount === 0 && legacyPatients.length > 0) {
      for (const p of legacyPatients) {
        const record: Patient = {
          ...p,
          updatedAtMs: p.updatedAtMs ?? now,
          version: p.version ?? 1,
          syncStatus: p.syncStatus ?? 'pending',
        };
        await tx.objectStore('patients').put(record);
      }
    }

    if (existingStockCount === 0 && legacyStock.length > 0) {
      for (const s of legacyStock) {
        const record: StockItem = {
          ...s,
          updatedAtMs: s.updatedAtMs ?? now,
          version: s.version ?? 1,
          syncStatus: s.syncStatus ?? 'pending',
        };
        await tx.objectStore('stock').put(record);
      }
    }

    if (existingSalesCount === 0 && legacySales.length > 0) {
      for (const r of legacySales) {
        const record: SaleReceipt = {
          ...r,
          updatedAtMs: r.updatedAtMs ?? now,
          syncStatus: r.syncStatus ?? 'pending',
        };
        await tx.objectStore('sales').put(record);
      }
    }

    await tx.objectStore('meta').put({ key: 'migrated_v1', value: true });
    await tx.done;
  }

  const [patients, stock, sales, purchases, syncQueue, conflicts, clinicIdMeta, lastSyncMeta, authMeta] =
    await Promise.all([
      db.getAll('patients'),
      db.getAll('stock'),
      db.getAll('sales'),
      db.getAll('purchases'),
      db.getAllFromIndex('syncQueue', 'by_createdAtMs'),
      db.getAll('conflicts'),
      db.get('meta', 'activeClinicId'),
      db.get('meta', 'lastSyncedAtMs'),
      db.get('meta', 'cachedAuthProfile'),
    ]);

  return {
    patients,
    stock,
    sales: sales.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    purchases: purchases.sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt)),
    syncQueue,
    conflicts: conflicts.sort((a, b) => b.detectedAtMs - a.detectedAtMs),
    clinicId:
      typeof clinicIdMeta?.value === 'string'
        ? clinicIdMeta.value
        : DEFAULT_CLINIC_ID,
    lastSyncedAtMs:
      typeof lastSyncMeta?.value === 'number' ? lastSyncMeta.value : null,
    cachedAuth: (authMeta?.value as CachedAuthProfile | undefined) ?? null,
  };
}

export async function savePatientsStore(patients: Patient[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('patients', 'readwrite');
  await tx.store.clear();
  for (const p of patients) {
    await tx.store.put(p);
  }
  await tx.done;
}

export async function saveStockStore(stock: StockItem[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('stock', 'readwrite');
  await tx.store.clear();
  for (const item of stock) {
    await tx.store.put(item);
  }
  await tx.done;
}

export async function saveSalesStore(sales: SaleReceipt[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('sales', 'readwrite');
  await tx.store.clear();
  for (const sale of sales) {
    await tx.store.put(sale);
  }
  await tx.done;
}

export async function savePurchasesStore(purchases: PurchaseRecord[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('purchases', 'readwrite');
  await tx.store.clear();
  for (const purchase of purchases) {
    await tx.store.put(purchase);
  }
  await tx.done;
}

export async function saveSyncQueueStore(queue: SyncQueueItem[]): Promise<void> {
  const db = await getDb();
  // Keep all pending & failed forever; retain most recent 80 synced items for status history
  const active = queue.filter((q) => q.status !== 'synced');
  const recentSynced = queue
    .filter((q) => q.status === 'synced')
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, 80);

  const toPersist = [...active, ...recentSynced];
  const tx = db.transaction('syncQueue', 'readwrite');
  await tx.store.clear();
  for (const item of toPersist) {
    await tx.store.put(item);
  }
  await tx.done;
}

export async function saveConflictsStore(conflicts: ConflictLogItem[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('conflicts', 'readwrite');
  await tx.store.clear();
  for (const c of conflicts.slice(0, 50)) {
    await tx.store.put(c);
  }
  await tx.done;
}

export async function saveMetaValue(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key, value });
}
