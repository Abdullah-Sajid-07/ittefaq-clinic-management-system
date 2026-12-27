import { useEffect, useMemo, useRef, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import {
  PatientFormModal,
  StockFormModal,
  VisitEditModal,
} from './components/ClinicModals';
import { NewVisitView } from './components/NewVisitView';
import { PatientDetailView } from './components/PatientDetailView';
import { PatientsView } from './components/PatientsView';
import { PosView } from './components/PosView';
import { ReceiptModal } from './components/ReceiptModal';
import { StoreStockView } from './components/StoreStockView';
import { INITIAL_PATIENTS, INITIAL_STOCK } from './data/seedData';
import {
  ActiveTab,
  ClinicRoute,
  Patient,
  SaleItem,
  SaleReceipt,
  StockItem,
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

const PATIENTS_STORAGE_KEY = 'ittefaq_homeo_patients_v2';
const STOCK_STORAGE_KEY = 'ittefaq_homeo_stock_v2';
const SALES_STORAGE_KEY = 'ittefaq_homeo_sales_v1';

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    if (Array.isArray(parsed)) return parsed;
    return fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [patients, setPatients] = useState<Patient[]>(() =>
    loadFromStorage(PATIENTS_STORAGE_KEY, INITIAL_PATIENTS)
  );
  const [stock, setStock] = useState<StockItem[]>(() =>
    loadFromStorage(STOCK_STORAGE_KEY, INITIAL_STOCK)
  );
  const [sales, setSales] = useState<SaleReceipt[]>(() =>
    loadFromStorage(SALES_STORAGE_KEY, [])
  );

  // Start cleanly on the Patients register with no preloaded demo patient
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
  const [viewingReceipt, setViewingReceipt] = useState<SaleReceipt | null>(null);

  // Subtle confirmation toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(PATIENTS_STORAGE_KEY, JSON.stringify(patients));
    } catch {
      // Ignore quota or storage restriction errors
    }
  }, [patients]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STOCK_STORAGE_KEY, JSON.stringify(stock));
    } catch {
      // Ignore quota or storage restriction errors
    }
  }, [stock]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SALES_STORAGE_KEY, JSON.stringify(sales));
    } catch {
      // Ignore quota or storage restriction errors
    }
  }, [sales]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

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
    setPatients((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      if (exists) {
        return prev.map((p) => (p.id === saved.id ? saved : p));
      }
      return [saved, ...prev];
    });
    const isEdit = patientModal?.mode === 'edit';
    const stayInPos = patientModal?.mode === 'add' && Boolean(patientModal.stayInPos);
    setPatientModal(null);
    setLastSelectedPatientId(saved.id);
    if (stayInPos) {
      setPosPatientId(saved.id);
      setRoute({ view: 'pos' });
    } else {
      setRoute({ view: 'patient-detail', patientId: saved.id });
    }
    showToast(isEdit ? 'Patient updated' : `${saved.name} added`);
  };

  const handleDeletePatient = (patientId: string) => {
    const remaining = patients.filter((p) => p.id !== patientId);
    setPatients(remaining);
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
    const targetPatient = patients.find((p) => p.id === patientId);
    if (!targetPatient) return;

    const visitToSave: VisitRecord = {
      ...visit,
      stockDeducted: !goToPos,
    };

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== patientId) return p;
        return { ...p, visits: sortVisitsNewestFirst([visitToSave, ...p.visits]) };
      })
    );
    setLastSelectedPatientId(patientId);

    const prescribed = getVisitRemedies(visit);
    const stockItemsInVisit = prescribed.filter(
      (r) => r.source === 'stock' && r.stockItemId
    );

    if (goToPos) {
      // Hand off loose/self-prepared medicines, stock items, AND consultation fee to POS
      // Stock items are deducted ONCE on checkout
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

    // Normal Save visit: deduct ONLY stock-sourced remedies immediately (never loose)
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
          return {
            ...item,
            quantity: item.quantity - actual,
            lastUpdated: today,
          };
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
    // Only skip deduction if stock was actually deducted when the visit was saved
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
    if (!editingVisit) return;
    const oldVisit = editingVisit.visit;

    // 1. Compute stock quantity deltas (newQty - oldQty)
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
    const newStockRemedyById = new Map<string, ReturnType<typeof getVisitRemedies>[number]>();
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
          return {
            ...item,
            quantity: nextQty,
            lastUpdated: today,
          };
        })
      );
    }

    // 2. Sync linked POS receipt (if this visit has one) so qty & total price stay accurate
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
            nextItems.push({
              ...line,
              quantity: targetQty,
            });
            handledStockIds.add(line.stockItemId);
          }
          // If removed from visit, omit line from receipt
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

          if (!targetGroup || handledLooseGroups.has(targetGroup)) {
            continue;
          }
          const groupItems = updatedLooseByGroup[targetGroup];
          if (groupItems.length === 0) {
            continue;
          }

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

        // Preserve consultation fees & custom items unchanged
        nextItems.push(line);
      }

      // Add any brand-new stock items added during edit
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

      // Add any loose medicine box newly added during edit (preserving 1 then 2 order)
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

      setSales((prev) =>
        prev.map((s) =>
          s.id === linkedReceipt.id
            ? {
                ...s,
                items: nextItems,
                subtotal: nextSubtotal,
                discount: nextDiscount,
                total: nextTotal,
              }
            : s
        )
      );

      finalVisit = {
        ...updatedVisit,
        receiptId: linkedReceipt.id,
        amountCharged: nextTotal,
      };
    }

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== editingVisit.patientId) return p;
        const updated = sortVisitsNewestFirst(
          p.visits.map((v) => (v.id === finalVisit.id ? finalVisit : v))
        );
        return { ...p, visits: updated };
      })
    );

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
    if (!editingVisit) return;
    const targetVisit = editingVisit.visit;
    const hasLinkedReceipt =
      Boolean(targetVisit.receiptId) ||
      sales.some(
        (s) => s.patientId === editingVisit.patientId && s.visitId === visitId
      );

    // Restore stock only for unbilled visits whose stock was actually deducted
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
            return {
              ...item,
              quantity: item.quantity + addBack,
              lastUpdated: today,
            };
          })
        );
      }
    }

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== editingVisit.patientId) return p;
        return { ...p, visits: p.visits.filter((v) => v.id !== visitId) };
      })
    );
    setEditingVisit(null);
    showToast(restoredAnyStock ? 'Visit removed & stock restored' : 'Visit removed');
  };

  const handleAdjustStock = (id: string, delta: number) => {
    setStock((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextQty = Math.max(0, item.quantity + delta);
        return {
          ...item,
          quantity: nextQty,
          lastUpdated: getTodayIso(),
        };
      })
    );
  };

  const handleSaveStockItem = (saved: StockItem) => {
    setStock((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      if (exists) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [saved, ...prev];
    });
    const isEdit = stockModal?.mode === 'edit';
    setStockModal(null);
    showToast(isEdit ? 'Stock item updated' : `${saved.remedy} added to stock`);
  };

  const handleDeleteStockItem = (itemId: string) => {
    setStock((prev) => prev.filter((item) => item.id !== itemId));
    setStockModal(null);
    showToast('Stock item removed');
  };

  const handleCompleteSale = (receipt: SaleReceipt) => {
    setSales((prev) => [receipt, ...prev]);

    // Link receipt back to its visit so the patient's medication history displays the exact amount paid
    if (receipt.patientId && receipt.visitId) {
      setPatients((prev) =>
        prev.map((p) => {
          if (p.id !== receipt.patientId) return p;
          return {
            ...p,
            visits: p.visits.map((v) =>
              v.id === receipt.visitId
                ? {
                    ...v,
                    receiptId: receipt.id,
                    amountCharged: receipt.total,
                    stockDeducted: true,
                  }
                : v
            ),
          };
        })
      );
    }

    const deductions = new Map<string, number>();
    for (const line of receipt.items) {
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
          };
        })
      );
    }

    showToast(`Sale ${receipt.receiptNumber} saved`);
  };

  const handleDeleteSale = (receipt: SaleReceipt, restoreStock: boolean) => {
    setSales((prev) => prev.filter((s) => s.id !== receipt.id));

    // Cleanly unlink the deleted receipt from any visit that referenced it
    if (receipt.patientId) {
      setPatients((prev) =>
        prev.map((p) => {
          if (p.id !== receipt.patientId) return p;
          const hasLink = p.visits.some((v) => v.receiptId === receipt.id);
          if (!hasLink) return p;
          return {
            ...p,
            visits: p.visits.map((v) =>
              v.receiptId === receipt.id
                ? { ...v, receiptId: undefined, amountCharged: undefined }
                : v
            ),
          };
        })
      );
    }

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
        const today = getTodayIso();
        setStock((prev) =>
          prev.map((item) => {
            const addBack = restores.get(item.id);
            if (!addBack) return item;
            return {
              ...item,
              quantity: item.quantity + addBack,
              lastUpdated: today,
            };
          })
        );
      }
      showToast(
        restores.size > 0 ? 'Receipt deleted & stock restored' : 'Receipt deleted'
      );
      return;
    }

    showToast('Receipt deleted');
  };

  return (
    <div className="min-h-screen bg-surface text-on-surface font-body">
      {/* Main Responsive Shell: Faithful mobile max-w-md, balanced desktop workspace */}
      {route.view === 'stock' ? (
        <div className="min-h-screen max-w-md lg:max-w-2xl mx-auto flex flex-col relative pb-28 print:hidden">
          <StoreStockView
            stock={stock}
            onAdjustQuantity={handleAdjustStock}
            onAddStock={() => setStockModal({ mode: 'add' })}
            onEditStock={(item) => setStockModal({ mode: 'edit', item })}
          />
        </div>
      ) : route.view === 'pos' ? (
        <div className="min-h-screen max-w-md lg:max-w-5xl mx-auto flex flex-col relative pb-28 print:pb-0 print:max-w-none">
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
        </div>
      ) : patients.length === 0 ? (
        <div className="min-h-screen max-w-md lg:max-w-2xl mx-auto flex flex-col relative pb-28 print:hidden">
          <PatientsView
            patients={patients}
            sales={sales}
            onSelectPatient={handleSelectPatient}
            onAddPatient={() => setPatientModal({ mode: 'add' })}
          />
        </div>
      ) : (
        <div className="min-h-screen max-w-md lg:max-w-5xl mx-auto flex flex-col lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-6 lg:px-4 relative pb-28 print:hidden">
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
          </div>
        </div>
      )}

      {/* Subtle Floating Confirmation Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 bg-on-surface text-surface rounded-full px-4 py-2 shadow-dock font-label text-label-md whitespace-nowrap animate-card pointer-events-none"
        >
          {toast}
        </div>
      )}

      {/* Floating Pill Bottom Navigation Bar */}
      <BottomDock activeTab={activeTab} onSelectTab={handleSelectTab} />

      {/* Modals */}
      {patientModal && (
        <PatientFormModal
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

      {editingVisit && (
        <VisitEditModal
          visit={editingVisit.visit}
          stock={stock}
          onClose={() => setEditingVisit(null)}
          onUpdate={handleUpdateVisit}
          onDelete={handleDeleteVisit}
        />
      )}

      {stockModal && (
        <StockFormModal
          initialItem={stockModal.mode === 'edit' ? stockModal.item : undefined}
          onClose={() => setStockModal(null)}
          onSave={handleSaveStockItem}
          onDelete={
            stockModal.mode === 'edit' ? handleDeleteStockItem : undefined
          }
        />
      )}

      {viewingReceipt && (
        <ReceiptModal
          receipt={viewingReceipt}
          fromHistory={true}
          onClose={() => setViewingReceipt(null)}
          onDelete={handleDeleteSale}
        />
      )}
    </div>
  );
}
