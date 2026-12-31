import {
  Patient,
  SaleItem,
  SaleItemCategory,
  SaleReceipt,
  StockItem,
  VisitRecord,
  VisitRemedy,
} from '../types/clinic';

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function formatClinicDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(day) || monthIdx < 0 || monthIdx > 11) {
    return isoDate;
  }
  return `${day} ${MONTHS[monthIdx]} ${year}`;
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateNextPatientCode(existingCodes: string[]): string {
  let maxNum = 1000;
  for (const code of existingCodes) {
    const match = /IH-(\d+)/i.exec(code);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `IH-${maxNum + 1}`;
}

export function createId(prefix: string): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rs. ${safe.toLocaleString('en-US')}`;
}

export function formatReceiptDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 || 12;
  return `${datePart} · ${h12}:${minutes} ${ampm}`;
}

export function generateNextReceiptNumber(existingNumbers: string[]): string {
  let maxNum = 1000;
  for (const num of existingNumbers) {
    const match = /RCP-(\d+)/i.exec(num);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `RCP-${maxNum + 1}`;
}

export function buildLastSaleByPatientMap(
  sales: SaleReceipt[]
): Map<string, SaleReceipt> {
  const map = new Map<string, SaleReceipt>();
  for (const sale of sales) {
    if (!sale.patientId) continue;
    const existing = map.get(sale.patientId);
    if (!existing || sale.createdAt.localeCompare(existing.createdAt) > 0) {
      map.set(sale.patientId, sale);
    }
  }
  return map;
}

export function sortPatientsNewestFirst(
  patients: Patient[],
  lastSaleByPatient: Map<string, SaleReceipt>
): Patient[] {
  return patients
    .map((patient, index) => {
      const lastSale = lastSaleByPatient.get(patient.id);
      const lastSaleDate = lastSale ? lastSale.createdAt.slice(0, 10) : '';
      const lastVisitDate = patient.visits[0]?.date ?? '';
      let latestDate = patient.createdAt;
      if (lastVisitDate > latestDate) latestDate = lastVisitDate;
      if (lastSaleDate > latestDate) latestDate = lastSaleDate;
      const saleTimestamp = lastSale?.createdAt ?? '';
      return { patient, index, latestDate, saleTimestamp };
    })
    .sort((a, b) => {
      const dateDiff = b.latestDate.localeCompare(a.latestDate);
      if (dateDiff !== 0) return dateDiff;
      const tsDiff = b.saleTimestamp.localeCompare(a.saleTimestamp);
      if (tsDiff !== 0) return tsDiff;
      // Newly created patients are prepended, so lower index = newer
      return a.index - b.index;
    })
    .map((entry) => entry.patient);
}

export function getVisitRemedies(visit: VisitRecord): VisitRemedy[] {
  if (visit.remedies && visit.remedies.length > 0) {
    return visit.remedies;
  }
  return [
    {
      id: `${visit.id}-legacy`,
      name: visit.remedy,
      potency: visit.potency,
      source: 'loose',
    },
  ];
}

export function splitLooseRemediesByGroup(remedies: VisitRemedy[]): {
  group1: VisitRemedy[];
  group2: VisitRemedy[];
} {
  const loose = remedies.filter((r) => r.source === 'loose');
  const group1: VisitRemedy[] = [];
  const group2: VisitRemedy[] = [];
  for (const rem of loose) {
    if (rem.looseGroup === 2) {
      group2.push(rem);
    } else {
      group1.push(rem);
    }
  }
  return { group1, group2 };
}

export function getLooseMedicineGroups(
  remedies: VisitRemedy[]
): Array<{ groupNumber: 1 | 2; items: VisitRemedy[] }> {
  const { group1, group2 } = splitLooseRemediesByGroup(remedies);
  const groups: Array<{ groupNumber: 1 | 2; items: VisitRemedy[] }> = [];
  if (group1.length > 0) groups.push({ groupNumber: 1, items: group1 });
  if (group2.length > 0) groups.push({ groupNumber: 2, items: group2 });
  return groups;
}

export function formatVisitSummary(visit: VisitRecord): string {
  const list = getVisitRemedies(visit);
  if (list.length === 0) return visit.remedy;
  const looseGroups = getLooseMedicineGroups(list);
  const stock = list.filter((r) => r.source === 'stock');

  const parts: string[] = [];
  for (const group of looseGroups) {
    parts.push(formatLooseFormula(group.items));
  }
  if (stock.length > 0) {
    const first = stock[0];
    parts.push(first.potency ? `${first.name} (${first.potency})` : first.name);
    if (stock.length > 1) {
      parts.push(`+${stock.length - 1} more`);
    }
  }
  return parts.join(', ');
}

export function parseStockQuantity(raw?: string): number {
  if (!raw) return 1;
  const match = /\d+/.exec(raw.trim());
  if (!match) return 1;
  const num = Number(match[0]);
  return Number.isFinite(num) && num >= 1 ? Math.round(num) : 1;
}

export function sortVisitsNewestFirst(visits: VisitRecord[]): VisitRecord[] {
  return [...visits].sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date);
    if (dateDiff !== 0) return dateDiff;
    const aTs = a.createdAt ?? '';
    const bTs = b.createdAt ?? '';
    if (aTs && bTs) return bTs.localeCompare(aTs);
    if (bTs) return 1;
    if (aTs) return -1;
    return 0;
  });
}

export type PatientTimelineEntry =
  | {
      kind: 'visit';
      id: string;
      date: string;
      sortTime: string;
      visit: VisitRecord;
      remedies: VisitRemedy[];
      receipt?: SaleReceipt;
      amountCharged?: number;
    }
  | {
      kind: 'sale';
      id: string;
      date: string;
      sortTime: string;
      receipt: SaleReceipt;
      amountCharged: number;
    };

export function buildPatientMedicationTimeline(
  patient: Patient,
  sales: SaleReceipt[]
): PatientTimelineEntry[] {
  const patientSales = sales.filter((s) => s.patientId === patient.id);
  const saleById = new Map<string, SaleReceipt>();
  const linkedSaleIds = new Set<string>();

  for (const s of patientSales) {
    saleById.set(s.id, s);
  }

  const entries: PatientTimelineEntry[] = [];

  for (const visit of patient.visits) {
    let matchedReceipt: SaleReceipt | undefined;
    if (visit.receiptId) {
      matchedReceipt = saleById.get(visit.receiptId);
    }
    if (!matchedReceipt) {
      matchedReceipt = patientSales.find((s) => s.visitId === visit.id);
    }
    if (matchedReceipt) {
      linkedSaleIds.add(matchedReceipt.id);
    }
    const amountCharged =
      matchedReceipt !== undefined
        ? matchedReceipt.total
        : visit.amountCharged !== undefined && visit.amountCharged >= 0
        ? visit.amountCharged
        : undefined;

    entries.push({
      kind: 'visit',
      id: visit.id,
      date: visit.date,
      sortTime: visit.createdAt ?? matchedReceipt?.createdAt ?? `${visit.date}T00:00:00.000Z`,
      visit,
      remedies: getVisitRemedies(visit),
      receipt: matchedReceipt,
      amountCharged,
    });
  }

  for (const sale of patientSales) {
    if (linkedSaleIds.has(sale.id)) continue;
    entries.push({
      kind: 'sale',
      id: sale.id,
      date: sale.createdAt.slice(0, 10),
      sortTime: sale.createdAt,
      receipt: sale,
      amountCharged: sale.total,
    });
  }

  return entries.sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date);
    if (dateDiff !== 0) return dateDiff;
    return b.sortTime.localeCompare(a.sortTime);
  });
}

export function formatSaleItemsSummary(receipt: SaleReceipt): string {
  if (receipt.items.length === 0) return 'POS bill';
  const first = receipt.items[0];
  const label = first.potency ? `${first.name} (${first.potency})` : first.name;
  const qtySuffix = first.quantity > 1 ? ` ×${first.quantity}` : '';
  if (receipt.items.length === 1) return `${label}${qtySuffix}`;
  return `${label}${qtySuffix} + ${receipt.items.length - 1} more`;
}

export function getSaleItemCategory(item: SaleItem): SaleItemCategory {
  if (item.category) return item.category;
  if (item.stockItemId) return 'stock';
  const lower = `${item.name} ${item.potency ?? ''}`.toLowerCase();
  if (lower.includes('fee') || lower.includes('consult')) return 'fee';
  if (lower.includes('loose') || lower.includes('prepared') || lower.includes('mix')) {
    return 'loose';
  }
  return 'custom';
}

export function getSaleItemCategoryLabel(category: SaleItemCategory): string {
  switch (category) {
    case 'stock':
      return 'Stock';
    case 'loose':
      return 'Loose';
    case 'fee':
      return 'Fee';
    default:
      return 'Custom';
  }
}

export function buildSaleItemsFromVisit(
  visit: VisitRecord,
  stock: StockItem[],
  options: { alreadyDeductedStock: boolean }
): SaleItem[] {
  const remedies = getVisitRemedies(visit);
  const looseGroups = getLooseMedicineGroups(remedies);
  const stockRemedies = remedies.filter((r) => r.source === 'stock');

  const items: SaleItem[] = [];

  // 1. Loose / self-prepared medicines (one bill line per non-empty loose box)
  for (const { groupNumber, items: groupItems } of looseGroups) {
    if (groupItems.length === 1) {
      const r = groupItems[0];
      const detailParts = [r.potency, r.quantity].filter(Boolean);
      items.push({
        id: createId('line'),
        category: 'loose',
        looseGroup: groupNumber,
        name: r.name,
        potency: detailParts.join(' · ') || undefined,
        unitPrice: 0,
        quantity: 1,
      });
    } else if (groupItems.length > 1) {
      items.push({
        id: createId('line'),
        category: 'loose',
        looseGroup: groupNumber,
        name: looseGroups.length > 1 ? `Loose medicine ${groupNumber}` : 'Loose medicine mix',
        potency: formatLooseFormula(groupItems),
        unitPrice: 0,
        quantity: 1,
      });
    }
  }

  // 2. Packaged stock items (syrups, tablets, bottles)
  for (const r of stockRemedies) {
    const matched = r.stockItemId
      ? stock.find((s) => s.id === r.stockItemId)
      : undefined;
    const desiredQty = parseStockQuantity(r.quantity);

    if (matched) {
      if (!options.alreadyDeductedStock && matched.quantity <= 0) continue;
      const qty = options.alreadyDeductedStock
        ? desiredQty
        : Math.min(desiredQty, matched.quantity);
      items.push({
        id: createId('line'),
        stockItemId: matched.id,
        category: 'stock',
        skipStockDeduction: options.alreadyDeductedStock || undefined,
        name: matched.remedy,
        potency: matched.potency,
        unitPrice: matched.price ?? 0,
        quantity: qty,
      });
    } else {
      // Unlinked stock item typed manually
      items.push({
        id: createId('line'),
        category: 'stock',
        skipStockDeduction: true,
        name: r.name,
        potency: r.potency,
        unitPrice: 0,
        quantity: desiredQty,
      });
    }
  }

  // 3. Doctor's consultation fee (pre-filled if entered on visit, otherwise editable line at Rs. 0)
  items.push({
    id: createId('line'),
    category: 'fee',
    name: 'Consultation fee',
    unitPrice:
      visit.amountCharged !== undefined && visit.amountCharged >= 0
        ? visit.amountCharged
        : 0,
    quantity: 1,
  });

  return items;
}

export function parseLoosePrescription(raw: string): VisitRemedy[] {
  const parts = raw
    .split('+')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  return parts.map((chunk) => {
    const cleaned = toTitleCaseInput(chunk);
    // Match trailing homeopathic potency like 6, 30, 200, 1M, 10M, 3X, 6X, Q, CM, LM, MT
    const match = /^(.*?)\s+(\d+[A-Za-z]*|[A-Za-z]{1,2})$/.exec(cleaned);
    if (match && match[1].trim().length > 0) {
      const potToken = match[2];
      const looksLikePotency =
        /^\d+[A-Za-z]*$/.test(potToken) || /^(Q|CM|LM|MT|TM)$/i.test(potToken);
      if (looksLikePotency) {
        return {
          id: createId('rem'),
          name: match[1].trim(),
          potency: potToken.toUpperCase(),
          source: 'loose' as const,
        };
      }
    }
    return {
      id: createId('rem'),
      name: cleaned,
      potency: '',
      source: 'loose' as const,
    };
  });
}

export function formatLooseFormula(remedies: VisitRemedy[]): string {
  return remedies
    .map((r) => (r.potency ? `${r.name} ${r.potency}` : r.name))
    .join(' + ');
}

export function toTitleCaseInput(value: string): string {
  return value.replace(/(^|\s)([a-z])/g, (_, prefix: string, ch: string) => {
    return `${prefix}${ch.toUpperCase()}`;
  });
}

export function formatPakistanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 4) return digits;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}



