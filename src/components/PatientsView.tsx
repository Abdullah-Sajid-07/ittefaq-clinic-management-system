import React, { useMemo, useState } from 'react';
import { Patient, SaleReceipt } from '../types/clinic';
import {
  buildPatientMedicationTimeline,
  formatClinicDate,
  toTitleCaseInput,
} from '../utils/format';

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

  const countLabel =
    filteredPatients.length === 1
      ? '1 patient'
      : `${filteredPatients.length} patients`;

  return (
    <div className="flex flex-col flex-1">
      {/* Header */}
      <header className="px-4 pt-4 pb-3 flex items-center justify-between gap-3">
        <div>
          <p className="font-body text-label-sm text-on-surface-variant">Ittefaq Homeo</p>
          <h1 className="font-headline text-headline-lg text-primary">Patients</h1>
        </div>

        <button
          type="button"
          onClick={onAddPatient}
          className="inline-flex items-center justify-center gap-2 min-h-12 bg-primary text-on-primary rounded-full px-5 shadow-card transition-all duration-state-change ease-state-change hover:bg-on-primary-container active:scale-[0.98] shrink-0 cursor-pointer"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            person_add
          </span>
          <span className="font-label text-label-lg whitespace-nowrap">Add patient</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="px-4 flex flex-col gap-5 flex-1">
        {/* Search Bar (only shown once patients exist) */}
        {patients.length > 0 && (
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
              onChange={(e) => setQuery(toTitleCaseInput(e.target.value))}
              placeholder="Search name, IH code, phone, or area"
              aria-label="Search patients"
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
        )}

        {/* Patient Directory Card */}
        <section className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-card overflow-hidden animate-card">
          <header className="px-5 py-4 border-b border-outline-variant flex items-center justify-between bg-surface-container-low/60">
            <h2 className="font-body text-title-md font-semibold text-on-surface">
              Clinic register
            </h2>
            <span className="font-body text-body-md text-on-surface-variant tabular-nums">
              {countLabel}
            </span>
          </header>

          {patients.length === 0 ? (
            <div className="px-5 py-10 flex flex-col items-center text-center gap-3">
              <span
                className="material-symbols-outlined text-4xl text-outline"
                aria-hidden="true"
              >
                group_add
              </span>
              <h3 className="font-headline text-title-lg text-primary">
                No patients yet
              </h3>
              <p className="font-body text-body-md text-on-surface-variant max-w-xs text-pretty">
                Add your first patient record to start logging visits, remedies, and follow-up instructions.
              </p>
              <button
                type="button"
                onClick={onAddPatient}
                className="mt-2 inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-on-primary-container transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  person_add
                </span>
                Add first patient
              </button>
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="px-5 py-8 flex flex-col items-center text-center gap-3">
              <span
                className="material-symbols-outlined text-3xl text-outline"
                aria-hidden="true"
              >
                person_search
              </span>
              <p className="font-body text-body-md text-on-surface-variant max-w-xs">
                No patients match &ldquo;{query}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="min-h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md hover:bg-primary-container transition-colors cursor-pointer"
              >
                Reset search
              </button>
            </div>
          ) : (
            <ol className="divide-y divide-outline-variant">
              {filteredPatients.map(({ patient, latestEntry, totalRecords }) => {
                const isSelected = patient.id === selectedPatientId;

                return (
                  <li key={patient.id}>
                    <button
                      type="button"
                      onClick={() => onSelectPatient(patient.id)}
                      className={`w-full text-left px-5 py-4 flex flex-col gap-2 transition-colors duration-state-change ease-state-change focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary cursor-pointer ${
                        isSelected
                          ? 'bg-primary-container/35'
                          : 'hover:bg-surface-container-low/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 w-full">
                        <span className="font-body text-mono-md text-primary bg-primary-container/60 rounded-sm px-2 py-1 tabular-nums">
                          {patient.patientCode}
                        </span>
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
                        <span
                          className="material-symbols-outlined text-title-md text-outline shrink-0"
                          aria-hidden="true"
                        >
                          chevron_right
                        </span>
                      </div>

                      <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {patient.relation} {patient.guardianName} · {patient.age}y · {patient.area} ·{' '}
                        {totalRecords}{' '}
                        {totalRecords === 1 ? 'record' : 'records'}
                      </p>
                    </button>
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
