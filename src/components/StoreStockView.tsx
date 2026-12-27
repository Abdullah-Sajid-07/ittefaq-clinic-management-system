import React, { useMemo, useState } from 'react';
import { StockItem } from '../types/clinic';
import { formatCurrency } from '../utils/format';

type StockFilter = 'all' | 'low' | 'out';

interface StoreStockViewProps {
  stock: StockItem[];
  onAdjustQuantity: (id: string, delta: number) => void;
  onAddStock: () => void;
  onEditStock: (item: StockItem) => void;
}

export const StoreStockView: React.FC<StoreStockViewProps> = ({
  stock,
  onAdjustQuantity,
  onAddStock,
  onEditStock,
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
    return { all: stock.length, low, out };
  }, [stock]);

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
      <header className="px-4 pt-4 pb-3 flex items-center justify-between gap-3">
        <div>
          <p className="font-body text-label-sm text-on-surface-variant">Ittefaq Homeo</p>
          <h1 className="font-headline text-headline-lg text-primary">Store stock</h1>
        </div>

        <button
          type="button"
          onClick={onAddStock}
          className="inline-flex items-center justify-center gap-2 min-h-12 bg-primary text-on-primary rounded-full px-5 shadow-card transition-all duration-state-change ease-state-change hover:bg-on-primary-container active:scale-[0.98] shrink-0 cursor-pointer"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            add
          </span>
          <span className="font-label text-label-lg whitespace-nowrap">Add item</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="px-4 flex flex-col gap-5 flex-1">
        {stock.length > 0 && (
          <>
            {/* Search Input */}
            <div className="relative">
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
                placeholder="Search remedy, potency, or format"
                aria-label="Search store stock"
                className="w-full min-h-12 pl-12 pr-11 bg-surface-container-lowest border border-outline-variant rounded-full font-body text-body-md text-on-surface placeholder:text-outline shadow-card focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none transition-colors"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="min-h-10 min-w-10 rounded-full flex items-center justify-center text-outline hover:text-on-surface absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>

            {/* Interactive Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filter stock by availability"
              className="grid grid-cols-3 gap-1 p-1 bg-surface-container-low border border-outline-variant rounded-full"
            >
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'low', label: `Low (${counts.low})` },
                  { id: 'out', label: `Out (${counts.out})` },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-10 px-2 rounded-full font-label text-label-md tabular-nums transition-colors duration-state-change ease-state-change whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Stock Inventory Card */}
        <section className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden animate-card">
          {stock.length === 0 ? (
            <div className="px-5 py-10 flex flex-col items-center text-center gap-3">
              <span
                className="material-symbols-outlined text-4xl text-outline"
                aria-hidden="true"
              >
                inventory_2
              </span>
              <h3 className="font-headline text-title-lg text-primary">
                No stock items yet
              </h3>
              <p className="font-body text-body-md text-on-surface-variant max-w-xs text-pretty">
                Add remedies, potencies, and formats to track quantities and low-stock alerts.
              </p>
              <button
                type="button"
                onClick={onAddStock}
                className="mt-2 inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add
                </span>
                Add first remedy
              </button>
            </div>
          ) : filteredStock.length === 0 ? (
            <div className="px-5 py-8 flex flex-col items-center text-center gap-3">
              <span
                className="material-symbols-outlined text-3xl text-outline"
                aria-hidden="true"
              >
                inventory_2
              </span>
              <p className="font-body text-body-md text-on-surface-variant max-w-xs">
                No remedies match the current filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
                className="min-h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md hover:bg-primary-container transition-colors cursor-pointer"
              >
                Show all stock
              </button>
            </div>
          ) : (
            <ol className="divide-y divide-outline-variant">
              {filteredStock.map((item) => {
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
                  <li key={item.id} className="px-5 py-4 flex flex-col gap-3">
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
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(item.id, -1)}
                          disabled={item.quantity === 0}
                          aria-label={`Decrease ${item.remedy} quantity`}
                          className="min-h-10 min-w-10 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-lowest disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            remove
                          </span>
                        </button>
                        <span className="min-w-8 text-center font-body text-mono-md text-on-surface tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(item.id, 1)}
                          aria-label={`Increase ${item.remedy} quantity`}
                          className="min-h-10 min-w-10 rounded-full flex items-center justify-center bg-primary text-on-primary hover:bg-on-primary-container transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            add
                          </span>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </main>
    </div>
  );
};
