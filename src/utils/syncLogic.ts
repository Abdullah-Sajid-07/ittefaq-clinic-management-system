import {
  ClinicBackupPayload,
  ConflictLogItem,
  Patient,
  PurchaseRecord,
  SaleReceipt,
  StockItem,
  SyncQueueItem,
  VisitRecord,
} from '../types/clinic';

export function generateUuid(prefix?: string): string {
  let core: string;
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    core = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  } else {
    const rand = Math.random().toString(36).slice(2, 10);
    core = `${Date.now().toString(36)}${rand}`;
  }
  return prefix ? `${prefix}-${core}` : core;
}

export function normalizeStockKey(remedy: string, potency: string): string {
  return `${remedy.trim().toLowerCase().replace(/\s+/g, ' ')}||${potency
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')}`;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Generates a Firestore-safe deterministic ID for a remedy + potency pair
 * so multiple devices importing the same item write to the exact same document.
 */
export function buildDeterministicStockId(remedy: string, potency: string): string {
  const key = normalizeStockKey(remedy, potency);
  const hash = fnv1aHex(key);
  const slug = `${remedy} ${potency}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug ? `stk-${slug}-${hash}` : `stk-${hash}`;
}

export interface StockDedupeResult {
  stock: StockItem[];
  removedIds: string[];
  duplicateGroups: number;
  idRemap: Record<string, string>;
}

/**
 * Safely deduplicates stock items sharing the exact same normalized (remedy + potency) key.
 * - Never sums duplicate import quantities (avoids doubling shelf stock).
 * - Always keeps IDs referenced by visits, sales, or purchases so history is never orphaned.
 * - Prefers items with pending sync ops, then synced status, then newest edit timestamp.
 */
export function deduplicateStockItems(
  items: StockItem[],
  options?: {
    referencedIds?: Set<string>;
    pendingStockIds?: Set<string>;
  }
): StockDedupeResult {
  if (items.length <= 1) {
    return { stock: items, removedIds: [], duplicateGroups: 0, idRemap: {} };
  }

  const referencedIds = options?.referencedIds ?? new Set<string>();
  const pendingStockIds = options?.pendingStockIds ?? new Set<string>();

  const groups = new Map<string, Array<{ item: StockItem; index: number }>>();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const key = normalizeStockKey(item.remedy, item.potency);
    const list = groups.get(key);
    if (list) {
      list.push({ item, index: i });
    } else {
      groups.set(key, [{ item, index: i }]);
    }
  }

  const keptByIndex = new Map<number, StockItem>();
  const removedIds: string[] = [];
  const idRemap: Record<string, string> = {};
  let duplicateGroups = 0;

  for (const entries of groups.values()) {
    if (entries.length === 1) {
      keptByIndex.set(entries[0].index, entries[0].item);
      continue;
    }

    // Also keep any additional distinct IDs that are referenced by transactions
    // so we never orphan historical sales, purchases, or patient visits.
    const referencedEntries = entries.filter((e) => referencedIds.has(e.item.id));
    if (referencedEntries.length > 1) {
      for (const e of entries) {
        if (referencedIds.has(e.item.id)) {
          keptByIndex.set(e.index, e.item);
        } else {
          removedIds.push(e.item.id);
          idRemap[e.item.id] = referencedEntries[0].item.id;
          duplicateGroups += 1;
        }
      }
      continue;
    }

    duplicateGroups += 1;
    const deterministicId = buildDeterministicStockId(
      entries[0].item.remedy,
      entries[0].item.potency
    );

    const ranked = [...entries].sort((a, b) => {
      const aRef = referencedIds.has(a.item.id) ? 1 : 0;
      const bRef = referencedIds.has(b.item.id) ? 1 : 0;
      if (aRef !== bRef) return bRef - aRef;

      const aPending = pendingStockIds.has(a.item.id) ? 1 : 0;
      const bPending = pendingStockIds.has(b.item.id) ? 1 : 0;
      if (aPending !== bPending) return bPending - aPending;

      const aSynced = a.item.syncStatus === 'synced' ? 1 : 0;
      const bSynced = b.item.syncStatus === 'synced' ? 1 : 0;
      if (aSynced !== bSynced) return bSynced - aSynced;

      const aTime = a.item.updatedAtMs ?? 0;
      const bTime = b.item.updatedAtMs ?? 0;
      if (aTime !== bTime) return bTime - aTime;

      const aVer = a.item.version ?? 0;
      const bVer = b.item.version ?? 0;
      if (aVer !== bVer) return bVer - aVer;

      const aDet = a.item.id === deterministicId ? 1 : 0;
      const bDet = b.item.id === deterministicId ? 1 : 0;
      if (aDet !== bDet) return bDet - aDet;

      return a.index - b.index;
    });

    const winner = ranked[0];
    const newestEntry = [...entries].sort(
      (a, b) => (b.item.updatedAtMs ?? 0) - (a.item.updatedAtMs ?? 0)
    )[0];

    let mergedWinner: StockItem = winner.item;
    // Preserve price if missing on winner but present on a duplicate copy
    if (mergedWinner.price === undefined) {
      const withPrice = entries.find((e) => typeof e.item.price === 'number' && e.item.price > 0);
      if (withPrice) {
        mergedWinner = { ...mergedWinner, price: withPrice.item.price };
      }
    }
    // If winner was kept strictly because it was referenced, still adopt a strictly newer edit's quantity
    if (
      newestEntry.item.id !== winner.item.id &&
      !pendingStockIds.has(winner.item.id) &&
      (newestEntry.item.updatedAtMs ?? 0) > (winner.item.updatedAtMs ?? 0) &&
      newestEntry.item.quantity !== winner.item.quantity
    ) {
      mergedWinner = {
        ...mergedWinner,
        quantity: newestEntry.item.quantity,
        lastUpdated: newestEntry.item.lastUpdated || mergedWinner.lastUpdated,
        updatedAtMs: newestEntry.item.updatedAtMs,
        version: Math.max(winner.item.version ?? 0, newestEntry.item.version ?? 0),
        syncStatus: 'pending',
      };
    }

    keptByIndex.set(winner.index, mergedWinner);
    for (let i = 1; i < ranked.length; i += 1) {
      const dupId = ranked[i].item.id;
      if (dupId !== winner.item.id) {
        removedIds.push(dupId);
        idRemap[dupId] = winner.item.id;
      }
    }
  }

  const deduped = Array.from(keptByIndex.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, item]) => item);

  return {
    stock: deduped,
    removedIds,
    duplicateGroups,
    idRemap,
  };
}

export function enqueueOrCoalesceSyncOp(
  queue: SyncQueueItem[],
  incoming: SyncQueueItem
): SyncQueueItem[] {
  // Never enqueue duplicate operation IDs
  if (queue.some((item) => item.id === incoming.id)) {
    return queue;
  }

  // Idempotent delta/checkout/restock operations must never overwrite each other
  const isSnapshotUpsert =
    incoming.action === 'upsert' &&
    (incoming.entityType === 'patient' || incoming.entityType === 'stock');

  if (!isSnapshotUpsert) {
    return [...queue, incoming];
  }

  // Replace only an un-synced pending/failed snapshot upsert for the exact same entity
  const existingIdx = queue.findIndex(
    (item) =>
      item.entityType === incoming.entityType &&
      item.entityId === incoming.entityId &&
      item.action === 'upsert' &&
      item.status !== 'synced'
  );

  if (existingIdx === -1) {
    return [...queue, incoming];
  }

  const next = [...queue];
  next[existingIdx] = {
    ...incoming,
    // Keep a fresh operationId for retry tracking while updating the latest snapshot
    retryCount: 0,
  };
  return next;
}

export function computePendingStockDeltas(
  queue: SyncQueueItem[]
): Map<string, number> {
  const deltas = new Map<string, number>();

  for (const op of queue) {
    if (op.status === 'synced') continue;

    if (op.action === 'stock_delta') {
      const stockId = String(op.payload.stockItemId ?? op.entityId ?? '');
      const delta = Number(op.payload.delta ?? 0);
      if (stockId && Number.isFinite(delta) && delta !== 0) {
        deltas.set(stockId, (deltas.get(stockId) ?? 0) + delta);
      }
    } else if (op.action === 'purchase_restock') {
      const purchase = op.payload.purchase as PurchaseRecord | undefined;
      if (purchase?.stockItemId && Number.isFinite(purchase.quantityAdded)) {
        deltas.set(
          purchase.stockItemId,
          (deltas.get(purchase.stockItemId) ?? 0) + purchase.quantityAdded
        );
      }
    } else if (op.action === 'sale_checkout') {
      const receipt = op.payload.receipt as SaleReceipt | undefined;
      if (receipt?.items) {
        for (const line of receipt.items) {
          if (line.stockItemId && !line.skipStockDeduction) {
            deltas.set(
              line.stockItemId,
              (deltas.get(line.stockItemId) ?? 0) - line.quantity
            );
          }
        }
      }
    } else if (op.action === 'sale_void') {
      const restoreMap = op.payload.stockRestores as
        | Record<string, number>
        | undefined;
      if (restoreMap) {
        for (const [stockId, qty] of Object.entries(restoreMap)) {
          if (Number.isFinite(qty) && qty > 0) {
            deltas.set(stockId, (deltas.get(stockId) ?? 0) + qty);
          }
        }
      }
    }
  }

  return deltas;
}

export function reconcileRemoteStockWithPendingDeltas(
  remoteStock: StockItem[],
  localStock: StockItem[],
  queue: SyncQueueItem[]
): { stock: StockItem[]; conflicts: ConflictLogItem[] } {
  const pendingDeltas = computePendingStockDeltas(queue);
  const pendingUpsertIds = new Set(
    queue
      .filter(
        (q) => q.entityType === 'stock' && q.action === 'upsert' && q.status !== 'synced'
      )
      .map((q) => q.entityId)
  );
  const pendingDeleteIds = new Set(
    queue
      .filter(
        (q) => q.entityType === 'stock' && q.action === 'delete' && q.status !== 'synced'
      )
      .map((q) => q.entityId)
  );
  const failedEntityIds = new Set(
    queue
      .filter((q) => q.entityType === 'stock' && q.status === 'failed')
      .map((q) => q.entityId)
  );

  const localById = new Map(localStock.map((s) => [s.id, s]));
  const result = new Map<string, StockItem>();
  const conflicts: ConflictLogItem[] = [];

  for (const remote of remoteStock) {
    if (pendingDeleteIds.has(remote.id)) {
      continue;
    }

    const local = localById.get(remote.id);
    const delta = pendingDeltas.get(remote.id) ?? 0;
    const hasPendingMeta = pendingUpsertIds.has(remote.id);

    if (local && hasPendingMeta) {
      const mergedQty = Math.max(0, remote.quantity + delta);
      if (
        remote.updatedAtMs &&
        local.updatedAtMs &&
        remote.updatedAtMs > local.updatedAtMs
      ) {
        conflicts.push({
          id: generateUuid('conf'),
          entityType: 'stock',
          entityId: remote.id,
          label: `${remote.remedy} (${remote.potency})`,
          summary:
            'Updated on another device while edited offline; kept pending local edits and preserved stock deltas.',
          detectedAtMs: Date.now(),
        });
      }
      result.set(remote.id, {
        ...local,
        quantity: mergedQty,
        syncStatus: failedEntityIds.has(remote.id) ? 'failed' : 'pending',
      });
    } else if (delta !== 0) {
      result.set(remote.id, {
        ...remote,
        quantity: Math.max(0, remote.quantity + delta),
        syncStatus: failedEntityIds.has(remote.id) ? 'failed' : 'pending',
      });
    } else {
      result.set(remote.id, {
        ...remote,
        syncStatus: 'synced',
        lastSyncError: undefined,
      });
    }
  }

  // Keep any newly created local stock items that haven't reached the cloud yet,
  // unless remote already contains the same normalized remedy + potency key.
  const resultKeys = new Set(
    Array.from(result.values()).map((s) => normalizeStockKey(s.remedy, s.potency))
  );
  for (const local of localStock) {
    if (result.has(local.id) || pendingDeleteIds.has(local.id)) continue;
    const localKey = normalizeStockKey(local.remedy, local.potency);
    if (
      resultKeys.has(localKey) &&
      !pendingDeltas.has(local.id)
    ) {
      continue;
    }
    if (
      local.syncStatus !== 'synced' ||
      pendingUpsertIds.has(local.id) ||
      pendingDeltas.has(local.id)
    ) {
      result.set(local.id, {
        ...local,
        syncStatus: failedEntityIds.has(local.id)
          ? 'failed'
          : local.syncStatus ?? 'pending',
      });
      resultKeys.add(localKey);
    }
  }

  return {
    stock: Array.from(result.values()),
    conflicts,
  };
}

function mergeVisitLists(
  remoteVisits: VisitRecord[],
  localVisits: VisitRecord[]
): VisitRecord[] {
  const map = new Map<string, VisitRecord>();
  for (const v of remoteVisits) {
    map.set(v.id, v);
  }
  for (const localV of localVisits) {
    const existing = map.get(localV.id);
    if (!existing) {
      map.set(localV.id, localV);
    } else {
      // Prefer the version with a linked receiptId or higher detail completeness
      const preferLocal =
        (Boolean(localV.receiptId) && !existing.receiptId) ||
        localV.amountCharged !== existing.amountCharged;
      if (preferLocal) {
        map.set(localV.id, localV);
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const d = b.date.localeCompare(a.date);
    if (d !== 0) return d;
    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });
}

export function reconcilePatients(
  remotePatients: Patient[],
  localPatients: Patient[],
  queue: SyncQueueItem[]
): { patients: Patient[]; conflicts: ConflictLogItem[] } {
  const pendingIds = new Set(
    queue
      .filter((q) => q.entityType === 'patient' && q.status !== 'synced')
      .map((q) => q.entityId)
  );
  const failedIds = new Set(
    queue
      .filter((q) => q.entityType === 'patient' && q.status === 'failed')
      .map((q) => q.entityId)
  );
  const pendingDeletes = new Set(
    queue
      .filter(
        (q) =>
          q.entityType === 'patient' &&
          q.action === 'delete' &&
          q.status !== 'synced'
      )
      .map((q) => q.entityId)
  );

  const localById = new Map(localPatients.map((p) => [p.id, p]));
  const merged = new Map<string, Patient>();
  const conflicts: ConflictLogItem[] = [];

  for (const remote of remotePatients) {
    if (pendingDeletes.has(remote.id)) continue;
    const local = localById.get(remote.id);

    if (local && pendingIds.has(remote.id)) {
      const mergedVisits = mergeVisitLists(remote.visits, local.visits);
      if (
        remote.updatedAtMs &&
        local.updatedAtMs &&
        remote.updatedAtMs > local.updatedAtMs
      ) {
        conflicts.push({
          id: generateUuid('conf'),
          entityType: 'patient',
          entityId: remote.id,
          label: `${local.name} (${local.patientCode})`,
          summary:
            'Modified on another device while edited offline; visits were merged safely without losing records.',
          detectedAtMs: Date.now(),
        });
      }
      merged.set(remote.id, {
        ...local,
        visits: mergedVisits,
        syncStatus: failedIds.has(remote.id) ? 'failed' : 'pending',
      });
    } else {
      merged.set(remote.id, {
        ...remote,
        visits: local ? mergeVisitLists(remote.visits, []) : remote.visits,
        syncStatus: 'synced',
        lastSyncError: undefined,
      });
    }
  }

  // Always retain unsynced local patients (e.g., created offline)
  for (const local of localPatients) {
    if (merged.has(local.id) || pendingDeletes.has(local.id)) continue;
    if (local.syncStatus !== 'synced' || pendingIds.has(local.id)) {
      merged.set(local.id, {
        ...local,
        syncStatus: failedIds.has(local.id)
          ? 'failed'
          : local.syncStatus ?? 'pending',
      });
    }
  }

  return {
    patients: Array.from(merged.values()),
    conflicts,
  };
}

export function reconcileSales(
  remoteSales: SaleReceipt[],
  localSales: SaleReceipt[],
  queue: SyncQueueItem[]
): SaleReceipt[] {
  const pendingIds = new Set(
    queue
      .filter((q) => q.entityType === 'sale' && q.status !== 'synced')
      .map((q) => q.entityId)
  );
  const failedIds = new Set(
    queue
      .filter((q) => q.entityType === 'sale' && q.status === 'failed')
      .map((q) => q.entityId)
  );
  const pendingDeletes = new Set(
    queue
      .filter(
        (q) =>
          q.entityType === 'sale' &&
          q.action === 'sale_void' &&
          q.status !== 'synced'
      )
      .map((q) => q.entityId)
  );

  const map = new Map<string, SaleReceipt>();
  for (const remote of remoteSales) {
    if (pendingDeletes.has(remote.id)) continue;
    map.set(remote.id, {
      ...remote,
      syncStatus: pendingIds.has(remote.id)
        ? failedIds.has(remote.id)
          ? 'failed'
          : 'pending'
        : 'synced',
      lastSyncError: undefined,
    });
  }

  for (const local of localSales) {
    if (map.has(local.id) || pendingDeletes.has(local.id)) continue;
    if (local.syncStatus !== 'synced' || pendingIds.has(local.id)) {
      map.set(local.id, {
        ...local,
        syncStatus: failedIds.has(local.id)
          ? 'failed'
          : local.syncStatus ?? 'pending',
      });
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export function reconcilePurchases(
  remotePurchases: PurchaseRecord[],
  localPurchases: PurchaseRecord[],
  queue: SyncQueueItem[]
): PurchaseRecord[] {
  const pendingIds = new Set(
    queue
      .filter((q) => q.entityType === 'purchase' && q.status !== 'synced')
      .map((q) => q.entityId)
  );
  const failedIds = new Set(
    queue
      .filter((q) => q.entityType === 'purchase' && q.status === 'failed')
      .map((q) => q.entityId)
  );

  const map = new Map<string, PurchaseRecord>();
  for (const remote of remotePurchases) {
    map.set(remote.id, {
      ...remote,
      syncStatus: pendingIds.has(remote.id)
        ? failedIds.has(remote.id)
          ? 'failed'
          : 'pending'
        : 'synced',
      lastSyncError: undefined,
    });
  }

  for (const local of localPurchases) {
    if (map.has(local.id)) continue;
    if (local.syncStatus !== 'synced' || pendingIds.has(local.id)) {
      map.set(local.id, {
        ...local,
        syncStatus: failedIds.has(local.id)
          ? 'failed'
          : local.syncStatus ?? 'pending',
      });
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    b.purchasedAt.localeCompare(a.purchasedAt)
  );
}

export function buildBackupPayload(input: {
  clinicId: string;
  patients: Patient[];
  stock: StockItem[];
  sales: SaleReceipt[];
  purchases: PurchaseRecord[];
}): ClinicBackupPayload {
  return {
    schemaVersion: 1,
    app: 'ittefaq-homeo',
    exportedAt: new Date().toISOString(),
    clinicId: input.clinicId,
    patients: input.patients,
    stock: input.stock,
    sales: input.sales,
    purchases: input.purchases,
  };
}

export function validateAndParseBackup(
  rawJson: string
): { ok: true; data: ClinicBackupPayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Invalid backup format.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'ittefaq-homeo' || obj.schemaVersion !== 1) {
    return {
      ok: false,
      error: 'Unsupported backup file. Select an Ittefaq Homeo backup (.json).',
    };
  }

  if (
    !Array.isArray(obj.patients) ||
    !Array.isArray(obj.stock) ||
    !Array.isArray(obj.sales)
  ) {
    return {
      ok: false,
      error: 'Backup file is missing patients, stock, or sales data.',
    };
  }

  const patients = (obj.patients as unknown[]).filter(
    (p): p is Patient =>
      Boolean(p) &&
      typeof p === 'object' &&
      typeof (p as Patient).id === 'string' &&
      typeof (p as Patient).name === 'string' &&
      Array.isArray((p as Patient).visits)
  );

  const stock = (obj.stock as unknown[]).filter(
    (s): s is StockItem =>
      Boolean(s) &&
      typeof s === 'object' &&
      typeof (s as StockItem).id === 'string' &&
      typeof (s as StockItem).remedy === 'string' &&
      typeof (s as StockItem).quantity === 'number'
  );

  const sales = (obj.sales as unknown[]).filter(
    (s): s is SaleReceipt =>
      Boolean(s) &&
      typeof s === 'object' &&
      typeof (s as SaleReceipt).id === 'string' &&
      Array.isArray((s as SaleReceipt).items)
  );

  const purchases = Array.isArray(obj.purchases)
    ? (obj.purchases as unknown[]).filter(
        (p): p is PurchaseRecord =>
          Boolean(p) &&
          typeof p === 'object' &&
          typeof (p as PurchaseRecord).id === 'string' &&
          typeof (p as PurchaseRecord).stockItemId === 'string'
      )
    : [];

  return {
    ok: true,
    data: {
      schemaVersion: 1,
      app: 'ittefaq-homeo',
      exportedAt:
        typeof obj.exportedAt === 'string'
          ? obj.exportedAt
          : new Date().toISOString(),
      clinicId:
        typeof obj.clinicId === 'string'
          ? obj.clinicId
          : 'ittefaq-homeo-main',
      patients,
      stock,
      sales,
      purchases,
    },
  };
}

export function mergeBackupRestore(
  current: {
    patients: Patient[];
    stock: StockItem[];
    sales: SaleReceipt[];
    purchases: PurchaseRecord[];
  },
  backup: ClinicBackupPayload,
  mode: 'merge' | 'replace'
): {
  patients: Patient[];
  stock: StockItem[];
  sales: SaleReceipt[];
  purchases: PurchaseRecord[];
} {
  if (mode === 'replace') {
    return {
      patients: backup.patients.map((p) => ({ ...p, syncStatus: 'pending' })),
      stock: backup.stock.map((s) => ({ ...s, syncStatus: 'pending' })),
      sales: backup.sales.map((s) => ({ ...s, syncStatus: 'pending' })),
      purchases: backup.purchases.map((p) => ({ ...p, syncStatus: 'pending' })),
    };
  }

  const patientMap = new Map<string, Patient>(
    current.patients.map((p) => [p.id, p])
  );
  for (const incoming of backup.patients) {
    const existing = patientMap.get(incoming.id);
    if (!existing) {
      patientMap.set(incoming.id, { ...incoming, syncStatus: 'pending' });
    } else {
      patientMap.set(incoming.id, {
        ...existing,
        visits: mergeVisitLists(existing.visits, incoming.visits),
        syncStatus: 'pending',
      });
    }
  }

  const stockMap = new Map<string, StockItem>(
    current.stock.map((s) => [s.id, s])
  );
  const stockKeys = new Set(
    current.stock.map((s) => normalizeStockKey(s.remedy, s.potency))
  );
  for (const incoming of backup.stock) {
    const incomingKey = normalizeStockKey(incoming.remedy, incoming.potency);
    if (!stockMap.has(incoming.id) && !stockKeys.has(incomingKey)) {
      stockMap.set(incoming.id, { ...incoming, syncStatus: 'pending' });
      stockKeys.add(incomingKey);
    }
  }

  const salesMap = new Map<string, SaleReceipt>(
    current.sales.map((s) => [s.id, s])
  );
  for (const incoming of backup.sales) {
    if (!salesMap.has(incoming.id)) {
      salesMap.set(incoming.id, { ...incoming, syncStatus: 'pending' });
    }
  }

  const purchaseMap = new Map<string, PurchaseRecord>(
    current.purchases.map((p) => [p.id, p])
  );
  for (const incoming of backup.purchases) {
    if (!purchaseMap.has(incoming.id)) {
      purchaseMap.set(incoming.id, { ...incoming, syncStatus: 'pending' });
    }
  }

  return {
    patients: Array.from(patientMap.values()),
    stock: Array.from(stockMap.values()),
    sales: Array.from(salesMap.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    ),
    purchases: Array.from(purchaseMap.values()).sort((a, b) =>
      b.purchasedAt.localeCompare(a.purchasedAt)
    ),
  };
}

/**
 * Safely merges processed operation statuses back into the latest live queue
 * so items added or coalesced while an async sync was running are never lost.
 */
export function mergeProcessedSyncQueue(
  latestQueue: SyncQueueItem[],
  processedItems: SyncQueueItem[]
): SyncQueueItem[] {
  if (processedItems.length === 0) return latestQueue;
  const processedById = new Map(processedItems.map((item) => [item.id, item]));
  return latestQueue.map((item) => {
    const updated = processedById.get(item.id);
    if (!updated) return item;
    if (updated.status === 'synced' || updated.updatedAtMs >= item.updatedAtMs) {
      return updated;
    }
    return item;
  });
}

/**
 * Groups independent pending/failed stock upserts into batches of `batchSize`
 * for fast multi-item cloud commits while preserving strict sequential order
 * for any stock item that also has deltas/deletes/purchases/sales in the queue.
 */
export function partitionSyncQueueForExecution(
  queue: SyncQueueItem[],
  batchSize = 20
): {
  batchableStockUpserts: SyncQueueItem[][];
  batchableStockDeletes: SyncQueueItem[][];
  sequentialOps: SyncQueueItem[];
} {
  const unsynced = queue.filter((op) => op.status !== 'synced');
  const stockOpCountByEntity = new Map<string, number>();

  for (const op of unsynced) {
    if (op.entityType === 'stock') {
      stockOpCountByEntity.set(
        op.entityId,
        (stockOpCountByEntity.get(op.entityId) ?? 0) + 1
      );
    } else if (op.entityType === 'purchase') {
      const purchase = op.payload.purchase as PurchaseRecord | undefined;
      if (purchase?.stockItemId) {
        stockOpCountByEntity.set(
          purchase.stockItemId,
          (stockOpCountByEntity.get(purchase.stockItemId) ?? 0) + 1
        );
      }
    } else if (op.entityType === 'sale') {
      const receipt = op.payload.receipt as SaleReceipt | undefined;
      if (receipt?.items) {
        for (const line of receipt.items) {
          if (line.stockItemId && !line.skipStockDeduction) {
            stockOpCountByEntity.set(
              line.stockItemId,
              (stockOpCountByEntity.get(line.stockItemId) ?? 0) + 1
            );
          }
        }
      }
    }
  }

  const batchableUpserts: SyncQueueItem[] = [];
  const batchableDeletes: SyncQueueItem[] = [];
  const sequentialOps: SyncQueueItem[] = [];

  for (const op of unsynced) {
    const isIndependentStockOp =
      op.entityType === 'stock' &&
      (stockOpCountByEntity.get(op.entityId) ?? 0) === 1;

    if (isIndependentStockOp && op.action === 'upsert') {
      batchableUpserts.push(op);
    } else if (isIndependentStockOp && op.action === 'delete') {
      batchableDeletes.push(op);
    } else {
      sequentialOps.push(op);
    }
  }

  const size = Math.max(1, Math.round(batchSize));
  const chunk = (list: SyncQueueItem[]) => {
    const out: SyncQueueItem[][] = [];
    for (let i = 0; i < list.length; i += size) {
      out.push(list.slice(i, i + size));
    }
    return out;
  };

  return {
    batchableStockUpserts: chunk(batchableUpserts),
    batchableStockDeletes: chunk(batchableDeletes),
    sequentialOps,
  };
}

export function isTransientNetworkError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  return (
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('unavailable') ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('deadline-exceeded') ||
    msg.includes('failed to fetch') ||
    msg.includes('could not reach cloud firestore')
  );
}
