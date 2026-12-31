import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronRight, Search, UserPlus, UserSearch, X } from 'lucide-react';
import { Patient, SaleReceipt } from '../types/clinic';
import {
  buildPatientMedicationTimeline,
  formatClinicDate,
  toTitleCaseInput,
} from '../utils/format';
import { EmptyPatientsIllustration } from './BotanicalGraphics';
import { AnimatedNumber, CARD_TRANSITION, getStaggerDelay } from './MotionPrimitives';

interface PatientsViewProps {
  patients: Patient[];
  sales: SaleReceipt[];
  selectedPatientId?: string;
  onSelectPatient: (patientId: string) => void;
  onAddPatient: () => void;
}

export const PatientsView: React.FC<PatientsViewProps> = ({
  patients,
  sales,
  selectedPatientId,
  onSelectPatient,
  onAddPatient,
}) => {
  const [query, setQuery] = useState('');

  const filteredPatients = useMemo(() => {
    const q = query.trim().toLowerCase();
    const withLatest = patients.map((p) => {
      const timeline = buildPatientMedicationTimeline(p, sales);
      const latestEntry = timeline[0];
      return {
        patient: p,
        latestEntry,
        totalRecords: timeline.length,
        latestDate: latestEntry?.date ?? p.createdAt,
        latestSortTime: latestEntry?.sortTime ?? p.createdAt,
      };
    });

    const sorted = withLatest.sort((a, b) => {
      const dateDiff = b.latestDate.localeCompare(a.latestDate);
      if (dateDiff !== 0) return dateDiff;
      return b.latestSortTime.localeCompare(a.latestSortTime);
    });

    if (!q) return sorted;
    return sorted.filter(({ patient: p }) =>
      p.name.toLowerCase().includes(q) ||
      p.patientCode.toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q) ||
      p.area.toLowerCase().includes(q) ||
      p.guardianName.toLowerCase().includes(q) ||
      p.complaint.toLowerCase().includes(q)
    );
  }, [patients, sales, query]);

  return (
    <div className="flex flex-col flex-1">
      {/* Header */}
      <header className="px-4 pt-6 pb-3 flex items-center justify-between gap-3">
        <div>
          <p data-clinic-brand className="font-body text-label-sm text-on-surface-variant select-none">Ittefaq Homeo</p>
          <h1 className="font-headline text-headline-lg text-primary">Patients</h1>
        </div>

        <motion.button
          type="button"
          onClick={onAddPatient}
          whileTap={{ scale: 0.97 }}
          className="interactive-lift inline-flex items-center justify-center gap-2 min-h-12 bg-primary text-on-primary rounded-full px-5 shadow-card hover:bg-on-primary-container shrink-0 cursor-pointer"
        >
          <UserPlus className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />
          <span className="font-label text-label-lg whitespace-nowrap">Add patient</span>
        </motion.button>
      </header>

      {/* Main Content */}
      <main className="px-4 flex flex-col gap-5 flex-1">
        {/* Search Bar (only shown once patients exist) */}
        {patients.length > 0 && (
          <div className="relative">
            <Search
              className="w-[18px] h-[18px] text-outline absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={2}
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(toTitleCaseInput(e.target.value))}
              placeholder="Search name, IH code, phone, or area"
              aria-label="Search patients"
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

        {/* Patient Directory Card */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={CARD_TRANSITION}
          className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden"
        >
          <header className="px-5 py-4 border-b border-outline-variant flex items-center justify-between bg-surface-container-low/60">
            <h2 className="font-body text-title-md font-semibold text-on-surface">
              Clinic register
            </h2>
            <span className="font-body text-body-md text-on-surface-variant tabular-nums">
              <AnimatedNumber value={filteredPatients.length} />{' '}
              {filteredPatients.length === 1 ? 'patient' : 'patients'}
            </span>
          </header>

          {patients.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="px-5 py-10 flex flex-col items-center text-center gap-2.5"
            >
              <EmptyPatientsIllustration className="w-44 h-34 mb-1" />
              <h3 className="font-headline text-title-lg text-primary">
                No patients yet
              </h3>
              <p className="font-body text-body-md text-[#233329] max-w-sm text-pretty">
                Add your first patient record to start logging visits, remedies, and follow-up instructions.
              </p>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={onAddPatient}
                className="interactive-lift mt-2 inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container cursor-pointer shadow-card"
              >
                <UserPlus className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />
                <span>Add first patient</span>
              </motion.button>
            </motion.div>
          ) : filteredPatients.length === 0 ? (
            <div className="px-5 py-10 flex flex-col items-center text-center gap-3">
              <UserSearch className="w-8 h-8 text-[#526158]" strokeWidth={1.75} aria-hidden="true" />
              <p className="font-body text-body-md text-[#233329] max-w-xs">
                No patients match &ldquo;{query}&rdquo;.
              </p>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => setQuery('')}
                className="interactive-lift min-h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md hover:bg-primary-container cursor-pointer"
              >
                Reset search
              </motion.button>
            </div>
          ) : (
            <ol className="divide-y divide-outline-variant">
              {filteredPatients.map(({ patient, latestEntry, totalRecords }, index) => {
                const isSelected = patient.id === selectedPatientId;

                return (
                  <motion.li
                    key={patient.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      ...CARD_TRANSITION,
                      delay: getStaggerDelay(index),
                    }}
                  >
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.985 }}
                      onClick={() => onSelectPatient(patient.id)}
                      className={`group w-full text-left px-5 py-4 flex flex-col gap-2 transition-colors duration-state-change ease-state-change focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary cursor-pointer ${
                        isSelected
                          ? 'bg-primary-container/35'
                          : 'hover:bg-surface-container-low/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 w-full">
                        <div className="flex items-center gap-1.5">
                          <span className="font-body text-mono-md text-primary bg-primary-container/60 rounded-sm px-2 py-1 tabular-nums">
                            {patient.patientCode}
                          </span>
                          {patient.syncStatus === 'pending' && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-warning-container text-on-warning-container font-label text-[11px]">
                              Pending
                            </span>
                          )}
                          {patient.syncStatus === 'failed' && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-error-container text-on-error-container font-label text-[11px]">
                              Failed
                            </span>
                          )}
                        </div>
                        <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                          {latestEntry
                            ? formatClinicDate(latestEntry.date)
                            : 'No visits yet'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-body text-title-md font-semibold text-primary truncate">
                          {patient.name}
                        </h3>
                        <ChevronRight
                          className="w-[18px] h-[18px] text-outline shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      </div>

                      <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {patient.relation} {patient.guardianName} · {patient.age}y · {patient.area} ·{' '}
                        {totalRecords}{' '}
                        {totalRecords === 1 ? 'record' : 'records'}
                      </p>
                    </motion.button>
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
