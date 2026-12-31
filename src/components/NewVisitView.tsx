import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  History,
  Minus,
  Plus,
  ReceiptText,
  X,
} from 'lucide-react';
import {
  Patient,
  SaleReceipt,
  StockItem,
  VisitRecord,
  VisitRemedy,
} from '../types/clinic';
import {
  buildPatientMedicationTimeline,
  createId,
  formatClinicDate,
  formatCurrency,
  formatLooseFormula,
  getLooseMedicineGroups,
  getTodayIso,
  parseLoosePrescription,
  parseStockQuantity,
  toTitleCaseInput,
} from '../utils/format';
import { CARD_TRANSITION, getStaggerDelay } from './MotionPrimitives';

interface NewVisitViewProps {
  patient: Patient;
  stock: StockItem[];
  sales: SaleReceipt[];
  onCancel: () => void;
  onSaveVisit: (patientId: string, visit: VisitRecord, goToPos: boolean) => void;
}

const LOOSE_1_DOSAGE_SHORTCUTS = ['5 drops 3 times', '10 drops 3 times'];
const LOOSE_2_DOSAGE_SHORTCUTS = ['1 tab 3 times', '3 tab 3 times'];

interface SelectedStockLine {
  id: string;
  stockItemId: string;
  name: string;
  potency: string;
  quantity: number;
  dosage: string;
}

export const NewVisitView: React.FC<NewVisitViewProps> = ({
  patient,
  stock,
  sales,
  onCancel,
  onSaveVisit,
}) => {
  const [date, setDate] = useState(getTodayIso());
  const [loose1Input, setLoose1Input] = useState('');
  const [loose1Dosage, setLoose1Dosage] = useState('');
  const [loose2Input, setLoose2Input] = useState('');
  const [loose2Dosage, setLoose2Dosage] = useState('');
  const [stockLines, setStockLines] = useState<SelectedStockLine[]>([]);
  const [pickerValue, setPickerValue] = useState('');
  const [amountChargedInput, setAmountChargedInput] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const lastEntry = useMemo(() => {
    const timeline = buildPatientMedicationTimeline(patient, sales);
    return timeline[0];
  }, [patient, sales]);

  const parsedLoose1 = useMemo(
    () => parseLoosePrescription(loose1Input),
    [loose1Input]
  );

  const parsedLoose2 = useMemo(
    () => parseLoosePrescription(loose2Input),
    [loose2Input]
  );

  const handleAddStockItem = (stockId: string) => {
    setPickerValue('');
    if (!stockId) return;
    const matched = stock.find((s) => s.id === stockId);
    if (!matched) return;
    setError('');
    setStockLines((prev) => {
      const existing = prev.find((line) => line.stockItemId === matched.id);
      if (existing) {
        return prev.map((line) =>
          line.stockItemId === matched.id
            ? {
                ...line,
                quantity:
                  matched.quantity > 0
                    ? Math.min(line.quantity + 1, matched.quantity)
                    : line.quantity + 1,
              }
            : line
        );
      }
      return [
        ...prev,
        {
          id: createId('stkline'),
          stockItemId: matched.id,
          name: matched.remedy,
          potency: matched.potency,
          quantity: 1,
          dosage: '',
        },
      ];
    });
  };

  const handleUpdateStockQty = (lineId: string, delta: number) => {
    setStockLines((prev) =>
      prev
        .map((line) => {
          if (line.id !== lineId) return line;
          const matched = stock.find((s) => s.id === line.stockItemId);
          const nextQty = line.quantity + delta;
          if (nextQty <= 0) return null;
          if (matched && matched.quantity > 0 && nextQty > matched.quantity) {
            return line;
          }
          return { ...line, quantity: nextQty };
        })
        .filter((line): line is SelectedStockLine => line !== null)
    );
  };

  const handleUpdateStockDosage = (lineId: string, value: string) => {
    setStockLines((prev) =>
      prev.map((line) =>
        line.id === lineId ? { ...line, dosage: value } : line
      )
    );
  };

  const handleRemoveStockLine = (lineId: string) => {
    setStockLines((prev) => prev.filter((line) => line.id !== lineId));
  };

  const buildVisitRecord = (): VisitRecord | null => {
    const trimmedLoose1Dosage = loose1Dosage.trim();
    const trimmedLoose2Dosage = loose2Dosage.trim();

    const loose1Remedies: VisitRemedy[] = parsedLoose1.map((rem) => ({
      ...rem,
      looseGroup: 1,
      instructions: trimmedLoose1Dosage || undefined,
    }));

    const loose2Remedies: VisitRemedy[] = parsedLoose2.map((rem) => ({
      ...rem,
      looseGroup: 2,
      instructions: trimmedLoose2Dosage || undefined,
    }));

    const allLooseRemedies: VisitRemedy[] = [...loose1Remedies, ...loose2Remedies];

    const stockRemedies: VisitRemedy[] = stockLines.map((line) => ({
      id: createId('rem'),
      name: line.name,
      potency: line.potency,
      source: 'stock',
      stockItemId: line.stockItemId,
      quantity: String(line.quantity),
      instructions: line.dosage.trim() || undefined,
    }));

    const allRemedies: VisitRemedy[] = [...allLooseRemedies, ...stockRemedies];

    if (allRemedies.length === 0) {
      setError('Write a loose medicine or add a stock item.');
      return null;
    }

    const trimmedFee = amountChargedInput.trim();
    const parsedFee =
      trimmedFee !== '' ? Math.max(0, Math.round(Number(trimmedFee) || 0)) : undefined;

    const formulaParts: string[] = [];
    if (loose1Remedies.length > 0) formulaParts.push(formatLooseFormula(loose1Remedies));
    if (loose2Remedies.length > 0) formulaParts.push(formatLooseFormula(loose2Remedies));

    const primaryLabel =
      formulaParts.length > 0
        ? formulaParts.join(' · ')
        : stockRemedies[0].name;
    const primaryPotency =
      allLooseRemedies.length === 1
        ? allLooseRemedies[0].potency
        : allLooseRemedies.length > 1
        ? 'Mix'
        : stockRemedies[0].potency;

    const primaryInstructions =
      [trimmedLoose1Dosage, trimmedLoose2Dosage].filter(Boolean).join(' · ') ||
      stockRemedies[0]?.instructions ||
      'As directed.';

    return {
      id: createId('v'),
      date: date || getTodayIso(),
      createdAt: new Date().toISOString(),
      remedy: primaryLabel,
      potency: primaryPotency,
      instructions: primaryInstructions,
      notes: notes.trim() || undefined,
      remedies: allRemedies,
      amountCharged: parsedFee,
    };
  };

  const handleSave = (goToPos: boolean) => {
    const visit = buildVisitRecord();
    if (!visit) return;
    onSaveVisit(patient.id, visit, goToPos);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSave(false);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col flex-1">
      {/* Contextual Header */}
      <header className="px-4 pt-4 pb-3 flex items-center justify-between gap-3">
        <motion.button
          type="button"
          onClick={onCancel}
          whileTap={{ scale: 0.97 }}
          className="inline-flex items-center justify-center gap-1.5 min-h-12 bg-surface-container-lowest text-on-surface border border-outline-variant rounded-full px-4 shadow-card hover:border-primary/40 transition-colors shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
          <span className="font-label text-label-lg whitespace-nowrap">Back</span>
        </motion.button>

        <motion.button
          type="submit"
          whileTap={{ scale: 0.97 }}
          className="inline-flex items-center justify-center gap-2 min-h-12 bg-primary text-on-primary rounded-full px-5 shadow-card hover:bg-on-primary-container transition-colors shrink-0 cursor-pointer"
        >
          <Check className="w-[18px] h-[18px]" aria-hidden="true" />
          <span className="font-label text-label-lg whitespace-nowrap">Save visit</span>
        </motion.button>
      </header>

      {/* Main Content */}
      <main className="px-4 flex flex-col gap-4 flex-1">
        <div className="flex flex-col gap-0.5">
          <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
            {patient.name}
          </p>
          <h1 className="font-headline text-headline-lg text-primary text-balance">
            New visit
          </h1>
        </div>

        {/* Compact Last Visit Summary */}
        <motion.section
          aria-label="Last Visit Summary"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...CARD_TRANSITION, delay: getStaggerDelay(0) }}
          className="bg-surface-container-low border border-outline-variant rounded-xl px-4 py-3 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="font-label text-label-sm text-primary flex items-center gap-1.5">
              <History className="w-4 h-4" aria-hidden="true" />
              Last visit
            </span>
            {lastEntry && (
              <time
                dateTime={lastEntry.date}
                className="font-body text-label-sm text-on-surface-variant tabular-nums"
              >
                {formatClinicDate(lastEntry.date)}
              </time>
            )}
          </div>

          {!lastEntry ? (
            <p className="font-body text-label-sm text-on-surface-variant">
              First visit for {patient.name}.
            </p>
          ) : lastEntry.kind === 'visit' ? (
            (() => {
              const prevLooseGroups = getLooseMedicineGroups(lastEntry.remedies);
              const prevStock = lastEntry.remedies.filter((r) => r.source === 'stock');
              return (
                <div className="flex flex-col gap-1">
                  {prevLooseGroups.map((group) => (
                    <p
                      key={group.groupNumber}
                      className="font-body text-body-md font-semibold text-primary text-pretty"
                    >
                      {formatLooseFormula(group.items)}
                    </p>
                  ))}
                  {prevStock.length > 0 && (
                    <p className="font-body text-label-sm text-on-surface text-pretty">
                      Stock:{' '}
                      {prevStock
                        .map((s) => {
                          const qty = parseStockQuantity(s.quantity);
                          return `${s.name}${s.potency ? ` (${s.potency})` : ''}${
                            qty > 1 ? ` ×${qty}` : ''
                          }`;
                        })
                        .join(', ')}
                    </p>
                  )}
                  <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                    Fee:{' '}
                    <span className="font-semibold text-on-surface">
                      {lastEntry.amountCharged !== undefined
                        ? formatCurrency(lastEntry.amountCharged)
                        : 'Not recorded'}
                    </span>
                  </p>
                </div>
              );
            })()
          ) : (
            <div className="flex flex-col gap-1">
              <p className="font-body text-label-md font-semibold text-primary text-pretty">
                {lastEntry.receipt.items
                  .map(
                    (item) =>
                      `${item.name}${item.quantity > 1 ? ` ×${item.quantity}` : ''}`
                  )
                  .join(', ')}
              </p>
              <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                Paid:{' '}
                <span className="font-semibold text-on-surface">
                  {formatCurrency(lastEntry.amountCharged)}
                </span>
              </p>
            </div>
          )}
        </motion.section>

        {error && (
          <div
            role="alert"
            className="px-4 py-3 rounded-md bg-error-container text-on-error-container font-body text-label-md flex items-center gap-2"
          >
            <AlertCircle className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Single Clean Register-Style Prescription Card */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...CARD_TRANSITION, delay: getStaggerDelay(1) }}
          className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-5"
        >
          {/* Date */}
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="visit-date"
              className="font-label text-label-md text-on-surface shrink-0"
            >
              Date
            </label>
            <input
              id="visit-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="min-h-11 px-3 bg-surface border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
            />
          </div>

          {/* Loose Medicine 1 (Optional) — Drops */}
          <div className="flex flex-col gap-2.5 pt-4 border-t border-outline-variant">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="visit-loose-1"
                className="font-label text-label-md text-on-surface"
              >
                Loose medicine 1 (optional)
              </label>
              <span className="font-body text-label-sm text-on-surface-variant">
                Use + to mix
              </span>
            </div>
            <input
              id="visit-loose-1"
              type="text"
              value={loose1Input}
              onChange={(e) => {
                setLoose1Input(toTitleCaseInput(e.target.value));
                setError('');
              }}
              placeholder="e.g., Belladona 30 + Rhus Tox 30"
              className="w-full min-h-12 px-4 bg-surface border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
            {parsedLoose1.length > 0 && (
              <p className="font-body text-label-sm text-on-surface-variant">
                {parsedLoose1.length > 1
                  ? `Loose mix (${parsedLoose1.length}): ${formatLooseFormula(parsedLoose1)}`
                  : `Loose: ${formatLooseFormula(parsedLoose1)}`}
              </p>
            )}

            <div className="flex flex-col gap-1.5 pt-1">
              <label
                htmlFor="visit-loose-1-dosage"
                className="font-label text-label-sm text-on-surface-variant"
              >
                Dosage (optional)
              </label>
              <input
                id="visit-loose-1-dosage"
                type="text"
                value={loose1Dosage}
                onChange={(e) => setLoose1Dosage(e.target.value)}
                placeholder="e.g., 5 drops 3 times"
                className="w-full min-h-11 px-4 bg-surface border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {LOOSE_1_DOSAGE_SHORTCUTS.map((preset) => (
                  <motion.button
                    key={preset}
                    type="button"
                    onClick={() => setLoose1Dosage(preset)}
                    whileTap={{ scale: 0.96 }}
                    className={`min-h-8 px-3 rounded-sm border font-body text-label-sm transition-colors cursor-pointer ${
                      loose1Dosage === preset
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container-low border-outline-variant text-on-surface hover:border-primary/40 hover:text-primary'
                    }`}
                  >
                    {preset}
                  </motion.button>
                ))}
              </div>
            </div>
          </div>

          {/* Loose Medicine 2 (Optional) — Tablets */}
          <div className="flex flex-col gap-2.5 pt-4 border-t border-outline-variant">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="visit-loose-2"
                className="font-label text-label-md text-on-surface"
              >
                Loose medicine 2 (optional)
              </label>
              <span className="font-body text-label-sm text-on-surface-variant">
                Use + to mix
              </span>
            </div>
            <input
              id="visit-loose-2"
              type="text"
              value={loose2Input}
              onChange={(e) => {
                setLoose2Input(toTitleCaseInput(e.target.value));
                setError('');
              }}
              placeholder="e.g., Kali Phos 6X + Calc Fluor 6X"
              className="w-full min-h-12 px-4 bg-surface border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
            {parsedLoose2.length > 0 && (
              <p className="font-body text-label-sm text-on-surface-variant">
                {parsedLoose2.length > 1
                  ? `Loose mix (${parsedLoose2.length}): ${formatLooseFormula(parsedLoose2)}`
                  : `Loose: ${formatLooseFormula(parsedLoose2)}`}
              </p>
            )}

            <div className="flex flex-col gap-1.5 pt-1">
              <label
                htmlFor="visit-loose-2-dosage"
                className="font-label text-label-sm text-on-surface-variant"
              >
                Dosage (optional)
              </label>
              <input
                id="visit-loose-2-dosage"
                type="text"
                value={loose2Dosage}
                onChange={(e) => setLoose2Dosage(e.target.value)}
                placeholder="e.g., 1 tab 3 times"
                className="w-full min-h-11 px-4 bg-surface border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {LOOSE_2_DOSAGE_SHORTCUTS.map((preset) => (
                  <motion.button
                    key={preset}
                    type="button"
                    onClick={() => setLoose2Dosage(preset)}
                    whileTap={{ scale: 0.96 }}
                    className={`min-h-8 px-3 rounded-sm border font-body text-label-sm transition-colors cursor-pointer ${
                      loose2Dosage === preset
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container-low border-outline-variant text-on-surface hover:border-primary/40 hover:text-primary'
                    }`}
                  >
                    {preset}
                  </motion.button>
                ))}
              </div>
            </div>
          </div>

          {/* Stock Syrup / Tablets (Optional) — Each With Its Own Dosage */}
          <div className="flex flex-col gap-2.5 pt-4 border-t border-outline-variant">
            <label
              htmlFor="visit-stock-picker"
              className="font-label text-label-md text-on-surface"
            >
              Syrup / tablets from stock (optional)
            </label>

            <AnimatePresence initial={false}>
            {stockLines.length > 0 && (
              <ul className="flex flex-col gap-2.5 overflow-hidden">
                <AnimatePresence initial={false}>
                {stockLines.map((line) => {
                  const matched = stock.find((s) => s.id === line.stockItemId);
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
                      <div className="px-3.5 py-3 rounded-lg bg-surface-container-low border border-outline-variant flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-body text-body-md font-semibold text-primary truncate">
                            {line.name}
                          </p>
                          <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                            {line.potency}
                            {matched ? ` · ${matched.quantity} left` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <motion.button
                            type="button"
                            onClick={() => handleUpdateStockQty(line.id, -1)}
                            aria-label={`Decrease quantity for ${line.name}`}
                            whileTap={{ scale: 0.92 }}
                            className="min-h-8 min-w-8 rounded-full bg-surface-container-lowest border border-outline-variant flex items-center justify-center text-on-surface cursor-pointer"
                          >
                            <Minus className="w-4 h-4" aria-hidden="true" />
                          </motion.button>
                          <span className="min-w-6 text-center font-body text-label-md text-on-surface tabular-nums">
                            {line.quantity}
                          </span>
                          <motion.button
                            type="button"
                            onClick={() => handleUpdateStockQty(line.id, 1)}
                            disabled={
                              Boolean(matched && matched.quantity > 0 && line.quantity >= matched.quantity)
                            }
                            aria-label={`Increase quantity for ${line.name}`}
                            whileTap={{ scale: 0.92 }}
                            className="min-h-8 min-w-8 rounded-full bg-primary text-on-primary flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          </motion.button>
                          <motion.button
                            type="button"
                            onClick={() => handleRemoveStockLine(line.id)}
                            aria-label={`Remove ${line.name}`}
                            whileTap={{ scale: 0.9 }}
                            className="min-h-8 min-w-8 ml-0.5 rounded-full flex items-center justify-center text-outline hover:text-error cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </motion.button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={line.dosage}
                        onChange={(e) =>
                          handleUpdateStockDosage(line.id, e.target.value)
                        }
                        placeholder="Dosage (e.g., 2 teaspoons twice daily)"
                        aria-label={`Dosage for ${line.name}`}
                        className="w-full min-h-10 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-label-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                      />
                      </div>
                    </motion.li>
                  );
                })}
                </AnimatePresence>
              </ul>
            )}
            </AnimatePresence>

            {stock.length === 0 ? (
              <p className="font-body text-label-sm text-[#233329]">
                No stock items added yet.
              </p>
            ) : (
              <div className="relative">
                <select
                  id="visit-stock-picker"
                  value={pickerValue}
                  onChange={(e) => handleAddStockItem(e.target.value)}
                  className="w-full min-h-11 pl-3 pr-11 appearance-none bg-surface border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none cursor-pointer"
                >
                  <option value="">+ Add syrup or tablet from stock...</option>
                  {stock.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.quantity <= 0}>
                      {s.remedy} ({s.potency}) · {s.quantity > 0 ? `${s.quantity} left` : 'Out of stock'}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="w-[18px] h-[18px] text-[#233329] pointer-events-none absolute right-4 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
              </div>
            )}
          </div>

          {/* Fee & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-outline-variant">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="visit-fee"
                className="font-label text-label-sm text-on-surface"
              >
                Consultation fee (Rs.)
              </label>
              <input
                id="visit-fee"
                type="number"
                min={0}
                value={amountChargedInput}
                onChange={(e) => setAmountChargedInput(e.target.value)}
                placeholder="Optional"
                className="w-full min-h-11 px-3 bg-surface border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline tabular-nums focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="visit-notes"
                className="font-label text-label-sm text-on-surface"
              >
                Note (optional)
              </label>
              <input
                id="visit-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Follow-up note"
                className="w-full min-h-11 px-3 bg-surface border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          {/* Save & Bill in POS */}
          <div className="flex flex-col gap-1.5">
            <motion.button
              type="button"
              onClick={() => handleSave(true)}
              whileTap={{ scale: 0.97 }}
              className="w-full min-h-12 rounded-full bg-primary-container text-on-primary-container font-label text-label-md flex items-center justify-center gap-2 hover:bg-secondary-container transition-colors cursor-pointer"
            >
              <ReceiptText className="w-[18px] h-[18px]" aria-hidden="true" />
              Save &amp; bill in POS
            </motion.button>
            <p className="font-body text-label-sm text-on-surface-variant text-center">
              Opens billing to enter prices now, or tap Save visit above to bill later.
            </p>
          </div>
        </motion.section>
      </main>
    </form>
  );
};
