import { onAuthStateChanged } from 'firebase/auth';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HeaderBotanicalWatermark } from './components/BotanicalGraphics';
import { BottomDock } from './components/BottomDock';
import {
  PatientFormModal,
  StockFormModal,
  VisitEditModal,
} from './components/ClinicModals';
import { VIEW_TRANSITION } from './components/MotionPrimitives';
import { NewVisitView } from './components/NewVisitView';
import { PatientDetailView } from './components/PatientDetailView';
import { PatientsView } from './components/PatientsView';
import { PosView } from './components/PosView';
import { PurchaseModal } from './components/PurchaseModal';
import { ReceiptModal } from './components/ReceiptModal';
import { StockImportModal } from './components/StockImportModal';
import { StoreStockView } from './components/StoreStockView';
import { SyncCenterModal } from './components/SyncCenterModal';
import {
  ensureClinicMembership,
  processSyncQueue,
  pullClinicDataFromCloud,
  signInWithGoogle,
  signOutClinic,
} from './services/cloudSync';
import { auth } from './services/firebase';
import {
  DEFAULT_CLINIC_ID,
  initAndLoadLocalDb,
  saveConflictsStore,
  saveMetaValue,
  savePatientsStore,
  savePurchasesStore,
  saveSalesStore,
  saveStockStore,
  saveSyncQueueStore,
} from './services/localDb';
import {
  ActiveTab,
  CachedAuthProfile,
  ClinicBackupPayload,
  ClinicRoute,
  ConflictLogItem,
  Patient,
  PurchaseRecord,
  SaleItem,
  SaleReceipt,
  StockItem,
  SyncQueueItem,
  VisitRecord,
} from './types/clinic';
import {
  buildLastSaleByPatientMap,
  buildSaleItemsFromVisit,
  createId,
  formatCurrency,
  formatLooseFormula,
  generateNextPatientCode,
  getSaleItemCategory,
  getTodayIso,
  getVisitRemedies,
  parseStockQuantity,
  sortVisitsNewestFirst,
  splitLooseRemediesByGroup,
} from './utils/format';
import {
  mergeImportedStockItems,
  StockImportConflictMode,
  StockImportDraft,
} from './utils/stockImport';
import {
  buildDeterministicStockId,
  deduplicateStockItems,
  enqueueOrCoalesceSyncOp,
  generateUuid,
  mergeBackupRestore,
  mergeProcessedSyncQueue,
  normalizeStockKey,
  reconcilePatients,
  reconcilePurchases,
  reconcileRemoteStockWithPendingDeltas,
  reconcileSales,
} from './utils/syncLogic';

function collectReferencedStockIds(
  patients: Patient[],
  sales: SaleReceipt[],
  purchases: PurchaseRecord[]
): Set<string> {
  const ids = new Set<string>();
  for (const patient of patients) {
    for (const visit of patient.visits) {
      if (visit.remedies) {
        for (const rem of visit.remedies) {
          if (rem.stockItemId) ids.add(rem.stockItemId);
        }
      }
    }
  }
  for (const sale of sales) {
    for (const item of sale.items) {
      if (item.stockItemId) ids.add(item.stockItemId);
    }
  }
  for (const purchase of purchases) {
    if (purchase.stockItemId) ids.add(purchase.stockItemId);
  }
  return ids;
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [clinicId, setClinicId] = useState<string>(DEFAULT_CLINIC_ID);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [conflicts, setConflicts] = useState<ConflictLogItem[]>([]);
  const [lastSyncedAtMs, setLastSyncedAtMs] = useState<number | null>(null);
  const [authProfile, setAuthProfile] = useState<CachedAuthProfile | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);

  // Navigation & POS handoff state
  const [route, setRoute] = useState<ClinicRoute>(() => ({ view: 'patients' }));
  const [lastSelectedPatientId, setLastSelectedPatientId] = useState<string>('');
  const [posPatientId, setPosPatientId] = useState<string>('');
  const [pendingPosItems, setPendingPosItems] = useState<SaleItem[]>([]);
  const [pendingPosVisitId, setPendingPosVisitId] = useState<string>('');

  // Modals state
  const [patientModal, setPatientModal] = useState<
    { mode: 'add'; stayInPos?: boolean } | { mode: 'edit'; patient: Patient } | null
  >(null);
  const [editingVisit, setEditingVisit] = useState<{
    patientId: string;
    visit: VisitRecord;
  } | null>(null);
  const [stockModal, setStockModal] = useState<
    { mode: 'add' } | { mode: 'edit'; item: StockItem } | null
  >(null);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [stockImportModalOpen, setStockImportModalOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<SaleReceipt | null>(null);

  // Subtle confirmation toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Live refs for async sync loops so latest state is never stale
  const patientsRef = useRef(patients);
  const stockRef = useRef(stock);
  const salesRef = useRef(sales);
  const purchasesRef = useRef(purchases);
  const syncQueueRef = useRef(syncQueue);
  const authProfileRef = useRef(authProfile);
  const clinicIdRef = useRef(clinicId);
  const syncDebounceRef = useRef<number | null>(null);
  const syncingLockRef = useRef(false);
  const resyncPendingRef = useRef(false);

  patientsRef.current = patients;
  stockRef.current = stock;
  salesRef.current = sales;
  purchasesRef.current = purchases;
  syncQueueRef.current = syncQueue;
  authProfileRef.current = authProfile;
  clinicIdRef.current = clinicId;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  // Hydrate clinic state from IndexedDB (including automatic one-time migration from legacy localStorage)
  useEffect(() => {
    let active = true;
    initAndLoadLocalDb()
      .then((state) => {
        if (!active) return;
        const referencedIds = collectReferencedStockIds(
          state.patients,
          state.sales,
          state.purchases
        );
        const pendingStockIds = new Set(
          state.syncQueue
            .filter((q) => q.entityType === 'stock' && q.status !== 'synced')
            .map((q) => q.entityId)
        );
        const deduped = deduplicateStockItems(state.stock, {
          referencedIds,
          pendingStockIds,
        });

        let initialQueue = state.syncQueue;
        if (deduped.removedIds.length > 0) {
          const removedSet = new Set(deduped.removedIds);
          const stockById = new Map(state.stock.map((s) => [s.id, s]));
          const now = Date.now();
          initialQueue = initialQueue.filter(
            (q) =>
              !(
                q.entityType === 'stock' &&
                q.action === 'upsert' &&
                q.status !== 'synced' &&
                removedSet.has(q.entityId)
              )
          );
          for (const dupId of deduped.removedIds) {
            const dupItem = stockById.get(dupId);
            if (dupItem?.syncStatus !== 'synced') continue;
            const alreadyDeleting = initialQueue.some(
              (q) =>
                q.entityType === 'stock' &&
                q.entityId === dupId &&
                q.action === 'delete' &&
                q.status !== 'synced'
            );
            if (!alreadyDeleting) {
              initialQueue = enqueueOrCoalesceSyncOp(initialQueue, {
                id: generateUuid('op'),
                clinicId: state.clinicId,
                entityType: 'stock',
                entityId: dupId,
                action: 'delete',
                summary: `Remove duplicate stock ${dupItem?.remedy ?? dupId}`,
                payload: { stockItemId: dupId },
                status: 'pending',
                retryCount: 0,
                createdAtMs: now,
                updatedAtMs: now,
              });
            }
          }
          syncQueueRef.current = initialQueue;
        }

        setClinicId(state.clinicId);
        setPatients(state.patients);
        setStock(deduped.stock);
        setSales(state.sales);
        setPurchases(state.purchases);
        setSyncQueue(initialQueue);
        setConflicts(state.conflicts);
        setLastSyncedAtMs(state.lastSyncedAtMs);
        if (state.cachedAuth) {
          setAuthProfile(state.cachedAuth);
        }
        setHydrated(true);
      })
      .catch((err) => {
        console.error('Failed to open local clinic database:', err);
        setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist changes back to IndexedDB whenever state updates after hydration
  useEffect(() => {
    if (!hydrated) return;
    void savePatientsStore(patients);
  }, [hydrated, patients]);

  useEffect(() => {
    if (!hydrated) return;
    void saveStockStore(stock);
  }, [hydrated, stock]);

  useEffect(() => {
    if (!hydrated) return;
    void saveSalesStore(sales);
  }, [hydrated, sales]);

  useEffect(() => {
    if (!hydrated) return;
    void savePurchasesStore(purchases);
  }, [hydrated, purchases]);

  useEffect(() => {
    if (!hydrated) return;
    void saveSyncQueueStore(syncQueue);
  }, [hydrated, syncQueue]);

  useEffect(() => {
    if (!hydrated) return;
    void saveConflictsStore(conflicts);
  }, [hydrated, conflicts]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (syncDebounceRef.current !== null) {
        window.clearTimeout(syncDebounceRef.current);
      }
    };
  }, []);

  const applySyncedBadges = useCallback(
    (queueAfterPush: SyncQueueItem[]) => {
      const pendingByEntity = new Map<string, 'pending' | 'failed'>();
      for (const op of queueAfterPush) {
        if (op.status === 'synced') continue;
        const key = `${op.entityType}:${op.entityId}`;
        const prev = pendingByEntity.get(key);
        if (op.status === 'failed' || prev === 'failed') {
          pendingByEntity.set(key, 'failed');
        } else {
          pendingByEntity.set(key, 'pending');
        }
      }

      setPatients((prev) =>
        prev.map((p) => ({
          ...p,
          syncStatus: pendingByEntity.get(`patient:${p.id}`) ?? 'synced',
        }))
      );
      setStock((prev) =>
        prev.map((s) => ({
          ...s,
          syncStatus: pendingByEntity.get(`stock:${s.id}`) ?? 'synced',
        }))
      );
      setSales((prev) =>
        prev.map((s) => ({
          ...s,
          syncStatus: pendingByEntity.get(`sale:${s.id}`) ?? 'synced',
        }))
      );
      setPurchases((prev) =>
        prev.map((p) => ({
          ...p,
          syncStatus: pendingByEntity.get(`purchase:${p.id}`) ?? 'synced',
        }))
      );
    },
    []
  );

  const runFullSync = useCallback(
    async (options?: { pullCloud?: boolean; silent?: boolean }) => {
      const profile = authProfileRef.current;
      const activeOnline =
        typeof navigator !== 'undefined' ? navigator.onLine : isOnline;
      if (!activeOnline || !profile?.authorized) {
        return;
      }

      if (syncingLockRef.current) {
        resyncPendingRef.current = true;
        return;
      }

      syncingLockRef.current = true;
      setIsSyncing(true);
      let didTimeOut = false;
      try {
        // 1. Push any queued offline/local changes first (with batched stock upserts & live progress)
        const pushResult = await processSyncQueue(
          profile.clinicId,
          profile.uid,
          syncQueueRef.current,
          {
            onProgress: (processedSlice) => {
              setSyncQueue((prev) => {
                const next = mergeProcessedSyncQueue(prev, processedSlice);
                syncQueueRef.current = next;
                return next;
              });
            },
          }
        );

        didTimeOut = pushResult.timedOut;
        let mergedQueueAfterPush = mergeProcessedSyncQueue(
          syncQueueRef.current,
          pushResult.queue
        );
        syncQueueRef.current = mergedQueueAfterPush;
        setSyncQueue(mergedQueueAfterPush);
        applySyncedBadges(mergedQueueAfterPush);

        if (pushResult.timedOut) {
          if (!options?.silent) {
            showToast(
              pushResult.syncedCount > 0
                ? `Synced ${pushResult.syncedCount}, paused on slow internet · Tap Sync now`
                : 'Connection timed out · Tap Sync now to retry'
            );
          }
          return;
        }

        // 2. Pull cloud data and merge safely with any remaining un-synced local edits/deltas
        if (options?.pullCloud !== false) {
          const remote = await pullClinicDataFromCloud(profile.clinicId);

          // Queue any purely local records that have never been queued (e.g., created before signing in)
          const remotePatientIds = new Set(remote.patients.map((p) => p.id));
          const remoteStockIds = new Set(remote.stock.map((s) => s.id));
          const remoteSaleIds = new Set(remote.sales.map((s) => s.id));
          const remotePurchaseIds = new Set(remote.purchases.map((p) => p.id));
          let updatedQueue = mergedQueueAfterPush;
          let addedBootstrapOps = false;

          for (const localPat of patientsRef.current) {
            if (
              !remotePatientIds.has(localPat.id) &&
              localPat.syncStatus !== 'synced'
            ) {
              const hasQueued = updatedQueue.some(
                (q) =>
                  q.entityType === 'patient' &&
                  q.entityId === localPat.id &&
                  q.status !== 'synced'
              );
              if (!hasQueued) {
                addedBootstrapOps = true;
                updatedQueue = enqueueOrCoalesceSyncOp(updatedQueue, {
                  id: generateUuid('op'),
                  clinicId: profile.clinicId,
                  entityType: 'patient',
                  entityId: localPat.id,
                  action: 'upsert',
                  summary: `Sync patient ${localPat.name}`,
                  payload: { patient: localPat },
                  status: 'pending',
                  retryCount: 0,
                  createdAtMs: Date.now(),
                  updatedAtMs: Date.now(),
                });
              }
            }
          }

          const remoteStockKeys = new Set(
            remote.stock.map((s) => normalizeStockKey(s.remedy, s.potency))
          );

          for (const localStk of stockRef.current) {
            const localKey = normalizeStockKey(localStk.remedy, localStk.potency);
            if (
              !remoteStockIds.has(localStk.id) &&
              !remoteStockKeys.has(localKey) &&
              localStk.syncStatus !== 'synced'
            ) {
              const hasQueued = updatedQueue.some(
                (q) =>
                  q.entityType === 'stock' &&
                  q.entityId === localStk.id &&
                  q.status !== 'synced'
              );
              if (!hasQueued) {
                addedBootstrapOps = true;
                updatedQueue = enqueueOrCoalesceSyncOp(updatedQueue, {
                  id: generateUuid('op'),
                  clinicId: profile.clinicId,
                  entityType: 'stock',
                  entityId: localStk.id,
                  action: 'upsert',
                  summary: `Sync stock ${localStk.remedy}`,
                  payload: { item: localStk },
                  status: 'pending',
                  retryCount: 0,
                  createdAtMs: Date.now(),
                  updatedAtMs: Date.now(),
                });
              }
            }
          }

          for (const localSale of salesRef.current) {
            if (
              !remoteSaleIds.has(localSale.id) &&
              localSale.syncStatus !== 'synced'
            ) {
              const hasQueued = updatedQueue.some(
                (q) =>
                  q.entityType === 'sale' &&
                  q.entityId === localSale.id &&
                  q.status !== 'synced'
              );
              if (!hasQueued) {
                addedBootstrapOps = true;
                updatedQueue = enqueueOrCoalesceSyncOp(updatedQueue, {
                  id: generateUuid('op'),
                  clinicId: profile.clinicId,
                  entityType: 'sale',
                  entityId: localSale.id,
                  action: 'sale_checkout',
                  summary: `Sync sale ${localSale.receiptNumber}`,
                  payload: { receipt: localSale },
                  status: 'pending',
                  retryCount: 0,
                  createdAtMs: Date.now(),
                  updatedAtMs: Date.now(),
                });
              }
            }
          }

          for (const localPur of purchasesRef.current) {
            if (
              !remotePurchaseIds.has(localPur.id) &&
              localPur.syncStatus !== 'synced'
            ) {
              const hasQueued = updatedQueue.some(
                (q) =>
                  q.entityType === 'purchase' &&
                  q.entityId === localPur.id &&
                  q.status !== 'synced'
              );
              if (!hasQueued) {
                addedBootstrapOps = true;
                updatedQueue = enqueueOrCoalesceSyncOp(updatedQueue, {
                  id: generateUuid('op'),
                  clinicId: profile.clinicId,
                  entityType: 'purchase',
                  entityId: localPur.id,
                  action: 'purchase_restock',
                  summary: `Sync purchase ${localPur.remedy}`,
                  payload: { purchase: localPur },
                  status: 'pending',
                  retryCount: 0,
                  createdAtMs: Date.now(),
                  updatedAtMs: Date.now(),
                });
              }
            }
          }

          if (addedBootstrapOps) {
            const secondPush = await processSyncQueue(
              profile.clinicId,
              profile.uid,
              updatedQueue,
              {
                onProgress: (processedSlice) => {
                  setSyncQueue((prev) => {
                    const next = mergeProcessedSyncQueue(prev, processedSlice);
                    syncQueueRef.current = next;
                    return next;
                  });
                },
              }
            );
            updatedQueue = mergeProcessedSyncQueue(
              syncQueueRef.current,
              secondPush.queue
            );
            syncQueueRef.current = updatedQueue;
            setSyncQueue(updatedQueue);
            applySyncedBadges(updatedQueue);
          }

          const patMerge = reconcilePatients(
            remote.patients,
            patientsRef.current,
            updatedQueue
          );
          const stkMerge = reconcileRemoteStockWithPendingDeltas(
            remote.stock,
            stockRef.current,
            updatedQueue
          );
          const mergedSales = reconcileSales(
            remote.sales,
            salesRef.current,
            updatedQueue
          );
          const mergedPurchases = reconcilePurchases(
            remote.purchases,
            purchasesRef.current,
            updatedQueue
          );

          // Automatically merge duplicate stock items (e.g., imported separately on two devices before syncing)
          const referencedIds = collectReferencedStockIds(
            patMerge.patients,
            mergedSales,
            mergedPurchases
          );
          const pendingStockIds = new Set(
            updatedQueue
              .filter((q) => q.entityType === 'stock' && q.status !== 'synced')
              .map((q) => q.entityId)
          );
          const dedupedStock = deduplicateStockItems(stkMerge.stock, {
            referencedIds,
            pendingStockIds,
          });

          if (dedupedStock.removedIds.length > 0) {
            const removedSet = new Set(dedupedStock.removedIds);
            const now = Date.now();
            const preDedupeById = new Map(stkMerge.stock.map((s) => [s.id, s]));
            let cleanupQueue = updatedQueue.filter(
              (q) =>
                !(
                  q.entityType === 'stock' &&
                  q.action === 'upsert' &&
                  q.status !== 'synced' &&
                  removedSet.has(q.entityId)
                )
            );
            let addedCleanupDeletes = false;
            for (const dupId of dedupedStock.removedIds) {
              if (!remoteStockIds.has(dupId)) continue;
              const alreadyDeleting = cleanupQueue.some(
                (q) =>
                  q.entityType === 'stock' &&
                  q.entityId === dupId &&
                  q.action === 'delete' &&
                  q.status !== 'synced'
              );
              if (!alreadyDeleting) {
                addedCleanupDeletes = true;
                cleanupQueue = enqueueOrCoalesceSyncOp(cleanupQueue, {
                  id: generateUuid('op'),
                  clinicId: profile.clinicId,
                  entityType: 'stock',
                  entityId: dupId,
                  action: 'delete',
                  summary: `Remove duplicate stock ${preDedupeById.get(dupId)?.remedy ?? dupId}`,
                  payload: { stockItemId: dupId },
                  status: 'pending',
                  retryCount: 0,
                  createdAtMs: now,
                  updatedAtMs: now,
                });
              }
            }
            updatedQueue = cleanupQueue;
            syncQueueRef.current = cleanupQueue;
            setSyncQueue(cleanupQueue);

            if (addedCleanupDeletes) {
              const cleanupPush = await processSyncQueue(
                profile.clinicId,
                profile.uid,
                cleanupQueue,
                {
                  onProgress: (processedSlice) => {
                    setSyncQueue((prev) => {
                      const next = mergeProcessedSyncQueue(prev, processedSlice);
                      syncQueueRef.current = next;
                      return next;
                    });
                  },
                }
              );
              updatedQueue = mergeProcessedSyncQueue(
                syncQueueRef.current,
                cleanupPush.queue
              );
              syncQueueRef.current = updatedQueue;
              setSyncQueue(updatedQueue);
              applySyncedBadges(updatedQueue);
            }

            showToast(
              `Cleaned up ${dedupedStock.removedIds.length} duplicate stock item(s)`
            );
          }

          setPatients(patMerge.patients);
          setStock(dedupedStock.stock);
          setSales(mergedSales);
          setPurchases(mergedPurchases);

          const newConflicts = [...patMerge.conflicts, ...stkMerge.conflicts];
          if (newConflicts.length > 0) {
            setConflicts((prev) => [...newConflicts, ...prev].slice(0, 50));
          }
        }

        const nowMs = Date.now();
        setLastSyncedAtMs(nowMs);
        void saveMetaValue('lastSyncedAtMs', nowMs);

        if (!options?.silent) {
          if (pushResult.failedCount > 0) {
            showToast(
              `${pushResult.failedCount} sync item(s) failed · Local data kept`
            );
          } else if (pushResult.syncedCount > 0) {
            showToast(`Synced ${pushResult.syncedCount} offline change(s)`);
          } else {
            showToast('Cloud data up to date');
          }
        }
      } catch (err) {
        console.error('Sync cycle failed safely (local data preserved):', err);
        if (!options?.silent) {
          showToast('Sync failed · Local data remains safe');
        }
      } finally {
        syncingLockRef.current = false;
        setIsSyncing(false);
        const shouldFollowUp = resyncPendingRef.current;
        resyncPendingRef.current = false;
        if (
          shouldFollowUp &&
          !didTimeOut &&
          typeof navigator !== 'undefined' &&
          navigator.onLine &&
          authProfileRef.current?.authorized &&
          syncQueueRef.current.some((q) => q.status === 'pending')
        ) {
          window.setTimeout(() => {
            void runFullSync({ pullCloud: false, silent: true });
          }, 150);
        }
      }
    },
    [applySyncedBadges, isOnline, showToast]
  );

  // Enqueue helper that updates IndexedDB syncQueue and schedules auto-sync when online
  const enqueueSyncOperation = useCallback(
    (op: Omit<SyncQueueItem, 'id' | 'clinicId' | 'status' | 'retryCount' | 'createdAtMs' | 'updatedAtMs'>) => {
      const now = Date.now();
      const item: SyncQueueItem = {
        ...op,
        id: generateUuid('op'),
        clinicId: clinicIdRef.current,
        status: 'pending',
        retryCount: 0,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setSyncQueue((prev) => {
        const next = enqueueOrCoalesceSyncOp(prev, item);
        syncQueueRef.current = next;
        return next;
      });

      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        authProfileRef.current?.authorized
      ) {
        if (syncDebounceRef.current !== null) {
          window.clearTimeout(syncDebounceRef.current);
        }
        syncDebounceRef.current = window.setTimeout(() => {
          syncDebounceRef.current = null;
          void runFullSync({ pullCloud: false, silent: true });
        }, 450);
      }
    },
    [runFullSync]
  );

  // Track connectivity & silently sync in the background when internet returns or tab becomes active
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void runFullSync({ pullCloud: true, silent: true });
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        authProfileRef.current?.authorized
      ) {
        void runFullSync({ pullCloud: true, silent: true });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runFullSync]);

  // Allow admin access to Sync / Backup / Sign-in cleanly without cluttering the header:
  // open via ?settings=1 URL query or 3 quick taps on the "Ittefaq Homeo" label.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('settings') === '1') {
      setSyncModalOpen(true);
    }

    let tapCount = 0;
    let resetTimer: number | null = null;
    const handleBrandTap = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-clinic-brand]')) return;
      tapCount += 1;
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      if (tapCount >= 3) {
        tapCount = 0;
        setSyncModalOpen(true);
        return;
      }
      resetTimer = window.setTimeout(() => {
        tapCount = 0;
        resetTimer = null;
      }, 900);
    };

    document.addEventListener('click', handleBrandTap);
    return () => {
      document.removeEventListener('click', handleBrandTap);
      if (resetTimer !== null) window.clearTimeout(resetTimer);
    };
  }, []);

  // Auth listener: keep cached offline auth working when offline, verify & sync when online
  useEffect(() => {
    if (!hydrated) return;
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setAuthProfile(null);
        void saveMetaValue('cachedAuthProfile', null);
        return;
      }

      if (!navigator.onLine) {
        // Offline restart: honor cached profile if uid matches
        if (authProfileRef.current?.uid === user.uid) {
          return;
        }
        const offlineProfile: CachedAuthProfile = {
          uid: user.uid,
          email: user.email ?? '',
          displayName: user.displayName ?? user.email ?? 'Clinic User',
          clinicId: DEFAULT_CLINIC_ID,
          role: 'doctor',
          authorized: false,
          cachedAtMs: Date.now(),
        };
        setAuthProfile(offlineProfile);
        return;
      }

      try {
        const resolved = await ensureClinicMembership(user);
        const profile: CachedAuthProfile = {
          uid: resolved.uid,
          email: resolved.email,
          displayName: resolved.displayName,
          clinicId: resolved.clinicId,
          role: resolved.role,
          authorized: resolved.authorized,
          cachedAtMs: Date.now(),
        };
        setAuthProfile(profile);
        setClinicId(resolved.clinicId);
        await saveMetaValue('cachedAuthProfile', profile);
        await saveMetaValue('activeClinicId', resolved.clinicId);
        if (resolved.authorized) {
          void runFullSync({ pullCloud: true, silent: true });
        }
      } catch (err) {
        console.error('Membership resolution error:', err);
      }
    });
    return unsub;
  }, [hydrated, runFullSync]);

  // Trigger startup sync once hydrated & authorized
  useEffect(() => {
    if (hydrated && isOnline && authProfile?.authorized) {
      void runFullSync({ pullCloud: true, silent: true });
    }
  }, [hydrated]);

  // Hands-free background sync: auto-retry queued/failed changes every 15s
  // and silently pull updates from other devices every 2 minutes while visible.
  useEffect(() => {
    if (!hydrated || !authProfile?.authorized) return;
    let tick = 0;
    const interval = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      tick += 1;
      const hasUnsynced = syncQueueRef.current.some((q) => q.status !== 'synced');
      if (hasUnsynced) {
        void runFullSync({ pullCloud: false, silent: true });
      } else if (tick % 8 === 0 && document.visibilityState === 'visible') {
        void runFullSync({ pullCloud: true, silent: true });
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [hydrated, authProfile?.authorized, runFullSync]);

  const handleSignIn = async (inviteCode?: string) => {
    try {
      const user = auth.currentUser ?? (await signInWithGoogle());
      const resolved = await ensureClinicMembership(user, inviteCode);
      const profile: CachedAuthProfile = {
        uid: resolved.uid,
        email: resolved.email,
        displayName: resolved.displayName,
        clinicId: resolved.clinicId,
        role: resolved.role,
        authorized: resolved.authorized,
        cachedAtMs: Date.now(),
      };
      setAuthProfile(profile);
      setClinicId(resolved.clinicId);
      await saveMetaValue('cachedAuthProfile', profile);
      await saveMetaValue('activeClinicId', resolved.clinicId);
      if (resolved.authorized) {
        showToast('Signed in · Syncing clinic records');
        await runFullSync({ pullCloud: true, silent: false });
      } else {
        showToast('Signed in · Ask Admin to authorize this email');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in cancelled');
    }
  };

  const handleSignOut = async () => {
    await signOutClinic();
    setAuthProfile(null);
    await saveMetaValue('cachedAuthProfile', null);
    showToast('Signed out · Local data kept on device');
  };

  const handleRetryFailed = () => {
    setSyncQueue((prev) => {
      const next = prev.map((q) =>
        q.status === 'failed'
          ? { ...q, status: 'pending' as const, lastError: undefined, updatedAtMs: Date.now() }
          : q
      );
      syncQueueRef.current = next;
      return next;
    });
    window.setTimeout(() => {
      void runFullSync({ pullCloud: true, silent: false });
    }, 50);
  };

  const handleRestoreBackup = (
    payload: ClinicBackupPayload,
    mode: 'merge' | 'replace'
  ) => {
    const merged = mergeBackupRestore(
      { patients, stock, sales, purchases },
      payload,
      mode
    );
    setPatients(merged.patients);
    setStock(merged.stock);
    setSales(merged.sales);
    setPurchases(merged.purchases);

    for (const p of merged.patients) {
      enqueueSyncOperation({
        entityType: 'patient',
        entityId: p.id,
        action: 'upsert',
        summary: `Restore patient ${p.name}`,
        payload: { patient: p },
      });
    }
    for (const s of merged.stock) {
      enqueueSyncOperation({
        entityType: 'stock',
        entityId: s.id,
        action: 'upsert',
        summary: `Restore stock ${s.remedy}`,
        payload: { item: s },
      });
    }
    for (const sale of merged.sales) {
      enqueueSyncOperation({
        entityType: 'sale',
        entityId: sale.id,
        action: 'sale_checkout',
        summary: `Restore sale ${sale.receiptNumber}`,
        payload: { receipt: sale },
      });
    }
    showToast(`Backup restored (${mode})`);
  };

  const canModifyClinicalRecords =
    !authProfile?.authorized || authProfile.role !== 'staff';

  const lastSaleByPatient = useMemo(
    () => buildLastSaleByPatientMap(sales),
    [sales]
  );

  const activePatient = useMemo(() => {
    if (patients.length === 0) return undefined;
    const targetId =
      route.view === 'patient-detail' || route.view === 'new-visit'
        ? route.patientId
        : lastSelectedPatientId;
    return patients.find((p) => p.id === targetId) ?? patients[0];
  }, [patients, route, lastSelectedPatientId]);

  const activePatientLastSale = activePatient
    ? lastSaleByPatient.get(activePatient.id)
    : undefined;

  const activeTab: ActiveTab =
    route.view === 'stock'
      ? 'stock'
      : route.view === 'pos'
      ? 'pos'
      : 'patients';

  const nextPatientCode = useMemo(
    () => generateNextPatientCode(patients.map((p) => p.patientCode)),
    [patients]
  );

  const handleSelectTab = (tab: ActiveTab) => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (tab === 'stock') {
      setRoute({ view: 'stock' });
    } else if (tab === 'pos') {
      setRoute({ view: 'pos' });
    } else {
      setRoute({ view: 'patients' });
    }
  };

  const handleSelectPatient = (patientId: string) => {
    setLastSelectedPatientId(patientId);
    setRoute({ view: 'patient-detail', patientId });
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSavePatient = (saved: Patient) => {
    if (!canModifyClinicalRecords) {
      showToast('Staff role cannot edit patient profiles');
      return;
    }
    const enriched: Patient = {
      ...saved,
      updatedAtMs: Date.now(),
      version: (saved.version ?? 0) + 1,
      syncStatus: 'pending',
    };
    setPatients((prev) => {
      const exists = prev.some((p) => p.id === enriched.id);
      if (exists) {
        return prev.map((p) => (p.id === enriched.id ? enriched : p));
      }
      return [enriched, ...prev];
    });
    const isEdit = patientModal?.mode === 'edit';
    const stayInPos = patientModal?.mode === 'add' && Boolean(patientModal.stayInPos);
    enqueueSyncOperation({
      entityType: 'patient',
      entityId: enriched.id,
      action: 'upsert',
      summary: `${isEdit ? 'Update' : 'Add'} patient ${enriched.name}`,
      payload: { patient: enriched },
    });

    setPatientModal(null);
    setLastSelectedPatientId(enriched.id);
    if (stayInPos) {
      setPosPatientId(enriched.id);
      setRoute({ view: 'pos' });
    } else {
      setRoute({ view: 'patient-detail', patientId: enriched.id });
    }
    showToast(isEdit ? 'Patient updated' : `${enriched.name} added`);
  };

  const handleDeletePatient = (patientId: string) => {
    if (!canModifyClinicalRecords) {
      showToast('Staff role cannot delete patient records');
      return;
    }
    const target = patients.find((p) => p.id === patientId);
    const remaining = patients.filter((p) => p.id !== patientId);
    setPatients(remaining);
    enqueueSyncOperation({
      entityType: 'patient',
      entityId: patientId,
      action: 'delete',
      summary: `Delete patient ${target?.name ?? patientId}`,
      payload: { patientId },
    });
    setPatientModal(null);
    setLastSelectedPatientId(remaining[0]?.id ?? '');
    if (posPatientId === patientId) {
      setPosPatientId('');
    }
    setRoute({ view: 'patients' });
    showToast('Patient record deleted');
  };

  const handleSaveNewVisit = (
    patientId: string,
    visit: VisitRecord,
    goToPos: boolean
  ) => {
    if (!canModifyClinicalRecords) {
      showToast('Staff role cannot prescribe visits');
      return;
    }
    const targetPatient = patients.find((p) => p.id === patientId);
    if (!targetPatient) return;

    const visitToSave: VisitRecord = {
      ...visit,
      stockDeducted: !goToPos,
    };

    const updatedPatient: Patient = {
      ...targetPatient,
      visits: sortVisitsNewestFirst([visitToSave, ...targetPatient.visits]),
      updatedAtMs: Date.now(),
      version: (targetPatient.version ?? 0) + 1,
      syncStatus: 'pending',
    };

    setPatients((prev) =>
      prev.map((p) => (p.id === patientId ? updatedPatient : p))
    );
    setLastSelectedPatientId(patientId);

    enqueueSyncOperation({
      entityType: 'patient',
      entityId: updatedPatient.id,
      action: 'upsert',
      summary: `New visit for ${updatedPatient.name}`,
      payload: { patient: updatedPatient },
    });

    const prescribed = getVisitRemedies(visit);
    const stockItemsInVisit = prescribed.filter(
      (r) => r.source === 'stock' && r.stockItemId
    );

    if (goToPos) {
      const cartItems = buildSaleItemsFromVisit(visitToSave, stock, {
        alreadyDeductedStock: false,
      });
      setPosPatientId(patientId);
      setPendingPosVisitId(visit.id);
      setPendingPosItems(cartItems);
      setRoute({ view: 'pos' });
      showToast('Visit saved · Enter prices & fee on bill');
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    if (stockItemsInVisit.length > 0) {
      const deductions = new Map<string, number>();
      for (const r of stockItemsInVisit) {
        if (r.stockItemId) {
          const needQty = parseStockQuantity(r.quantity);
          deductions.set(
            r.stockItemId,
            (deductions.get(r.stockItemId) ?? 0) + needQty
          );
        }
      }
      const totalUnitsRequested = Array.from(deductions.values()).reduce(
        (sum, n) => sum + n,
        0
      );
      const today = getTodayIso();
      setStock((prev) =>
        prev.map((item) => {
          const need = deductions.get(item.id);
          if (!need || item.quantity <= 0) return item;
          const actual = Math.min(need, item.quantity);
          const nextItem: StockItem = {
            ...item,
            quantity: item.quantity - actual,
            lastUpdated: today,
            updatedAtMs: Date.now(),
            version: (item.version ?? 0) + 1,
            syncStatus: 'pending',
          };
          enqueueSyncOperation({
            entityType: 'stock',
            entityId: item.id,
            action: 'stock_delta',
            summary: `Visit deduction ${item.remedy} (-${actual})`,
            payload: { stockItemId: item.id, delta: -actual, snapshot: nextItem },
          });
          return nextItem;
        })
      );
      showToast(
        totalUnitsRequested === 1
          ? 'Visit saved · 1 deducted from stock'
          : `Visit saved · ${totalUnitsRequested} deducted from stock`
      );
    } else {
      showToast('Visit saved');
    }

    setRoute({ view: 'patient-detail', patientId });
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleChargeVisit = (patientId: string, visit: VisitRecord) => {
    const cartItems = buildSaleItemsFromVisit(visit, stock, {
      alreadyDeductedStock: visit.stockDeducted !== false,
    });
    setPosPatientId(patientId);
    setPendingPosVisitId(visit.id);
    setPendingPosItems(cartItems);
    setRoute({ view: 'pos' });
    showToast('Enter prices for loose medicine, stock & fee');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleUpdateVisit = (updatedVisit: VisitRecord) => {
    if (!editingVisit || !canModifyClinicalRecords) return;
    const oldVisit = editingVisit.visit;

    const oldStockQty = new Map<string, number>();
    for (const rem of getVisitRemedies(oldVisit)) {
      if (rem.source === 'stock' && rem.stockItemId) {
        oldStockQty.set(
          rem.stockItemId,
          (oldStockQty.get(rem.stockItemId) ?? 0) + parseStockQuantity(rem.quantity)
        );
      }
    }

    const newStockQty = new Map<string, number>();
    const newStockRemedyById = new Map<
      string,
      ReturnType<typeof getVisitRemedies>[number]
    >();
    for (const rem of getVisitRemedies(updatedVisit)) {
      if (rem.source === 'stock' && rem.stockItemId) {
        newStockQty.set(
          rem.stockItemId,
          (newStockQty.get(rem.stockItemId) ?? 0) + parseStockQuantity(rem.quantity)
        );
        newStockRemedyById.set(rem.stockItemId, rem);
      }
    }

    const allStockIds = new Set<string>([
      ...Array.from(oldStockQty.keys()),
      ...Array.from(newStockQty.keys()),
    ]);

    const today = getTodayIso();
    const shouldAdjustStock = oldVisit.stockDeducted !== false;
    const stockAdjusted =
      shouldAdjustStock &&
      Array.from(allStockIds).some(
        (id) => (newStockQty.get(id) ?? 0) - (oldStockQty.get(id) ?? 0) !== 0
      );
    if (stockAdjusted) {
      setStock((prev) =>
        prev.map((item) => {
          if (!allStockIds.has(item.id)) return item;
          const delta =
            (newStockQty.get(item.id) ?? 0) - (oldStockQty.get(item.id) ?? 0);
          if (delta === 0) return item;
          const nextQty = Math.max(0, item.quantity - delta);
          const nextItem: StockItem = {
            ...item,
            quantity: nextQty,
            lastUpdated: today,
            updatedAtMs: Date.now(),
            version: (item.version ?? 0) + 1,
            syncStatus: 'pending',
          };
          enqueueSyncOperation({
            entityType: 'stock',
            entityId: item.id,
            action: 'stock_delta',
            summary: `Visit edit ${item.remedy} (${-delta > 0 ? `+${-delta}` : -delta})`,
            payload: { stockItemId: item.id, delta: -delta, snapshot: nextItem },
          });
          return nextItem;
        })
      );
    }

    const linkedReceipt =
      (oldVisit.receiptId
        ? sales.find((s) => s.id === oldVisit.receiptId)
        : undefined) ??
      sales.find(
        (s) => s.patientId === editingVisit.patientId && s.visitId === oldVisit.id
      );

    let finalVisit: VisitRecord = updatedVisit;
    let updatedReceiptTotal: number | undefined;

    if (linkedReceipt) {
      const { group1: updatedLoose1, group2: updatedLoose2 } =
        splitLooseRemediesByGroup(getVisitRemedies(updatedVisit));
      const updatedLooseByGroup: Record<1 | 2, typeof updatedLoose1> = {
        1: updatedLoose1,
        2: updatedLoose2,
      };
      const nonEmptyGroupCount =
        (updatedLoose1.length > 0 ? 1 : 0) + (updatedLoose2.length > 0 ? 1 : 0);

      const nextItems: SaleItem[] = [];
      const handledStockIds = new Set<string>();
      const handledLooseGroups = new Set<1 | 2>();

      for (const line of linkedReceipt.items) {
        const cat = getSaleItemCategory(line);
        if (cat === 'stock' && line.stockItemId) {
          const targetQty = newStockQty.get(line.stockItemId);
          if (targetQty && targetQty > 0) {
            nextItems.push({ ...line, quantity: targetQty });
            handledStockIds.add(line.stockItemId);
          }
          continue;
        }

        if (cat === 'loose') {
          let targetGroup: 1 | 2 | null = null;
          if (line.looseGroup === 1 || line.looseGroup === 2) {
            targetGroup = line.looseGroup;
          } else if (updatedLoose1.length > 0 && !handledLooseGroups.has(1)) {
            targetGroup = 1;
          } else if (updatedLoose2.length > 0 && !handledLooseGroups.has(2)) {
            targetGroup = 2;
          }

          if (!targetGroup || handledLooseGroups.has(targetGroup)) continue;
          const groupItems = updatedLooseByGroup[targetGroup];
          if (groupItems.length === 0) continue;

          handledLooseGroups.add(targetGroup);
          if (groupItems.length === 1) {
            const r = groupItems[0];
            nextItems.push({
              ...line,
              looseGroup: targetGroup,
              name: r.name,
              potency: r.potency || undefined,
            });
          } else {
            nextItems.push({
              ...line,
              looseGroup: targetGroup,
              name:
                nonEmptyGroupCount > 1
                  ? `Loose medicine ${targetGroup}`
                  : 'Loose medicine mix',
              potency: formatLooseFormula(groupItems),
            });
          }
          continue;
        }

        nextItems.push(line);
      }

      for (const [stockId, qty] of Array.from(newStockQty.entries())) {
        if (handledStockIds.has(stockId) || qty <= 0) continue;
        const matchedStock = stock.find((s) => s.id === stockId);
        const rem = newStockRemedyById.get(stockId);
        nextItems.push({
          id: createId('line'),
          stockItemId: stockId,
          category: 'stock',
          name: matchedStock?.remedy ?? rem?.name ?? 'Stock item',
          potency: matchedStock?.potency ?? rem?.potency,
          unitPrice: matchedStock?.price ?? 0,
          quantity: qty,
        });
      }

      const newLooseLines: SaleItem[] = [];
      for (const groupNumber of [1, 2] as const) {
        if (handledLooseGroups.has(groupNumber)) continue;
        const groupItems = updatedLooseByGroup[groupNumber];
        if (groupItems.length === 0) continue;
        newLooseLines.push(
          groupItems.length === 1
            ? {
                id: createId('line'),
                category: 'loose',
                looseGroup: groupNumber,
                name: groupItems[0].name,
                potency: groupItems[0].potency || undefined,
                unitPrice: 0,
                quantity: 1,
              }
            : {
                id: createId('line'),
                category: 'loose',
                looseGroup: groupNumber,
                name:
                  nonEmptyGroupCount > 1
                    ? `Loose medicine ${groupNumber}`
                    : 'Loose medicine mix',
                potency: formatLooseFormula(groupItems),
                unitPrice: 0,
                quantity: 1,
              }
        );
      }
      if (newLooseLines.length > 0) {
        nextItems.unshift(...newLooseLines);
      }

      const nextSubtotal = nextItems.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0
      );
      const nextDiscount = Math.min(linkedReceipt.discount, nextSubtotal);
      const nextTotal = Math.max(0, nextSubtotal - nextDiscount);
      updatedReceiptTotal = nextTotal;

      const updatedReceipt: SaleReceipt = {
        ...linkedReceipt,
        items: nextItems,
        subtotal: nextSubtotal,
        discount: nextDiscount,
        total: nextTotal,
        updatedAtMs: Date.now(),
        syncStatus: 'pending',
      };

      setSales((prev) =>
        prev.map((s) => (s.id === linkedReceipt.id ? updatedReceipt : s))
      );

      finalVisit = {
        ...updatedVisit,
        receiptId: linkedReceipt.id,
        amountCharged: nextTotal,
      };
    }

    const targetPat = patients.find((p) => p.id === editingVisit.patientId);
    if (targetPat) {
      const nextPat: Patient = {
        ...targetPat,
        visits: sortVisitsNewestFirst(
          targetPat.visits.map((v) => (v.id === finalVisit.id ? finalVisit : v))
        ),
        updatedAtMs: Date.now(),
        version: (targetPat.version ?? 0) + 1,
        syncStatus: 'pending',
      };
      setPatients((prev) =>
        prev.map((p) => (p.id === nextPat.id ? nextPat : p))
      );
      enqueueSyncOperation({
        entityType: 'patient',
        entityId: nextPat.id,
        action: 'upsert',
        summary: `Update visit for ${nextPat.name}`,
        payload: { patient: nextPat },
      });
    }

    setEditingVisit(null);
    if (updatedReceiptTotal !== undefined) {
      showToast(
        `Visit, stock & bill updated · ${formatCurrency(updatedReceiptTotal)}`
      );
    } else if (stockAdjusted) {
      showToast('Visit & stock updated');
    } else {
      showToast('Visit updated');
    }
  };

  const handleDeleteVisit = (visitId: string) => {
    if (!editingVisit || !canModifyClinicalRecords) return;
    const targetVisit = editingVisit.visit;
    const hasLinkedReceipt =
      Boolean(targetVisit.receiptId) ||
      sales.some(
        (s) => s.patientId === editingVisit.patientId && s.visitId === visitId
      );

    let restoredAnyStock = false;
    if (!hasLinkedReceipt && targetVisit.stockDeducted !== false) {
      const restores = new Map<string, number>();
      for (const rem of getVisitRemedies(targetVisit)) {
        if (rem.source === 'stock' && rem.stockItemId) {
          restores.set(
            rem.stockItemId,
            (restores.get(rem.stockItemId) ?? 0) + parseStockQuantity(rem.quantity)
          );
        }
      }
      if (restores.size > 0) {
        restoredAnyStock = true;
        const today = getTodayIso();
        setStock((prev) =>
          prev.map((item) => {
            const addBack = restores.get(item.id);
            if (!addBack) return item;
            const nextItem: StockItem = {
              ...item,
              quantity: item.quantity + addBack,
              lastUpdated: today,
              updatedAtMs: Date.now(),
              version: (item.version ?? 0) + 1,
              syncStatus: 'pending',
            };
            enqueueSyncOperation({
              entityType: 'stock',
              entityId: item.id,
              action: 'stock_delta',
              summary: `Restore ${item.remedy} (+${addBack})`,
              payload: { stockItemId: item.id, delta: addBack, snapshot: nextItem },
            });
            return nextItem;
          })
        );
      }
    }

    const targetPat = patients.find((p) => p.id === editingVisit.patientId);
    if (targetPat) {
      const nextPat: Patient = {
        ...targetPat,
        visits: targetPat.visits.filter((v) => v.id !== visitId),
        updatedAtMs: Date.now(),
        version: (targetPat.version ?? 0) + 1,
        syncStatus: 'pending',
      };
      setPatients((prev) =>
        prev.map((p) => (p.id === nextPat.id ? nextPat : p))
      );
      enqueueSyncOperation({
        entityType: 'patient',
        entityId: nextPat.id,
        action: 'upsert',
        summary: `Remove visit for ${nextPat.name}`,
        payload: { patient: nextPat },
      });
    }
    setEditingVisit(null);
    showToast(restoredAnyStock ? 'Visit removed & stock restored' : 'Visit removed');
  };

  const handleAdjustStock = (id: string, delta: number) => {
    const existing = stock.find((s) => s.id === id);
    if (!existing) return;
    const nextQty = Math.max(0, existing.quantity + delta);
    const actualDelta = nextQty - existing.quantity;
    if (actualDelta === 0) return;

    const updatedItem: StockItem = {
      ...existing,
      quantity: nextQty,
      lastUpdated: getTodayIso(),
      updatedAtMs: Date.now(),
      version: (existing.version ?? 0) + 1,
      syncStatus: 'pending',
    };

    setStock((prev) =>
      prev.map((item) => (item.id === id ? updatedItem : item))
    );
    enqueueSyncOperation({
      entityType: 'stock',
      entityId: id,
      action: 'stock_delta',
      summary: `Adjust ${existing.remedy} (${actualDelta > 0 ? `+${actualDelta}` : actualDelta})`,
      payload: { stockItemId: id, delta: actualDelta, snapshot: updatedItem },
    });
  };

  const handleSaveStockItem = (saved: StockItem) => {
    const isEdit = stockModal?.mode === 'edit';
    const existingById = stock.find((item) => item.id === saved.id);
    const savedKey = normalizeStockKey(saved.remedy, saved.potency);
    const existing =
      existingById ??
      (!isEdit
        ? stock.find(
            (item) => normalizeStockKey(item.remedy, item.potency) === savedKey
          )
        : undefined);
    const targetId =
      existing?.id ??
      (isEdit ? saved.id : buildDeterministicStockId(saved.remedy, saved.potency));
    const enriched: StockItem = {
      ...saved,
      id: targetId,
      updatedAtMs: Date.now(),
      version: (existing?.version ?? 0) + 1,
      syncStatus: 'pending',
    };

    setStock((prev) => {
      if (existing) {
        return prev.map((item) => (item.id === enriched.id ? enriched : item));
      }
      return [enriched, ...prev];
    });

    enqueueSyncOperation({
      entityType: 'stock',
      entityId: enriched.id,
      action: 'upsert',
      summary: `${existing ? 'Edit' : 'Add'} stock ${enriched.remedy}`,
      payload: { item: enriched },
    });

    if (existing && enriched.quantity !== existing.quantity) {
      const qtyDelta = enriched.quantity - existing.quantity;
      enqueueSyncOperation({
        entityType: 'stock',
        entityId: enriched.id,
        action: 'stock_delta',
        summary: `Stock qty ${enriched.remedy} (${qtyDelta > 0 ? `+${qtyDelta}` : qtyDelta})`,
        payload: { stockItemId: enriched.id, delta: qtyDelta, snapshot: enriched },
      });
    }

    setStockModal(null);
    showToast(
      isEdit || existing ? 'Stock item updated' : `${enriched.remedy} added to stock`
    );
  };

  const handleDeleteStockItem = (itemId: string) => {
    if (!canModifyClinicalRecords) {
      showToast('Staff role cannot remove stock items');
      return;
    }
    const existing = stock.find((s) => s.id === itemId);
    setStock((prev) => prev.filter((item) => item.id !== itemId));
    enqueueSyncOperation({
      entityType: 'stock',
      entityId: itemId,
      action: 'delete',
      summary: `Remove stock ${existing?.remedy ?? itemId}`,
      payload: { stockItemId: itemId },
    });
    setStockModal(null);
    showToast('Stock item removed');
  };

  const handleBulkImportStock = (
    drafts: StockImportDraft[],
    options: {
      conflictMode: StockImportConflictMode;
      defaultMinThreshold: number;
    }
  ) => {
    const result = mergeImportedStockItems(stock, drafts, options);
    setStock(result.nextStock);
    if (result.changedItems.length > 0) {
      const now = Date.now();
      setSyncQueue((prev) => {
        let next = prev;
        for (const item of result.changedItems) {
          next = enqueueOrCoalesceSyncOp(next, {
            id: generateUuid('op'),
            clinicId: clinicIdRef.current,
            entityType: 'stock',
            entityId: item.id,
            action: 'upsert',
            summary: `Import stock ${item.remedy} (${item.potency})`,
            payload: { item },
            status: 'pending',
            retryCount: 0,
            createdAtMs: now,
            updatedAtMs: now,
          });
        }
        syncQueueRef.current = next;
        return next;
      });
      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        authProfileRef.current?.authorized
      ) {
        if (syncDebounceRef.current !== null) {
          window.clearTimeout(syncDebounceRef.current);
        }
        syncDebounceRef.current = window.setTimeout(() => {
          syncDebounceRef.current = null;
          void runFullSync({ pullCloud: false, silent: true });
        }, 450);
      }
    }
    setStockImportModalOpen(false);
    const parts: string[] = [];
    if (result.addedCount > 0) parts.push(`${result.addedCount} added`);
    if (result.updatedCount > 0) parts.push(`${result.updatedCount} updated`);
    if (result.skippedCount > 0) parts.push(`${result.skippedCount} skipped`);
    showToast(parts.length > 0 ? `Stock imported · ${parts.join(', ')}` : 'No changes to import');
  };

  const handleSavePurchase = (purchase: PurchaseRecord) => {
    const existingStock = stock.find((s) => s.id === purchase.stockItemId);
    if (!existingStock) return;

    const updatedStock: StockItem = {
      ...existingStock,
      quantity: existingStock.quantity + purchase.quantityAdded,
      lastUpdated: getTodayIso(),
      updatedAtMs: Date.now(),
      version: (existingStock.version ?? 0) + 1,
      syncStatus: 'pending',
    };

    setPurchases((prev) => [purchase, ...prev]);
    setStock((prev) =>
      prev.map((s) => (s.id === updatedStock.id ? updatedStock : s))
    );

    enqueueSyncOperation({
      entityType: 'purchase',
      entityId: purchase.id,
      action: 'purchase_restock',
      summary: `Purchase +${purchase.quantityAdded} ${purchase.remedy}`,
      payload: { purchase, stockSnapshot: updatedStock },
    });

    setPurchaseModalOpen(false);
    showToast(`Added +${purchase.quantityAdded} ${purchase.remedy}`);
  };

  const handleCompleteSale = (receipt: SaleReceipt) => {
    const enrichedReceipt: SaleReceipt = {
      ...receipt,
      updatedAtMs: Date.now(),
      syncStatus: 'pending',
    };
    setSales((prev) => [enrichedReceipt, ...prev]);

    if (enrichedReceipt.patientId && enrichedReceipt.visitId) {
      const linkedPat = patients.find((p) => p.id === enrichedReceipt.patientId);
      if (linkedPat) {
        const nextPat: Patient = {
          ...linkedPat,
          visits: linkedPat.visits.map((v) =>
            v.id === enrichedReceipt.visitId
              ? {
                  ...v,
                  receiptId: enrichedReceipt.id,
                  amountCharged: enrichedReceipt.total,
                  stockDeducted: true,
                }
              : v
          ),
          updatedAtMs: Date.now(),
          version: (linkedPat.version ?? 0) + 1,
          syncStatus: 'pending',
        };
        setPatients((prev) =>
          prev.map((p) => (p.id === nextPat.id ? nextPat : p))
        );
        enqueueSyncOperation({
          entityType: 'patient',
          entityId: nextPat.id,
          action: 'upsert',
          summary: `Link bill ${enrichedReceipt.receiptNumber} to ${nextPat.name}`,
          payload: { patient: nextPat },
        });
      }
    }

    const deductions = new Map<string, number>();
    for (const line of enrichedReceipt.items) {
      if (line.stockItemId && !line.skipStockDeduction) {
        deductions.set(
          line.stockItemId,
          (deductions.get(line.stockItemId) ?? 0) + line.quantity
        );
      }
    }

    if (deductions.size > 0) {
      const today = getTodayIso();
      setStock((prev) =>
        prev.map((item) => {
          const sold = deductions.get(item.id);
          if (!sold) return item;
          return {
            ...item,
            quantity: Math.max(0, item.quantity - sold),
            lastUpdated: today,
            updatedAtMs: Date.now(),
            version: (item.version ?? 0) + 1,
            syncStatus: 'pending',
          };
        })
      );
    }

    enqueueSyncOperation({
      entityType: 'sale',
      entityId: enrichedReceipt.id,
      action: 'sale_checkout',
      summary: `Sale ${enrichedReceipt.receiptNumber} (${formatCurrency(enrichedReceipt.total)})`,
      payload: { receipt: enrichedReceipt },
    });

    showToast(`Sale ${enrichedReceipt.receiptNumber} saved`);
  };

  const handleDeleteSale = (receipt: SaleReceipt, restoreStock: boolean) => {
    if (!canModifyClinicalRecords) {
      showToast('Staff role cannot delete receipts');
      return;
    }
    setSales((prev) => prev.filter((s) => s.id !== receipt.id));

    if (receipt.patientId) {
      const linkedPat = patients.find((p) => p.id === receipt.patientId);
      if (linkedPat && linkedPat.visits.some((v) => v.receiptId === receipt.id)) {
        const nextPat: Patient = {
          ...linkedPat,
          visits: linkedPat.visits.map((v) =>
            v.receiptId === receipt.id
              ? { ...v, receiptId: undefined, amountCharged: undefined }
              : v
          ),
          updatedAtMs: Date.now(),
          version: (linkedPat.version ?? 0) + 1,
          syncStatus: 'pending',
        };
        setPatients((prev) =>
          prev.map((p) => (p.id === nextPat.id ? nextPat : p))
        );
        enqueueSyncOperation({
          entityType: 'patient',
          entityId: nextPat.id,
          action: 'upsert',
          summary: `Unlink voided receipt ${receipt.receiptNumber}`,
          payload: { patient: nextPat },
        });
      }
    }

    const restoreObj: Record<string, number> = {};
    if (restoreStock) {
      const restores = new Map<string, number>();
      for (const line of receipt.items) {
        if (line.stockItemId && !line.skipStockDeduction) {
          restores.set(
            line.stockItemId,
            (restores.get(line.stockItemId) ?? 0) + line.quantity
          );
        }
      }
      if (restores.size > 0) {
        for (const [k, v] of restores.entries()) {
          restoreObj[k] = v;
        }
        const today = getTodayIso();
        setStock((prev) =>
          prev.map((item) => {
            const addBack = restores.get(item.id);
            if (!addBack) return item;
            return {
              ...item,
              quantity: item.quantity + addBack,
              lastUpdated: today,
              updatedAtMs: Date.now(),
              version: (item.version ?? 0) + 1,
              syncStatus: 'pending',
            };
          })
        );
      }
    }

    enqueueSyncOperation({
      entityType: 'sale',
      entityId: receipt.id,
      action: 'sale_void',
      summary: `Void receipt ${receipt.receiptNumber}`,
      payload: { receiptId: receipt.id, stockRestores: restoreObj },
    });

    showToast(
      Object.keys(restoreObj).length > 0
        ? 'Receipt deleted & stock restored'
        : 'Receipt deleted'
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-surface text-on-surface font-body relative overflow-x-clip">
        {/* Ultra-faint botanical leaf watermark behind top header area */}
        <HeaderBotanicalWatermark />

        {/* Main Responsive Shell: Anchored header/dock with smooth AnimatePresence content transitions */}
        <div className="relative z-10">
          <AnimatePresence mode="wait" initial={false}>
            {route.view === 'stock' ? (
              <motion.div
                key="view-stock"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={VIEW_TRANSITION}
                className="min-h-screen w-full max-w-md lg:max-w-5xl mx-auto flex flex-col relative pb-28 print:hidden"
              >
                <StoreStockView
                  stock={stock}
                  purchases={purchases}
                  onAdjustQuantity={handleAdjustStock}
                  onAddStock={() => setStockModal({ mode: 'add' })}
                  onEditStock={(item) => setStockModal({ mode: 'edit', item })}
                  onRecordPurchase={() => setPurchaseModalOpen(true)}
                  onImportStock={() => setStockImportModalOpen(true)}
                />
              </motion.div>
            ) : route.view === 'pos' ? (
              <motion.div
                key="view-pos"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={VIEW_TRANSITION}
                className="min-h-screen w-full max-w-md lg:max-w-5xl mx-auto flex flex-col relative pb-28 print:pb-0 print:max-w-none"
              >
                <PosView
                  patients={patients}
                  stock={stock}
                  sales={sales}
                  selectedPatientId={posPatientId}
                  pendingCartItems={pendingPosItems}
                  pendingVisitId={pendingPosVisitId || undefined}
                  onConsumePendingCart={() => setPendingPosItems([])}
                  onClearPendingVisit={() => setPendingPosVisitId('')}
                  onSelectPatientId={setPosPatientId}
                  onCompleteSale={handleCompleteSale}
                  onDeleteSale={handleDeleteSale}
                />
              </motion.div>
            ) : patients.length === 0 ? (
              <motion.div
                key="view-patients-empty"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={VIEW_TRANSITION}
                className="min-h-screen w-full max-w-md lg:max-w-5xl mx-auto flex flex-col relative pb-28 print:hidden"
              >
                <PatientsView
                  patients={patients}
                  sales={sales}
                  onSelectPatient={handleSelectPatient}
                  onAddPatient={() => setPatientModal({ mode: 'add' })}
                />
              </motion.div>
            ) : (
              <motion.div
                key="view-patients-split"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={VIEW_TRANSITION}
                className="min-h-screen w-full max-w-md lg:max-w-5xl mx-auto flex flex-col lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-6 relative pb-28 print:hidden"
              >
                {/* Desktop Sidebar: Shows searchable patient register alongside detail */}
                <div
                  className={`${
                    route.view === 'patients' ? 'flex flex-col flex-1' : 'hidden lg:flex lg:flex-col'
                  }`}
                >
                  <PatientsView
                    patients={patients}
                    sales={sales}
                    selectedPatientId={activePatient?.id}
                    onSelectPatient={handleSelectPatient}
                    onAddPatient={() => setPatientModal({ mode: 'add' })}
                  />
                </div>

                {/* Right Pane (or full mobile screen) for Patient Detail / New Visit */}
                <div
                  className={`${
                    route.view === 'patients'
                      ? 'hidden lg:flex lg:flex-col lg:border-l lg:border-outline-variant/60 lg:pl-4'
                      : 'flex flex-col flex-1 lg:border-l lg:border-outline-variant/60 lg:pl-4'
                  }`}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={route.view === 'new-visit' ? `new-visit-${activePatient?.id}` : `detail-${activePatient?.id}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={VIEW_TRANSITION}
                      className="flex flex-col flex-1"
                    >
                      {route.view === 'new-visit' && activePatient ? (
                        <NewVisitView
                          patient={activePatient}
                          stock={stock}
                          sales={sales}
                          onCancel={() =>
                            setRoute({ view: 'patient-detail', patientId: activePatient.id })
                          }
                          onSaveVisit={handleSaveNewVisit}
                        />
                      ) : activePatient ? (
                        <PatientDetailView
                          patient={activePatient}
                          sales={sales}
                          lastSale={activePatientLastSale}
                          onViewReceipt={(receipt) => setViewingReceipt(receipt)}
                          onBack={() => {
                            setRoute({ view: 'patients' });
                            window.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                          onNewVisit={() => {
                            setRoute({ view: 'new-visit', patientId: activePatient.id });
                            window.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                          onCharge={() => {
                            setPosPatientId(activePatient.id);
                            setPendingPosVisitId('');
                            setRoute({ view: 'pos' });
                            window.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                          onChargeVisit={(visit) => handleChargeVisit(activePatient.id, visit)}
                          onEditPatient={() =>
                            setPatientModal({ mode: 'edit', patient: activePatient })
                          }
                          onSelectVisit={(visit) =>
                            setEditingVisit({ patientId: activePatient.id, visit })
                          }
                        />
                      ) : null}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Subtle Floating Confirmation Toast (never used for critical actions) */}
        <AnimatePresence>
          {toast && (
            <motion.div
              key="clinic-toast"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 bg-on-surface text-surface rounded-full px-4 py-2 shadow-dock font-label text-label-md whitespace-nowrap pointer-events-none"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Floating Pill Bottom Navigation Bar */}
        <BottomDock activeTab={activeTab} onSelectTab={handleSelectTab} />

        {/* Spring Modals & Bottom Sheets */}
        <AnimatePresence>
          {patientModal && (
            <PatientFormModal
              key="modal-patient"
              initialPatient={
                patientModal.mode === 'edit' ? patientModal.patient : undefined
              }
              nextCode={nextPatientCode}
              onClose={() => setPatientModal(null)}
              onSave={handleSavePatient}
              onDelete={
                patientModal.mode === 'edit' ? handleDeletePatient : undefined
              }
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {editingVisit && (
            <VisitEditModal
              key="modal-visit-edit"
              visit={editingVisit.visit}
              stock={stock}
              onClose={() => setEditingVisit(null)}
              onUpdate={handleUpdateVisit}
              onDelete={handleDeleteVisit}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {stockModal && (
            <StockFormModal
              key="modal-stock"
              initialItem={stockModal.mode === 'edit' ? stockModal.item : undefined}
              onClose={() => setStockModal(null)}
              onSave={handleSaveStockItem}
              onDelete={
                stockModal.mode === 'edit' ? handleDeleteStockItem : undefined
              }
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {purchaseModalOpen && (
            <PurchaseModal
              key="modal-purchase"
              stock={stock}
              onClose={() => setPurchaseModalOpen(false)}
              onSavePurchase={handleSavePurchase}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {stockImportModalOpen && (
            <StockImportModal
              key="modal-stock-import"
              existingStock={stock}
              onClose={() => setStockImportModalOpen(false)}
              onConfirmImport={handleBulkImportStock}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {syncModalOpen && (
            <SyncCenterModal
              key="modal-sync"
              isOnline={isOnline}
              isSyncing={isSyncing}
              lastSyncedAtMs={lastSyncedAtMs}
              clinicId={clinicId}
              patients={patients}
              stock={stock}
              sales={sales}
              purchases={purchases}
              syncQueue={syncQueue}
              conflicts={conflicts}
              authProfile={authProfile}
              onClose={() => setSyncModalOpen(false)}
              onSyncNow={() => void runFullSync({ pullCloud: true, silent: false })}
              onRetryFailed={handleRetryFailed}
              onDismissConflicts={() => setConflicts([])}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onRestoreBackup={handleRestoreBackup}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {viewingReceipt && (
            <ReceiptModal
              key="modal-receipt"
              receipt={viewingReceipt}
              fromHistory={true}
              onClose={() => setViewingReceipt(null)}
              onDelete={handleDeleteSale}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
