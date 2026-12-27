import React, { useEffect, useMemo, useState } from 'react';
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
      <header className="px-4 pt-4 pb-3 flex items-center justify-between gap-3 print:hidden">
        <div>
          <p className="font-body text-label-sm text-on-surface-variant">Ittefaq Homeo</p>
          <h1 className="font-headline text-headline-lg text-primary">Point of sale</h1>
        </div>

        <div
          role="tablist"
          aria-label="POS view switch"
          className="inline-flex items-center p-1 bg-surface-container-low border border-outline-variant rounded-full shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'register'}
            onClick={() => setSubTab('register')}
            className={`min-h-10 px-4 rounded-full font-label text-label-md whitespace-nowrap transition-colors cursor-pointer ${
              subTab === 'register'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            New bill
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'history'}
            onClick={() => setSubTab('history')}
            className={`min-h-10 px-4 rounded-full font-label text-label-md whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
              subTab === 'history'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Sales ({sales.length})
          </button>
        </div>
      </header>

      {subTab === 'register' ? (
        <main className="px-4 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_380px] gap-5 flex-1 print:hidden">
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
                  <select
                    id="pos-customer"
                    value={selectedPatientId}
                    onChange={(e) => {
                      if (pendingVisitId) onClearPendingVisit?.();
                      onSelectPatientId(e.target.value);
                    }}
                    className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-full font-body text-body-md text-on-surface shadow-card focus:border-primary focus:outline-none"
                  >
                    <option value="">Walk-in customer</option>
                    {sortedPatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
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
                <span
                  className="material-symbols-outlined text-title-md text-outline absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search stock to add"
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
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      close
                    </span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowCustomModal(true)}
                className="inline-flex items-center justify-center gap-1 min-h-12 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md hover:bg-primary-container transition-colors shrink-0 cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add
                </span>
                Custom
              </button>
            </div>

            {/* Quick-Add Stock Picker Card */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden animate-card">
              {stock.length === 0 ? (
                <div className="px-5 py-8 flex flex-col items-center text-center gap-3">
                  <span
                    className="material-symbols-outlined text-3xl text-outline"
                    aria-hidden="true"
                  >
                    point_of_sale
                  </span>
                  <p className="font-body text-body-md text-on-surface-variant max-w-xs text-pretty">
                    No stock items yet. Add items in the Stock tab or tap Custom to bill a fee or medicine now.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCustomModal(true)}
                    className="inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-full bg-primary-container text-on-primary-container font-label text-label-md hover:bg-secondary-container transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                      add
                    </span>
                    Add custom item
                  </button>
                </div>
              ) : filteredStock.length === 0 ? (
                <div className="px-5 py-8 flex flex-col items-center text-center gap-3">
                  <p className="font-body text-body-md text-on-surface-variant">
                    No stock items match &ldquo;{query}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="min-h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md cursor-pointer"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                <ol className="divide-y divide-outline-variant">
                  {filteredStock.map((item) => {
                    const inCartQty = getCartQtyForStock(item.id);
                    const outOfStock = item.quantity === 0;
                    const maxedOut = inCartQty >= item.quantity;

                    return (
                      <li
                        key={item.id}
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

                        <button
                          type="button"
                          onClick={() => handleAddStockItem(item)}
                          disabled={outOfStock || maxedOut}
                          className="min-h-11 px-4 rounded-full font-label text-label-md tabular-nums transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 whitespace-nowrap bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary"
                        >
                          {inCartQty > 0 ? `Added (${inCartQty})` : '+ Add'}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </div>

          {/* Right Column: Current Bill / Cart */}
          <div className="flex flex-col gap-4">
            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden animate-card">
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
                  <p className="font-body text-body-md text-on-surface-variant">
                    Tap items from stock or add a custom item to build a bill.
                  </p>
                </div>
              ) : (
                <>
                  <ol className="divide-y divide-outline-variant">
                    {cart.map((line) => {
                      const lineCategory = getSaleItemCategory(line);
                      const lineCategoryLabel = getSaleItemCategoryLabel(lineCategory);
                      return (
                      <li key={line.id} className="px-5 py-3.5 flex flex-col gap-2.5">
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
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(line.id)}
                            aria-label={`Remove ${line.name}`}
                            className="min-h-9 min-w-9 -mr-2 -mt-1 rounded-full flex items-center justify-center text-outline hover:text-error cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              close
                            </span>
                          </button>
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
                            <button
                              type="button"
                              onClick={() => handleUpdateLineQty(line.id, -1)}
                              aria-label={`Decrease quantity for ${line.name}`}
                              className="min-h-9 min-w-9 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-lowest cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                                remove
                              </span>
                            </button>
                            <span className="min-w-7 text-center font-body text-label-md text-on-surface tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateLineQty(line.id, 1)}
                              aria-label={`Increase quantity for ${line.name}`}
                              className="min-h-9 min-w-9 rounded-full flex items-center justify-center bg-primary text-on-primary hover:bg-on-primary-container cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                                add
                              </span>
                            </button>
                          </div>

                          <span className="font-body text-label-md font-semibold text-on-surface tabular-nums ml-auto">
                            {formatCurrency(line.unitPrice * line.quantity)}
                          </span>
                        </div>
                      </li>
                      );
                    })}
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
                            <button
                              key={method}
                              type="button"
                              onClick={() => setPaymentMethod(method)}
                              className={`min-h-9 rounded-full font-label text-label-sm transition-colors cursor-pointer ${
                                active
                                  ? 'bg-primary text-on-primary'
                                  : 'text-on-surface-variant hover:text-on-surface'
                              }`}
                            >
                              {method}
                            </button>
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
                        <span className="tabular-nums">{formatCurrency(subtotal)}</span>
                      </div>
                      {discount > 0 && (
                        <div className="flex items-center justify-between text-label-md text-on-surface-variant">
                          <span>Discount</span>
                          <span className="tabular-nums">− {formatCurrency(discount)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1">
                        <span className="font-body text-title-md font-semibold text-on-surface">
                          Total
                        </span>
                        <span className="font-headline text-title-lg text-primary tabular-nums">
                          {formatCurrency(total)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleCheckout}
                      className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg flex items-center justify-center gap-2 hover:bg-on-primary-container active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        check
                      </span>
                      Complete sale · {formatCurrency(total)}
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>
        </main>
      ) : (
        /* Sales History View */
        <main className="px-4 flex flex-col gap-5 flex-1 print:hidden">
          {/* Summary Strip */}
          <section className="grid grid-cols-3 gap-3 animate-card">
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-card flex flex-col gap-1">
              <span className="font-body text-label-sm text-on-surface-variant">
                Today
              </span>
              <span className="font-body text-title-md font-semibold text-primary tabular-nums truncate">
                {formatCurrency(historyStats.todaySales)}
              </span>
            </div>
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-card flex flex-col gap-1">
              <span className="font-body text-label-sm text-on-surface-variant">
                Bills today
              </span>
              <span className="font-body text-title-md font-semibold text-primary tabular-nums">
                {historyStats.todayBills}
              </span>
            </div>
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-card flex flex-col gap-1">
              <span className="font-body text-label-sm text-on-surface-variant">
                All time
              </span>
              <span className="font-body text-title-md font-semibold text-primary tabular-nums truncate">
                {formatCurrency(historyStats.allTime)}
              </span>
            </div>
          </section>

          {/* Receipts List */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden animate-card">
            {sales.length === 0 ? (
              <div className="px-5 py-10 flex flex-col items-center text-center gap-3">
                <span
                  className="material-symbols-outlined text-4xl text-outline"
                  aria-hidden="true"
                >
                  receipt_long
                </span>
                <h2 className="font-headline text-title-lg text-primary">
                  No sales yet
                </h2>
                <p className="font-body text-body-md text-on-surface-variant max-w-xs">
                  Completed bills and printable receipts will appear here.
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab('register')}
                  className="mt-1 min-h-11 px-5 rounded-full bg-primary text-on-primary font-label text-label-md cursor-pointer"
                >
                  Create first bill
                </button>
              </div>
            ) : (
              <ol className="divide-y divide-outline-variant">
                {sales.map((sale) => (
                  <li key={sale.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveReceipt({ receipt: sale, fromHistory: true });
                      }}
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
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </main>
      )}

      {/* Custom Item Modal */}
      {showCustomModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-on-surface/40 backdrop-blur-[2px] p-0 sm:p-4 print:hidden"
          onClick={() => setShowCustomModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Add custom item"
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-xl sm:rounded-xl border border-outline-variant shadow-dock animate-card"
            onClick={(e) => e.stopPropagation()}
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
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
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
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setCustomCategory(opt.id);
                          setCustomError('');
                          if (opt.id === 'fee' && !customName.trim()) {
                            setCustomName('Consultation fee');
                          }
                        }}
                        className={`min-h-9 rounded-full font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-primary text-on-primary'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {opt.label}
                      </button>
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

              <button
                type="submit"
                className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
              >
                Add to bill
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt.receipt}
          fromHistory={activeReceipt.fromHistory}
          onClose={() => setActiveReceipt(null)}
          onDelete={onDeleteSale}
        />
      )}
    </div>
  );
};
