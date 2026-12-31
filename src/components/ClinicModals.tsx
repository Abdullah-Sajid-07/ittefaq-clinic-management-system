import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Minus, Plus, X } from 'lucide-react';
import { COMMON_POTENCIES } from '../data/seedData';
import {
  Patient,
  RelationPrefix,
  StockItem,
  StockUnit,
  VisitRecord,
  VisitRemedy,
} from '../types/clinic';
import {
  createId,
  formatLooseFormula,
  formatPakistanPhone,
  getTodayIso,
  getVisitRemedies,
  parseLoosePrescription,
  parseStockQuantity,
  splitLooseRemediesByGroup,
  toTitleCaseInput,
} from '../utils/format';
import { ModalSheet } from './MotionPrimitives';

const LOOSE_1_DOSAGE_SHORTCUTS = ['5 drops 3 times', '10 drops 3 times'];
const LOOSE_2_DOSAGE_SHORTCUTS = ['1 tab 3 times', '3 tab 3 times'];

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({ title, onClose, children }) => (
  <ModalSheet ariaLabel={title} onClose={onClose}>
    <div className="w-10 h-1.5 bg-surface-container-high rounded-full mx-auto mt-3 sm:hidden" />
    <header className="px-5 pt-4 pb-3 border-b border-outline-variant flex items-center justify-between gap-3">
      <h2 className="font-headline text-title-lg text-primary">{title}</h2>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close modal"
        className="min-h-11 min-w-11 -mr-2 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors cursor-pointer"
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </button>
    </header>
    <div className="p-5">{children}</div>
  </ModalSheet>
);

/* ── Patient Form Modal (Add / Edit) ───────────────────────────── */

interface PatientFormModalProps {
  initialPatient?: Patient;
  nextCode: string;
  onClose: () => void;
  onSave: (patient: Patient) => void;
  onDelete?: (patientId: string) => void;
}

export const PatientFormModal: React.FC<PatientFormModalProps> = ({
  initialPatient,
  nextCode,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState(initialPatient?.name ?? '');
  const [relation, setRelation] = useState<RelationPrefix>(
    initialPatient?.relation ?? 'S/O'
  );
  const [guardianName, setGuardianName] = useState(
    initialPatient?.guardianName ?? ''
  );
  const [age, setAge] = useState(initialPatient ? String(initialPatient.age) : '');
  const [area, setArea] = useState(initialPatient?.area ?? '');
  const [phone, setPhone] = useState(
    initialPatient?.phone && initialPatient.phone !== '—'
      ? formatPakistanPhone(initialPatient.phone)
      : ''
  );
  const [complaint, setComplaint] = useState(initialPatient?.complaint ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Patient name is required.');
      return;
    }
    const parsedAge = Number(age);
    if (!age.trim() || !Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 130) {
      setError('Enter a valid age between 0 and 130.');
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length > 0 && phoneDigits.length < 11) {
      setError('Wrong number: phone number must be 11 digits (e.g., 0300-1234567).');
      return;
    }
    if (phoneDigits.length > 11) {
      setError('Wrong number: phone number cannot exceed 11 digits (e.g., 0300-1234567).');
      return;
    }
    onSave({
      id: initialPatient?.id ?? createId('pat'),
      patientCode: initialPatient?.patientCode ?? nextCode,
      name: name.trim(),
      relation,
      guardianName: guardianName.trim() || '—',
      age: Math.round(parsedAge),
      area: area.trim() || '—',
      phone: phoneDigits.length === 11 ? formatPakistanPhone(phoneDigits) : '—',
      complaint: complaint.trim() || 'General consultation.',
      visits: initialPatient?.visits ?? [],
      createdAt: initialPatient?.createdAt ?? getTodayIso(),
    });
  };

  return (
    <ModalShell
      title={initialPatient ? 'Edit patient' : 'Add patient'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <div className="px-3 py-2 rounded-sm bg-error-container text-on-error-container text-label-md">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <span className="font-label text-label-sm text-on-surface-variant">
            Patient code
          </span>
          <span className="font-body text-mono-md text-primary bg-primary-container/60 rounded-sm px-2 py-1 tabular-nums">
            {initialPatient?.patientCode ?? nextCode}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="pat-name" className="font-label text-label-md text-on-surface">
            Full name
          </label>
          <input
            id="pat-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(toTitleCaseInput(e.target.value));
              setError('');
            }}
            placeholder="Enter patient name"
            className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-[112px_1fr] gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="pat-rel" className="font-label text-label-md text-on-surface">
              Relation
            </label>
            <div className="relative">
              <select
                id="pat-rel"
                value={relation}
                onChange={(e) => setRelation(e.target.value as RelationPrefix)}
                className="w-full min-h-12 pl-4 pr-11 appearance-none bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none cursor-pointer"
              >
                <option value="S/O">S/O</option>
                <option value="D/O">D/O</option>
                <option value="W/O">W/O</option>
                <option value="C/O">C/O</option>
              </select>
              <ChevronDown
                className="w-[18px] h-[18px] text-[#233329] pointer-events-none absolute right-4 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="pat-guardian" className="font-label text-label-md text-on-surface">
              Guardian name
            </label>
            <input
              id="pat-guardian"
              type="text"
              value={guardianName}
              onChange={(e) => setGuardianName(toTitleCaseInput(e.target.value))}
              placeholder="Father / spouse name"
              className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-[96px_1fr] gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="pat-age" className="font-label text-label-md text-on-surface">
              Age
            </label>
            <input
              id="pat-age"
              type="number"
              min={0}
              max={130}
              value={age}
              onChange={(e) => {
                setAge(e.target.value);
                setError('');
              }}
              placeholder="Years"
              className="w-full min-h-12 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="pat-area" className="font-label text-label-md text-on-surface">
              Area / Town
            </label>
            <input
              id="pat-area"
              type="text"
              value={area}
              onChange={(e) => setArea(toTitleCaseInput(e.target.value))}
              placeholder="Neighbourhood or town"
              className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="pat-phone" className="font-label text-label-md text-on-surface">
            Phone number
          </label>
          {(() => {
            const digitsCount = phone.replace(/\D/g, '').length;
            const isTooShort = digitsCount > 0 && digitsCount < 11;
            const isTooLong = digitsCount > 11;
            const hasPhoneError = isTooShort || isTooLong;
            return (
              <>
                <input
                  id="pat-phone"
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => {
                    setPhone(formatPakistanPhone(e.target.value));
                    setError('');
                  }}
                  aria-invalid={hasPhoneError}
                  placeholder="0300-1234567"
                  className={`w-full min-h-12 px-4 bg-surface-container-lowest border rounded-md font-body text-body-md text-on-surface tabular-nums focus:outline-none ${
                    hasPhoneError
                      ? 'border-error focus:border-error'
                      : 'border-outline-variant focus:border-primary'
                  }`}
                />
                {isTooShort && (
                  <p className="font-body text-label-sm text-error tabular-nums">
                    Wrong number: {digitsCount}/11 digits entered (must be 11 digits).
                  </p>
                )}
                {isTooLong && (
                  <p className="font-body text-label-sm text-error tabular-nums">
                    Wrong number: {digitsCount} digits entered (cannot exceed 11 digits).
                  </p>
                )}
              </>
            );
          })()}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="pat-complaint" className="font-label text-label-md text-on-surface">
            Primary complaint
          </label>
          <textarea
            id="pat-complaint"
            rows={2}
            value={complaint}
            onChange={(e) => setComplaint(e.target.value)}
            placeholder="Main symptoms or reason for visit"
            className="w-full p-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none resize-none"
          />
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <motion.button
            type="submit"
            whileTap={{ scale: 0.97 }}
            className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
          >
            {initialPatient ? 'Save changes' : 'Create patient record'}
          </motion.button>

          {initialPatient && onDelete && (
            <div className="pt-1">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full min-h-11 rounded-full text-error font-label text-label-md hover:bg-error-container/60 transition-colors cursor-pointer"
                >
                  Delete patient record
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="flex-1 min-h-11 rounded-full bg-surface-container-low text-on-surface font-label text-label-md cursor-pointer"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(initialPatient.id)}
                    className="flex-1 min-h-11 rounded-full bg-error text-on-error font-label text-label-md cursor-pointer"
                  >
                    Confirm delete
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </form>
    </ModalShell>
  );
};

/* ── Visit Edit Modal ──────────────────────────────────────────── */

interface VisitEditModalProps {
  visit: VisitRecord;
  stock: StockItem[];
  onClose: () => void;
  onUpdate: (updated: VisitRecord) => void;
  onDelete: (visitId: string) => void;
}

export const VisitEditModal: React.FC<VisitEditModalProps> = ({
  visit,
  stock,
  onClose,
  onUpdate,
  onDelete,
}) => {
  const initialRemedies = getVisitRemedies(visit);
  const { group1: initialLoose1, group2: initialLoose2 } =
    splitLooseRemediesByGroup(initialRemedies);
  const [date, setDate] = useState(visit.date);
  const [loose1Input, setLoose1Input] = useState(() =>
    formatLooseFormula(initialLoose1)
  );
  const [loose1Dosage, setLoose1Dosage] = useState(() =>
    initialLoose1[0]?.instructions ??
    (initialLoose1.length > 0 && initialLoose2.length === 0 && visit.instructions !== 'As directed.'
      ? visit.instructions
      : '')
  );
  const [loose2Input, setLoose2Input] = useState(() =>
    formatLooseFormula(initialLoose2)
  );
  const [loose2Dosage, setLoose2Dosage] = useState(
    () => initialLoose2[0]?.instructions ?? ''
  );
  const [stockItems, setStockItems] = useState<VisitRemedy[]>(() =>
    initialRemedies
      .filter((r) => r.source === 'stock')
      .map((r) => ({ ...r, quantity: r.quantity || '1' }))
  );
  const [pickerValue, setPickerValue] = useState('');
  const [amountChargedInput, setAmountChargedInput] = useState(
    visit.amountCharged !== undefined ? String(visit.amountCharged) : ''
  );
  const [notes, setNotes] = useState(visit.notes ?? '');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loose1InputRef = useRef<HTMLInputElement>(null);
  const loose2InputRef = useRef<HTMLInputElement>(null);
  const parsedLoose1Preview = parseLoosePrescription(loose1Input);
  const parsedLoose2Preview = parseLoosePrescription(loose2Input);

  const appendPlusAndFocus = (
    setter: React.Dispatch<React.SetStateAction<string>>,
    ref: React.RefObject<HTMLInputElement | null>
  ) => {
    setter((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return '';
      if (trimmed.endsWith('+')) return `${trimmed} `;
      return `${trimmed} + `;
    });
    window.requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    });
  };

  const originalStockQty = new Map<string, number>();
  for (const r of initialRemedies) {
    if (r.source === 'stock' && r.stockItemId) {
      originalStockQty.set(
        r.stockItemId,
        (originalStockQty.get(r.stockItemId) ?? 0) + parseStockQuantity(r.quantity)
      );
    }
  }

  const getMaxAllowedQty = (stockId?: string): number | undefined => {
    if (!stockId) return undefined;
    const matched = stock.find((s) => s.id === stockId);
    if (!matched) return undefined;
    const alreadyDeducted =
      visit.stockDeducted !== false ? originalStockQty.get(stockId) ?? 0 : 0;
    return matched.quantity + alreadyDeducted;
  };

  const handleAddStock = (stockId: string) => {
    setPickerValue('');
    if (!stockId) return;
    const matched = stock.find((s) => s.id === stockId);
    if (!matched) return;
    const maxAllowed = getMaxAllowedQty(matched.id) ?? 0;
    if (maxAllowed <= 0) return;

    setStockItems((prev) => {
      const existing = prev.find((r) => r.stockItemId === matched.id);
      if (existing) {
        const nextQty = Math.min(parseStockQuantity(existing.quantity) + 1, maxAllowed);
        return prev.map((r) =>
          r.stockItemId === matched.id ? { ...r, quantity: String(nextQty) } : r
        );
      }
      return [
        ...prev,
        {
          id: createId('rem'),
          name: matched.remedy,
          potency: matched.potency,
          source: 'stock',
          stockItemId: matched.id,
          quantity: '1',
          instructions: '',
        },
      ];
    });
  };

  const handleUpdateStockQty = (id: string, delta: number) => {
    setStockItems((prev) =>
      prev
        .map((row) => {
          if (row.id !== id) return row;
          const nextQty = parseStockQuantity(row.quantity) + delta;
          if (nextQty <= 0) return null;
          if (delta > 0) {
            const maxAllowed = getMaxAllowedQty(row.stockItemId);
            if (maxAllowed !== undefined && nextQty > maxAllowed) {
              return row;
            }
          }
          return { ...row, quantity: String(nextQty) };
        })
        .filter((row): row is VisitRemedy => row !== null)
    );
  };

  const handleUpdateStockDosage = (id: string, value: string) => {
    setStockItems((prev) =>
      prev.map((row) => (row.id === id ? { ...row, instructions: value } : row))
    );
  };

  const handleRemoveStock = (id: string) => {
    setStockItems((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLoose1Dosage = loose1Dosage.trim();
    const trimmedLoose2Dosage = loose2Dosage.trim();
    const parsedLoose1 = parseLoosePrescription(loose1Input).map((rem) => ({
      ...rem,
      looseGroup: 1 as const,
      instructions: trimmedLoose1Dosage || undefined,
    }));
    const parsedLoose2 = parseLoosePrescription(loose2Input).map((rem) => ({
      ...rem,
      looseGroup: 2 as const,
      instructions: trimmedLoose2Dosage || undefined,
    }));
    const allLoose = [...parsedLoose1, ...parsedLoose2];
    const cleanedStock = stockItems
      .filter((r) => r.name.trim().length > 0)
      .map((r) => ({
        ...r,
        instructions: r.instructions?.trim() || undefined,
      }));
    const all = [...allLoose, ...cleanedStock];
    if (all.length === 0) {
      setError('Keep at least one loose medicine or stock item.');
      return;
    }
    setError('');

    const trimmedFee = amountChargedInput.trim();
    const parsedFee = visit.receiptId
      ? visit.amountCharged
      : trimmedFee !== ''
      ? Math.max(0, Math.round(Number(trimmedFee) || 0))
      : undefined;

    const formulaParts: string[] = [];
    if (parsedLoose1.length > 0) formulaParts.push(formatLooseFormula(parsedLoose1));
    if (parsedLoose2.length > 0) formulaParts.push(formatLooseFormula(parsedLoose2));

    const primaryLabel =
      formulaParts.length > 0 ? formulaParts.join(' · ') : cleanedStock[0].name;
    const primaryPotency =
      allLoose.length === 1
        ? allLoose[0].potency
        : allLoose.length > 1
        ? 'Mix'
        : cleanedStock[0].potency;

    onUpdate({
      ...visit,
      date: date || visit.date,
      remedy: primaryLabel,
      potency: primaryPotency,
      instructions:
        [trimmedLoose1Dosage, trimmedLoose2Dosage].filter(Boolean).join(' · ') ||
        cleanedStock[0]?.instructions ||
        'As directed.',
      notes: notes.trim() || undefined,
      remedies: all,
      amountCharged: parsedFee,
    });
  };

  return (
    <ModalShell title="Edit visit" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <div
            role="alert"
            className="px-3 py-2 rounded-sm bg-error-container text-on-error-container text-label-md"
          >
            {error}
          </div>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor="ev-date" className="font-label text-label-md text-on-surface">
            Visit date
          </label>
          <input
            id="ev-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ev-loose-1" className="font-label text-label-md text-on-surface">
              Loose medicine 1 (optional)
            </label>
            <button
              type="button"
              onClick={() => appendPlusAndFocus(setLoose1Input, loose1InputRef)}
              className="min-h-8 px-3 rounded-full bg-surface-container-low border border-outline-variant text-primary font-label text-label-sm hover:border-primary/40 transition-colors cursor-pointer whitespace-nowrap"
            >
              + Add loose
            </button>
          </div>
          <input
            ref={loose1InputRef}
            id="ev-loose-1"
            type="text"
            value={loose1Input}
            onChange={(e) => setLoose1Input(toTitleCaseInput(e.target.value))}
            placeholder="e.g., Belladona 30 + Rhus Tox 30"
            className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
          />
          {parsedLoose1Preview.length > 0 && (
            <p className="font-body text-label-sm text-on-surface-variant">
              {parsedLoose1Preview.length > 1
                ? `Loose mix (${parsedLoose1Preview.length}): ${formatLooseFormula(parsedLoose1Preview)}`
                : `Loose: ${formatLooseFormula(parsedLoose1Preview)}`}
            </p>
          )}
          <input
            type="text"
            value={loose1Dosage}
            onChange={(e) => setLoose1Dosage(e.target.value)}
            placeholder="Dosage (e.g., 5 drops 3 times)"
            aria-label="Loose medicine 1 dosage"
            className="w-full min-h-10 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-label-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
          />
          <div className="flex flex-wrap gap-1.5">
            {LOOSE_1_DOSAGE_SHORTCUTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setLoose1Dosage(preset)}
                className={`min-h-8 px-3 rounded-sm border font-body text-label-sm transition-colors cursor-pointer ${
                  loose1Dosage === preset
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container-low border-outline-variant text-on-surface hover:border-primary/40 hover:text-primary'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ev-loose-2" className="font-label text-label-md text-on-surface">
              Loose medicine 2 (optional)
            </label>
            <button
              type="button"
              onClick={() => appendPlusAndFocus(setLoose2Input, loose2InputRef)}
              className="min-h-8 px-3 rounded-full bg-surface-container-low border border-outline-variant text-primary font-label text-label-sm hover:border-primary/40 transition-colors cursor-pointer whitespace-nowrap"
            >
              + Add loose
            </button>
          </div>
          <input
            ref={loose2InputRef}
            id="ev-loose-2"
            type="text"
            value={loose2Input}
            onChange={(e) => setLoose2Input(toTitleCaseInput(e.target.value))}
            placeholder="e.g., Kali Phos 6X + Calc Fluor 6X"
            className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
          />
          {parsedLoose2Preview.length > 0 && (
            <p className="font-body text-label-sm text-on-surface-variant">
              {parsedLoose2Preview.length > 1
                ? `Loose mix (${parsedLoose2Preview.length}): ${formatLooseFormula(parsedLoose2Preview)}`
                : `Loose: ${formatLooseFormula(parsedLoose2Preview)}`}
            </p>
          )}
          <input
            type="text"
            value={loose2Dosage}
            onChange={(e) => setLoose2Dosage(e.target.value)}
            placeholder="Dosage (e.g., 1 tab 3 times)"
            aria-label="Loose medicine 2 dosage"
            className="w-full min-h-10 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-label-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
          />
          <div className="flex flex-wrap gap-1.5">
            {LOOSE_2_DOSAGE_SHORTCUTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setLoose2Dosage(preset)}
                className={`min-h-8 px-3 rounded-sm border font-body text-label-sm transition-colors cursor-pointer ${
                  loose2Dosage === preset
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container-low border-outline-variant text-on-surface hover:border-primary/40 hover:text-primary'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="font-label text-label-md text-on-surface">
            Syrup / tablets from stock
          </span>
          <AnimatePresence initial={false}>
          {stockItems.length > 0 && (
            <ul className="flex flex-col gap-2 overflow-hidden">
              <AnimatePresence initial={false}>
              {stockItems.map((row) => {
                const currentQty = parseStockQuantity(row.quantity);
                const maxAllowed = getMaxAllowedQty(row.stockItemId);
                const atStockLimit =
                  maxAllowed !== undefined && currentQty >= maxAllowed;
                const matchedStock = row.stockItemId
                  ? stock.find((s) => s.id === row.stockItemId)
                  : undefined;

                return (
                <motion.li
                  key={row.id}
                  layout
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="px-3 py-2.5 rounded-md bg-surface-container-low/60 border border-outline-variant flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-body text-body-md font-semibold text-primary truncate">
                        {row.name}
                      </p>
                      <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {[
                          row.potency || null,
                          matchedStock ? `${matchedStock.quantity} left` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <motion.button
                        type="button"
                        onClick={() => handleUpdateStockQty(row.id, -1)}
                        aria-label={`Decrease quantity for ${row.name}`}
                        whileTap={{ scale: 0.92 }}
                        className="min-h-8 min-w-8 rounded-full bg-surface-container-lowest border border-outline-variant flex items-center justify-center text-on-surface cursor-pointer"
                      >
                        <Minus className="w-4 h-4" aria-hidden="true" />
                      </motion.button>
                      <span className="min-w-6 text-center font-body text-label-md tabular-nums">
                        {currentQty}
                      </span>
                      <motion.button
                        type="button"
                        onClick={() => handleUpdateStockQty(row.id, 1)}
                        disabled={atStockLimit}
                        aria-label={`Increase quantity for ${row.name}`}
                        whileTap={{ scale: 0.92 }}
                        className="min-h-8 min-w-8 rounded-full bg-primary text-on-primary flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </motion.button>
                      <motion.button
                        type="button"
                        onClick={() => handleRemoveStock(row.id)}
                        aria-label={`Remove ${row.name}`}
                        whileTap={{ scale: 0.9 }}
                        className="min-h-8 min-w-8 rounded-full flex items-center justify-center text-outline hover:text-error cursor-pointer"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </motion.button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={row.instructions ?? ''}
                    onChange={(e) =>
                      handleUpdateStockDosage(row.id, e.target.value)
                    }
                    placeholder="Dosage (e.g., 2 teaspoons twice daily)"
                    aria-label={`Dosage for ${row.name}`}
                    className="w-full min-h-9 px-3 bg-surface-container-lowest border border-outline-variant rounded-sm font-body text-label-sm text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                  />
                  </div>
                </motion.li>
                );
              })}
              </AnimatePresence>
            </ul>
          )}
          </AnimatePresence>
          {stock.length > 0 && (
            <div className="relative">
              <select
                value={pickerValue}
                onChange={(e) => handleAddStock(e.target.value)}
                aria-label="Add stock item to visit"
                className="w-full min-h-11 pl-3 pr-11 appearance-none bg-surface-container-lowest border border-outline-variant rounded-md font-body text-label-md text-on-surface focus:border-primary focus:outline-none cursor-pointer"
              >
                <option value="">+ Add syrup or tablet from stock...</option>
                {stock.map((s) => (
                  <option
                    key={s.id}
                    value={s.id}
                    disabled={s.quantity <= 0 && !originalStockQty.has(s.id)}
                  >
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

        <div className="flex flex-col gap-1">
          <label htmlFor="ev-fee" className="font-label text-label-md text-on-surface">
            {visit.receiptId ? 'Total bill' : 'Consultation fee (Rs.)'}
          </label>
          {visit.receiptId ? (
            <p className="px-3 py-2.5 rounded-md bg-surface-container-low border border-outline-variant font-body text-label-md text-on-surface-variant tabular-nums">
              Linked to POS receipt
              {visit.amountCharged !== undefined ? ` · Rs. ${visit.amountCharged}` : ''}
            </p>
          ) : (
            <input
              id="ev-fee"
              type="number"
              min={0}
              value={amountChargedInput}
              onChange={(e) => setAmountChargedInput(e.target.value)}
              placeholder="Optional fee"
              className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
            />
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="ev-notes" className="font-label text-label-md text-on-surface">
            Note (optional)
          </label>
          <input
            id="ev-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional follow-up note"
            className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <motion.button
            type="submit"
            whileTap={{ scale: 0.97 }}
            className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
          >
            Save changes
          </motion.button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="w-full min-h-11 rounded-full text-error font-label text-label-md hover:bg-error-container/60 transition-colors cursor-pointer"
            >
              Remove visit
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="flex-1 min-h-11 rounded-full bg-surface-container-low text-on-surface font-label text-label-md cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={() => onDelete(visit.id)}
                className="flex-1 min-h-11 rounded-full bg-error text-on-error font-label text-label-md cursor-pointer"
              >
                Confirm remove
              </button>
            </div>
          )}
        </div>
      </form>
    </ModalShell>
  );
};

/* ── Stock Form Modal (Add / Edit) ─────────────────────────────── */

interface StockFormModalProps {
  initialItem?: StockItem;
  onClose: () => void;
  onSave: (item: StockItem) => void;
  onDelete?: (itemId: string) => void;
}

const STOCK_UNITS: StockUnit[] = [
  'Bottle (30ml)',
  'Bottle (15ml)',
  'Globules (1oz)',
  'Mother Tincture',
  'Syrup',
  'Tablets',
];

export const StockFormModal: React.FC<StockFormModalProps> = ({
  initialItem,
  onClose,
  onSave,
  onDelete,
}) => {
  const [remedy, setRemedy] = useState(initialItem?.remedy ?? '');
  const [potency, setPotency] = useState(initialItem?.potency ?? '30');
  const [quantity, setQuantity] = useState(
    initialItem ? String(initialItem.quantity) : '5'
  );
  const [minThreshold, setMinThreshold] = useState(
    initialItem ? String(initialItem.minThreshold) : '4'
  );
  const [unit, setUnit] = useState<StockUnit>(initialItem?.unit ?? 'Bottle (30ml)');
  const [price, setPrice] = useState(
    initialItem?.price !== undefined && initialItem.price > 0
      ? String(initialItem.price)
      : ''
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remedy.trim()) {
      setError('Remedy name is required.');
      return;
    }
    const qty = Math.max(0, Math.round(Number(quantity) || 0));
    const min = Math.max(0, Math.round(Number(minThreshold) || 0));
    const parsedPrice = Math.max(0, Math.round(Number(price) || 0));
    onSave({
      id: initialItem?.id ?? createId('stk'),
      remedy: remedy.trim(),
      potency: potency.trim() || '30',
      quantity: qty,
      minThreshold: min,
      unit,
      price: parsedPrice > 0 ? parsedPrice : undefined,
      lastUpdated: getTodayIso(),
    });
  };

  return (
    <ModalShell
      title={initialItem ? 'Edit stock item' : 'Add stock item'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <div className="px-3 py-2 rounded-sm bg-error-container text-on-error-container text-label-md">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-1">
          <label htmlFor="stk-remedy" className="font-label text-label-md text-on-surface">
            Remedy name
          </label>
          <input
            id="stk-remedy"
            type="text"
            value={remedy}
            onChange={(e) => {
              setRemedy(toTitleCaseInput(e.target.value));
              setError('');
            }}
            placeholder="Enter remedy name"
            className="w-full min-h-12 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="stk-potency" className="font-label text-label-md text-on-surface">
            Potency
          </label>
          <div className="flex flex-wrap gap-1 mb-1">
            {COMMON_POTENCIES.map((pot) => (
              <button
                key={pot}
                type="button"
                onClick={() => {
                  setPotency(pot);
                  if (pot === 'Syrup' || pot === 'Tablets') {
                    setUnit(pot);
                  }
                }}
                className={`min-h-10 px-3 rounded-sm border font-body text-mono-md tabular-nums cursor-pointer ${
                  potency === pot
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container-low text-on-surface border-outline-variant'
                }`}
              >
                {pot}
              </button>
            ))}
          </div>
          <input
            id="stk-potency"
            type="text"
            value={potency}
            onChange={(e) => setPotency(e.target.value)}
            className="w-full min-h-11 px-4 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="stk-qty" className="font-label text-label-md text-on-surface">
              Quantity
            </label>
            <input
              id="stk-qty"
              type="number"
              min={0}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full min-h-12 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="stk-min" className="font-label text-label-md text-on-surface">
              Low alert at
            </label>
            <input
              id="stk-min"
              type="number"
              min={0}
              value={minThreshold}
              onChange={(e) => setMinThreshold(e.target.value)}
              className="w-full min-h-12 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="stk-unit" className="font-label text-label-md text-on-surface">
              Format
            </label>
            <div className="relative">
              <select
                id="stk-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as StockUnit)}
                className="w-full min-h-12 pl-3 pr-11 appearance-none bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface focus:border-primary focus:outline-none cursor-pointer"
              >
                {STOCK_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="w-[18px] h-[18px] text-[#233329] pointer-events-none absolute right-4 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="stk-price" className="font-label text-label-md text-on-surface">
              Price (Rs.)
            </label>
            <input
              id="stk-price"
              type="number"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="e.g., 250"
              className="w-full min-h-12 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <motion.button
            type="submit"
            whileTap={{ scale: 0.97 }}
            className="w-full min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
          >
            {initialItem ? 'Save changes' : 'Add to stock'}
          </motion.button>

          {initialItem && onDelete && (
            <>
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full min-h-11 rounded-full text-error font-label text-label-md hover:bg-error-container/60 transition-colors cursor-pointer"
                >
                  Remove item
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="flex-1 min-h-11 rounded-full bg-surface-container-low text-on-surface font-label text-label-md cursor-pointer"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(initialItem.id)}
                    className="flex-1 min-h-11 rounded-full bg-error text-on-error font-label text-label-md cursor-pointer"
                  >
                    Confirm remove
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </form>
    </ModalShell>
  );
};
