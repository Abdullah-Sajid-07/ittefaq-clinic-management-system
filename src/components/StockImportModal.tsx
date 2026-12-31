import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { FileUp, PackageCheck, X } from 'lucide-react';
import { StockItem } from '../types/clinic';
import {
  ITTEFAQ_SHOP_STOCK,
  parseStockImportText,
  StockImportConflictMode,
  StockImportDraft,
} from '../utils/stockImport';
import { ModalSheet } from './MotionPrimitives';

type ImportSourceTab = 'shop' | 'custom';

interface StockImportModalProps {
  existingStock: StockItem[];
  onClose: () => void;
  onConfirmImport: (
    drafts: StockImportDraft[],
    options: {
      conflictMode: StockImportConflictMode;
      defaultMinThreshold: number;
    }
  ) => void;
}

export const StockImportModal: React.FC<StockImportModalProps> = ({
  existingStock,
  onClose,
  onConfirmImport,
}) => {
  const [sourceTab, setSourceTab] = useState<ImportSourceTab>('shop');
  const [shopFilter, setShopFilter] = useState('');
  const [customText, setCustomText] = useState('');
  const [conflictMode, setConflictMode] =
    useState<StockImportConflictMode>('update');
  const [minThresholdInput, setMinThresholdInput] = useState('0');
  const [fileError, setFileError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedCustom = useMemo(
    () => parseStockImportText(customText),
    [customText]
  );

  const activeDrafts = sourceTab === 'shop' ? ITTEFAQ_SHOP_STOCK : parsedCustom;

  const filteredPreview = useMemo(() => {
    const q = shopFilter.trim().toLowerCase();
    if (!q) return activeDrafts;
    return activeDrafts.filter(
      (item) =>
        item.remedy.toLowerCase().includes(q) ||
        item.potency.toLowerCase().includes(q) ||
        (item.category && item.category.toLowerCase().includes(q))
    );
  }, [activeDrafts, shopFilter]);

  const existingKeySet = useMemo(() => {
    return new Set(
      existingStock.map(
        (s) =>
          `${s.remedy.trim().toLowerCase().replace(/\s+/g, ' ')}||${s.potency
            .trim()
            .toLowerCase()
            .replace(/\s+/g, ' ')}`
      )
    );
  }, [existingStock]);

  const stats = useMemo(() => {
    let totalUnits = 0;
    let matchingCount = 0;
    for (const d of activeDrafts) {
      totalUnits += d.quantity;
      const key = `${d.remedy.trim().toLowerCase().replace(/\s+/g, ' ')}||${d.potency
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')}`;
      if (existingKeySet.has(key)) matchingCount += 1;
    }
    return {
      items: activeDrafts.length,
      units: totalUnits,
      matchingCount,
      newCount: activeDrafts.length - matchingCount,
    };
  }, [activeDrafts, existingKeySet]);

  const handleSelectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setCustomText(text);
      setSourceTab('custom');
      setFileError('');
    } catch {
      setFileError('Unable to read the selected file.');
    }
  };

  const handleConfirm = () => {
    if (activeDrafts.length === 0) return;
    const defaultMinThreshold = Math.max(
      0,
      Math.round(Number(minThresholdInput) || 0)
    );
    onConfirmImport(activeDrafts, {
      conflictMode,
      defaultMinThreshold,
    });
  };

  return (
    <ModalSheet
      ariaLabel="Bulk import stock"
      maxWidthClass="max-w-lg"
      onClose={onClose}
    >
        <div className="w-10 h-1.5 bg-surface-container-high rounded-full mx-auto mt-3 sm:hidden" />

        <header className="px-5 pt-4 pb-3 border-b border-outline-variant flex items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-lg text-primary">
              Bulk import stock
            </h2>
            <p className="font-body text-label-sm text-on-surface-variant">
              Add many remedies at once offline; syncs automatically when online.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-11 min-w-11 -mr-2 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <div className="p-5 flex flex-col gap-4">
          {/* Source Selector Tabs */}
          <div
            role="tablist"
            aria-label="Import stock source"
            className="grid grid-cols-2 gap-1 p-1 bg-surface-container-low border border-outline-variant rounded-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === 'shop'}
              onClick={() => setSourceTab('shop')}
              className={`min-h-10 rounded-full font-label text-label-sm transition-colors cursor-pointer ${
                sourceTab === 'shop'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Shop stock ({ITTEFAQ_SHOP_STOCK.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === 'custom'}
              onClick={() => setSourceTab('custom')}
              className={`min-h-10 rounded-full font-label text-label-sm transition-colors cursor-pointer ${
                sourceTab === 'custom'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Paste list / CSV
            </button>
          </div>

          {sourceTab === 'custom' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="stock-import-textarea"
                  className="font-label text-label-md text-on-surface"
                >
                  Paste items (one per line or CSV)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  onChange={handleSelectFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm interactive-lift cursor-pointer"
                >
                  <FileUp className="w-4 h-4" aria-hidden="true" />
                  Load CSV / TXT
                </button>
              </div>
              <textarea
                id="stock-import-textarea"
                rows={4}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder={'Examples:\n2 Arnica Montana 200\nSulphur, 30, 4, Bottle (30ml), 250\nHR No 12 — Quantity 2'}
                className="w-full p-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
              {fileError && (
                <p className="font-body text-label-sm text-error">{fileError}</p>
              )}
            </div>
          )}

          {/* Settings Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">
                If remedy already exists
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-surface-container-low border border-outline-variant rounded-full">
                <button
                  type="button"
                  onClick={() => setConflictMode('update')}
                  className={`min-h-9 rounded-full font-label text-label-sm cursor-pointer ${
                    conflictMode === 'update'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant'
                  }`}
                >
                  Update qty
                </button>
                <button
                  type="button"
                  onClick={() => setConflictMode('skip')}
                  className={`min-h-9 rounded-full font-label text-label-sm cursor-pointer ${
                    conflictMode === 'skip'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant'
                  }`}
                >
                  Skip existing
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="import-min-threshold"
                className="font-label text-label-sm text-on-surface-variant"
              >
                Low alert at (0 = alert when out)
              </label>
              <input
                id="import-min-threshold"
                type="number"
                min={0}
                value={minThresholdInput}
                onChange={(e) => setMinThresholdInput(e.target.value)}
                className="w-full min-h-11 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          {/* Preview Summary & Search */}
          {activeDrafts.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="font-body text-label-md text-on-surface tabular-nums">
                  Ready: <strong className="text-primary">{stats.items}</strong> items ·{' '}
                  <strong>{stats.units}</strong> total units
                  {stats.matchingCount > 0 && (
                    <span className="text-on-surface-variant">
                      {' '}
                      ({stats.newCount} new, {stats.matchingCount} matching)
                    </span>
                  )}
                </p>
              </div>

              <input
                type="search"
                value={shopFilter}
                onChange={(e) => setShopFilter(e.target.value)}
                placeholder="Preview filter (e.g., HR, Paul Brooks, 30, Syrup)"
                aria-label="Filter items in import preview"
                className="w-full min-h-10 px-3.5 bg-surface-container-lowest border border-outline-variant rounded-full font-body text-label-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />

              <ul className="divide-y divide-outline-variant border border-outline-variant rounded-lg bg-surface-container-lowest max-h-52 overflow-y-auto">
                {filteredPreview.slice(0, 120).map((item, idx) => (
                  <li
                    key={`${item.remedy}-${item.potency}-${idx}`}
                    className="px-3.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-body text-label-md font-semibold text-primary truncate">
                        {item.remedy}
                      </p>
                      <p className="font-body text-label-sm text-on-surface-variant truncate">
                        {item.potency.toLowerCase() === item.unit.toLowerCase()
                          ? item.potency
                          : `${item.potency} · ${item.unit}`}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-container-low border border-outline-variant font-body text-mono-md text-on-surface tabular-nums shrink-0">
                      ×{item.quantity}
                    </span>
                  </li>
                ))}
                {filteredPreview.length > 120 && (
                  <li className="px-3.5 py-2 text-center font-body text-label-sm text-on-surface-variant">
                    +{filteredPreview.length - 120} more items included in import
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Confirm Button */}
          <motion.button
            type="button"
            onClick={handleConfirm}
            disabled={activeDrafts.length === 0}
            whileTap={{ scale: 0.97 }}
            className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            <PackageCheck className="w-[18px] h-[18px]" aria-hidden="true" />
            Import {stats.items} items ({stats.units} units)
          </motion.button>
        </div>
    </ModalSheet>
  );
};
