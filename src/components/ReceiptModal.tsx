import React, { useMemo, useState } from 'react';
import { SaleReceipt } from '../types/clinic';
import {
  formatCurrency,
  formatReceiptDateTime,
  getSaleItemCategory,
  getSaleItemCategoryLabel,
} from '../utils/format';

interface ReceiptModalProps {
  receipt: SaleReceipt;
  fromHistory: boolean;
  onClose: () => void;
  onDelete?: (receipt: SaleReceipt, restoreStock: boolean) => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  receipt,
  fromHistory,
  onClose,
  onDelete,
}) => {
  const [confirmVoid, setConfirmVoid] = useState(false);
  const hasStockItemsToRestore = receipt.items.some(
    (item) => Boolean(item.stockItemId) && !item.skipStockDeduction
  );

  const breakdown = useMemo(() => {
    let stockTotal = 0;
    let looseTotal = 0;
    let feeTotal = 0;
    let customTotal = 0;

    for (const item of receipt.items) {
      const lineTotal = item.unitPrice * item.quantity;
      const cat = getSaleItemCategory(item);
      if (cat === 'stock') stockTotal += lineTotal;
      else if (cat === 'loose') looseTotal += lineTotal;
      else if (cat === 'fee') feeTotal += lineTotal;
      else customTotal += lineTotal;
    }

    const categoriesPresent = [
      stockTotal > 0 ? 1 : 0,
      looseTotal > 0 ? 1 : 0,
      feeTotal > 0 ? 1 : 0,
      customTotal > 0 ? 1 : 0,
    ].reduce((a, b) => a + b, 0);

    return {
      stockTotal,
      looseTotal,
      feeTotal,
      customTotal,
      showBreakdown: categoriesPresent > 1,
    };
  }, [receipt.items]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-on-surface/40 backdrop-blur-[2px] p-0 sm:p-4 print:static print:bg-transparent print:p-0 print:block"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sale receipt"
    >
      <div
        className="w-full max-w-md bg-surface rounded-t-xl sm:rounded-xl border border-outline-variant shadow-dock max-h-[92vh] overflow-y-auto animate-card print:shadow-none print:border-0 print:rounded-none print:max-w-none print:bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-surface-container-high rounded-full mx-auto mt-3 sm:hidden print:hidden" />
        <header className="px-5 pt-4 pb-3 border-b border-outline-variant flex items-center justify-between print:hidden">
          <h2 className="font-headline text-title-lg text-primary">
            Sale receipt
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="min-h-11 min-w-11 -mr-2 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="p-5 flex flex-col gap-4">
          {/* Printable Receipt Sheet */}
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col gap-4 print:border-0 print:p-0">
            <div className="text-center border-b border-outline-variant pb-3 flex flex-col gap-0.5">
              <h3 className="font-headline text-title-lg text-primary">
                Ittefaq Homeo
              </h3>
              <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                {receipt.receiptNumber} · {formatReceiptDateTime(receipt.createdAt)}
              </p>
            </div>

            <div className="flex items-center justify-between text-label-md">
              <span className="text-on-surface-variant">Patient / Customer</span>
              <span className="text-on-surface font-semibold">
                {receipt.customerName}
              </span>
            </div>

            <ol className="divide-y divide-outline-variant border-y border-outline-variant">
              {receipt.items.map((item) => {
                const cat = getSaleItemCategory(item);
                const catLabel = getSaleItemCategoryLabel(cat);

                return (
                  <li
                    key={item.id}
                    className="py-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-body text-body-md font-medium text-on-surface">
                        {item.name}
                      </p>
                      {item.potency && (
                        <p className="font-body text-label-sm text-on-surface-variant text-pretty">
                          {item.potency}
                        </p>
                      )}
                      <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {catLabel} · {item.quantity} × {formatCurrency(item.unitPrice)}
                      </p>
                    </div>
                    <span className="font-body text-body-md font-semibold text-on-surface tabular-nums shrink-0">
                      {formatCurrency(item.unitPrice * item.quantity)}
                    </span>
                  </li>
                );
              })}
            </ol>

            <div className="flex flex-col gap-1">
              {breakdown.showBreakdown && (
                <div className="flex flex-col gap-1 pb-2 mb-1 border-b border-outline-variant/70">
                  {breakdown.stockTotal > 0 && (
                    <div className="flex items-center justify-between text-label-sm text-on-surface-variant">
                      <span>Stock medicines</span>
                      <span className="tabular-nums">
                        {formatCurrency(breakdown.stockTotal)}
                      </span>
                    </div>
                  )}
                  {breakdown.looseTotal > 0 && (
                    <div className="flex items-center justify-between text-label-sm text-on-surface-variant">
                      <span>Loose / prepared medicines</span>
                      <span className="tabular-nums">
                        {formatCurrency(breakdown.looseTotal)}
                      </span>
                    </div>
                  )}
                  {breakdown.feeTotal > 0 && (
                    <div className="flex items-center justify-between text-label-sm text-on-surface-variant">
                      <span>Doctor fee</span>
                      <span className="tabular-nums">
                        {formatCurrency(breakdown.feeTotal)}
                      </span>
                    </div>
                  )}
                  {breakdown.customTotal > 0 && (
                    <div className="flex items-center justify-between text-label-sm text-on-surface-variant">
                      <span>Other items</span>
                      <span className="tabular-nums">
                        {formatCurrency(breakdown.customTotal)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between text-label-md text-on-surface-variant">
                <span>Subtotal</span>
                <span className="tabular-nums">
                  {formatCurrency(receipt.subtotal)}
                </span>
              </div>
              {receipt.discount > 0 && (
                <div className="flex items-center justify-between text-label-md text-on-surface-variant">
                  <span>Discount</span>
                  <span className="tabular-nums">
                    − {formatCurrency(receipt.discount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-outline-variant">
                <span className="font-body text-title-md font-semibold text-on-surface">
                  Total ({receipt.paymentMethod})
                </span>
                <span className="font-headline text-title-lg text-primary tabular-nums">
                  {formatCurrency(receipt.total)}
                </span>
              </div>
            </div>

            {receipt.note && (
              <p className="font-body text-label-sm text-on-surface-variant pt-1 border-t border-outline-variant">
                Note: {receipt.note}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 print:hidden">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-12 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-md flex items-center justify-center gap-2 hover:border-primary/40 cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  print
                </span>
                Print
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-12 rounded-full bg-primary text-on-primary font-label text-label-md flex items-center justify-center gap-2 hover:bg-on-primary-container cursor-pointer"
              >
                {fromHistory ? 'Done' : 'New bill'}
              </button>
            </div>

            {fromHistory && onDelete && (
              <>
                {!confirmVoid ? (
                  <button
                    type="button"
                    onClick={() => setConfirmVoid(true)}
                    className="w-full min-h-11 rounded-full text-error font-label text-label-md hover:bg-error-container/60 transition-colors cursor-pointer"
                  >
                    Delete receipt
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmVoid(false)}
                      className="min-h-11 rounded-full bg-surface-container-low text-on-surface font-label text-label-md cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(receipt, hasStockItemsToRestore);
                        onClose();
                      }}
                      className="min-h-11 rounded-full bg-error text-on-error font-label text-label-md cursor-pointer"
                    >
                      {hasStockItemsToRestore ? 'Delete & restore stock' : 'Confirm delete'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
