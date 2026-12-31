import { StockItem, StockUnit } from '../types/clinic';
import { getTodayIso, toTitleCaseInput } from './format';
import { buildDeterministicStockId, normalizeStockKey as normalizeKey } from './syncLogic';

export interface StockImportDraft {
  remedy: string;
  potency: string;
  quantity: number;
  unit: StockUnit;
  minThreshold?: number;
  price?: number;
  category?: string;
}

export type StockImportConflictMode = 'update' | 'skip';

const drop30Masood = (remedy: string, quantity = 1): StockImportDraft => ({
  remedy,
  potency: '30 (Masood)',
  quantity,
  unit: 'Bottle (30ml)',
  category: '30C Drops',
});

const dropQ = (remedy: string, quantity = 1): StockImportDraft => ({
  remedy,
  potency: 'Q',
  quantity,
  unit: 'Mother Tincture',
  category: 'Mother Tincture (Q)',
});

const drop200 = (remedy: string, quantity = 1): StockImportDraft => ({
  remedy,
  potency: '200',
  quantity,
  unit: 'Bottle (30ml)',
  category: '200 / 1M / 1CH',
});

const syrup = (remedy: string, quantity = 1): StockImportDraft => ({
  remedy,
  potency: 'Syrup',
  quantity,
  unit: 'Syrup',
  category: 'Syrups & Tonics',
});

const tablet = (remedy: string, quantity = 1): StockImportDraft => ({
  remedy,
  potency: 'Tablets',
  quantity,
  unit: 'Tablets',
  category: 'Tablets',
});

const paulBrooks = (num: number, quantity = 1): StockImportDraft => ({
  remedy: `Paul Brooks No. ${num}`,
  potency: 'Drops',
  quantity,
  unit: 'Bottle (30ml)',
  category: 'Paul Brooks',
});

const hrDrop = (
  num: number,
  quantity = 1,
  potency = 'HR Drops'
): StockImportDraft => ({
  remedy: `HR No. ${num}`,
  potency,
  quantity,
  unit: 'Bottle (30ml)',
  category: 'HR Drops',
});

const tDrop = (num: number, quantity = 1): StockImportDraft => ({
  remedy: `T ${num}`,
  potency: 'T Drops',
  quantity,
  unit: 'Bottle (30ml)',
  category: 'T Drops',
});

const kentDrop = (num: number, quantity = 1): StockImportDraft => ({
  remedy: `Kent ${num}`,
  potency: 'Kent Drops',
  quantity,
  unit: 'Bottle (30ml)',
  category: 'Kent Drops',
});

const bmDrop = (num: number, quantity = 1): StockImportDraft => ({
  remedy: `BM No. ${num}`,
  potency: 'BM Drops',
  quantity,
  unit: 'Bottle (30ml)',
  category: 'BM Drops',
});

const msDrop = (num: number, quantity = 1): StockImportDraft => ({
  remedy: `MS No. ${num}`,
  potency: 'MS Drops',
  quantity,
  unit: 'Bottle (30ml)',
  category: 'MS Drops',
});

const topicalItem = (
  remedy: string,
  potency: 'Cream' | 'Ointment' | 'Oil' | 'Liniment' | 'Shampoo',
  quantity = 1
): StockImportDraft => ({
  remedy,
  potency,
  quantity,
  unit: 'Bottle (30ml)',
  category: 'Creams, Oils & Topicals',
});

const soapItem = (remedy: string, quantity = 1): StockImportDraft => ({
  remedy,
  potency: 'Soap',
  quantity,
  unit: 'Globules (1oz)',
  category: 'Creams, Oils & Topicals',
});

/**
 * Verified Ittefaq Homeo shop stock (262 unique items, 356 units).
 */
export const ITTEFAQ_SHOP_STOCK: StockImportDraft[] = [
  // Syrups, Tonics & Granules (35 items, 69 units)
  syrup('Gastronex Syrup', 1),
  syrup('Ginkgo Biloba Syrup', 1),
  syrup('Liver Sone Syrup', 1),
  syrup('Androtone Syrup', 1),
  syrup('Alfalfa Syrup', 4),
  syrup('Diarnil Syrup', 2),
  syrup('Broncal Syrup', 5),
  syrup('Smile Up Syrup', 2),
  syrup('Chesty Syrup', 1),
  syrup('Lexit Syrup', 3),
  syrup('Ruta Syrup', 6),
  syrup('Vomit Skne Syrup', 1),
  syrup('Hensels Syrup', 6),
  syrup('Jam-e-Sehat Syrup', 1),
  syrup('Shoka Cordial Syrup', 1),
  {
    remedy: 'Safoof-e-Mughalliz Granule',
    potency: 'Granule',
    quantity: 1,
    unit: 'Globules (1oz)',
    category: 'Syrups & Tonics',
  },
  syrup('Kidnol Syrup', 1),
  syrup('Alfalfa Tonic R.B Syrup', 2),
  syrup('Menola Syrup', 7),
  syrup('Avena Super Tonic', 1),
  syrup('Bio Forten Syrup', 1),
  syrup('Ginseng Vital Syrup', 1),
  syrup('Sharbat-e-Zafran Syrup', 1),
  syrup('Sharbat-e-Salajeet', 1),
  {
    remedy: 'PCOS Granules',
    potency: 'Granule',
    quantity: 1,
    unit: 'Globules (1oz)',
    category: 'Syrups & Tonics',
  },
  syrup('Eczebex Syrup', 2),
  syrup('Urynil Syrup', 3),
  syrup('Aveno Plus Syrup', 1),
  syrup('Fever Sone Syrup', 1),
  syrup('Brotux Syrup', 1),
  syrup('Ivy Pan Syrup', 1),
  syrup('Baby Cal Syrup', 1),
  syrup('Tooth Siah Syrup', 1),
  syrup('Paultux Syrup', 2),

  // Creams, Ointments, Oils, Shampoos & Soaps (15 items, 29 units)
  topicalItem('Anti Lice Oil', 'Oil', 1),
  topicalItem('Forhans Shampoo', 'Shampoo', 2),
  topicalItem('Rose Cream (Masood)', 'Cream', 2),
  topicalItem('Active Pain Oil', 'Oil', 1),
  soapItem('Sulphur Plus Soap', 1),
  soapItem('Kharish Bar Soap', 1),
  topicalItem('Multipurpose Cream', 'Cream', 1),
  topicalItem('Cure Cream', 'Cream', 2),
  topicalItem('Super Hair Oil', 'Oil', 7),
  topicalItem('Nerve & Bone Liniment', 'Liniment', 2),
  topicalItem('Warts Removal Cream', 'Cream', 2),
  topicalItem('Malshi Cream', 'Cream', 1),
  topicalItem('Hydrocotyle Cream', 'Cream', 2),
  topicalItem('Haemorrhoids Cream', 'Cream', 1),
  topicalItem('Chambolin Ointment', 'Ointment', 2),
  topicalItem('Cracks Foot Cream', 'Cream', 2),

  // Tablets & Biochemic Salts (23 items, 32 units)
  tablet('Amuner Tablets', 1),
  tablet('B-Flox Tablets', 2),
  tablet('Nux Plus Tablets', 1),
  tablet('Biogen No. 10 Tablets', 2),
  tablet('Dia C Tablets', 2),
  tablet('Luzy Blister', 2),
  {
    remedy: 'Bioplasgen No. 21 (German)',
    potency: 'German',
    quantity: 1,
    unit: 'Tablets',
    category: 'Tablets',
  },
  tablet('Bio Calcium No. 21 (Sonexo)', 2),
  tablet('Bio Plaz No. 21', 1),
  tablet('Vision Bright Tablets', 1),
  tablet('Tonsifort Tablets', 1),
  tablet('Fytolaca (Phytolacca) Tablets', 1),
  tablet('Kalipron Plus Tablets', 1),
  {
    remedy: 'Kali Phos',
    potency: '6X (Paul Brooks)',
    quantity: 1,
    unit: 'Tablets',
    category: 'Tablets',
  },
  tablet('Be Dry Tablets', 2),
  {
    remedy: 'Selenium',
    potency: '3X (Masood)',
    quantity: 1,
    unit: 'Tablets',
    category: 'Tablets',
  },
  {
    remedy: 'Lecithinum',
    potency: '3X (Masood)',
    quantity: 1,
    unit: 'Tablets',
    category: 'Tablets',
  },
  {
    remedy: 'Ferrum Phos',
    potency: '6X (BM)',
    quantity: 1,
    unit: 'Tablets',
    category: 'Tablets',
  },
  tablet('Matti Chord Tablets', 2),
  {
    remedy: 'Calcarea Fluor',
    potency: '6X (Masood)',
    quantity: 1,
    unit: 'Tablets',
    category: 'Tablets',
  },
  {
    remedy: 'Calcarea Sulphurica',
    potency: '6X (Masood)',
    quantity: 1,
    unit: 'Tablets',
    category: 'Tablets',
  },
  tablet('CT-1 Anemrosis', 2),
  tablet('CT-15 Bio Plasma', 2),

  // Paul Brooks Drops (18 items, 18 units)
  ...[23, 4, 5, 7, 8, 10, 13, 14, 18, 19, 20, 28, 32, 42, 43, 50, 51, 57].map(
    (n) => paulBrooks(n, 1)
  ),

  // 30C Drops — Masood / Faran / Sonexo (37 items, 41 units)
  drop30Masood('Aloe Socotrina', 1),
  drop30Masood('Abies Nigra', 1),
  drop30Masood('Apis Mellifica', 1),
  drop30Masood('Argentum Nitricum', 1),
  drop30Masood('Antimonium Crudum', 1),
  drop30Masood('Aesculus Hippocastanum', 1),
  drop30Masood('Arnica Montana', 1),
  drop30Masood('Berberis Vulgaris', 1),
  drop30Masood('Bufo Rana', 1),
  drop30Masood('Cantharis', 2),
  drop30Masood('Chionanthus Virginica', 1),
  drop30Masood('Collinsonia Canadensis', 1),
  drop30Masood('Chimaphila Umbellata', 1),
  drop30Masood('Dolichos Pruriens', 1),
  drop30Masood('Glonoinum', 1),
  drop30Masood('Oophorinum', 1),
  drop30Masood('Hypericum', 1),
  drop30Masood('Kali Carbonicum', 2),
  drop30Masood('Lac Caninum', 2),
  drop30Masood('Gelsemium', 1),
  drop30Masood('Ledum Palustre', 1),
  drop30Masood('Merc Solubilis', 1),
  drop30Masood('Naphthalinum', 1),
  {
    remedy: 'Natrum Sulph',
    potency: '30 (Faran)',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: '30C Drops',
  },
  drop30Masood('Naja Tripudians', 1),
  drop30Masood('Ocimum Canum', 1),
  drop30Masood('Psorinum', 1),
  {
    remedy: 'Pulsatilla',
    potency: '30 (Sonexo)',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: '30C Drops',
  },
  {
    remedy: 'Robinia Pseudacacia',
    potency: '30 (Sonexo)',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: '30C Drops',
  },
  drop30Masood('Sanguinaria', 1),
  drop30Masood('Santoninum', 1),
  drop30Masood('Sabal Serrulata', 1),
  drop30Masood('Teucrium Marum', 2),
  drop30Masood('Thyroidinum', 1),
  drop30Masood('Graphites', 1),
  drop30Masood('Thuja Occidentalis', 1),
  drop30Masood('Nux Vomica', 1),

  // Mother Tincture (Q) (10 items, 11 units)
  dropQ('Avena Sativa', 2),
  dropQ('Actaea Spicata', 1),
  dropQ('Artemisia Vulgaris', 1),
  dropQ('Arnica Montana', 1),
  dropQ('Blatta Orientalis', 1),
  dropQ('Boldo', 1),
  dropQ('Hydrocotyle', 1),
  dropQ('Sabal Serrulata', 1),
  dropQ('Thuja Occidentalis', 1),
  dropQ('Thlaspi Bursa Pastoris', 1),

  // 1CH / 1M / 200 Drops (9 items, 9 units)
  {
    remedy: 'Thymol',
    potency: '1CH',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: '200 / 1M / 1CH',
  },
  {
    remedy: 'Thuja Occidentalis',
    potency: '1M',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: '200 / 1M / 1CH',
  },
  {
    remedy: 'Onosmodium Virginicum',
    potency: '1M',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: '200 / 1M / 1CH',
  },
  drop200('Causticum', 1),
  drop200('Radium Bromide', 1),
  drop200('Ratanhia', 1),
  drop200('Sulphur', 1),
  drop200('Thuja Occidentalis', 1),
  drop200('Tabacum', 1),

  // Specialty & Eye Drops (18 items, 25 units)
  {
    remedy: 'Infant Relax Drops',
    potency: 'Drops',
    quantity: 3,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Teething 21 Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Urician Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Pilocalm Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'FR No. 22',
    potency: 'Drops',
    quantity: 2,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'FR No. 6',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'KL 17 Drops',
    potency: 'Drops',
    quantity: 2,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Cineraria Maritima Eye Drops',
    potency: 'Eye Drops',
    quantity: 2,
    unit: 'Bottle (15ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'MH 17 Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Eye Bright Drops',
    potency: 'Eye Drops',
    quantity: 1,
    unit: 'Bottle (15ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Proscon Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Spondy B Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Crystopan Plus Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Rauwolfia Compound Drops',
    potency: 'Drops',
    quantity: 2,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Rene Cure Drops',
    potency: 'Drops',
    quantity: 2,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Tension Relief Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Asco 3 Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },
  {
    remedy: 'Venocard Drops',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Specialty Drops',
  },

  // BM Drops (27 items, 32 units)
  bmDrop(1, 1),
  bmDrop(8, 1),
  bmDrop(10, 1),
  bmDrop(12, 2),
  bmDrop(15, 1),
  bmDrop(19, 1),
  bmDrop(21, 1),
  bmDrop(23, 1),
  bmDrop(28, 1),
  bmDrop(34, 1),
  bmDrop(37, 1),
  bmDrop(40, 1),
  bmDrop(41, 1),
  bmDrop(56, 1),
  bmDrop(66, 2),
  bmDrop(71, 1),
  bmDrop(101, 1),
  bmDrop(106, 2),
  bmDrop(113, 1),
  bmDrop(126, 1),
  bmDrop(133, 2),
  bmDrop(134, 1),
  bmDrop(141, 1),
  bmDrop(154, 1),
  bmDrop(205, 2),
  bmDrop(222, 1),
  bmDrop(224, 1),

  // MS Drops (3 items, 4 units)
  msDrop(1, 2),
  msDrop(2, 1),
  msDrop(34, 1),

  // HR Drops (48 items, 67 units)
  hrDrop(3, 1),
  hrDrop(5, 1),
  hrDrop(6, 1),
  hrDrop(12, 2),
  hrDrop(21, 2),
  hrDrop(22, 1),
  hrDrop(24, 1),
  hrDrop(25, 2),
  hrDrop(28, 2),
  hrDrop(29, 2),
  hrDrop(32, 2),
  hrDrop(34, 1),
  hrDrop(37, 2),
  hrDrop(38, 1),
  hrDrop(41, 2),
  hrDrop(43, 2),
  hrDrop(44, 2),
  hrDrop(45, 1),
  hrDrop(46, 2),
  hrDrop(47, 1),
  hrDrop(48, 3),
  hrDrop(49, 2),
  hrDrop(51, 1),
  hrDrop(52, 1),
  hrDrop(55, 3),
  hrDrop(56, 1),
  hrDrop(57, 1),
  hrDrop(58, 1),
  hrDrop(59, 1),
  hrDrop(65, 1),
  hrDrop(68, 1),
  hrDrop(69, 1),
  hrDrop(73, 1),
  hrDrop(74, 1, 'HR Loose Bottle'),
  hrDrop(76, 1),
  hrDrop(77, 1),
  hrDrop(80, 1),
  hrDrop(83, 1),
  hrDrop(84, 1),
  hrDrop(85, 1),
  hrDrop(86, 2),
  hrDrop(88, 1),
  hrDrop(89, 1),
  hrDrop(90, 3),
  hrDrop(92, 1),
  hrDrop(95, 1),
  hrDrop(100, 1),
  hrDrop(101, 1),

  // T Drops (6 items, 7 units)
  tDrop(9, 1),
  tDrop(13, 1),
  tDrop(16, 1),
  tDrop(21, 1),
  tDrop(51, 1),
  tDrop(60, 2),

  // Kent Drops (11 items, 11 units)
  ...[2, 7, 8, 10, 14, 23, 32, 45, 47, 51, 70].map((n) => kentDrop(n, 1)),

  // Other (2 items, 3 units)
  {
    remedy: 'Purifex',
    potency: 'Drops',
    quantity: 1,
    unit: 'Bottle (30ml)',
    category: 'Other',
  },
  {
    remedy: 'FF-Cure',
    potency: 'Drops',
    quantity: 2,
    unit: 'Bottle (30ml)',
    category: 'Other',
  },
];

const VALID_UNITS: StockUnit[] = [
  'Bottle (30ml)',
  'Bottle (15ml)',
  'Globules (1oz)',
  'Mother Tincture',
  'Syrup',
  'Tablets',
];

function inferUnit(rawUnit: string, name: string, potency: string): StockUnit {
  const lowerUnit = rawUnit.trim().toLowerCase();
  const matched = VALID_UNITS.find((u) => u.toLowerCase() === lowerUnit);
  if (matched) return matched;

  const combined = `${rawUnit} ${name} ${potency}`.toLowerCase();
  if (/\b(syrup|syp|tonic|cordial)\b/.test(combined)) return 'Syrup';
  if (/\b(tab|tabs|tablet|tablets)\b/.test(combined)) return 'Tablets';
  if (/\b(q|mother tincture)\b/.test(combined)) return 'Mother Tincture';
  if (/\b(globule|globules|granule|granules|safoof)\b/.test(combined))
    return 'Globules (1oz)';
  if (/\b(eye\s*drops?|15\s*ml)\b/.test(combined)) return 'Bottle (15ml)';
  return 'Bottle (30ml)';
}

function inferPotency(rawPotency: string, name: string, unit: StockUnit): string {
  const trimmed = rawPotency.trim();
  if (trimmed) return trimmed;
  if (unit === 'Syrup') return 'Syrup';
  if (unit === 'Tablets') return 'Tablets';
  if (unit === 'Mother Tincture') return 'Q';
  if (/\beye\s*drops?\b/i.test(name)) return 'Eye Drops';
  if (/\boil\b/i.test(name)) return 'Oil';
  return '30';
}

/**
 * Parses CSV lines (`Remedy, Potency, Qty, Unit, Price`) or informal text lines
 * (e.g., `2 Arnica Montana 200`, `HR No 12 — Quantity 2`, `1 gastronex syrup`).
 * Coalesces duplicate entries using the latest quantity so pasted updates replace old ones.
 */
export function parseStockImportText(rawText: string): StockImportDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const map = new Map<string, StockImportDraft>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Skip obvious headers or section-only lines
    if (
      i === 0 &&
      /^(remedy|medicine|item|name)\s*[,|\t]/i.test(line)
    ) {
      continue;
    }
    if (/^(hr drops|t drops|kent drops|other|calculate total)/i.test(line)) {
      continue;
    }

    // 1) Delimited CSV / TSV format: Remedy, Potency, Qty, Unit, Price
    if (line.includes(',') || line.includes('\t')) {
      const parts = line.split(line.includes('\t') ? '\t' : ',').map((p) => p.trim());
      const rawName = parts[0] ?? '';
      if (!rawName) continue;
      const rawPotency = parts[1] ?? '';
      const parsedQty = Math.max(0, Math.round(Number(parts[2] ?? '1') || 1));
      const rawUnit = parts[3] ?? '';
      const rawPrice = Number(parts[4] ?? '');
      const unit = inferUnit(rawUnit, rawName, rawPotency);
      const potency = inferPotency(rawPotency, rawName, unit);
      const cleanName = toTitleCaseInput(rawName).slice(0, 120);
      const draft: StockImportDraft = {
        remedy: cleanName,
        potency: potency.slice(0, 40),
        quantity: parsedQty,
        unit,
        ...(Number.isFinite(rawPrice) && rawPrice > 0
          ? { price: Math.round(rawPrice) }
          : {}),
      };
      map.set(normalizeKey(draft.remedy, draft.potency), draft);
      continue;
    }

    // 2) Informal line format
    let working = line.replace(/^[•\-*]\s*/, '').trim();
    if (!working) continue;

    let qty = 1;
    const moreQtyMatch = working.match(/\s+(\d+)\s+more$/i);
    if (moreQtyMatch) {
      qty = Math.max(0, Math.round(Number(moreQtyMatch[1]) || 1));
      working = working.slice(0, moreQtyMatch.index).trim();
    } else {
      working = working.replace(/\s*\bmore\b/gi, '').trim();
      // Match `— Quantity 2`, `- Qty 3`, `(2 qty)`
      const qtyTrailMatch = working.match(
        /(?:[—\-–]\s*(?:quantity|qty)\s*[:=]?\s*(\d+)|\(\s*(\d+)\s*(?:qty)?\s*\))(?:\s*\([^)]*\))?$/i
      );
      if (qtyTrailMatch) {
        qty = Math.max(0, Math.round(Number(qtyTrailMatch[1] ?? qtyTrailMatch[2]) || 1));
        working = working.slice(0, qtyTrailMatch.index).trim();
      } else {
        // Match leading quantity: `2 Arnica 200`, `(2) MH 17`
        const qtyLeadMatch = working.match(/^\(?(\d+)\)?\s+(.+)$/);
        if (qtyLeadMatch) {
          qty = Math.max(0, Math.round(Number(qtyLeadMatch[1]) || 1));
          working = qtyLeadMatch[2].trim();
        } else {
          // Trailing quantity after dash: `Arnica 200 - 3`
          const dashQtyMatch = working.match(/^(.+?)\s+[—\-–]\s*(\d+)$/);
          if (dashQtyMatch) {
            working = dashQtyMatch[1].trim();
            qty = Math.max(0, Math.round(Number(dashQtyMatch[2]) || 1));
          }
        }
      }
    }

    if (!working) continue;

    // Extract explicit trailing potency (200, 30, 1M, 10M, CM, 1CH, Q) unless part of Kent/HR/FR/KL/MH/T number
    let potency = '';
    if (!/^(hr|kent|paul|fr|kl|mh|t)\b/i.test(working)) {
      const potMatch = working.match(/\s+(1CH|10M|1M|CM|200C?|30C?|6C?|Q)$/i);
      if (potMatch) {
        potency = potMatch[1].toUpperCase();
        working = working.slice(0, potMatch.index).trim();
      }
    }

    working = working.replace(/\bsyp\b/gi, 'Syrup');
    const cleanName = toTitleCaseInput(working).slice(0, 120);
    const unit = inferUnit('', cleanName, potency);
    const finalPotency = inferPotency(potency, cleanName, unit).slice(0, 40);

    const draft: StockImportDraft = {
      remedy: cleanName,
      potency: finalPotency,
      quantity: qty,
      unit,
    };
    map.set(normalizeKey(draft.remedy, draft.potency), draft);
  }

  return Array.from(map.values());
}

export function mergeImportedStockItems(
  existingStock: StockItem[],
  drafts: StockImportDraft[],
  options: {
    conflictMode: StockImportConflictMode;
    defaultMinThreshold?: number;
  }
): {
  nextStock: StockItem[];
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  changedItems: StockItem[];
} {
  const today = getTodayIso();
  const nowMs = Date.now();
  const minThresholdDefault = Math.max(
    0,
    Math.round(options.defaultMinThreshold ?? 1)
  );

  const byKey = new Map<string, StockItem>();
  const orderedIds: string[] = [];

  for (const item of existingStock) {
    orderedIds.push(item.id);
    byKey.set(normalizeKey(item.remedy, item.potency), item);
  }

  const nextById = new Map<string, StockItem>(
    existingStock.map((item) => [item.id, item])
  );
  const changedItems: StockItem[] = [];
  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  // Deduplicate incoming drafts by normalized key (latest wins)
  const uniqueDrafts = new Map<string, StockImportDraft>();
  for (const draft of drafts) {
    const remedy = draft.remedy.trim();
    const potency = draft.potency.trim() || '30';
    if (!remedy) continue;
    uniqueDrafts.set(normalizeKey(remedy, potency), {
      ...draft,
      remedy,
      potency,
    });
  }

  for (const [key, draft] of uniqueDrafts.entries()) {
    const existing = byKey.get(key);
    if (existing) {
      if (options.conflictMode === 'skip') {
        skippedCount += 1;
        continue;
      }
      const nextQty = Math.max(0, Math.round(draft.quantity));
      const nextMinThreshold =
        draft.minThreshold !== undefined
          ? Math.max(0, Math.round(draft.minThreshold))
          : existing.minThreshold;
      const nextPrice =
        draft.price !== undefined && draft.price > 0
          ? Math.round(draft.price)
          : existing.price;

      if (
        existing.syncStatus === 'synced' &&
        existing.quantity === nextQty &&
        existing.unit === draft.unit &&
        existing.minThreshold === nextMinThreshold &&
        existing.price === nextPrice
      ) {
        skippedCount += 1;
        continue;
      }

      const updated: StockItem = {
        ...existing,
        quantity: nextQty,
        unit: draft.unit,
        minThreshold: nextMinThreshold,
        ...(nextPrice !== undefined ? { price: nextPrice } : {}),
        lastUpdated: today,
        updatedAtMs: nowMs,
        version: (existing.version ?? 0) + 1,
        syncStatus: 'pending',
      };
      nextById.set(existing.id, updated);
      byKey.set(key, updated);
      changedItems.push(updated);
      updatedCount += 1;
    } else {
      const deterministicId = buildDeterministicStockId(draft.remedy, draft.potency);
      const existingById = nextById.get(deterministicId);
      if (existingById) {
        if (options.conflictMode === 'skip') {
          skippedCount += 1;
          continue;
        }
        const nextQty = Math.max(0, Math.round(draft.quantity));
        const updated: StockItem = {
          ...existingById,
          quantity: nextQty,
          unit: draft.unit,
          minThreshold:
            draft.minThreshold !== undefined
              ? Math.max(0, Math.round(draft.minThreshold))
              : existingById.minThreshold,
          ...(draft.price !== undefined && draft.price > 0
            ? { price: Math.round(draft.price) }
            : {}),
          lastUpdated: today,
          updatedAtMs: nowMs,
          version: (existingById.version ?? 0) + 1,
          syncStatus: 'pending',
        };
        nextById.set(existingById.id, updated);
        byKey.set(key, updated);
        changedItems.push(updated);
        updatedCount += 1;
        continue;
      }
      const created: StockItem = {
        id: deterministicId,
        remedy: draft.remedy,
        potency: draft.potency,
        quantity: Math.max(0, Math.round(draft.quantity)),
        minThreshold:
          draft.minThreshold !== undefined
            ? Math.max(0, Math.round(draft.minThreshold))
            : minThresholdDefault,
        unit: draft.unit,
        ...(draft.price !== undefined && draft.price > 0
          ? { price: Math.round(draft.price) }
          : {}),
        lastUpdated: today,
        updatedAtMs: nowMs,
        version: 1,
        syncStatus: 'pending',
      };
      nextById.set(created.id, created);
      orderedIds.unshift(created.id);
      byKey.set(key, created);
      changedItems.push(created);
      addedCount += 1;
    }
  }

  const nextStock = orderedIds
    .map((id) => nextById.get(id))
    .filter((item): item is StockItem => Boolean(item));

  return {
    nextStock,
    addedCount,
    updatedCount,
    skippedCount,
    changedItems,
  };
}
