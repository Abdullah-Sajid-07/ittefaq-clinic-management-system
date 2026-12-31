import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Pencil, Plus, ReceiptText } from 'lucide-react';
import { Patient, SaleReceipt, VisitRecord } from '../types/clinic';
import {
  buildPatientMedicationTimeline,
  formatClinicDate,
  formatCurrency,
  formatLooseFormula,
  getLooseMedicineGroups,
  getSaleItemCategory,
  getSaleItemCategoryLabel,
  parseStockQuantity,
} from '../utils/format';
import { EmptyVisitsIllustration } from './BotanicalGraphics';
import { CARD_TRANSITION, getStaggerDelay } from './MotionPrimitives';

interface PatientDetailViewProps {
  patient: Patient;
  sales: SaleReceipt[];
  lastSale?: SaleReceipt;
  onViewReceipt?: (receipt: SaleReceipt) => void;
  onBack: () => void;
  onNewVisit: () => void;
  onCharge: () => void;
  onChargeVisit?: (visit: VisitRecord) => void;
  onEditPatient: () => void;
  onSelectVisit: (visit: VisitRecord) => void;
  showBackButton?: boolean;
}

export const PatientDetailView: React.FC<PatientDetailViewProps> = ({
  patient,
  sales,
  lastSale,
  onViewReceipt,
  onBack,
  onNewVisit,
  onCharge,
  onChargeVisit,
  onEditPatient,
  onSelectVisit,
  showBackButton = true,
}) => {
  const timeline = useMemo(
    () => buildPatientMedicationTimeline(patient, sales),
    [patient, sales]
  );

  const entryCount = timeline.length;
  const entryLabel = entryCount === 1 ? '1 record' : `${entryCount} records`;

  return (
    <div className="flex flex-col flex-1">
      {/* Contextual Header */}
      <header
        className={`px-4 pt-4 pb-3 flex items-center gap-3 ${
          showBackButton ? 'justify-between lg:justify-end' : 'justify-end'
        }`}
      >
        {showBackButton && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onBack}
            className="interactive-lift inline-flex items-center justify-center gap-1.5 min-h-11 bg-surface-container-lowest text-on-surface border border-outline-variant rounded-full px-3 sm:px-4 shadow-card hover:border-primary/40 shrink-0 cursor-pointer lg:hidden"
          >
            <ArrowLeft className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
            <span className="font-label text-label-md sm:text-label-lg whitespace-nowrap">Back</span>
          </motion.button>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onCharge}
            className="interactive-lift inline-flex items-center justify-center gap-1.5 min-h-11 bg-surface-container-lowest text-primary border border-outline-variant rounded-full px-3 sm:px-4 shadow-card hover:border-primary/40 shrink-0 cursor-pointer"
          >
            <ReceiptText className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
            <span className="font-label text-label-md sm:text-label-lg whitespace-nowrap">New bill</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onNewVisit}
            className="interactive-lift inline-flex items-center justify-center gap-1.5 min-h-11 bg-primary text-on-primary rounded-full px-3.5 sm:px-5 shadow-card hover:bg-on-primary-container shrink-0 cursor-pointer"
          >
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.2} aria-hidden="true" />
            <span className="font-label text-label-md sm:text-label-lg whitespace-nowrap">New visit</span>
          </motion.button>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-4 flex flex-col gap-6 flex-1">
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <h1 className="font-headline text-headline-lg text-primary text-balance">
              {patient.name}
            </h1>
            <button
              type="button"
              onClick={onEditPatient}
              aria-label={`Edit details for ${patient.name}`}
              title="Edit patient details"
              className="min-h-11 min-w-11 -mr-2 -mt-1 rounded-full flex items-center justify-center text-on-surface-variant hover:text-primary hover:bg-surface-container-low transition-colors duration-state-change ease-state-change shrink-0 cursor-pointer"
            >
              <Pencil className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {/* Patient Summary Card */}
          <section
            aria-label="Patient details"
            className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-2 animate-card"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-body text-mono-md text-primary bg-primary-container/60 rounded-sm px-2 py-1 tabular-nums">
                {patient.patientCode}
              </span>
              {patient.phone && patient.phone !== '—' ? (
                <a
                  href={`tel:${patient.phone.replace(/[^0-9+]/g, '')}`}
                  className="font-body text-mono-md text-on-surface tabular-nums hover:text-primary transition-colors duration-state-change"
                >
                  {patient.phone}
                </a>
              ) : (
                <span className="font-body text-mono-md text-on-surface-variant tabular-nums">
                  —
                </span>
              )}
            </div>
            <p className="font-body text-body-md text-on-surface tabular-nums">
              {patient.relation} {patient.guardianName} · {patient.age}y · {patient.area}
            </p>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              {patient.complaint}
            </p>
            {lastSale && (
              <div className="pt-2 mt-1 border-t border-outline-variant flex items-center justify-between gap-3">
                <p className="font-body text-label-sm text-on-surface tabular-nums">
                  Last charged:{' '}
                  <span className="font-semibold text-primary">
                    {formatCurrency(lastSale.total)}
                  </span>{' '}
                  · {formatClinicDate(lastSale.createdAt.slice(0, 10))}
                </p>
                {onViewReceipt && (
                  <button
                    type="button"
                    onClick={() => onViewReceipt(lastSale)}
                    className="font-label text-label-sm text-primary hover:underline shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    View receipt
                  </button>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Visit & Medication History Card */}
        <section className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden animate-card">
          <header className="px-5 py-4 border-b border-outline-variant flex items-center justify-between gap-3 bg-surface-container-low/60">
            <h2 className="font-body text-title-md font-semibold text-on-surface">
              Visit &amp; Medication History
            </h2>
            <span className="font-body text-label-sm text-on-surface-variant tabular-nums shrink-0">
              {entryLabel}
            </span>
          </header>

          {entryCount === 0 ? (
            <div className="px-5 py-9 flex flex-col items-center text-center gap-2.5">
              <EmptyVisitsIllustration className="w-36 h-26" />
              <p className="font-body text-body-md text-[#233329] max-w-xs">
                No visits or medicines recorded yet for {patient.name}.
              </p>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={onNewVisit}
                className="interactive-lift mt-1 inline-flex items-center justify-center gap-2 min-h-11 bg-primary-container text-on-primary-container rounded-full px-4 font-label text-label-md hover:bg-secondary-container cursor-pointer"
              >
                <Plus className="w-[17px] h-[17px]" strokeWidth={2.2} aria-hidden="true" />
                <span>Record first visit</span>
              </motion.button>
            </div>
          ) : (
            <ol className="divide-y divide-outline-variant">
              {timeline.map((entry, idx) => {
                if (entry.kind === 'visit') {
                  const { visit, remedies, receipt, amountCharged } = entry;
                  const looseGroups = getLooseMedicineGroups(remedies);
                  const stockRemedies = remedies.filter((r) => r.source === 'stock');

                  return (
                    <motion.li
                      key={entry.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        ...CARD_TRANSITION,
                        delay: getStaggerDelay(idx),
                      }}
                    >
                      <article className="px-5 py-4 flex flex-col gap-3">
                        {/* Top row: Visit date + Edit action */}
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <time
                              dateTime={visit.date}
                              className="font-body text-mono-md font-semibold text-on-surface tabular-nums"
                            >
                              {formatClinicDate(visit.date)}
                            </time>
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectVisit(visit)}
                            aria-label={`Edit visit from ${formatClinicDate(visit.date)}`}
                            className="min-h-8 px-2.5 rounded-full text-label-sm font-label text-on-surface-variant hover:text-primary hover:bg-surface-container-low transition-colors shrink-0 cursor-pointer"
                          >
                            Edit
                          </button>
                        </div>

                        {/* Medicines Given List */}
                        <div className="bg-surface-container-low/50 border border-outline-variant/80 rounded-lg px-3.5 py-2.5 flex flex-col gap-2.5">
                          {looseGroups.map((group, idx) => {
                            const looseDosageText =
                              group.items[0].instructions ||
                              (looseGroups.length === 1 && visit.instructions !== 'As directed.'
                                ? visit.instructions
                                : '');
                            return (
                              <div
                                key={group.groupNumber}
                                className={
                                  idx > 0
                                    ? 'pt-2 border-t border-outline-variant/60 flex items-start justify-between gap-3'
                                    : 'flex items-start justify-between gap-3'
                                }
                              >
                                <div className="min-w-0 flex-1">
                                  <h3 className="font-body text-body-md font-semibold text-primary leading-snug text-pretty">
                                    {formatLooseFormula(group.items)}
                                  </h3>
                                  {looseDosageText && (
                                    <p className="font-body text-label-sm text-on-surface mt-0.5 text-pretty">
                                      {looseDosageText}
                                    </p>
                                  )}
                                </div>
                                <span className="font-body text-label-sm text-on-surface-variant shrink-0">
                                  {group.items.length > 1 ? 'Loose mix' : 'Loose'}
                                </span>
                              </div>
                            );
                          })}

                          {stockRemedies.length > 0 && (
                            <ul
                              className={
                                looseGroups.length > 0
                                  ? 'pt-2 border-t border-outline-variant/60 flex flex-col gap-2'
                                  : 'flex flex-col gap-2'
                              }
                            >
                              {stockRemedies.map((rem) => (
                                <li
                                  key={rem.id}
                                  className="flex items-start justify-between gap-3"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline gap-2 flex-wrap">
                                      <h3 className="font-body text-body-md font-semibold text-primary leading-snug">
                                        {rem.name}
                                      </h3>
                                      {rem.quantity && parseStockQuantity(rem.quantity) > 1 && (
                                        <span className="font-body text-label-sm text-on-surface tabular-nums">
                                          Qty {parseStockQuantity(rem.quantity)}
                                        </span>
                                      )}
                                    </div>
                                    {rem.instructions && (
                                      <p className="font-body text-label-sm text-on-surface mt-0.5 text-pretty">
                                        {rem.instructions}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="font-body text-label-sm text-on-surface-variant">
                                      Stock
                                    </span>
                                    {rem.potency && (
                                      <span className="inline-flex items-center bg-surface-container-lowest border border-outline-variant text-on-surface rounded-sm px-2 py-0.5 tabular-nums">
                                        <span className="font-body text-label-sm font-semibold">
                                          {rem.potency}
                                        </span>
                                      </span>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {/* Notes (and fallback dosage for legacy visits with no per-section dosage) */}
                        {(visit.notes ||
                          (looseGroups.length === 0 &&
                            !stockRemedies.some((r) => Boolean(r.instructions)) &&
                            visit.instructions)) && (
                          <div className="flex flex-col gap-1">
                            {looseGroups.length === 0 &&
                              !stockRemedies.some((r) => Boolean(r.instructions)) &&
                              visit.instructions && (
                                <p className="font-body text-body-md text-on-surface text-pretty">
                                  {visit.instructions}
                                </p>
                              )}
                            {visit.notes && (
                              <p className="font-body text-label-sm text-on-surface-variant text-pretty">
                                Note: {visit.notes}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Amount Charged / Payment Footer */}
                        <div className="pt-2.5 border-t border-outline-variant/80 flex items-center justify-between gap-3">
                          <div className="flex items-baseline gap-2 min-w-0">
                            <span className="font-body text-label-sm text-on-surface-variant">
                              {receipt
                                ? `Paid · ${receipt.paymentMethod}`
                                : 'Charged'}
                            </span>
                            <span
                              className={`font-body text-label-md font-semibold tabular-nums ${
                                amountCharged !== undefined
                                  ? 'text-primary'
                                  : 'text-on-surface-variant'
                              }`}
                            >
                              {amountCharged !== undefined
                                ? formatCurrency(amountCharged)
                                : 'Not billed'}
                            </span>
                          </div>

                          {receipt && onViewReceipt ? (
                            <button
                              type="button"
                              onClick={() => onViewReceipt(receipt)}
                              className="font-label text-label-sm text-primary hover:underline shrink-0 cursor-pointer whitespace-nowrap"
                            >
                              Receipt {receipt.receiptNumber}
                            </button>
                          ) : amountCharged === undefined && onChargeVisit ? (
                            <button
                              type="button"
                              onClick={() => onChargeVisit(visit)}
                              className="font-label text-label-sm text-primary hover:underline shrink-0 cursor-pointer whitespace-nowrap"
                            >
                              Bill in POS
                            </button>
                          ) : null}
                        </div>
                      </article>
                    </motion.li>
                  );
                }

                // Standalone unlinked POS receipt
                const { receipt, amountCharged } = entry;
                return (
                  <motion.li
                    key={entry.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      ...CARD_TRANSITION,
                      delay: getStaggerDelay(idx),
                    }}
                  >
                    <article className="px-5 py-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <time
                            dateTime={entry.date}
                            className="font-body text-mono-md font-semibold text-on-surface tabular-nums"
                          >
                            {formatClinicDate(entry.date)}
                          </time>
                          <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                            · POS bill {receipt.receiptNumber}
                          </span>
                        </div>
                        {onViewReceipt && (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(receipt)}
                            className="min-h-8 px-2.5 rounded-full text-label-sm font-label text-primary hover:bg-surface-container-low transition-colors shrink-0 cursor-pointer"
                          >
                            Receipt
                          </button>
                        )}
                      </div>

                      <div className="bg-surface-container-low/50 border border-outline-variant/80 rounded-lg px-3.5 py-2.5">
                        <p className="font-label text-label-sm text-on-surface-variant mb-1.5">
                          Medicines / items billed
                        </p>
                        <ul className="divide-y divide-outline-variant/60">
                          {receipt.items.map((item) => (
                            <li
                              key={item.id}
                              className="py-2 first:pt-0.5 last:pb-0.5 flex items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-baseline gap-2 flex-wrap">
                                  <h3 className="font-body text-body-md font-semibold text-primary leading-snug">
                                    {item.name}
                                  </h3>
                                  {item.quantity > 1 && (
                                    <span className="font-body text-label-sm text-on-surface tabular-nums">
                                      Qty {item.quantity}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-body text-label-sm text-on-surface-variant">
                                  {getSaleItemCategoryLabel(getSaleItemCategory(item))}
                                </span>
                                {item.potency && (
                                  <span className="inline-flex items-center bg-surface-container-lowest border border-outline-variant text-on-surface rounded-sm px-2 py-0.5 tabular-nums">
                                    <span className="font-body text-label-sm font-semibold">
                                      {item.potency}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {receipt.note && (
                        <p className="font-body text-label-sm text-on-surface-variant text-pretty">
                          Note: {receipt.note}
                        </p>
                      )}

                      <div className="pt-2.5 border-t border-outline-variant/80 flex items-center justify-between gap-3">
                        <div className="flex items-baseline gap-2">
                          <span className="font-body text-label-sm text-on-surface-variant">
                            Paid · {receipt.paymentMethod}
                          </span>
                          <span className="font-body text-label-md font-semibold text-primary tabular-nums">
                            {formatCurrency(amountCharged)}
                          </span>
                        </div>
                        {receipt.discount > 0 && (
                          <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                            Disc. {formatCurrency(receipt.discount)}
                          </span>
                        )}
                      </div>
                    </article>
                  </motion.li>
                );
              })}
            </ol>
          )}
        </section>
      </main>
    </div>
  );
};
