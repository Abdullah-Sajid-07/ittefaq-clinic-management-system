import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Patient,
  PurchaseRecord,
  SaleReceipt,
  StockItem,
  SyncQueueItem,
} from '../types/clinic';
import {
  buildBackupPayload,
  buildDeterministicStockId,
  computePendingStockDeltas,
  deduplicateStockItems,
  enqueueOrCoalesceSyncOp,
  generateUuid,
  isTransientNetworkError,
  mergeBackupRestore,
  mergeProcessedSyncQueue,
  normalizeStockKey,
  partitionSyncQueueForExecution,
  reconcilePatients,
  reconcilePurchases,
  reconcileRemoteStockWithPendingDeltas,
  reconcileSales,
  validateAndParseBackup,
} from './syncLogic';

function makeOp(overrides: Partial<SyncQueueItem>): SyncQueueItem {
  return {
    id: generateUuid('op'),
    clinicId: 'ittefaq-homeo-main',
    entityType: 'patient',
    entityId: 'pat-1',
    action: 'upsert',
    summary: 'Op',
    payload: {},
    status: 'pending',
    retryCount: 0,
    createdAtMs: 1000,
    updatedAtMs: 1000,
    ...overrides,
  };
}

test('generateUuid creates unique Firestore-safe IDs', () => {
  const a = generateUuid('pat');
  const b = generateUuid('pat');
  assert.notEqual(a, b);
  assert.match(a, /^[a-zA-Z0-9_-]+$/);
  assert.match(b, /^[a-zA-Z0-9_-]+$/);
});

test('enqueueOrCoalesceSyncOp prevents duplicate op IDs and preserves distinct transactions', () => {
  const op1 = makeOp({ id: 'op-dup', entityType: 'sale', entityId: 'sale-1', action: 'sale_checkout' });
  const op2 = makeOp({ id: 'op-dup', entityType: 'sale', entityId: 'sale-1', action: 'sale_checkout' });
  const op3 = makeOp({ id: 'op-sale-2', entityType: 'sale', entityId: 'sale-2', action: 'sale_checkout' });

  let queue: SyncQueueItem[] = [];
  queue = enqueueOrCoalesceSyncOp(queue, op1);
  queue = enqueueOrCoalesceSyncOp(queue, op2);
  queue = enqueueOrCoalesceSyncOp(queue, op3);
  assert.equal(queue.length, 2);

  // Pending patient snapshot upserts coalesce into latest while synced ones stay separate
  const pOld = makeOp({ id: 'op-p1', entityType: 'patient', entityId: 'pat-1', action: 'upsert', summary: 'v1' });
  const pNew = makeOp({ id: 'op-p2', entityType: 'patient', entityId: 'pat-1', action: 'upsert', summary: 'v2' });
  let patQ = enqueueOrCoalesceSyncOp([], pOld);
  patQ = enqueueOrCoalesceSyncOp(patQ, pNew);
  assert.equal(patQ.length, 1);
  assert.equal(patQ[0].summary, 'v2');
});

test('computePendingStockDeltas sums stock adjustments, purchases, and POS sales while ignoring synced & skipStockDeduction', () => {
  const receipt: SaleReceipt = {
    id: 'sale-1',
    receiptNumber: 'RCP-1001',
    createdAt: '2026-12-27T10:00:00.000Z',
    customerName: 'Ali',
    items: [
      { id: 'l1', stockItemId: 'stk-1', name: 'Arnica', unitPrice: 200, quantity: 2 },
      { id: 'l2', stockItemId: 'stk-2', name: 'Syrup', unitPrice: 300, quantity: 1, skipStockDeduction: true },
    ],
    subtotal: 700,
    discount: 0,
    total: 700,
    paymentMethod: 'Cash',
  };

  const purchase: PurchaseRecord = {
    id: 'pur-1',
    stockItemId: 'stk-1',
    remedy: 'Arnica',
    potency: '30',
    unit: 'Bottle (30ml)',
    quantityAdded: 10,
    unitCost: 100,
    totalCost: 1000,
    purchasedAt: '2026-12-27T09:00:00.000Z',
  };

  const queue: SyncQueueItem[] = [
    makeOp({ entityType: 'stock', entityId: 'stk-1', action: 'stock_delta', payload: { stockItemId: 'stk-1', delta: -1 } }),
    makeOp({ entityType: 'purchase', entityId: 'pur-1', action: 'purchase_restock', payload: { purchase } }),
    makeOp({ entityType: 'sale', entityId: 'sale-1', action: 'sale_checkout', payload: { receipt } }),
    makeOp({ entityType: 'stock', entityId: 'stk-1', action: 'stock_delta', status: 'synced', payload: { stockItemId: 'stk-1', delta: -5 } }),
  ];

  const deltas = computePendingStockDeltas(queue);
  assert.equal(deltas.get('stk-1'), -1 + 10 - 2);
  assert.equal(deltas.get('stk-2'), undefined);
});

test('reconcileRemoteStockWithPendingDeltas handles concurrent offline inventory updates without losing local deltas', () => {
  const remoteStock: StockItem[] = [
    {
      id: 'stk-1',
      remedy: 'Nux Vomica',
      potency: '30',
      quantity: 8, // Cloud already reflects another device's sale of 2 (was 10 -> 8)
      minThreshold: 3,
      unit: 'Bottle (30ml)',
      lastUpdated: '2026-12-27',
      updatedAtMs: 2000,
      version: 2,
    },
  ];
  const localStock: StockItem[] = [
    {
      id: 'stk-1',
      remedy: 'Nux Vomica',
      potency: '30',
      quantity: 7, // Locally sold 3 while offline
      minThreshold: 3,
      unit: 'Bottle (30ml)',
      lastUpdated: '2026-12-27',
      updatedAtMs: 1500,
      version: 2,
      syncStatus: 'pending',
    },
    {
      id: 'stk-local-new',
      remedy: 'Belladonna',
      potency: '200',
      quantity: 5,
      minThreshold: 2,
      unit: 'Bottle (30ml)',
      lastUpdated: '2026-12-27',
      syncStatus: 'failed',
    },
  ];
  const queue: SyncQueueItem[] = [
    makeOp({ entityType: 'stock', entityId: 'stk-1', action: 'stock_delta', payload: { stockItemId: 'stk-1', delta: -3 } }),
    makeOp({ entityType: 'stock', entityId: 'stk-local-new', action: 'upsert', status: 'failed' }),
  ];

  const res = reconcileRemoteStockWithPendingDeltas(remoteStock, localStock, queue);
  const s1 = res.stock.find((s) => s.id === 'stk-1');
  const s2 = res.stock.find((s) => s.id === 'stk-local-new');
  assert.equal(s1?.quantity, 5); // 8 remote - 3 pending local delta = 5!
  assert.equal(s1?.syncStatus, 'pending');
  assert.equal(s2?.syncStatus, 'failed'); // Failed local items are NEVER deleted!
});

test('reconcilePatients merges visits across devices and preserves unsynced local patients', () => {
  const remote: Patient[] = [
    {
      id: 'pat-1',
      patientCode: 'IH-1001',
      name: 'Ahmed',
      relation: 'S/O',
      guardianName: 'Tariq',
      age: 35,
      area: 'Gulberg',
      phone: '0300-1112233',
      complaint: 'Headache',
      createdAt: '2026-12-26',
      updatedAtMs: 3000,
      visits: [
        { id: 'v-remote', date: '2026-12-27', remedy: 'Belladonna', potency: '30', instructions: '5 drops 3 times' },
      ],
    },
  ];
  const local: Patient[] = [
    {
      id: 'pat-1',
      patientCode: 'IH-1001',
      name: 'Ahmed',
      relation: 'S/O',
      guardianName: 'Tariq',
      age: 35,
      area: 'Gulberg',
      phone: '0300-1112233',
      complaint: 'Headache',
      createdAt: '2026-12-26',
      updatedAtMs: 2500,
      syncStatus: 'pending',
      visits: [
        { id: 'v-local', date: '2026-12-27', remedy: 'Bryonia', potency: '30', instructions: '10 drops 3 times' },
      ],
    },
    {
      id: 'pat-offline',
      patientCode: 'IH-1002',
      name: 'Offline Patient',
      relation: 'D/O',
      guardianName: 'Karim',
      age: 22,
      area: 'Model Town',
      phone: '0321-7654321',
      complaint: 'Cough',
      createdAt: '2026-12-27',
      syncStatus: 'pending',
      visits: [],
    },
  ];
  const queue: SyncQueueItem[] = [
    makeOp({ entityType: 'patient', entityId: 'pat-1', action: 'upsert' }),
    makeOp({ entityType: 'patient', entityId: 'pat-offline', action: 'upsert' }),
  ];

  const merged = reconcilePatients(remote, local, queue);
  const p1 = merged.patients.find((p) => p.id === 'pat-1');
  const p2 = merged.patients.find((p) => p.id === 'pat-offline');
  assert.equal(p1?.visits.length, 2);
  assert.ok(p1?.visits.some((v) => v.id === 'v-remote'));
  assert.ok(p1?.visits.some((v) => v.id === 'v-local'));
  assert.equal(merged.conflicts.length, 1);
  assert.equal(p2?.name, 'Offline Patient');
});

test('reconcileSales and reconcilePurchases prevent duplicates while retaining unsynced records', () => {
  const sale: SaleReceipt = {
    id: 'sale-1',
    receiptNumber: 'RCP-1001',
    createdAt: '2026-12-27T10:00:00.000Z',
    customerName: 'Walk-in',
    items: [],
    subtotal: 500,
    discount: 0,
    total: 500,
    paymentMethod: 'Cash',
    syncStatus: 'pending',
  };
  const mergedSales = reconcileSales([sale], [sale], []);
  assert.equal(mergedSales.length, 1);

  const pur: PurchaseRecord = {
    id: 'pur-1',
    stockItemId: 'stk-1',
    remedy: 'Arnica',
    potency: '30',
    unit: 'Bottle (30ml)',
    quantityAdded: 5,
    unitCost: 100,
    totalCost: 500,
    purchasedAt: '2026-12-27T08:00:00.000Z',
    syncStatus: 'pending',
  };
  const mergedPur = reconcilePurchases([pur], [pur], []);
  assert.equal(mergedPur.length, 1);
});

test('backup export, validation, and merge restore preserve patient visits and reject malformed JSON', () => {
  const invalid = validateAndParseBackup('{"not":"valid"}');
  assert.equal(invalid.ok, false);

  const backup = buildBackupPayload({
    clinicId: 'ittefaq-homeo-main',
    patients: [
      {
        id: 'pat-1',
        patientCode: 'IH-1001',
        name: 'Bilal',
        relation: 'S/O',
        guardianName: 'Aslam',
        age: 40,
        area: 'Johar Town',
        phone: '0300-0000000',
        complaint: 'Fever',
        createdAt: '2026-12-26',
        visits: [{ id: 'v-backup', date: '2026-12-26', remedy: 'Aconite', potency: '30', instructions: '5 drops 3 times' }],
      },
    ],
    stock: [],
    sales: [],
    purchases: [],
  });

  const parsed = validateAndParseBackup(JSON.stringify(backup));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const merged = mergeBackupRestore(
      {
        patients: [
          {
            id: 'pat-1',
            patientCode: 'IH-1001',
            name: 'Bilal',
            relation: 'S/O',
            guardianName: 'Aslam',
            age: 40,
            area: 'Johar Town',
            phone: '0300-0000000',
            complaint: 'Fever',
            createdAt: '2026-12-26',
            visits: [{ id: 'v-current', date: '2026-12-27', remedy: 'Ars Alb', potency: '30', instructions: '10 drops 3 times' }],
          },
        ],
        stock: [],
        sales: [],
        purchases: [],
      },
      parsed.data,
      'merge'
    );
    assert.equal(merged.patients[0].visits.length, 2);
  }
});

test('partitionSyncQueueForExecution batches independent stock upserts and keeps dependent deltas sequential', () => {
  const ops: SyncQueueItem[] = [
    makeOp({ id: 'op-1', entityType: 'stock', entityId: 'stk-1', action: 'upsert' }),
    makeOp({ id: 'op-2', entityType: 'stock', entityId: 'stk-2', action: 'upsert' }),
    makeOp({ id: 'op-3', entityType: 'stock', entityId: 'stk-3', action: 'upsert' }),
    // stk-3 also has a pending delta, so stk-3 must stay sequential!
    makeOp({ id: 'op-4', entityType: 'stock', entityId: 'stk-3', action: 'stock_delta' }),
    makeOp({ id: 'op-5', entityType: 'patient', entityId: 'pat-1', action: 'upsert' }),
    makeOp({ id: 'op-done', entityType: 'stock', entityId: 'stk-9', action: 'upsert', status: 'synced' }),
  ];

  const { batchableStockUpserts, batchableStockDeletes, sequentialOps } =
    partitionSyncQueueForExecution(
      [
        ...ops,
        makeOp({ id: 'op-del-1', entityType: 'stock', entityId: 'stk-dup-1', action: 'delete' }),
      ],
      2
    );
  assert.equal(batchableStockUpserts.length, 1);
  assert.deepEqual(
    batchableStockUpserts[0].map((o) => o.id),
    ['op-1', 'op-2']
  );
  assert.equal(batchableStockDeletes.length, 1);
  assert.deepEqual(
    batchableStockDeletes[0].map((o) => o.id),
    ['op-del-1']
  );
  assert.deepEqual(
    sequentialOps.map((o) => o.id),
    ['op-3', 'op-4', 'op-5']
  );
});

test('mergeProcessedSyncQueue updates completed batch items without dropping newly added concurrent ops', () => {
  const op1 = makeOp({ id: 'op-1', status: 'pending', updatedAtMs: 1000 });
  const op2 = makeOp({ id: 'op-2', status: 'pending', updatedAtMs: 1000 });
  const opNew = makeOp({ id: 'op-new', status: 'pending', updatedAtMs: 2000 });

  const merged = mergeProcessedSyncQueue(
    [op1, op2, opNew],
    [{ ...op1, status: 'synced', updatedAtMs: 1500 }]
  );

  assert.equal(merged.length, 3);
  assert.equal(merged[0].status, 'synced');
  assert.equal(merged[1].status, 'pending');
  assert.equal(merged[2].id, 'op-new');
  assert.equal(merged[2].status, 'pending');
});

test('isTransientNetworkError identifies mobile timeouts and offline errors without false positives on permission errors', () => {
  assert.equal(isTransientNetworkError(new Error('Cloud stock batch upload timed out')), true);
  assert.equal(isTransientNetworkError(new Error('Failed to get document because the client is offline.')), true);
  assert.equal(isTransientNetworkError(new Error('Missing or insufficient permissions.')), false);
});

test('buildDeterministicStockId normalizes casing and spacing while keeping distinct potencies unique', () => {
  const a = buildDeterministicStockId('Abies Nigra', '30 (Masood)');
  const b = buildDeterministicStockId('  abies   nigra ', '30 (masood)');
  const c = buildDeterministicStockId('Abies Nigra', '200');
  const d = buildDeterministicStockId('CT-1 Anemrosis', 'Tablets');
  const e = buildDeterministicStockId('CT 1 Anemrosis', 'Tablets');

  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(d, e);
  assert.equal(normalizeStockKey('Alfalfa  Syrup', 'Syrup'), 'alfalfa syrup||syrup');
});

test('deduplicateStockItems merges duplicate imports without summing quantities and preserves referenced IDs and distinct potencies', () => {
  const items: StockItem[] = [
    { id: 'stk-a1', remedy: 'Abies Nigra', potency: '30 (Masood)', quantity: 1, minThreshold: 1, unit: 'Bottle (30ml)', lastUpdated: '2026-12-30', updatedAtMs: 1000, syncStatus: 'synced' },
    { id: 'stk-a2', remedy: 'Abies Nigra', potency: '30 (Masood)', quantity: 1, minThreshold: 1, unit: 'Bottle (30ml)', lastUpdated: '2026-12-30', updatedAtMs: 2000, syncStatus: 'synced' },
    { id: 'stk-b1', remedy: 'Alfalfa Syrup', potency: 'Syrup', quantity: 4, minThreshold: 1, unit: 'Syrup', lastUpdated: '2026-12-30', updatedAtMs: 1000, syncStatus: 'synced' },
    { id: 'stk-b2', remedy: 'alfalfa   syrup', potency: 'syrup', quantity: 4, minThreshold: 1, unit: 'Syrup', price: 350, lastUpdated: '2026-12-30', updatedAtMs: 1500, syncStatus: 'synced' },
    { id: 'stk-c-diff', remedy: 'Abies Nigra', potency: '200', quantity: 2, minThreshold: 1, unit: 'Bottle (30ml)', lastUpdated: '2026-12-30', updatedAtMs: 1000, syncStatus: 'synced' },
  ];

  // stk-a1 is referenced by a sale, so keep stk-a1 even though stk-a2 is newer
  const result = deduplicateStockItems(items, {
    referencedIds: new Set(['stk-a1']),
  });

  assert.equal(result.stock.length, 3);
  assert.deepEqual(result.removedIds.sort(), ['stk-a2', 'stk-b1']);

  const abies30 = result.stock.find((s) => s.id === 'stk-a1');
  assert.equal(abies30?.quantity, 1); // NOT doubled to 2

  const alfalfa = result.stock.find((s) => s.id === 'stk-b2');
  assert.equal(alfalfa?.quantity, 4); // NOT doubled to 8
  assert.equal(alfalfa?.price, 350);

  const abies200 = result.stock.find((s) => s.id === 'stk-c-diff');
  assert.equal(abies200?.quantity, 2); // Distinct potency preserved

  // If BOTH duplicate IDs are referenced by historical transactions, neither is deleted
  const bothReferenced = deduplicateStockItems(items.slice(0, 2), {
    referencedIds: new Set(['stk-a1', 'stk-a2']),
  });
  assert.equal(bothReferenced.stock.length, 2);
  assert.equal(bothReferenced.removedIds.length, 0);
});

test('reconcileRemoteStockWithPendingDeltas does not duplicate an unsynced local copy when remote has the same normalized key', () => {
  const remote: StockItem[] = [
    { id: 'stk-remote-1', remedy: 'Alfalfa Syrup', potency: 'Syrup', quantity: 4, minThreshold: 1, unit: 'Syrup', lastUpdated: '2026-12-30', updatedAtMs: 2000, syncStatus: 'synced' },
  ];
  const local: StockItem[] = [
    { id: 'stk-local-random', remedy: 'Alfalfa Syrup', potency: 'Syrup', quantity: 4, minThreshold: 1, unit: 'Syrup', lastUpdated: '2026-12-30', updatedAtMs: 1000, syncStatus: 'pending' },
  ];
  const queue: SyncQueueItem[] = [
    makeOp({ entityType: 'stock', entityId: 'stk-local-random', action: 'upsert' }),
  ];

  const merged = reconcileRemoteStockWithPendingDeltas(remote, local, queue);
  assert.equal(merged.stock.length, 1);
  assert.equal(merged.stock[0].id, 'stk-remote-1');
});

test('mergeBackupRestore skips backup stock items that duplicate an existing normalized key', () => {
  const merged = mergeBackupRestore(
    {
      patients: [],
      stock: [
        { id: 'stk-1', remedy: 'Abies Nigra', potency: '30 (Masood)', quantity: 1, minThreshold: 1, unit: 'Bottle (30ml)', lastUpdated: '2026-12-30' },
      ],
      sales: [],
      purchases: [],
    },
    buildBackupPayload({
      clinicId: 'ittefaq-homeo-main',
      patients: [],
      stock: [
        { id: 'stk-other-id', remedy: 'abies nigra', potency: '30 (masood)', quantity: 1, minThreshold: 1, unit: 'Bottle (30ml)', lastUpdated: '2026-12-30' },
        { id: 'stk-new', remedy: 'Sulphur', potency: '200', quantity: 2, minThreshold: 1, unit: 'Bottle (30ml)', lastUpdated: '2026-12-30' },
      ],
      sales: [],
      purchases: [],
    }),
    'merge'
  );
  assert.equal(merged.stock.length, 2);
});
