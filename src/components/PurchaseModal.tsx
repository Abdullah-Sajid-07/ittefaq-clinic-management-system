import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, X } from 'lucide-react';
import { PurchaseRecord, StockItem } from '../types/clinic';
import { createId, formatCurrency } from '../utils/format';
import { ModalSheet } from './MotionPrimitives';

interface PurchaseModalProps {
  stock: StockItem[];
  onClose: () => void;
  onSavePurchase: (purchase: PurchaseRecord) => void;
}

export const PurchaseModal: React.FC<PurchaseModalProps> = ({
  stock,
  onClose,
  onSavePurchase,
}) => {
  const [stockItemId, setStockItemId] = useState(stock[0]?.id ?? '');
  const [quantityAdded, setQuantityAdded] = useState('5');
  const [unitCost, setUnitCost] = useState('');
  const [supplier, setSupplier] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const selectedItem = stock.find((s) => s.id === stockItemId);
  const parsedQty = Math.max(0, Math.round(Number(quantityAdded) || 0));
  const parsedUnitCost = Math.max(0, Math.round(Number(unitCost) || 0));
  const totalCost = parsedQty * parsedUnitCost;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) {
      setError('Select a stock item first (or add it under Add item).');
      return;
    }
    if (parsedQty < 1) {
      setError('Quantity purchased must be at least 1.');
      return;
    }

    onSavePurchase({
      id: createId('pur'),
      stockItemId: selectedItem.id,
      remedy: selectedItem.remedy,
      potency: selectedItem.potency,
      unit: selectedItem.unit,
      quantityAdded: parsedQty,
      unitCost: parsedUnitCost,
      totalCost,
      supplier: supplier.trim() || undefined,
      invoiceNo: invoiceNo.trim() || undefined,
      purchasedAt: new Date().toISOString(),
      note: note.trim() || undefined,
      updatedAtMs: Date.now(),
      syncStatus: 'pending',
    });
  };

  return (
    <ModalSheet ariaLabel="Record stock purchase" onClose={onClose}>
        <div className="w-10 h-1.5 bg-surface-container-high rounded-full mx-auto mt-3 sm:hidden" />
        <header className="px-5 pt-4 pb-3 border-b border-outline-variant flex items-center justify-between gap-3">
          <h2 className="font-headline text-title-lg text-primary">
            Record purchase / restock
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-11 min-w-11 -mr-2 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          {error && (
            <div className="px-3 py-2 rounded-sm bg-error-container text-on-error-container text-label-md">
              {error}
            </div>
          )}

          {stock.length === 0 ? (
            <p className="font-body text-body-md text-[#233329]">
              Add at least one medicine item to stock before logging a purchase.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <label htmlFor="pur-item" className="font-label text-label-md text-on-surface">
                  Medicine / stock item
                </label>
                <div className="relative">
                  <select
                    id="pur-item"
                    value={stockItemId}
                    onChange={(e) => {
                      setStockItemId(e.target.value);
                      setError('');
                    }}
                    className="w-full min-h-12 pl-3 pr-11 appearance-none bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none cursor-pointer"
                  >
                    {stock.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.remedy} ({s.potency}) · {s.quantity} in stock
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="w-[18px] h-[18px] text-[#233329] pointer-events-none absolute right-4 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="pur-qty" className="font-label text-label-md text-on-surface">
                    Qty added
                  </label>
                  <input
                    id="pur-qty"
                    type="number"
                    min={1}
                    value={quantityAdded}
                    onChange={(e) => {
                      setQuantityAdded(e.target.value);
                      setError('');
                    }}
                    className="w-full min-h-12 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="pur-cost" className="font-label text-label-md text-on-surface">
                    Unit cost (Rs.)
                  </label>
                  <input
                    id="pur-cost"
                    type="number"
                    min={0}
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="Optional"
                    className="w-full min-h-12 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="pur-supplier" className="font-label text-label-md text-on-surface">
                    Supplier
                  </label>
                  <input
                    id="pur-supplier"
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="e.g., Kamal Homeo"
                    className="w-full min-h-11 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="pur-inv" className="font-label text-label-md text-on-surface">
                    Invoice no.
                  </label>
                  <input
                    id="pur-inv"
                    type="text"
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                    placeholder="Optional"
                    className="w-full min-h-11 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="pur-note" className="font-label text-label-md text-on-surface">
                  Note (optional)
                </label>
                <input
                  id="pur-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Batch or expiry note"
                  className="w-full min-h-11 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
                />
              </div>

              {totalCost > 0 && (
                <div className="px-4 py-2.5 rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between">
                  <span className="font-label text-label-md text-on-surface-variant">
                    Purchase total
                  </span>
                  <span className="font-body text-title-md font-semibold text-primary tabular-nums">
                    {formatCurrency(totalCost)}
                  </span>
                </div>
              )}

              <motion.button
                type="submit"
                whileTap={{ scale: 0.97 }}
                className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
              >
                Add stock &amp; log purchase
              </motion.button>
            </>
          )}
        </form>
    </ModalSheet>
  );
};
