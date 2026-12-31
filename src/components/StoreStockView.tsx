import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Minus, Package, Plus, Search, Truck, Upload, X } from 'lucide-react';
import { PurchaseRecord, StockItem } from '../types/clinic';
import { formatCurrency, formatReceiptDateTime } from '../utils/format';
import { EmptyStockIllustration } from './BotanicalGraphics';
import {
  AnimatedNumber,
  CARD_TRANSITION,
  getStaggerDelay,
  NAV_SPRING,
} from './MotionPrimitives';

type StockFilter = 'all' | 'low' | 'out' | 'purchases';

interface StoreStockViewProps {
  stock: StockItem[];
  purchases?: PurchaseRecord[];
  onAdjustQuantity: (id: string, delta: number) => void;
  onAddStock: () => void;
  onEditStock: (item: StockItem) => void;
  onRecordPurchase?: () => void;
  onImportStock?: () => void;
}

export const StoreStockView: React.FC<StoreStockViewProps> = ({
  stock,
  purchases = [],
  onAdjustQuantity,
  onAddStock,
  onEditStock,
  onRecordPurchase,
  onImportStock,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');

  const counts = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const item of stock) {
      if (item.quantity === 0) out += 1;
      else if (item.quantity <= item.minThreshold) low += 1;
    }
    return { all: stock.length, low, out, purchases: purchases.length };
  }, [stock, purchases.length]);

  const filteredStock = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...stock]
      .filter((item) => {
        if (filter === 'out' && item.quantity !== 0) return false;
        if (filter === 'low' && !(item.quantity > 0 && item.quantity <= item.minThreshold)) {
          return false;
        }
        if (!q) return true;
        return (
          item.remedy.toLowerCase().includes(q) ||
          item.potency.toLowerCase().includes(q) ||
          item.unit.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.remedy.localeCompare(b.remedy));
  }, [stock, query, filter]);

  return (
    <div className="flex flex-col flex-1">
      {/* Header */}
      <header className="px-4 pt-6 pb-3 flex items-center justify-between gap-2 flex-wrap">
        <div>
          <p data-clinic-brand className="font-body text-label-sm text-on-surface-variant select-none">Ittefaq Homeo</p>
          <h1 className="font-headline text-headline-lg text-primary">Store stock</h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          {onImportStock && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onImportStock}
              className="interactive-lift inline-flex items-center justify-center gap-1.5 min-h-11 bg-surface-container-lowest border border-outline-variant text-primary rounded-full px-3.5 shadow-card hover:border-primary/40 cursor-pointer"
            >
              <Upload className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">Import</span>
            </motion.button>
          )}

          {onRecordPurchase && stock.length > 0 && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onRecordPurchase}
              className="interactive-lift inline-flex items-center justify-center gap-1.5 min-h-11 bg-surface-container-lowest border border-outline-variant text-primary rounded-full px-3.5 shadow-card hover:border-primary/40 cursor-pointer"
            >
              <Truck className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">Purchase</span>
            </motion.button>
          )}

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onAddStock}
            className="interactive-lift inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-12 bg-primary text-on-primary rounded-full px-4 sm:px-5 shadow-card hover:bg-on-primary-container cursor-pointer"
          >
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.2} aria-hidden="true" />
            <span className="font-label text-label-md sm:text-label-lg whitespace-nowrap">Add item</span>
          </motion.button>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-4 flex flex-col gap-5 flex-1">
        {(stock.length > 0 || purchases.length > 0) && (
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            {/* Search Input */}
            {filter !== 'purchases' && stock.length > 0 && (
              <div className="relative flex-1">
                <Search
                  className="w-[18px] h-[18px] text-outline absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search remedy, potency, or format"
                  aria-label="Search store stock"
                  className="w-full min-h-12 pl-12 pr-11 bg-surface-container-lowest border border-outline-variant rounded-full font-body text-body-md text-on-surface placeholder:text-outline shadow-card focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none transition-colors"
                />
                {query && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="min-h-10 min-w-10 rounded-full flex items-center justify-center text-outline hover:text-on-surface absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                  >
                    <X className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
                  </motion.button>
                )}
              </div>
            )}

            {/* Interactive Filter Tabs with sliding spring pill */}
            <div
              role="tablist"
              aria-label="Filter stock by availability"
              className={`grid gap-1 p-1 bg-surface-container-low border border-outline-variant rounded-full lg:min-w-[360px] ${
                purchases.length > 0 ? 'grid-cols-4' : 'grid-cols-3'
              }`}
            >
              {(
                [
                  { id: 'all', label: 'All', count: counts.all },
                  { id: 'low', label: 'Low', count: counts.low },
                  { id: 'out', label: 'Out', count: counts.out },
                  ...(purchases.length > 0
                    ? [{ id: 'purchases' as const, label: 'Buys', count: counts.purchases }]
                    : []),
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <motion.button
                    key={tab.id}
                    type="button"
                    role="tab"
                    whileTap={{ scale: 0.97 }}
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`relative z-10 min-h-10 px-2.5 rounded-full font-label text-label-sm sm:text-label-md tabular-nums transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                      active
                        ? 'text-on-primary'
                        : 'text-[#233329]/80 hover:text-on-surface'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="stockFilterPill"
                        transition={NAV_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-primary shadow-sm -z-10"
                      />
                    )}
                    {tab.label} (<AnimatedNumber value={tab.count} />)
                  </motion.button>
                );
              })}
            </div>
          </div>
        )}

        {/* Stock Inventory / Purchases Card */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={CARD_TRANSITION}
          className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden"
        >
          {filter === 'purchases' ? (
            purchases.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="font-body text-body-md text-[#233329]">
                  No stock purchases recorded yet.
                </p>
              </div>
            ) : (
              <ol className="divide-y divide-outline-variant">
                {purchases.map((pur, idx) => (
                  <motion.li
                    key={pur.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      ...CARD_TRANSITION,
                      delay: getStaggerDelay(idx),
                    }}
                    className="px-5 py-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-body text-body-md font-semibold text-primary truncate">
                          {pur.remedy} ({pur.potency})
                        </h3>
                        <span className="font-label text-label-sm text-success tabular-nums">
                          +{pur.quantityAdded}
                        </span>
                        {pur.syncStatus === 'pending' && (
                          <span className="px-1.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-label text-[11px]">
                            Pending
                          </span>
                        )}
                        {pur.syncStatus === 'failed' && (
                          <span className="px-1.5 py-0.5 rounded-sm bg-error-container text-on-error-container font-label text-[11px]">
                            Failed
                          </span>
                        )}
                      </div>
                      <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {formatReceiptDateTime(pur.purchasedAt)}
                        {pur.supplier ? ` · ${pur.supplier}` : ''}
                        {pur.invoiceNo ? ` · #${pur.invoiceNo}` : ''}
                      </p>
                    </div>
                    {pur.totalCost > 0 && (
                      <span className="font-body text-label-md font-semibold text-on-surface tabular-nums shrink-0">
                        {formatCurrency(pur.totalCost)}
                      </span>
                    )}
                  </motion.li>
                ))}
              </ol>
            )
          ) : stock.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="px-5 py-10 flex flex-col items-center text-center gap-2.5"
            >
              <EmptyStockIllustration className="w-44 h-34 mb-1" />
              <h3 className="font-headline text-title-lg text-primary">
                No stock items yet
              </h3>
              <p className="font-body text-body-md text-[#233329] max-w-sm text-pretty">
                Add remedies, potencies, and formats to track quantities and low-stock alerts.
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onAddStock}
                  className="interactive-lift inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container cursor-pointer shadow-card"
                >
                  <Plus className="w-[18px] h-[18px]" strokeWidth={2.2} aria-hidden="true" />
                  <span>Add first remedy</span>
                </motion.button>
                {onImportStock && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={onImportStock}
                    className="interactive-lift inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md hover:bg-primary-container cursor-pointer"
                  >
                    <Upload className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
                    <span>Import shop stock</span>
                  </motion.button>
                )}
              </div>
            </motion.div>
          ) : filteredStock.length === 0 ? (
            <div className="px-5 py-10 flex flex-col items-center text-center gap-3">
              <Package className="w-8 h-8 text-[#526158]" strokeWidth={1.75} aria-hidden="true" />
              <p className="font-body text-body-md text-[#233329] max-w-xs">
                No remedies match the current filter.
              </p>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
                className="interactive-lift min-h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md hover:bg-primary-container cursor-pointer"
              >
                Show all stock
              </motion.button>
            </div>
          ) : (
            <ol className="divide-y divide-outline-variant lg:divide-y-0 lg:grid lg:grid-cols-2">
              {filteredStock.map((item, idx) => {
                const isOut = item.quantity === 0;
                const isLow = !isOut && item.quantity <= item.minThreshold;
                const statusLabel = isOut
                  ? 'Out of stock'
                  : isLow
                  ? 'Low stock'
                  : 'In stock';
                const statusClass = isOut
                  ? 'text-error'
                  : isLow
                  ? 'text-warning'
                  : 'text-success';

                return (
                  <motion.li
                    key={item.id}
                    initial={idx < 12 ? { opacity: 0, y: 8 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      ...CARD_TRANSITION,
                      delay: idx < 12 ? getStaggerDelay(idx) : 0,
                    }}
                    className="px-5 py-4 flex flex-col gap-3 transition-colors hover:bg-surface-container-low/30 lg:border-b lg:border-outline-variant lg:odd:border-r"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onEditStock(item)}
                        className="flex flex-col gap-1.5 text-left flex-1 min-w-0 group cursor-pointer"
                      >
                        <h3 className="font-body text-title-md font-semibold text-primary group-hover:underline truncate">
                          {item.remedy}
                        </h3>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center bg-surface-container-low border border-outline-variant text-on-surface rounded-sm px-2 py-0.5 font-body text-mono-md tabular-nums">
                            {item.potency}
                          </span>
                          <span className={`font-label text-label-sm ${statusClass}`}>
                            {statusLabel}
                          </span>
                          {item.syncStatus === 'pending' && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-label text-[11px]">
                              Pending
                            </span>
                          )}
                          {item.syncStatus === 'failed' && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-error-container text-on-error-container font-label text-[11px]">
                              Failed
                            </span>
                          )}
                        </div>
                        {(item.unit.trim().toLowerCase() !==
                          item.potency.trim().toLowerCase() ||
                          (item.price !== undefined && item.price > 0)) && (
                          <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                            {[
                              item.unit.trim().toLowerCase() !==
                              item.potency.trim().toLowerCase()
                                ? item.unit
                                : null,
                              item.price !== undefined && item.price > 0
                                ? formatCurrency(item.price)
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </button>

                      {/* Quantity Stepper */}
                      <div
                        className="flex items-center gap-1 bg-surface-container-low border border-outline-variant rounded-full p-1 shrink-0"
                        aria-label={`Adjust stock quantity for ${item.remedy} ${item.potency}`}
                      >
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          onClick={() => onAdjustQuantity(item.id, -1)}
                          disabled={item.quantity === 0}
                          aria-label={`Decrease ${item.remedy} quantity`}
                          className="min-h-10 min-w-10 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-lowest disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Minus className="w-[17px] h-[17px]" strokeWidth={2.2} aria-hidden="true" />
                        </motion.button>
                        <AnimatedNumber
                          value={item.quantity}
                          className="min-w-8 text-center font-body text-mono-md text-on-surface"
                        />
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          onClick={() => onAdjustQuantity(item.id, 1)}
                          aria-label={`Increase ${item.remedy} quantity`}
                          className="min-h-10 min-w-10 rounded-full flex items-center justify-center bg-primary text-on-primary hover:bg-on-primary-container transition-colors cursor-pointer"
                        >
                          <Plus className="w-[17px] h-[17px]" strokeWidth={2.2} aria-hidden="true" />
                        </motion.button>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </ol>
          )}
        </motion.section>
      </main>
    </div>
  );
};
