import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  Check,
  ChevronDown,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  Patient,
  PaymentMethod,
  SaleItem,
  SaleItemCategory,
  SaleReceipt,
  StockItem,
} from '../types/clinic';
import {
  buildLastSaleByPatientMap,
  createId,
  formatClinicDate,
  formatCurrency,
  formatReceiptDateTime,
  generateNextReceiptNumber,
  getSaleItemCategory,
  getSaleItemCategoryLabel,
  getTodayIso,
  sortPatientsNewestFirst,
  toTitleCaseInput,
} from '../utils/format';
import { ReceiptModal } from './ReceiptModal';
import {
  EmptySalesIllustration,
  EmptyStockIllustration,
} from './BotanicalGraphics';
import {
  AnimatedNumber,
  CARD_TRANSITION,
  getStaggerDelay,
  ModalSheet,
  NAV_SPRING,
  VIEW_TRANSITION,
} from './MotionPrimitives';

type PosSubTab = 'register' | 'history';

interface PosViewProps {
  patients: Patient[];
  stock: StockItem[];
  sales: SaleReceipt[];
  selectedPatientId: string;
  pendingCartItems?: SaleItem[];
  pendingVisitId?: string;
  onConsumePendingCart?: () => void;
  onClearPendingVisit?: () => void;
  onSelectPatientId: (patientId: string) => void;
  onCompleteSale: (receipt: SaleReceipt) => void;
  onDeleteSale: (receipt: SaleReceipt, restoreStock: boolean) => void;
}

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Card', 'Transfer'];

export const PosView: React.FC<PosViewProps> = ({
  patients,
  stock,
  sales,
  selectedPatientId,
  pendingCartItems,
  pendingVisitId,
  onConsumePendingCart,
  onClearPendingVisit,
  onSelectPatientId,
  onCompleteSale,
  onDeleteSale,
}) => {
  const [subTab, setSubTab] = useState<PosSubTab>('register');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<SaleItem[]>([]);
  const [discountInput, setDiscountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [billNote, setBillNote] = useState('');

  useEffect(() => {
    if (!pendingCartItems || pendingCartItems.length === 0) return;
    setSubTab('register');
    if (pendingVisitId) {
      setCart(pendingCartItems.map((item) => ({ ...item })));
    } else {
      setCart((prev) => {
        const next = [...prev];
        for (const incoming of pendingCartItems) {
          if (incoming.stockItemId) {
            const existingIdx = next.findIndex(
              (line) => line.stockItemId === incoming.stockItemId
            );
            if (existingIdx >= 0) {
              const stockMatch = stock.find((s) => s.id === incoming.stockItemId);
              const updatedQty = next[existingIdx].quantity + incoming.quantity;
              next[existingIdx] = {
                ...next[existingIdx],
                quantity: stockMatch
                  ? Math.min(updatedQty, Math.max(stockMatch.quantity, next[existingIdx].quantity))
                  : updatedQty,
              };
              continue;
            }
          }
          next.push(incoming);
        }
        return next;
      });
    }
    onConsumePendingCart?.();
  }, [pendingCartItems, pendingVisitId, onConsumePendingCart, stock]);

  // Custom item modal
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customCategory, setCustomCategory] = useState<Exclude<SaleItemCategory, 'stock'>>('loose');
  const [customName, setCustomName] = useState('');
  const [customDetail, setCustomDetail] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customError, setCustomError] = useState('');

  // Active receipt preview modal (after checkout or from history)
  const [activeReceipt, setActiveReceipt] = useState<{
    receipt: SaleReceipt;
    fromHistory: boolean;
  } | null>(null);

  const lastSaleByPatient = useMemo(
    () => buildLastSaleByPatientMap(sales),
    [sales]
  );

  const sortedPatients = useMemo(
    () => sortPatientsNewestFirst(patients, lastSaleByPatient),
    [patients, lastSaleByPatient]
  );

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId),
    [patients, selectedPatientId]
  );

  const selectedPatientLastSale = selectedPatient
    ? lastSaleByPatient.get(selectedPatient.id)
    : undefined;

  const filteredStock = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...stock]
      .filter((item) => {
        if (!q) return true;
        return (
          item.remedy.toLowerCase().includes(q) ||
          item.potency.toLowerCase().includes(q) ||
          item.unit.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.remedy.localeCompare(b.remedy));
  }, [stock, query]);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart]
  );
  const discount = useMemo(() => {
    const parsed = Math.max(0, Math.round(Number(discountInput) || 0));
    return Math.min(parsed, subtotal);
  }, [discountInput, subtotal]);
  const total = Math.max(0, subtotal - discount);

  const historyStats = useMemo(() => {
    const today = getTodayIso();
    let todaySales = 0;
    let todayBills = 0;
    let allTime = 0;
    for (const s of sales) {
      allTime += s.total;
      if (s.createdAt.slice(0, 10) === today) {
        todaySales += s.total;
        todayBills += 1;
      }
    }
    return { todaySales, todayBills, allTime };
  }, [sales]);

  const getCartQtyForStock = (stockId: string) =>
    cart.find((c) => c.stockItemId === stockId)?.quantity ?? 0;

  const handleAddStockItem = (stockItem: StockItem) => {
    if (stockItem.quantity <= 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.stockItemId === stockItem.id);
      if (existing) {
        if (existing.quantity >= stockItem.quantity) return prev;
        return prev.map((c) =>
          c.stockItemId === stockItem.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          id: createId('line'),
          stockItemId: stockItem.id,
          category: 'stock',
          name: stockItem.remedy,
          potency: stockItem.potency,
          unitPrice: stockItem.price ?? 0,
          quantity: 1,
        },
      ];
    });
  };

  const handleUpdateLineQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.id !== lineId) return line;
          const nextQty = line.quantity + delta;
          if (line.stockItemId) {
            const stockMatch = stock.find((s) => s.id === line.stockItemId);
            if (stockMatch && nextQty > stockMatch.quantity) return line;
          }
          return { ...line, quantity: nextQty };
        })
        .filter((line) => line.quantity > 0)
    );
  };

  const handleUpdateLinePrice = (lineId: string, rawPrice: string) => {
    const parsed = Math.max(0, Math.round(Number(rawPrice) || 0));
    setCart((prev) =>
      prev.map((line) =>
        line.id === lineId ? { ...line, unitPrice: parsed } : line
      )
    );
  };

  const handleRemoveLine = (lineId: string) => {
    setCart((prev) => prev.filter((line) => line.id !== lineId));
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName =
      customName.trim() ||
      (customCategory === 'fee' ? 'Consultation fee' : '');
    if (!resolvedName) {
      setCustomError('Enter a medicine, item, or fee name.');
      return;
    }
    const price = Math.max(0, Math.round(Number(customPrice) || 0));
    const qty = Math.max(1, Math.round(Number(customQty) || 1));
    setCart((prev) => [
      ...prev,
      {
        id: createId('line'),
        category: customCategory,
        name: resolvedName,
        potency: customDetail.trim() || undefined,
        unitPrice: price,
        quantity: qty,
      },
    ]);
    setCustomName('');
    setCustomDetail('');
    setCustomPrice('');
    setCustomQty('1');
    setCustomCategory('loose');
    setCustomError('');
    setShowCustomModal(false);
  };

  const handleCheckout = () => {
    if (cart.length === 0) return;
    const receipt: SaleReceipt = {
      id: createId('sale'),
      receiptNumber: generateNextReceiptNumber(sales.map((s) => s.receiptNumber)),
      createdAt: new Date().toISOString(),
      patientId: selectedPatient?.id,
      visitId: selectedPatient && pendingVisitId ? pendingVisitId : undefined,
      customerName: selectedPatient ? selectedPatient.name : 'Walk-in customer',
      items: cart.map((c) => ({ ...c })),
      subtotal,
      discount,
      total,
      paymentMethod,
      note: billNote.trim() || undefined,
    };

    onCompleteSale(receipt);
    setCart([]);
    setDiscountInput('');
    setBillNote('');
    onClearPendingVisit?.();
    onSelectPatientId('');
    setActiveReceipt({ receipt, fromHistory: false });
  };

  return (
    <div className="flex flex-col flex-1">
      {/* Header */}
      <header className="px-4 pt-6 pb-3 flex items-center justify-between gap-2 print:hidden">
        <div className="min-w-0">
          <p data-clinic-brand className="font-body text-label-sm text-on-surface-variant select-none">Ittefaq Homeo</p>
          <h1 className="font-headline text-[24px] leading-[30px] sm:text-headline-lg text-primary whitespace-nowrap">
            Point of sale
          </h1>
        </div>

        <div
          role="tablist"
          aria-label="POS view switch"
          className="inline-flex items-center p-1 bg-surface-container-low border border-outline-variant rounded-full shrink-0"
        >
          <motion.button
            type="button"
            role="tab"
            aria-selected={subTab === 'register'}
            onClick={() => setSubTab('register')}
            whileTap={{ scale: 0.97 }}
            className={`relative min-h-10 px-3 sm:px-4 rounded-full font-label text-[13px] sm:text-label-md whitespace-nowrap transition-colors cursor-pointer ${
              subTab === 'register'
                ? 'text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {subTab === 'register' && (
              <motion.span
                layoutId="posSubTabPill"
                transition={NAV_SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-primary"
              />
            )}
            <span className="relative z-10">New bill</span>
          </motion.button>
          <motion.button
            type="button"
            role="tab"
            aria-selected={subTab === 'history'}
            onClick={() => setSubTab('history')}
            whileTap={{ scale: 0.97 }}
            className={`relative min-h-10 px-3 sm:px-4 rounded-full font-label text-[13px] sm:text-label-md whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
              subTab === 'history'
                ? 'text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {subTab === 'history' && (
              <motion.span
                layoutId="posSubTabPill"
                transition={NAV_SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-primary"
              />
            )}
            <span className="relative z-10">
              Sales (<AnimatedNumber value={sales.length} />)
            </span>
          </motion.button>
        </div>
      </header>

      <AnimatePresence mode="wait" initial={false}>
      {subTab === 'register' ? (
        <motion.main
          key="pos-register"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={VIEW_TRANSITION}
          className="px-4 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_380px] gap-5 flex-1 print:hidden"
        >
          {/* Left Column: Customer + Item Picker */}
          <div className="flex flex-col gap-4">
            {/* Patient / Customer Section */}
            <div className="flex flex-col gap-1">
              {selectedPatient && pendingVisitId ? (
                <div className="px-4 py-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3 animate-card">
                  <div className="min-w-0">
                    <p className="font-body text-label-sm text-on-surface-variant">
                      Patient bill
                    </p>
                    <p className="font-body text-title-md font-semibold text-primary truncate">
                      {selectedPatient.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClearPendingVisit?.();
                      onSelectPatientId('');
                    }}
                    className="font-label text-label-sm text-on-surface-variant hover:text-primary shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    Walk-in
                  </button>
                </div>
              ) : (
                <>
                  <label
                    htmlFor="pos-customer"
                    className="font-label text-label-sm text-on-surface-variant"
                  >
                    Customer
                  </label>
                  <div className="relative">
                    <select
                      id="pos-customer"
                      value={selectedPatientId}
                      onChange={(e) => {
                        if (pendingVisitId) onClearPendingVisit?.();
                        onSelectPatientId(e.target.value);
                      }}
                      className="w-full min-h-12 pl-4 pr-11 appearance-none bg-surface-container-lowest border border-outline-variant rounded-full font-body text-body-md text-on-surface shadow-card focus:border-primary focus:outline-none cursor-pointer"
                    >
                      <option value="">Walk-in customer</option>
                      {sortedPatients.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="w-[18px] h-[18px] text-[#233329] pointer-events-none absolute right-4 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                  </div>
                  {selectedPatient && (
                    <div className="mt-1 px-4 py-2.5 rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3 animate-card">
                      {selectedPatientLastSale ? (
                        <>
                          <p className="font-body text-label-sm text-on-surface tabular-nums">
                            Last charged:{' '}
                            <span className="font-semibold text-primary">
                              {formatCurrency(selectedPatientLastSale.total)}
                            </span>{' '}
                            · {formatClinicDate(selectedPatientLastSale.createdAt.slice(0, 10))} ·{' '}
                            {selectedPatientLastSale.paymentMethod}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveReceipt({
                                receipt: selectedPatientLastSale,
                                fromHistory: true,
                              })
                            }
                            className="font-label text-label-sm text-primary hover:underline shrink-0 cursor-pointer whitespace-nowrap"
                          >
                            View receipt
                          </button>
                        </>
                      ) : (
                        <p className="font-body text-label-sm text-on-surface-variant">
                          No previous bill recorded for {selectedPatient.name}.
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Search + Custom Item */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-5 h-5 text-outline absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search stock..."
                  aria-label="Search stock items to add to bill"
                  className="w-full min-h-12 pl-12 pr-10 bg-surface-container-lowest border border-outline-variant rounded-full font-body text-body-md text-on-surface placeholder:text-outline shadow-card focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="min-h-10 min-w-10 rounded-full flex items-center justify-center text-outline hover:text-on-surface absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-[18px] h-[18px]" aria-hidden="true" />
                  </button>
                )}
              </div>

              <motion.button
                type="button"
                onClick={() => setShowCustomModal(true)}
                whileTap={{ scale: 0.97 }}
                className="inline-flex items-center justify-center gap-1 min-h-12 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md hover:bg-primary-container transition-colors shrink-0 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                Custom
              </motion.button>
            </div>

            {/* Quick-Add Stock Picker Card */}
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...CARD_TRANSITION, delay: getStaggerDelay(0) }}
              className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden"
            >
              {stock.length === 0 ? (
                <div className="px-5 py-8 flex flex-col items-center text-center gap-3">
                  <EmptyStockIllustration className="w-40 h-32 -mb-1" />
                  <p className="font-body text-body-md text-[#233329] max-w-xs text-pretty">
                    No stock items yet. Add items in the Stock tab or tap Custom to bill a fee or medicine now.
                  </p>
                  <motion.button
                    type="button"
                    onClick={() => setShowCustomModal(true)}
                    whileTap={{ scale: 0.97 }}
                    className="inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-full bg-primary-container text-on-primary-container font-label text-label-md hover:bg-secondary-container transition-colors cursor-pointer"
                  >
                    <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                    Add custom item
                  </motion.button>
                </div>
              ) : filteredStock.length === 0 ? (
                <div className="px-5 py-8 flex flex-col items-center text-center gap-3">
                  <p className="font-body text-body-md text-[#233329]">
                    No stock items match &ldquo;{query}&rdquo;.
                  </p>
                  <motion.button
                    type="button"
                    onClick={() => setQuery('')}
                    whileTap={{ scale: 0.97 }}
                    className="min-h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md transition-colors cursor-pointer"
                  >
                    Clear search
                  </motion.button>
                </div>
              ) : (
                <>
                  <div className="px-5 py-2.5 border-b border-outline-variant bg-surface-container-low/60 flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      {filteredStock.length === stock.length
                        ? `Stock items (${stock.length})`
                        : `Showing ${filteredStock.length} of ${stock.length}`}
                    </span>
                    {cart.length > 0 && (
                      <motion.button
                        type="button"
                        onClick={() =>
                          document
                            .getElementById('pos-current-bill')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }
                        whileTap={{ scale: 0.97 }}
                        className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary text-on-primary font-label text-label-sm tabular-nums cursor-pointer"
                      >
                        <span>
                          Bill (<AnimatedNumber value={cart.reduce((s, c) => s + c.quantity, 0)} />) ·{' '}
                          <AnimatedNumber value={total}>{formatCurrency(total)}</AnimatedNumber>
                        </span>
                        <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </motion.button>
                    )}
                  </div>
                  <ol className="divide-y divide-outline-variant max-h-64 sm:max-h-72 lg:max-h-[34rem] overflow-y-auto">
                  {filteredStock.map((item, idx) => {
                    const inCartQty = getCartQtyForStock(item.id);
                    const outOfStock = item.quantity === 0;
                    const maxedOut = inCartQty >= item.quantity;

                    return (
                      <motion.li
                        key={item.id}
                        initial={idx < 10 ? { opacity: 0, y: 8 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ ...CARD_TRANSITION, delay: idx < 10 ? getStaggerDelay(idx) : 0 }}
                        className="px-5 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex flex-col gap-1 min-w-0 flex-1">
                          <h3 className="font-body text-title-md font-semibold text-primary truncate">
                            {item.remedy}
                          </h3>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center bg-surface-container-low border border-outline-variant text-on-surface rounded-sm px-2 py-0.5 font-body text-label-sm font-semibold tabular-nums">
                              {item.potency}
                            </span>
                            <span
                              className={`font-body text-label-sm tabular-nums ${
                                outOfStock ? 'text-error' : 'text-on-surface-variant'
                              }`}
                            >
                              {outOfStock ? 'Out of stock' : `${item.quantity} left`}
                            </span>
                            {item.price !== undefined && item.price > 0 && (
                              <span className="font-body text-label-sm font-semibold text-on-surface tabular-nums">
                                · {formatCurrency(item.price)}
                              </span>
                            )}
                          </div>
                        </div>

                        <motion.button
                          type="button"
                          onClick={() => handleAddStockItem(item)}
                          disabled={outOfStock || maxedOut}
                          whileTap={{ scale: 0.96 }}
                          className="min-h-11 px-4 rounded-full font-label text-label-md tabular-nums transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 whitespace-nowrap bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary"
                        >
                          {inCartQty > 0 ? (
                            <>
                              Added (<AnimatedNumber value={inCartQty} />)
                            </>
                          ) : (
                            '+ Add'
                          )}
                        </motion.button>
                      </motion.li>
                    );
                  })}
                  </ol>
                </>
              )}
            </motion.section>
          </div>

          {/* Right Column: Current Bill / Cart */}
          <div id="pos-current-bill" className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start scroll-mt-4">
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...CARD_TRANSITION, delay: getStaggerDelay(1) }}
              className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden"
            >
              <header className="px-5 py-4 border-b border-outline-variant flex items-center justify-between bg-surface-container-low/60">
                <h2 className="font-body text-title-md font-semibold text-on-surface">
                  Current bill
                </h2>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      onClearPendingVisit?.();
                    }}
                    className="font-label text-label-sm text-error hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </header>

              {cart.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <p className="font-body text-body-md text-[#233329]">
                    Tap items from stock or add a custom item to build a bill.
                  </p>
                </div>
              ) : (
                <>
                  <ol className="divide-y divide-outline-variant overflow-hidden">
                    <AnimatePresence initial={false}>
                    {cart.map((line) => {
                      const lineCategory = getSaleItemCategory(line);
                      const lineCategoryLabel = getSaleItemCategoryLabel(lineCategory);
                      return (
                      <motion.li
                        key={line.id}
                        layout
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="px-5 py-3.5 flex flex-col gap-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h3 className="font-body text-body-md font-semibold text-primary">
                              {line.name}
                            </h3>
                            <p className="font-body text-label-sm text-on-surface-variant text-pretty">
                              {lineCategoryLabel}
                              {line.potency ? ` · ${line.potency}` : ''}
                              {line.unitPrice === 0 && (
                                <span className="text-primary font-semibold"> · Enter price</span>
                              )}
                            </p>
                          </div>
                          <motion.button
                            type="button"
                            onClick={() => handleRemoveLine(line.id)}
                            aria-label={`Remove ${line.name}`}
                            whileTap={{ scale: 0.9 }}
                            className="min-h-9 min-w-9 -mr-2 -mt-1 rounded-full flex items-center justify-center text-outline hover:text-error cursor-pointer"
                          >
                            <X className="w-[18px] h-[18px]" aria-hidden="true" />
                          </motion.button>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          {/* Editable unit price */}
                          <div className="flex items-center gap-1.5">
                            <span className="font-body text-label-sm text-on-surface-variant">
                              Rs.
                            </span>
                            <input
                              type="number"
                              min={0}
                              value={line.unitPrice === 0 ? '' : line.unitPrice}
                              onChange={(e) =>
                                handleUpdateLinePrice(line.id, e.target.value)
                              }
                              placeholder="Price"
                              aria-label={`Unit price for ${line.name}`}
                              className={`w-20 min-h-9 px-2 bg-surface border rounded-sm font-body text-label-md text-on-surface tabular-nums focus:border-primary focus:outline-none ${
                                line.unitPrice === 0
                                  ? 'border-primary/70 placeholder:text-primary/70'
                                  : 'border-outline-variant'
                              }`}
                            />
                          </div>

                          {/* Quantity stepper */}
                          <div className="flex items-center gap-1 bg-surface-container-low border border-outline-variant rounded-full p-0.5">
                            <motion.button
                              type="button"
                              onClick={() => handleUpdateLineQty(line.id, -1)}
                              aria-label={`Decrease quantity for ${line.name}`}
                              whileTap={{ scale: 0.92 }}
                              className="min-h-9 min-w-9 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-lowest cursor-pointer"
                            >
                              <Minus className="w-4 h-4" aria-hidden="true" />
                            </motion.button>
                            <span className="min-w-7 text-center font-body text-label-md text-on-surface tabular-nums">
                              <AnimatedNumber value={line.quantity} />
                            </span>
                            <motion.button
                              type="button"
                              onClick={() => handleUpdateLineQty(line.id, 1)}
                              aria-label={`Increase quantity for ${line.name}`}
                              whileTap={{ scale: 0.92 }}
                              className="min-h-9 min-w-9 rounded-full flex items-center justify-center bg-primary text-on-primary hover:bg-on-primary-container cursor-pointer"
                            >
                              <Plus className="w-4 h-4" aria-hidden="true" />
                            </motion.button>
                          </div>

                          <span className="font-body text-label-md font-semibold text-on-surface tabular-nums ml-auto">
                            <AnimatedNumber value={line.unitPrice * line.quantity}>
                              {formatCurrency(line.unitPrice * line.quantity)}
                            </AnimatedNumber>
                          </span>
                        </div>
                        </div>
                      </motion.li>
                      );
                    })}
                    </AnimatePresence>
                  </ol>

                  {/* Checkout Details */}
                  <div className="px-5 py-4 border-t border-outline-variant bg-surface-container-low/40 flex flex-col gap-4">
                    <div className="grid grid-cols-[1fr_110px] items-center gap-3">
                      <label
                        htmlFor="pos-discount"
                        className="font-label text-label-md text-on-surface-variant"
                      >
                        Discount (Rs.)
                      </label>
                      <input
                        id="pos-discount"
                        type="number"
                        min={0}
                        max={subtotal}
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value)}
                        placeholder="0"
                        className="w-full min-h-10 px-3 bg-surface-container-lowest border border-outline-variant rounded-sm font-body text-body-md text-on-surface text-right tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-on-surface-variant">
                        Payment method
                      </span>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-surface-container-lowest border border-outline-variant rounded-full">
                        {PAYMENT_METHODS.map((method) => {
                          const active = paymentMethod === method;
                          return (
                            <motion.button
                              key={method}
                              type="button"
                              onClick={() => setPaymentMethod(method)}
                              whileTap={{ scale: 0.97 }}
                              className={`relative min-h-9 rounded-full font-label text-label-sm transition-colors cursor-pointer ${
                                active
                                  ? 'text-on-primary'
                                  : 'text-on-surface-variant hover:text-on-surface'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="posPaymentPill"
                                  transition={NAV_SPRING}
                                  aria-hidden="true"
                                  className="absolute inset-0 rounded-full bg-primary"
                                />
                              )}
                              <span className="relative z-10">{method}</span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={billNote}
                      onChange={(e) => setBillNote(e.target.value)}
                      placeholder="Optional note on receipt"
                      aria-label="Optional receipt note"
                      className="w-full min-h-10 px-3 bg-surface-container-lowest border border-outline-variant rounded-sm font-body text-label-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                    />

                    {/* Totals */}
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant">
                      <div className="flex items-center justify-between text-label-md text-on-surface-variant">
                        <span>Subtotal</span>
                        <AnimatedNumber value={subtotal}>
                          {formatCurrency(subtotal)}
                        </AnimatedNumber>
                      </div>
                      {discount > 0 && (
                        <div className="flex items-center justify-between text-label-md text-on-surface-variant">
                          <span>Discount</span>
                          <span className="tabular-nums">
                            − <AnimatedNumber value={discount}>{formatCurrency(discount)}</AnimatedNumber>
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1">
                        <span className="font-body text-title-md font-semibold text-on-surface">
                          Total
                        </span>
                        <span className="font-headline text-title-lg text-primary tabular-nums">
                          <AnimatedNumber value={total}>{formatCurrency(total)}</AnimatedNumber>
                        </span>
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      onClick={handleCheckout}
                      whileTap={{ scale: 0.97 }}
                      className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg flex items-center justify-center gap-2 hover:bg-on-primary-container transition-colors cursor-pointer"
                    >
                      <Check className="w-[18px] h-[18px]" aria-hidden="true" />
                      <span>
                        Complete sale · <AnimatedNumber value={total}>{formatCurrency(total)}</AnimatedNumber>
                      </span>
                    </motion.button>
                  </div>
                </>
              )}
            </motion.section>
          </div>
        </motion.main>
      ) : (
        /* Sales History View */
        <motion.main
          key="pos-history"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={VIEW_TRANSITION}
          className="px-4 flex flex-col gap-5 flex-1 print:hidden"
        >
          {/* Summary Strip */}
          <section className="grid grid-cols-3 gap-3">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...CARD_TRANSITION, delay: getStaggerDelay(0) }}
              className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-card flex flex-col gap-1"
            >
              <span className="font-body text-label-sm text-on-surface-variant">
                Today
              </span>
              <span className="font-body text-title-md font-semibold text-primary tabular-nums truncate">
                <AnimatedNumber value={historyStats.todaySales}>
                  {formatCurrency(historyStats.todaySales)}
                </AnimatedNumber>
              </span>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...CARD_TRANSITION, delay: getStaggerDelay(1) }}
              className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-card flex flex-col gap-1"
            >
              <span className="font-body text-label-sm text-on-surface-variant">
                Bills today
              </span>
              <span className="font-body text-title-md font-semibold text-primary tabular-nums">
                <AnimatedNumber value={historyStats.todayBills} />
              </span>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...CARD_TRANSITION, delay: getStaggerDelay(2) }}
              className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-card flex flex-col gap-1"
            >
              <span className="font-body text-label-sm text-on-surface-variant">
                All time
              </span>
              <span className="font-body text-title-md font-semibold text-primary tabular-nums truncate">
                <AnimatedNumber value={historyStats.allTime}>
                  {formatCurrency(historyStats.allTime)}
                </AnimatedNumber>
              </span>
            </motion.div>
          </section>

          {/* Receipts List */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...CARD_TRANSITION, delay: getStaggerDelay(3) }}
            className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden"
          >
            {sales.length === 0 ? (
              <div className="px-5 py-10 flex flex-col items-center text-center gap-3">
                <EmptySalesIllustration className="w-44 h-36 -mb-1" />
                <h2 className="font-headline text-title-lg text-primary">
                  No sales yet
                </h2>
                <p className="font-body text-body-md text-[#233329] max-w-xs">
                  Completed bills and printable receipts will appear here.
                </p>
                <motion.button
                  type="button"
                  onClick={() => setSubTab('register')}
                  whileTap={{ scale: 0.97 }}
                  className="mt-1 min-h-11 px-5 rounded-full bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-container transition-colors cursor-pointer"
                >
                  Create first bill
                </motion.button>
              </div>
            ) : (
              <ol className="divide-y divide-outline-variant">
                {sales.map((sale, idx) => (
                  <motion.li
                    key={sale.id}
                    initial={idx < 10 ? { opacity: 0, y: 8 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...CARD_TRANSITION, delay: idx < 10 ? getStaggerDelay(idx) : 0 }}
                  >
                    <motion.button
                      type="button"
                      onClick={() => {
                        setActiveReceipt({ receipt: sale, fromHistory: true });
                      }}
                      whileTap={{ scale: 0.985 }}
                      className="w-full text-left px-5 py-4 flex items-center justify-between gap-3 hover:bg-surface-container-low/50 transition-colors cursor-pointer"
                    >
                      <div className="flex flex-col gap-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-body text-title-md font-semibold text-primary truncate">
                            {sale.customerName}
                          </span>
                          <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                            {sale.receiptNumber}
                          </span>
                          {sale.syncStatus === 'pending' && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-label text-[11px]">
                              Pending
                            </span>
                          )}
                          {sale.syncStatus === 'failed' && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-error-container text-on-error-container font-label text-[11px]">
                              Failed
                            </span>
                          )}
                        </div>
                        <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                          {formatReceiptDateTime(sale.createdAt)} · {sale.paymentMethod} ·{' '}
                          {sale.items.length}{' '}
                          {sale.items.length === 1 ? 'item' : 'items'}
                        </p>
                      </div>
                      <span className="font-body text-title-md font-semibold text-on-surface tabular-nums shrink-0">
                        {formatCurrency(sale.total)}
                      </span>
                    </motion.button>
                  </motion.li>
                ))}
              </ol>
            )}
          </motion.section>
        </motion.main>
      )}
      </AnimatePresence>

      {/* Custom Item Modal */}
      <AnimatePresence>
      {showCustomModal && (
        <ModalSheet
          ariaLabel="Add custom item"
          onClose={() => setShowCustomModal(false)}
          backdropClassName="print:hidden"
        >
            <div className="w-10 h-1.5 bg-surface-container-high rounded-full mx-auto mt-3 sm:hidden" />
            <header className="px-5 pt-4 pb-3 border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-title-lg text-primary">
                Add custom item
              </h2>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                aria-label="Close modal"
                className="min-h-11 min-w-11 -mr-2 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>

            <form onSubmit={handleAddCustomItem} className="p-5 flex flex-col gap-4">
              {customError && (
                <div className="px-3 py-2 rounded-sm bg-error-container text-on-error-container text-label-md">
                  {customError}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Type
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-surface-container-low border border-outline-variant rounded-full">
                  {(
                    [
                      { id: 'loose', label: 'Loose med' },
                      { id: 'fee', label: 'Doctor fee' },
                      { id: 'custom', label: 'Other' },
                    ] as const
                  ).map((opt) => {
                    const active = customCategory === opt.id;
                    return (
                      <motion.button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setCustomCategory(opt.id);
                          setCustomError('');
                          if (opt.id === 'fee' && !customName.trim()) {
                            setCustomName('Consultation fee');
                          }
                        }}
                        whileTap={{ scale: 0.97 }}
                        className={`relative min-h-9 rounded-full font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'text-on-primary'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="posCustomCatPill"
                            transition={NAV_SPRING}
                            aria-hidden="true"
                            className="absolute inset-0 rounded-full bg-primary"
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="pos-custom-name"
                  className="font-label text-label-md text-on-surface"
                >
                  {customCategory === 'fee'
                    ? 'Fee label'
                    : customCategory === 'loose'
                    ? 'Loose / prepared medicine'
                    : 'Item name'}
                </label>
                <input
                  id="pos-custom-name"
                  type="text"
                  value={customName}
                  onChange={(e) => {
                    setCustomName(toTitleCaseInput(e.target.value));
                    setCustomError('');
                  }}
                  placeholder={
                    customCategory === 'fee'
                      ? 'Consultation fee'
                      : customCategory === 'loose'
                      ? 'e.g., Prepared drops mix'
                      : 'e.g., Outside medicine'
                  }
                  className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="pos-custom-detail"
                  className="font-label text-label-md text-on-surface"
                >
                  Potency / type (optional)
                </label>
                <input
                  id="pos-custom-detail"
                  type="text"
                  value={customDetail}
                  onChange={(e) => setCustomDetail(toTitleCaseInput(e.target.value))}
                  placeholder="e.g., 30, Self-prepared, or Outside stock"
                  className="w-full min-h-11 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="pos-custom-price"
                    className="font-label text-label-md text-on-surface"
                  >
                    Price (Rs.)
                  </label>
                  <input
                    id="pos-custom-price"
                    type="number"
                    min={0}
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    placeholder="500"
                    className="w-full min-h-12 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="pos-custom-qty"
                    className="font-label text-label-md text-on-surface"
                  >
                    Quantity
                  </label>
                  <input
                    id="pos-custom-qty"
                    type="number"
                    min={1}
                    value={customQty}
                    onChange={(e) => setCustomQty(e.target.value)}
                    className="w-full min-h-12 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <p className="font-body text-label-sm text-on-surface-variant">
                Not deducted from clinic stock.
              </p>

              <motion.button
                type="submit"
                whileTap={{ scale: 0.97 }}
                className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
              >
                Add to bill
              </motion.button>
            </form>
        </ModalSheet>
      )}
      </AnimatePresence>

      {/* Printable Receipt Modal */}
      <AnimatePresence>
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt.receipt}
          fromHistory={activeReceipt.fromHistory}
          onClose={() => setActiveReceipt(null)}
          onDelete={onDeleteSale}
        />
      )}
      </AnimatePresence>
    </div>
  );
};
