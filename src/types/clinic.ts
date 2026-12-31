export type RelationPrefix = 'S/O' | 'D/O' | 'W/O' | 'C/O';

export type RemedySource = 'loose' | 'stock';

export type SyncStatus = 'pending' | 'synced' | 'failed';

export type ClinicRole = 'admin' | 'doctor' | 'staff';

export interface VisitRemedy {
  id: string;
  name: string;
  potency: string;
  source: RemedySource;
  quantity?: string; // e.g., "1", "2" for stock items; "10 drops", "5 ml" for loose mixes
  stockItemId?: string;
  instructions?: string;
  looseGroup?: 1 | 2; // 1 = first loose medicine box (drops), 2 = second loose medicine box (tablets)
}

export interface VisitRecord {
  id: string;
  date: string; // ISO YYYY-MM-DD
  createdAt?: string; // ISO timestamp for same-day newest-first sorting
  remedy: string; // Primary/legacy summary
  potency: string; // Primary/legacy potency
  instructions: string; // Shared / mixed dosage instructions
  notes?: string;
  remedies?: VisitRemedy[];
  amountCharged?: number; // Direct fee entered on visit or synced from linked receipt
  receiptId?: string; // Linked SaleReceipt.id when billed via POS
  stockDeducted?: boolean; // false only when saved via "Save & bill in POS" before checkout
}

export interface Patient {
  id: string;
  patientCode: string; // e.g., IH-1042
  name: string;
  relation: RelationPrefix;
  guardianName: string;
  age: number;
  area: string;
  phone: string;
  complaint: string;
  visits: VisitRecord[];
  createdAt: string;
  updatedAtMs?: number;
  version?: number;
  syncStatus?: SyncStatus;
  lastSyncError?: string;
}

export type StockUnit =
  | 'Bottle (30ml)'
  | 'Bottle (15ml)'
  | 'Globules (1oz)'
  | 'Mother Tincture'
  | 'Syrup'
  | 'Tablets';

export interface StockItem {
  id: string;
  remedy: string;
  potency: string;
  quantity: number;
  minThreshold: number;
  unit: StockUnit;
  price?: number;
  lastUpdated: string; // ISO YYYY-MM-DD
  updatedAtMs?: number;
  version?: number;
  syncStatus?: SyncStatus;
  lastSyncError?: string;
}

export type PaymentMethod = 'Cash' | 'Card' | 'Transfer';

export type SaleItemCategory = 'stock' | 'loose' | 'fee' | 'custom';

export interface SaleItem {
  id: string;
  stockItemId?: string;
  category?: SaleItemCategory;
  skipStockDeduction?: boolean; // Set true when billing an already-saved visit whose stock was already deducted
  name: string;
  potency?: string;
  unitPrice: number;
  quantity: number;
  looseGroup?: 1 | 2;
}

export interface SaleReceipt {
  id: string;
  receiptNumber: string; // e.g., RCP-1001
  createdAt: string; // ISO timestamp
  patientId?: string;
  visitId?: string; // Linked VisitRecord.id when billed from a visit
  customerName: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  note?: string;
  updatedAtMs?: number;
  syncStatus?: SyncStatus;
  lastSyncError?: string;
}

export interface PurchaseRecord {
  id: string;
  stockItemId: string;
  remedy: string;
  potency: string;
  unit: StockUnit | string;
  quantityAdded: number;
  unitCost: number;
  totalCost: number;
  supplier?: string;
  invoiceNo?: string;
  purchasedAt: string; // ISO timestamp
  note?: string;
  updatedAtMs?: number;
  syncStatus?: SyncStatus;
  lastSyncError?: string;
}

export type SyncEntityType = 'patient' | 'stock' | 'sale' | 'purchase';

export type SyncActionType =
  | 'upsert'
  | 'delete'
  | 'stock_delta'
  | 'sale_checkout'
  | 'sale_void'
  | 'purchase_restock';

export interface SyncQueueItem {
  id: string; // Unique idempotency operation ID
  clinicId: string;
  entityType: SyncEntityType;
  entityId: string;
  action: SyncActionType;
  summary: string;
  payload: Record<string, unknown>;
  status: SyncStatus;
  retryCount: number;
  createdAtMs: number;
  updatedAtMs: number;
  lastError?: string;
}

export interface ConflictLogItem {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  label: string;
  summary: string;
  detectedAtMs: number;
}

export interface ClinicMemberSummary {
  uid: string;
  clinicId: string;
  email: string;
  displayName: string;
  role: ClinicRole;
}

export interface ClinicInviteSummary {
  id: string;
  clinicId: string;
  email: string;
  role: Exclude<ClinicRole, 'admin'>;
  active: boolean;
}

export interface CachedAuthProfile {
  uid: string;
  email: string;
  displayName: string;
  clinicId: string;
  role: ClinicRole;
  authorized: boolean;
  cachedAtMs: number;
}

export interface ClinicBackupPayload {
  schemaVersion: 1;
  app: 'ittefaq-homeo';
  exportedAt: string;
  clinicId: string;
  patients: Patient[];
  stock: StockItem[];
  sales: SaleReceipt[];
  purchases: PurchaseRecord[];
}

export type ActiveTab = 'stock' | 'pos' | 'patients';

export type ClinicRoute =
  | { view: 'patient-detail'; patientId: string }
  | { view: 'patients' }
  | { view: 'new-visit'; patientId: string }
  | { view: 'stock' }
  | { view: 'pos' };
