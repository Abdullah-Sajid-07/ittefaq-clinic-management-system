import {
  GoogleAuthProvider,
  User,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ClinicInviteSummary,
  ClinicMemberSummary,
  ClinicRole,
  Patient,
  PurchaseRecord,
  SaleReceipt,
  StockItem,
  SyncQueueItem,
} from '../types/clinic';
import {
  generateUuid,
  isTransientNetworkError,
  mergeProcessedSyncQueue,
  partitionSyncQueueForExecution,
} from '../utils/syncLogic';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_CLINIC_ID } from './localDb';

const DEFAULT_SYNC_TIMEOUT_MS = 22000;

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, timeoutMs);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'abdullaharian247@gmail.com';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutClinic(): Promise<void> {
  await signOut(auth);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampStr(val: string | undefined, max: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.length > max ? s.slice(0, max) : s;
}

function toSafeId(raw: string, prefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned.length > 0 ? cleaned : generateUuid(prefix);
}

export interface MembershipResolution {
  authorized: boolean;
  clinicId: string;
  role: ClinicRole;
  displayName: string;
  email: string;
  uid: string;
}

export async function ensureClinicMembership(
  user: User,
  explicitInviteCode?: string
): Promise<MembershipResolution> {
  const email = (user.email ?? '').trim().toLowerCase();
  const displayName = clampStr(
    user.displayName ?? email.split('@')[0] ?? 'Clinic User',
    120,
    'Clinic User'
  );
  const clinicId = DEFAULT_CLINIC_ID;

  if (!user.emailVerified || !email) {
    return {
      authorized: false,
      clinicId,
      role: 'staff',
      displayName,
      email,
      uid: user.uid,
    };
  }

  // Ensure user profile exists
  const userRef = doc(db, 'users', user.uid);
  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        activeClinicId: clinicId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  // 1. Check existing membership on primary clinic
  const memberPath = `clinics/${clinicId}/members/${user.uid}`;
  const memberRef = doc(db, 'clinics', clinicId, 'members', user.uid);
  try {
    const memberSnap = await getDoc(memberRef);
    if (memberSnap.exists()) {
      const data = memberSnap.data();
      return {
        authorized: true,
        clinicId,
        role: (data.role as ClinicRole) ?? 'staff',
        displayName,
        email,
        uid: user.uid,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, memberPath);
  }

  // 2. Bootstrap Admin if owner email matches
  if (email === BOOTSTRAPPED_ADMIN_EMAIL) {
    const clinicRef = doc(db, 'clinics', clinicId);
    try {
      const clinicSnap = await getDoc(clinicRef);
      const batch = writeBatch(db);
      if (!clinicSnap.exists()) {
        batch.set(clinicRef, {
          id: clinicId,
          name: 'Ittefaq Homeo Clinic & Store',
          ownerUid: user.uid,
          ownerEmail: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(memberRef, {
        uid: user.uid,
        clinicId,
        email,
        displayName,
        role: 'admin',
        addedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return {
        authorized: true,
        clinicId,
        role: 'admin',
        displayName,
        email,
        uid: user.uid,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, memberPath);
    }
  }

  // 3. Discover or claim invite (via explicit invite code or email-matched invite query)
  try {
    let matchedInviteId: string | null = null;
    let matchedRole: Exclude<ClinicRole, 'admin'> = 'doctor';

    if (explicitInviteCode && explicitInviteCode.trim()) {
      const rawCode = explicitInviteCode.trim();
      const candidates = rawCode === rawCode.toUpperCase() ? [rawCode] : [rawCode.toUpperCase(), rawCode];
      for (const code of candidates) {
        if (!/^[a-zA-Z0-9_-]+$/.test(code)) continue;
        const invSnap = await getDoc(doc(db, 'clinics', clinicId, 'invites', code));
        if (invSnap.exists()) {
          const inv = invSnap.data();
          if (
            inv.active === true &&
            typeof inv.email === 'string' &&
            inv.email.toLowerCase() === email
          ) {
            matchedInviteId = invSnap.id;
            matchedRole = inv.role === 'staff' ? 'staff' : 'doctor';
            break;
          }
        }
      }
    }

    if (!matchedInviteId) {
      const q = query(
        collection(db, 'clinics', clinicId, 'invites'),
        where('clinicId', '==', clinicId),
        where('email', '==', email),
        limit(5)
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        const data = d.data();
        if (data.active === true) {
          matchedInviteId = d.id;
          matchedRole = data.role === 'staff' ? 'staff' : 'doctor';
          break;
        }
      }
    }

    if (matchedInviteId) {
      const batch = writeBatch(db);
      batch.set(memberRef, {
        uid: user.uid,
        clinicId,
        email,
        displayName,
        role: matchedRole,
        inviteId: matchedInviteId,
        addedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'clinics', clinicId, 'invites', matchedInviteId), {
        active: false,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      return {
        authorized: true,
        clinicId,
        role: matchedRole,
        displayName,
        email,
        uid: user.uid,
      };
    }
  } catch (error) {
    // Non-fatal: user simply isn't invited yet
    console.warn('Invite lookup notice:', error);
  }

  return {
    authorized: false,
    clinicId,
    role: 'staff',
    displayName,
    email,
    uid: user.uid,
  };
}

export async function createStaffInvite(
  clinicId: string,
  adminUid: string,
  targetEmail: string,
  role: Exclude<ClinicRole, 'admin'>
): Promise<ClinicInviteSummary> {
  const cleanEmail = targetEmail.trim().toLowerCase();
  const inviteId = generateUuid('inv').toUpperCase();
  const path = `clinics/${clinicId}/invites/${inviteId}`;
  try {
    await setDoc(doc(db, 'clinics', clinicId, 'invites', inviteId), {
      id: inviteId,
      clinicId,
      email: cleanEmail,
      role,
      active: true,
      createdByUid: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: inviteId, clinicId, email: cleanEmail, role, active: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listClinicAccess(clinicId: string): Promise<{
  members: ClinicMemberSummary[];
  invites: ClinicInviteSummary[];
}> {
  try {
    const [membersSnap, invitesSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'clinics', clinicId, 'members'),
          where('clinicId', '==', clinicId),
          limit(50)
        )
      ),
      getDocs(
        query(
          collection(db, 'clinics', clinicId, 'invites'),
          where('clinicId', '==', clinicId),
          limit(50)
        )
      ),
    ]);

    const members: ClinicMemberSummary[] = membersSnap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid ?? d.id),
        clinicId,
        email: String(data.email ?? ''),
        displayName: String(data.displayName ?? data.email ?? 'Member'),
        role: (data.role as ClinicRole) ?? 'staff',
      };
    });

    const invites: ClinicInviteSummary[] = invitesSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          clinicId,
          email: String(data.email ?? ''),
          role: (data.role === 'staff' ? 'staff' : 'doctor') as Exclude<
            ClinicRole,
            'admin'
          >,
          active: Boolean(data.active),
        };
      })
      .filter((inv) => inv.active);

    return { members, invites };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      `clinics/${clinicId}/members`
    );
  }
}

export async function removeClinicMember(
  clinicId: string,
  memberUid: string
): Promise<void> {
  const path = `clinics/${clinicId}/members/${memberUid}`;
  try {
    await deleteDoc(doc(db, 'clinics', clinicId, 'members', memberUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function revokeClinicInvite(
  clinicId: string,
  inviteId: string
): Promise<void> {
  const path = `clinics/${clinicId}/invites/${inviteId}`;
  try {
    await updateDoc(doc(db, 'clinics', clinicId, 'invites', inviteId), {
      active: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function buildPatientCloudPayload(
  patient: Patient,
  clinicId: string,
  uid: string,
  docId?: string
) {
  return stripUndefinedDeep({
    id: docId ?? patient.id,
    clinicId,
    patientCode: clampStr(patient.patientCode, 32, 'IH-1000'),
    name: clampStr(patient.name, 120, 'Unnamed Patient'),
    relation: patient.relation,
    guardianName: clampStr(patient.guardianName, 120, '—'),
    age: Math.min(130, Math.max(0, Math.round(Number(patient.age) || 0))),
    area: clampStr(patient.area, 120, '—'),
    phone: clampStr(patient.phone, 32, '—'),
    complaint: clampStr(patient.complaint, 600, 'General consultation.'),
    visits: (patient.visits ?? []).slice(0, 200),
    createdAt: clampStr(patient.createdAt, 40, new Date().toISOString().slice(0, 10)),
    updatedAtMs: patient.updatedAtMs ?? Date.now(),
    version: Math.max(1, patient.version ?? 1),
    updatedByUid: uid,
  });
}

function buildStockCloudPayload(
  item: StockItem,
  clinicId: string,
  uid: string,
  docId?: string
) {
  const base: Record<string, unknown> = {
    id: docId ?? item.id,
    clinicId,
    remedy: clampStr(item.remedy, 120, 'Remedy'),
    potency: clampStr(item.potency, 40, '30'),
    quantity: Math.max(0, Math.min(1000000, Math.round(Number(item.quantity) || 0))),
    minThreshold: Math.max(0, Math.min(100000, Math.round(Number(item.minThreshold) || 0))),
    unit: clampStr(item.unit, 40, 'Bottle (30ml)'),
    lastUpdated: clampStr(item.lastUpdated, 40, new Date().toISOString().slice(0, 10)),
    updatedAtMs: item.updatedAtMs ?? Date.now(),
    version: Math.max(1, item.version ?? 1),
    updatedByUid: uid,
  };
  if (typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0) {
    base.price = Math.min(10000000, Math.round(item.price));
  }
  return stripUndefinedDeep(base);
}

function buildSaleCloudPayload(
  receipt: SaleReceipt,
  clinicId: string,
  uid: string,
  docId?: string
) {
  const base: Record<string, unknown> = {
    id: docId ?? receipt.id,
    clinicId,
    receiptNumber: clampStr(receipt.receiptNumber, 40, 'RCP-1001'),
    createdAt: clampStr(receipt.createdAt, 40, new Date().toISOString()),
    customerName: clampStr(receipt.customerName, 120, 'Walk-in customer'),
    items: (receipt.items ?? []).slice(0, 100),
    subtotal: Math.max(0, Math.round(Number(receipt.subtotal) || 0)),
    discount: Math.max(0, Math.round(Number(receipt.discount) || 0)),
    total: Math.max(0, Math.round(Number(receipt.total) || 0)),
    paymentMethod: receipt.paymentMethod,
    updatedAtMs: receipt.updatedAtMs ?? Date.now(),
    createdByUid: uid,
  };
  if (receipt.patientId) base.patientId = clampStr(receipt.patientId, 128);
  if (receipt.visitId) base.visitId = clampStr(receipt.visitId, 128);
  if (receipt.note) base.note = clampStr(receipt.note, 500);
  return stripUndefinedDeep(base);
}

function buildPurchaseCloudPayload(
  purchase: PurchaseRecord,
  clinicId: string,
  uid: string,
  docId?: string
) {
  const base: Record<string, unknown> = {
    id: docId ?? purchase.id,
    clinicId,
    stockItemId: toSafeId(purchase.stockItemId, 'stk'),
    remedy: clampStr(purchase.remedy, 120, 'Remedy'),
    potency: clampStr(purchase.potency, 40, '30'),
    unit: clampStr(purchase.unit, 40, 'Bottle (30ml)'),
    quantityAdded: Math.max(1, Math.min(100000, Math.round(Number(purchase.quantityAdded) || 1))),
    unitCost: Math.max(0, Math.round(Number(purchase.unitCost) || 0)),
    totalCost: Math.max(0, Math.round(Number(purchase.totalCost) || 0)),
    purchasedAt: clampStr(purchase.purchasedAt, 40, new Date().toISOString()),
    updatedAtMs: purchase.updatedAtMs ?? Date.now(),
    createdByUid: uid,
  };
  if (purchase.supplier) base.supplier = clampStr(purchase.supplier, 120);
  if (purchase.invoiceNo) base.invoiceNo = clampStr(purchase.invoiceNo, 64);
  if (purchase.note) base.note = clampStr(purchase.note, 400);
  return stripUndefinedDeep(base);
}

async function syncSingleOperation(
  op: SyncQueueItem,
  clinicId: string,
  uid: string
): Promise<void> {
  const opId = toSafeId(op.id, 'op');

  if (op.entityType === 'patient') {
    const patientId = toSafeId(op.entityId, 'pat');
    const patRef = doc(db, 'clinics', clinicId, 'patients', patientId);

    if (op.action === 'delete') {
      try {
        await deleteDoc(patRef);
      } catch (error) {
        // Ignore already deleted or propagate permission errors
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.toLowerCase().includes('permission')) {
          handleFirestoreError(error, OperationType.DELETE, `clinics/${clinicId}/patients/${patientId}`);
        }
      }
      return;
    }

    const patient = op.payload.patient as Patient;
    if (!patient) return;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(patRef);
      const base = buildPatientCloudPayload(patient, clinicId, uid, patientId);
      if (!snap.exists()) {
        tx.set(patRef, {
          ...base,
          createdByUid: uid,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      } else {
        const existing = snap.data();
        // Merge visits so offline visits from another device are never lost
        const mergedVisitsMap = new Map<string, unknown>();
        const remoteVisits = Array.isArray(existing.visits) ? existing.visits : [];
        for (const v of remoteVisits) {
          if (v && typeof v === 'object' && typeof (v as { id?: string }).id === 'string') {
            mergedVisitsMap.set((v as { id: string }).id, v);
          }
        }
        for (const v of base.visits as Array<{ id: string }>) {
          mergedVisitsMap.set(v.id, v);
        }
        tx.update(patRef, {
          patientCode: base.patientCode,
          name: base.name,
          relation: base.relation,
          guardianName: base.guardianName,
          age: base.age,
          area: base.area,
          phone: base.phone,
          complaint: base.complaint,
          visits: Array.from(mergedVisitsMap.values()).slice(0, 200),
          updatedAtMs: Math.max(Number(existing.updatedAtMs ?? 0), base.updatedAtMs),
          version: Math.max(1, Number(existing.version ?? 1) + 1),
          updatedByUid: uid,
          serverUpdatedAt: serverTimestamp(),
        });
      }
    });
    return;
  }

  if (op.entityType === 'stock' && op.action === 'upsert') {
    const stockId = toSafeId(op.entityId, 'stk');
    const stockRef = doc(db, 'clinics', clinicId, 'stock', stockId);
    const item = op.payload.item as StockItem;
    if (!item) return;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(stockRef);
      const base = buildStockCloudPayload(item, clinicId, uid, stockId);
      if (!snap.exists()) {
        tx.set(stockRef, {
          ...base,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      } else {
        const existing = snap.data();
        // Preserve authoritative cloud quantity during metadata edits unless item had no quantity
        tx.update(stockRef, {
          remedy: base.remedy,
          potency: base.potency,
          quantity: typeof existing.quantity === 'number' ? existing.quantity : base.quantity,
          minThreshold: base.minThreshold,
          unit: base.unit,
          ...(base.price !== undefined ? { price: base.price } : {}),
          lastUpdated: base.lastUpdated,
          updatedAtMs: Math.max(Number(existing.updatedAtMs ?? 0), Number(base.updatedAtMs ?? 0)),
          version: Math.max(1, Number(existing.version ?? 1) + 1),
          updatedByUid: uid,
          serverUpdatedAt: serverTimestamp(),
        });
      }
    });
    return;
  }

  if (op.entityType === 'stock' && op.action === 'delete') {
    const stockId = toSafeId(op.entityId, 'stk');
    try {
      await deleteDoc(doc(db, 'clinics', clinicId, 'stock', stockId));
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('permission')) {
        handleFirestoreError(error, OperationType.DELETE, `clinics/${clinicId}/stock/${stockId}`);
      }
    }
    return;
  }

  if (op.entityType === 'stock' && op.action === 'stock_delta') {
    const stockId = toSafeId(String(op.payload.stockItemId ?? op.entityId), 'stk');
    const delta = Math.round(Number(op.payload.delta ?? 0));
    const stockRef = doc(db, 'clinics', clinicId, 'stock', stockId);
    const syncOpRef = doc(db, 'clinics', clinicId, 'syncOps', opId);
    const snapshot = op.payload.snapshot as StockItem | undefined;

    await runTransaction(db, async (tx) => {
      const opSnap = await tx.get(syncOpRef);
      if (opSnap.exists()) return; // Idempotency guard: already applied!

      const stockSnap = await tx.get(stockRef);
      if (stockSnap.exists()) {
        const existing = stockSnap.data();
        const nextQty = Math.max(0, Number(existing.quantity ?? 0) + delta);
        tx.update(stockRef, {
          quantity: nextQty,
          lastUpdated: new Date().toISOString().slice(0, 10),
          updatedAtMs: Date.now(),
          version: Number(existing.version ?? 1) + 1,
          updatedByUid: uid,
          serverUpdatedAt: serverTimestamp(),
        });
      } else if (snapshot) {
        const base = buildStockCloudPayload(snapshot, clinicId, uid);
        tx.set(stockRef, {
          ...base,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      }

      tx.set(syncOpRef, {
        id: opId,
        clinicId,
        entityType: 'stock',
        entityId: stockId,
        opType: 'stock_delta',
        appliedByUid: uid,
        appliedAtMs: Date.now(),
        serverCreatedAt: serverTimestamp(),
      });
    });
    return;
  }

  if (op.entityType === 'sale' && op.action === 'sale_checkout') {
    const receipt = op.payload.receipt as SaleReceipt;
    if (!receipt) return;
    const saleId = toSafeId(receipt.id, 'sale');
    const saleRef = doc(db, 'clinics', clinicId, 'sales', saleId);
    const syncOpRef = doc(db, 'clinics', clinicId, 'syncOps', opId);

    const deductions = new Map<string, number>();
    for (const line of receipt.items) {
      if (line.stockItemId && !line.skipStockDeduction) {
        deductions.set(
          line.stockItemId,
          (deductions.get(line.stockItemId) ?? 0) + line.quantity
        );
      }
    }

    await runTransaction(db, async (tx) => {
      const opSnap = await tx.get(syncOpRef);
      if (opSnap.exists()) return; // Duplicate checkout prevented!

      const saleSnap = await tx.get(saleRef);
      const stockSnaps = new Map<string, { ref: ReturnType<typeof doc>; data: Record<string, unknown> | undefined }>();

      for (const stockId of deductions.keys()) {
        const sRef = doc(db, 'clinics', clinicId, 'stock', stockId);
        const sSnap = await tx.get(sRef);
        stockSnaps.set(stockId, {
          ref: sRef,
          data: sSnap.exists() ? (sSnap.data() as Record<string, unknown>) : undefined,
        });
      }

      if (!saleSnap.exists()) {
        const payload = buildSaleCloudPayload(receipt, clinicId, uid, saleId);
        tx.set(saleRef, {
          ...payload,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      }

      for (const [stockId, deductQty] of deductions.entries()) {
        const entry = stockSnaps.get(stockId);
        if (entry?.data) {
          const currentQty = Number(entry.data.quantity ?? 0);
          tx.update(entry.ref, {
            quantity: Math.max(0, currentQty - deductQty),
            lastUpdated: new Date().toISOString().slice(0, 10),
            updatedAtMs: Date.now(),
            version: Number(entry.data.version ?? 1) + 1,
            updatedByUid: uid,
            serverUpdatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(syncOpRef, {
        id: opId,
        clinicId,
        entityType: 'sale',
        entityId: saleId,
        opType: 'sale_checkout',
        appliedByUid: uid,
        appliedAtMs: Date.now(),
        serverCreatedAt: serverTimestamp(),
      });
    });
    return;
  }

  if (op.entityType === 'sale' && op.action === 'sale_void') {
    const saleId = toSafeId(op.entityId, 'sale');
    const saleRef = doc(db, 'clinics', clinicId, 'sales', saleId);
    const syncOpRef = doc(db, 'clinics', clinicId, 'syncOps', opId);
    const restores = (op.payload.stockRestores as Record<string, number>) ?? {};

    await runTransaction(db, async (tx) => {
      const opSnap = await tx.get(syncOpRef);
      if (opSnap.exists()) return;

      const stockSnaps = new Map<string, { ref: ReturnType<typeof doc>; data: Record<string, unknown> | undefined }>();
      for (const stockId of Object.keys(restores)) {
        const sRef = doc(db, 'clinics', clinicId, 'stock', stockId);
        const sSnap = await tx.get(sRef);
        stockSnaps.set(stockId, {
          ref: sRef,
          data: sSnap.exists() ? (sSnap.data() as Record<string, unknown>) : undefined,
        });
      }

      const saleSnap = await tx.get(saleRef);
      if (saleSnap.exists()) {
        tx.delete(saleRef);
      }

      for (const [stockId, addBack] of Object.entries(restores)) {
        const entry = stockSnaps.get(stockId);
        if (entry?.data && addBack > 0) {
          tx.update(entry.ref, {
            quantity: Number(entry.data.quantity ?? 0) + addBack,
            lastUpdated: new Date().toISOString().slice(0, 10),
            updatedAtMs: Date.now(),
            version: Number(entry.data.version ?? 1) + 1,
            updatedByUid: uid,
            serverUpdatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(syncOpRef, {
        id: opId,
        clinicId,
        entityType: 'sale',
        entityId: saleId,
        opType: 'sale_void',
        appliedByUid: uid,
        appliedAtMs: Date.now(),
        serverCreatedAt: serverTimestamp(),
      });
    });
    return;
  }

  if (op.entityType === 'purchase' && op.action === 'purchase_restock') {
    const purchase = op.payload.purchase as PurchaseRecord;
    if (!purchase) return;
    const purchaseId = toSafeId(purchase.id, 'pur');
    const stockId = toSafeId(purchase.stockItemId, 'stk');
    const purchaseRef = doc(db, 'clinics', clinicId, 'purchases', purchaseId);
    const stockRef = doc(db, 'clinics', clinicId, 'stock', stockId);
    const syncOpRef = doc(db, 'clinics', clinicId, 'syncOps', opId);
    const stockSnapshot = op.payload.stockSnapshot as StockItem | undefined;

    await runTransaction(db, async (tx) => {
      const opSnap = await tx.get(syncOpRef);
      if (opSnap.exists()) return; // Duplicate restock prevented!

      const [purchaseSnap, stockSnap] = await Promise.all([
        tx.get(purchaseRef),
        tx.get(stockRef),
      ]);

      if (stockSnap.exists()) {
        const existing = stockSnap.data();
        tx.update(stockRef, {
          quantity: Number(existing.quantity ?? 0) + purchase.quantityAdded,
          lastUpdated: new Date().toISOString().slice(0, 10),
          updatedAtMs: Date.now(),
          version: Number(existing.version ?? 1) + 1,
          updatedByUid: uid,
          serverUpdatedAt: serverTimestamp(),
        });
      } else if (stockSnapshot) {
        const base = buildStockCloudPayload(stockSnapshot, clinicId, uid);
        tx.set(stockRef, {
          ...base,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      }

      if (!purchaseSnap.exists()) {
        const pPayload = buildPurchaseCloudPayload(purchase, clinicId, uid, purchaseId);
        tx.set(purchaseRef, {
          ...pPayload,
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      }

      tx.set(syncOpRef, {
        id: opId,
        clinicId,
        entityType: 'purchase',
        entityId: purchaseId,
        opType: 'purchase_restock',
        appliedByUid: uid,
        appliedAtMs: Date.now(),
        serverCreatedAt: serverTimestamp(),
      });
    });
  }
}

async function syncStockUpsertBatch(
  ops: SyncQueueItem[],
  clinicId: string,
  uid: string,
  timeoutMs: number
): Promise<void> {
  if (ops.length === 0) return;

  const entries = ops
    .map((op) => ({
      op,
      stockId: toSafeId(op.entityId, 'stk'),
      item: op.payload.item as StockItem | undefined,
    }))
    .filter((entry): entry is { op: SyncQueueItem; stockId: string; item: StockItem } => Boolean(entry.item));

  if (entries.length === 0) return;

  const snaps = await withTimeout(
    Promise.all(
      entries.map((entry) =>
        getDoc(doc(db, 'clinics', clinicId, 'stock', entry.stockId))
      )
    ),
    timeoutMs,
    'Cloud stock check timed out — check internet and tap Sync now'
  );

  const batch = writeBatch(db);
  for (let i = 0; i < entries.length; i += 1) {
    const { stockId, item } = entries[i];
    const snap = snaps[i];
    const stockRef = doc(db, 'clinics', clinicId, 'stock', stockId);
    const base = buildStockCloudPayload(item, clinicId, uid, stockId);

    if (!snap.exists()) {
      batch.set(stockRef, {
        ...base,
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      batch.update(stockRef, {
        remedy: base.remedy,
        potency: base.potency,
        quantity: typeof existing.quantity === 'number' ? existing.quantity : base.quantity,
        minThreshold: base.minThreshold,
        unit: base.unit,
        ...(base.price !== undefined ? { price: base.price } : {}),
        lastUpdated: base.lastUpdated,
        updatedAtMs: Math.max(Number(existing.updatedAtMs ?? 0), Number(base.updatedAtMs ?? 0)),
        version: Math.max(1, Number(existing.version ?? 1) + 1),
        updatedByUid: uid,
        serverUpdatedAt: serverTimestamp(),
      });
    }
  }

  await withTimeout(
    batch.commit(),
    timeoutMs,
    'Cloud stock batch upload timed out — check internet and tap Sync now'
  );
}

async function syncStockDeleteBatch(
  ops: SyncQueueItem[],
  clinicId: string,
  timeoutMs: number
): Promise<void> {
  if (ops.length === 0) return;
  const batch = writeBatch(db);
  for (const op of ops) {
    const stockId = toSafeId(op.entityId, 'stk');
    batch.delete(doc(db, 'clinics', clinicId, 'stock', stockId));
  }
  await withTimeout(
    batch.commit(),
    timeoutMs,
    'Cloud duplicate cleanup timed out — check internet and tap Sync now'
  );
}

export interface ProcessSyncQueueResult {
  queue: SyncQueueItem[];
  syncedCount: number;
  failedCount: number;
  timedOut: boolean;
}

export interface ProcessSyncQueueOptions {
  onProgress?: (processedSlice: SyncQueueItem[]) => void;
  operationTimeoutMs?: number;
}

let syncInFlight: Promise<ProcessSyncQueueResult> | null = null;

export async function processSyncQueue(
  clinicId: string,
  uid: string,
  currentQueue: SyncQueueItem[],
  options?: ProcessSyncQueueOptions
): Promise<ProcessSyncQueueResult> {
  if (syncInFlight) {
    return syncInFlight;
  }

  const timeoutMs = options?.operationTimeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS;

  syncInFlight = (async () => {
    let nextQueue = currentQueue.map((item) => ({ ...item }));
    let syncedCount = 0;
    let failedCount = 0;
    let timedOut = false;

    const { batchableStockUpserts, batchableStockDeletes, sequentialOps } =
      partitionSyncQueueForExecution(nextQueue, 20);

    // 1. Fast batched commits for independent bulk stock upserts (e.g., 173-item import in ~9 commits)
    for (const batchOps of batchableStockUpserts) {
      if (timedOut) break;

      try {
        await syncStockUpsertBatch(batchOps, clinicId, uid, timeoutMs);
        const now = Date.now();
        const updatedSlice = batchOps.map((op) => ({
          ...op,
          status: 'synced' as const,
          updatedAtMs: now,
          lastError: undefined,
        }));
        syncedCount += updatedSlice.length;
        nextQueue = mergeProcessedSyncQueue(nextQueue, updatedSlice);
        options?.onProgress?.(updatedSlice);
      } catch (batchError) {
        if (isTransientNetworkError(batchError)) {
          const message =
            batchError instanceof Error
              ? batchError.message
              : 'Connection timed out — tap Sync now to resume';
          const now = Date.now();
          const failedSlice = batchOps.map((op) => ({
            ...op,
            status: 'failed' as const,
            retryCount: op.retryCount + 1,
            updatedAtMs: now,
            lastError: message,
          }));
          failedCount += failedSlice.length;
          timedOut = true;
          nextQueue = mergeProcessedSyncQueue(nextQueue, failedSlice);
          options?.onProgress?.(failedSlice);
          break;
        }

        // Non-network error in batch: fall back item-by-item so valid items still sync
        for (const op of batchOps) {
          try {
            await withTimeout(
              syncSingleOperation(op, clinicId, uid),
              timeoutMs,
              'Cloud operation timed out — tap Sync now to resume'
            );
            const updatedOp: SyncQueueItem = {
              ...op,
              status: 'synced',
              updatedAtMs: Date.now(),
              lastError: undefined,
            };
            syncedCount += 1;
            nextQueue = mergeProcessedSyncQueue(nextQueue, [updatedOp]);
            options?.onProgress?.([updatedOp]);
          } catch (itemError) {
            const message =
              itemError instanceof Error ? itemError.message : 'Synchronization failed';
            const failedOp: SyncQueueItem = {
              ...op,
              status: 'failed',
              retryCount: op.retryCount + 1,
              updatedAtMs: Date.now(),
              lastError: message,
            };
            failedCount += 1;
            nextQueue = mergeProcessedSyncQueue(nextQueue, [failedOp]);
            options?.onProgress?.([failedOp]);
            if (isTransientNetworkError(itemError)) {
              timedOut = true;
              break;
            }
          }
        }
      }
    }

    // 1b. Fast batched deletes for duplicate/removed stock documents
    if (!timedOut) {
      for (const batchOps of batchableStockDeletes) {
        if (timedOut) break;

        try {
          await syncStockDeleteBatch(batchOps, clinicId, timeoutMs);
          const now = Date.now();
          const updatedSlice = batchOps.map((op) => ({
            ...op,
            status: 'synced' as const,
            updatedAtMs: now,
            lastError: undefined,
          }));
          syncedCount += updatedSlice.length;
          nextQueue = mergeProcessedSyncQueue(nextQueue, updatedSlice);
          options?.onProgress?.(updatedSlice);
        } catch (batchError) {
          if (isTransientNetworkError(batchError)) {
            const message =
              batchError instanceof Error
                ? batchError.message
                : 'Connection timed out — tap Sync now to resume';
            const now = Date.now();
            const failedSlice = batchOps.map((op) => ({
              ...op,
              status: 'failed' as const,
              retryCount: op.retryCount + 1,
              updatedAtMs: now,
              lastError: message,
            }));
            failedCount += failedSlice.length;
            timedOut = true;
            nextQueue = mergeProcessedSyncQueue(nextQueue, failedSlice);
            options?.onProgress?.(failedSlice);
            break;
          }

          for (const op of batchOps) {
            try {
              await withTimeout(
                syncSingleOperation(op, clinicId, uid),
                timeoutMs,
                'Cloud operation timed out — tap Sync now to resume'
              );
              const updatedOp: SyncQueueItem = {
                ...op,
                status: 'synced',
                updatedAtMs: Date.now(),
                lastError: undefined,
              };
              syncedCount += 1;
              nextQueue = mergeProcessedSyncQueue(nextQueue, [updatedOp]);
              options?.onProgress?.([updatedOp]);
            } catch (itemError) {
              const message =
                itemError instanceof Error ? itemError.message : 'Synchronization failed';
              const failedOp: SyncQueueItem = {
                ...op,
                status: 'failed',
                retryCount: op.retryCount + 1,
                updatedAtMs: Date.now(),
                lastError: message,
              };
              failedCount += 1;
              nextQueue = mergeProcessedSyncQueue(nextQueue, [failedOp]);
              options?.onProgress?.([failedOp]);
              if (isTransientNetworkError(itemError)) {
                timedOut = true;
                break;
              }
            }
          }
        }
      }
    }

    // 2. Sequential atomic transactions for patients, stock deltas, sales & purchases
    if (!timedOut) {
      for (const op of sequentialOps) {
        try {
          await withTimeout(
            syncSingleOperation(op, clinicId, uid),
            timeoutMs,
            'Cloud operation timed out — tap Sync now to resume'
          );
          const updatedOp: SyncQueueItem = {
            ...op,
            status: 'synced',
            updatedAtMs: Date.now(),
            lastError: undefined,
          };
          syncedCount += 1;
          nextQueue = mergeProcessedSyncQueue(nextQueue, [updatedOp]);
          options?.onProgress?.([updatedOp]);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : 'Synchronization failed';
          const failedOp: SyncQueueItem = {
            ...op,
            status: 'failed',
            retryCount: op.retryCount + 1,
            updatedAtMs: Date.now(),
            lastError: message,
          };
          failedCount += 1;
          nextQueue = mergeProcessedSyncQueue(nextQueue, [failedOp]);
          options?.onProgress?.([failedOp]);
          if (isTransientNetworkError(error)) {
            timedOut = true;
            break;
          }
        }
      }
    }

    return { queue: nextQueue, syncedCount, failedCount, timedOut };
  })();

  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}

export async function pullClinicDataFromCloud(clinicId: string): Promise<{
  patients: Patient[];
  stock: StockItem[];
  sales: SaleReceipt[];
  purchases: PurchaseRecord[];
}> {
  try {
    const [patSnap, stkSnap, saleSnap, purSnap] = await withTimeout(
      Promise.all([
        getDocs(
          query(
            collection(db, 'clinics', clinicId, 'patients'),
            where('clinicId', '==', clinicId),
            limit(1000)
          )
        ),
        getDocs(
          query(
            collection(db, 'clinics', clinicId, 'stock'),
            where('clinicId', '==', clinicId),
            limit(1000)
          )
        ),
        getDocs(
          query(
            collection(db, 'clinics', clinicId, 'sales'),
            where('clinicId', '==', clinicId),
            limit(1000)
          )
        ),
        getDocs(
          query(
            collection(db, 'clinics', clinicId, 'purchases'),
            where('clinicId', '==', clinicId),
            limit(1000)
          )
        ),
      ]),
      25000,
      'Cloud data refresh timed out — check internet and try again'
    );

    const patients: Patient[] = patSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        patientCode: String(data.patientCode ?? 'IH-1000'),
        name: String(data.name ?? ''),
        relation: data.relation ?? 'S/O',
        guardianName: String(data.guardianName ?? '—'),
        age: Number(data.age ?? 0),
        area: String(data.area ?? '—'),
        phone: String(data.phone ?? '—'),
        complaint: String(data.complaint ?? ''),
        visits: Array.isArray(data.visits) ? data.visits : [],
        createdAt: String(data.createdAt ?? ''),
        updatedAtMs: Number(data.updatedAtMs ?? 0),
        version: Number(data.version ?? 1),
        syncStatus: 'synced',
      };
    });

    const stock: StockItem[] = stkSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        remedy: String(data.remedy ?? ''),
        potency: String(data.potency ?? '30'),
        quantity: Number(data.quantity ?? 0),
        minThreshold: Number(data.minThreshold ?? 4),
        unit: data.unit ?? 'Bottle (30ml)',
        price: typeof data.price === 'number' ? data.price : undefined,
        lastUpdated: String(data.lastUpdated ?? ''),
        updatedAtMs: Number(data.updatedAtMs ?? 0),
        version: Number(data.version ?? 1),
        syncStatus: 'synced',
      };
    });

    const sales: SaleReceipt[] = saleSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        receiptNumber: String(data.receiptNumber ?? 'RCP-1001'),
        createdAt: String(data.createdAt ?? ''),
        patientId: typeof data.patientId === 'string' ? data.patientId : undefined,
        visitId: typeof data.visitId === 'string' ? data.visitId : undefined,
        customerName: String(data.customerName ?? 'Walk-in customer'),
        items: Array.isArray(data.items) ? data.items : [],
        subtotal: Number(data.subtotal ?? 0),
        discount: Number(data.discount ?? 0),
        total: Number(data.total ?? 0),
        paymentMethod: data.paymentMethod ?? 'Cash',
        note: typeof data.note === 'string' ? data.note : undefined,
        updatedAtMs: Number(data.updatedAtMs ?? 0),
        syncStatus: 'synced',
      };
    });

    const purchases: PurchaseRecord[] = purSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        stockItemId: String(data.stockItemId ?? ''),
        remedy: String(data.remedy ?? ''),
        potency: String(data.potency ?? ''),
        unit: String(data.unit ?? ''),
        quantityAdded: Number(data.quantityAdded ?? 0),
        unitCost: Number(data.unitCost ?? 0),
        totalCost: Number(data.totalCost ?? 0),
        supplier: typeof data.supplier === 'string' ? data.supplier : undefined,
        invoiceNo: typeof data.invoiceNo === 'string' ? data.invoiceNo : undefined,
        purchasedAt: String(data.purchasedAt ?? ''),
        note: typeof data.note === 'string' ? data.note : undefined,
        updatedAtMs: Number(data.updatedAtMs ?? 0),
        syncStatus: 'synced',
      };
    });

    return { patients, stock, sales, purchases };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `clinics/${clinicId}`);
  }
}
