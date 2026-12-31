import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  Download,
  FileUp,
  LogIn,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  CachedAuthProfile,
  ClinicBackupPayload,
  ClinicInviteSummary,
  ClinicMemberSummary,
  ClinicRole,
  ConflictLogItem,
  Patient,
  PurchaseRecord,
  SaleReceipt,
  StockItem,
  SyncQueueItem,
} from '../types/clinic';
import {
  formatReceiptDateTime,
} from '../utils/format';
import {
  buildBackupPayload,
  validateAndParseBackup,
} from '../utils/syncLogic';
import {
  createStaffInvite,
  listClinicAccess,
  removeClinicMember,
  revokeClinicInvite,
} from '../services/cloudSync';
import {
  AnimatedNumber,
  ModalSheet,
  NAV_SPRING,
  VIEW_TRANSITION,
} from './MotionPrimitives';

type SyncTab = 'queue' | 'backup' | 'account';

interface SyncCenterModalProps {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAtMs: number | null;
  clinicId: string;
  patients: Patient[];
  stock: StockItem[];
  sales: SaleReceipt[];
  purchases: PurchaseRecord[];
  syncQueue: SyncQueueItem[];
  conflicts: ConflictLogItem[];
  authProfile: CachedAuthProfile | null;
  onClose: () => void;
  onSyncNow: () => void;
  onRetryFailed: () => void;
  onDismissConflicts: () => void;
  onSignIn: (inviteCode?: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onRestoreBackup: (
    payload: ClinicBackupPayload,
    mode: 'merge' | 'replace'
  ) => void;
}

export const SyncCenterModal: React.FC<SyncCenterModalProps> = ({
  isOnline,
  isSyncing,
  lastSyncedAtMs,
  clinicId,
  patients,
  stock,
  sales,
  purchases,
  syncQueue,
  conflicts,
  authProfile,
  onClose,
  onSyncNow,
  onRetryFailed,
  onDismissConflicts,
  onSignIn,
  onSignOut,
  onRestoreBackup,
}) => {
  const [tab, setTab] = useState<SyncTab>('queue');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<ClinicRole, 'admin'>>('doctor');
  const [claimCode, setClaimCode] = useState('');
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessError, setAccessError] = useState('');
  const [members, setMembers] = useState<ClinicMemberSummary[]>([]);
  const [invites, setInvites] = useState<ClinicInviteSummary[]>([]);
  const [latestInviteId, setLatestInviteId] = useState('');

  // Backup restore state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<ClinicBackupPayload | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [backupMessage, setBackupMessage] = useState('');
  const [backupError, setBackupError] = useState('');

  const pendingItems = syncQueue.filter((q) => q.status === 'pending');
  const failedItems = syncQueue.filter((q) => q.status === 'failed');
  const syncedItems = syncQueue.filter((q) => q.status === 'synced');

  const refreshAccessList = async () => {
    if (!isOnline || !authProfile?.authorized) return;
    setAccessLoading(true);
    setAccessError('');
    try {
      const res = await listClinicAccess(clinicId);
      setMembers(res.members);
      setInvites(res.invites);
    } catch (err) {
      setAccessError(
        err instanceof Error ? err.message : 'Unable to load authorized devices.'
      );
    } finally {
      setAccessLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'account' && isOnline && authProfile?.authorized) {
      void refreshAccessList();
    }
  }, [tab, isOnline, authProfile?.authorized]);

  const handleDownloadBackup = () => {
    const payload = buildBackupPayload({
      clinicId,
      patients,
      stock,
      sales,
      purchases,
    });
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ittefaq-homeo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setBackupMessage('Backup file downloaded.');
    setBackupError('');
  };

  const handleSelectBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateAndParseBackup(text);
      if (parsed.ok === false) {
        setBackupError(parsed.error);
        setPendingBackup(null);
        return;
      }
      setPendingBackup(parsed.data);
      setBackupError('');
      setBackupMessage('');
    } catch {
      setBackupError('Could not read the selected file.');
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authProfile?.uid || !inviteEmail.trim()) return;
    setAccessLoading(true);
    setAccessError('');
    try {
      const created = await createStaffInvite(
        clinicId,
        authProfile.uid,
        inviteEmail.trim(),
        inviteRole
      );
      setLatestInviteId(created.id);
      setInviteEmail('');
      await refreshAccessList();
    } catch (err) {
      setAccessError(
        err instanceof Error ? err.message : 'Failed to create authorization invite.'
      );
    } finally {
      setAccessLoading(false);
    }
  };

  return (
    <ModalSheet
      ariaLabel="Sync, Backup, and Account"
      maxWidthClass="max-w-lg"
      onClose={onClose}
    >
        <div className="w-10 h-1.5 bg-surface-container-high rounded-full mx-auto mt-3 sm:hidden" />
        <header className="px-5 pt-4 pb-3 border-b border-outline-variant flex items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-lg text-primary">
              Sync, Backup &amp; Devices
            </h2>
            <p className="font-body text-label-sm text-on-surface-variant">
              {isOnline ? 'Internet connected' : 'Working offline (local IndexedDB)'}
              {lastSyncedAtMs
                ? ` · Last sync ${formatReceiptDateTime(new Date(lastSyncedAtMs).toISOString())}`
                : ''}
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
          {/* Sub-tabs */}
          <div
            role="tablist"
            className="grid grid-cols-3 gap-1 p-1 bg-surface-container-low border border-outline-variant rounded-full"
          >
            {(
              [
                { id: 'queue', label: `Sync (${pendingItems.length + failedItems.length})` },
                { id: 'backup', label: 'Backup' },
                { id: 'account', label: 'Devices' },
              ] as const
            ).map((t) => (
              <motion.button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                whileTap={{ scale: 0.97 }}
                className={`relative min-h-10 rounded-full font-label text-label-sm transition-colors cursor-pointer ${
                  tab === t.id
                    ? 'text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {tab === t.id && (
                  <motion.span
                    layoutId="syncSubTabPill"
                    transition={NAV_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-primary"
                  />
                )}
                <span className="relative z-10 tabular-nums">{t.label}</span>
              </motion.button>
            ))}
          </div>

          <AnimatePresence mode="wait" initial={false}>
          {tab === 'queue' && (
            <motion.div
              key="sync-queue"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={VIEW_TRANSITION}
              className="flex flex-col gap-4"
            >
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-lg bg-warning-container/60 border border-warning/20 flex flex-col">
                  <span className="font-body text-label-sm text-on-warning-container">
                    Pending
                  </span>
                  <span className="font-headline text-title-lg text-on-warning-container tabular-nums">
                    <AnimatedNumber value={pendingItems.length} />
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-success-container/60 border border-success/20 flex flex-col">
                  <span className="font-body text-label-sm text-on-success-container">
                    Synchronized
                  </span>
                  <span className="font-headline text-title-lg text-on-success-container tabular-nums">
                    <AnimatedNumber value={syncedItems.length} />
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-error-container/60 border border-error/20 flex flex-col">
                  <span className="font-body text-label-sm text-on-error-container">
                    Failed
                  </span>
                  <span className="font-headline text-title-lg text-on-error-container tabular-nums">
                    <AnimatedNumber value={failedItems.length} />
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={onSyncNow}
                  disabled={!isOnline || isSyncing || !authProfile?.authorized}
                  className="flex-1 min-h-11 px-4 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-45 interactive-lift cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <RefreshCw
                    className={`w-[18px] h-[18px] ${isSyncing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {isSyncing
                    ? pendingItems.length > 0
                      ? `Syncing (${pendingItems.length} left)...`
                      : 'Syncing...'
                    : 'Sync now'}
                </button>
                {failedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={onRetryFailed}
                    disabled={!isOnline || isSyncing || !authProfile?.authorized}
                    className="min-h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md disabled:opacity-45 interactive-lift cursor-pointer"
                  >
                    Retry failed
                  </button>
                )}
              </div>

              {!authProfile?.authorized && (
                <div className="px-4 py-3 rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3">
                  <p className="font-body text-label-sm text-on-surface-variant">
                    Sign in under the <strong>Devices</strong> tab to sync offline changes to cloud. Local records remain saved on this device.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('account')}
                    className="font-label text-label-sm text-primary shrink-0 cursor-pointer hover:underline"
                  >
                    Sign in
                  </button>
                </div>
              )}

              {conflicts.length > 0 && (
                <div className="p-3.5 rounded-lg bg-warning-container/60 border border-warning/30 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-md text-on-warning-container">
                      Inventory / record merge notices ({conflicts.length})
                    </span>
                    <button
                      type="button"
                      onClick={onDismissConflicts}
                      className="font-label text-label-sm text-on-warning-container underline cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                  <ul className="flex flex-col gap-1.5">
                    {conflicts.slice(0, 5).map((c) => (
                      <li key={c.id} className="font-body text-label-sm text-on-warning-container">
                        <strong>{c.label}:</strong> {c.summary}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <h3 className="font-label text-label-md text-on-surface">
                  Recent sync activity
                </h3>
                {syncQueue.length === 0 ? (
                  <p className="font-body text-label-sm text-[#233329] py-4 px-3 text-center bg-surface-container-low rounded-lg">
                    No sync operations logged yet. Changes made offline or online appear here.
                  </p>
                ) : (
                  <ul className="divide-y divide-outline-variant border border-outline-variant rounded-lg bg-surface-container-lowest max-h-60 overflow-y-auto">
                    {[...syncQueue]
                      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
                      .slice(0, 25)
                      .map((op) => {
                        const badgeClass =
                          op.status === 'synced'
                            ? 'bg-success-container text-on-success-container'
                            : op.status === 'failed'
                            ? 'bg-error-container text-on-error-container'
                            : 'bg-warning-container text-on-warning-container';
                        return (
                          <li key={op.id} className="px-3.5 py-2.5 flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-body text-label-md text-on-surface truncate">
                                {op.summary}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-sm font-label text-[11px] uppercase shrink-0 ${badgeClass}`}
                              >
                                {op.status}
                              </span>
                            </div>
                            {op.lastError && (
                              <p className="font-body text-label-sm text-error break-words">
                                {op.lastError}
                              </p>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                )}
              </div>
            </motion.div>
          )}

          {tab === 'backup' && (
            <motion.div
              key="sync-backup"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={VIEW_TRANSITION}
              className="flex flex-col gap-4"
            >
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2">
                <h3 className="font-label text-label-lg text-primary">
                  Manual Backup (Export)
                </h3>
                <p className="font-body text-label-sm text-on-surface-variant">
                  Save a full offline copy of {patients.length} patients, {stock.length} stock items, {purchases.length} purchases, and {sales.length} receipts as a JSON file.
                </p>
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="mt-1 min-h-11 px-4 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center justify-center gap-2 interactive-lift cursor-pointer"
                >
                  <Download className="w-[18px] h-[18px]" aria-hidden="true" />
                  Download backup (.json)
                </button>
              </div>

              <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant flex flex-col gap-3">
                <h3 className="font-label text-label-lg text-primary">
                  Restore from Backup
                </h3>
                <p className="font-body text-label-sm text-on-surface-variant">
                  Import a previously downloaded Ittefaq Homeo backup file. Works completely offline.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleSelectBackupFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-11 px-4 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md inline-flex items-center justify-center gap-2 interactive-lift cursor-pointer"
                >
                  <FileUp className="w-[18px] h-[18px]" aria-hidden="true" />
                  Choose backup file
                </button>

                {backupError && (
                  <p className="px-3 py-2 rounded-sm bg-error-container text-on-error-container text-label-sm">
                    {backupError}
                  </p>
                )}

                {backupMessage && (
                  <p className="px-3 py-2 rounded-sm bg-success-container text-on-success-container text-label-sm">
                    {backupMessage}
                  </p>
                )}

                {pendingBackup && (
                  <div className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant flex flex-col gap-3">
                    <p className="font-body text-label-md text-on-surface">
                      Ready to restore: <strong>{pendingBackup.patients.length}</strong> patients,{' '}
                      <strong>{pendingBackup.stock.length}</strong> stock items,{' '}
                      <strong>{pendingBackup.sales.length}</strong> receipts.
                    </p>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-surface-container-lowest border border-outline-variant rounded-full">
                      <button
                        type="button"
                        onClick={() => setRestoreMode('merge')}
                        className={`min-h-9 rounded-full font-label text-label-sm cursor-pointer ${
                          restoreMode === 'merge'
                            ? 'bg-primary text-on-primary'
                            : 'text-on-surface-variant'
                        }`}
                      >
                        Merge (Safe)
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestoreMode('replace')}
                        className={`min-h-9 rounded-full font-label text-label-sm cursor-pointer ${
                          restoreMode === 'replace'
                            ? 'bg-error text-on-error'
                            : 'text-on-surface-variant'
                        }`}
                      >
                        Replace all
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreBackup(pendingBackup, restoreMode);
                        setPendingBackup(null);
                        setBackupMessage('Backup restored to local database.');
                      }}
                      className="min-h-11 rounded-full bg-primary text-on-primary font-label text-label-md cursor-pointer"
                    >
                      Confirm restore
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {tab === 'account' && (
            <motion.div
              key="sync-account"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={VIEW_TRANSITION}
              className="flex flex-col gap-4"
            >
              {!authProfile ? (
                <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-3">
                  <h3 className="font-label text-label-lg text-primary">
                    Connect Cloud Sync
                  </h3>
                  <p className="font-body text-label-sm text-on-surface-variant">
                    Sign in with Google to synchronize clinic data across authorized devices. You can keep using all clinic features offline before signing in.
                  </p>
                  <input
                    type="text"
                    value={claimCode}
                    onChange={(e) => setClaimCode(e.target.value)}
                    placeholder="Optional staff invite code (if joining)"
                    className="w-full min-h-11 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-label-md text-on-surface"
                  />
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => void onSignIn(claimCode || undefined)}
                    className="min-h-12 px-5 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-45 interactive-lift cursor-pointer flex items-center justify-center gap-2"
                  >
                    <LogIn className="w-[18px] h-[18px]" aria-hidden="true" />
                    {isOnline ? 'Sign in with Google' : 'Connect to internet to sign in'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-body text-title-md font-semibold text-primary truncate">
                        {authProfile.displayName}
                      </p>
                      <p className="font-body text-label-sm text-on-surface-variant truncate">
                        {authProfile.email}
                      </p>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-sm bg-primary-container text-on-primary-container font-label text-[11px] uppercase">
                        {authProfile.authorized ? `Role: ${authProfile.role}` : 'Pending authorization'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onSignOut()}
                      className="min-h-10 px-3.5 rounded-full border border-outline-variant text-on-surface-variant hover:text-error font-label text-label-sm cursor-pointer shrink-0"
                    >
                      Sign out
                    </button>
                  </div>

                  {!authProfile.authorized && (
                    <div className="p-4 rounded-xl bg-warning-container/60 border border-warning/30 flex flex-col gap-2.5">
                      <p className="font-body text-label-md text-on-warning-container">
                        Signed in as <strong>{authProfile.email}</strong>. To connect this device, ask the clinic Admin (<code>abdullaharian247@gmail.com</code>) to add <strong>{authProfile.email}</strong> under <strong>Devices → Authorize Another Device</strong>, then tap <strong>Check access</strong> (or paste the invite code if given).
                      </p>
                      <div className="flex gap-2 flex-wrap">
                        <input
                          type="text"
                          value={claimCode}
                          onChange={(e) => setClaimCode(e.target.value)}
                          placeholder="Invite code (if any)"
                          aria-label="Optional invite code"
                          className="flex-1 min-w-[150px] min-h-10 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-label-md"
                        />
                        <button
                          type="button"
                          onClick={() => void onSignIn(claimCode || undefined)}
                          className="min-h-10 px-4 rounded-full bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                        >
                          {claimCode.trim() ? 'Verify code' : 'Check access'}
                        </button>
                      </div>
                    </div>
                  )}

                  {authProfile.authorized && authProfile.role === 'admin' && (
                    <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-3">
                      <h3 className="font-label text-label-md text-primary">
                        Authorize Another Device (e.g. Father&apos;s Mobile)
                      </h3>
                      <form onSubmit={handleInviteSubmit} className="flex flex-col gap-2.5">
                        <input
                          type="email"
                          required
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="Google email address (e.g., father@gmail.com)"
                          className="w-full min-h-11 px-3 bg-surface-container-lowest border border-outline-variant rounded-md font-body text-label-md"
                        />
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <select
                              value={inviteRole}
                              onChange={(e) =>
                                setInviteRole(e.target.value as Exclude<ClinicRole, 'admin'>)
                              }
                              aria-label="Staff role"
                              className="w-full min-h-11 pl-3 pr-11 appearance-none bg-surface-container-lowest border border-outline-variant rounded-md font-body text-label-md text-on-surface cursor-pointer focus:border-primary focus:outline-none"
                            >
                              <option value="doctor">Doctor (Patients, Visits, Stock &amp; POS)</option>
                              <option value="staff">Staff (POS, Purchases &amp; Stock only)</option>
                            </select>
                            <ChevronDown
                              className="w-[18px] h-[18px] text-[#233329] pointer-events-none absolute right-4 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={!isOnline || accessLoading}
                            className="min-h-11 px-4 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-45 interactive-lift cursor-pointer"
                          >
                            Authorize
                          </button>
                        </div>
                      </form>

                      {latestInviteId && (
                        <p className="px-3 py-2 rounded-sm bg-success-container text-on-success-container text-label-sm">
                          Authorized! Invite code: <strong>{latestInviteId}</strong> (or simply sign in with that Google email on the mobile device).
                        </p>
                      )}
                      {accessError && (
                        <p className="px-3 py-2 rounded-sm bg-error-container text-on-error-container text-label-sm">
                          {accessError}
                        </p>
                      )}

                      {members.length > 0 && (
                        <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant">
                          <span className="font-label text-label-sm text-on-surface-variant">
                            Authorized accounts ({members.length})
                          </span>
                          {members.map((m) => (
                            <div
                              key={m.uid}
                              className="flex items-center justify-between gap-2 text-label-sm bg-surface-container-lowest px-3 py-2 rounded-md border border-outline-variant"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-on-surface truncate">
                                  {m.displayName} ({m.role})
                                </p>
                                <p className="text-on-surface-variant truncate">{m.email}</p>
                              </div>
                              {m.uid !== authProfile.uid && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await removeClinicMember(clinicId, m.uid);
                                    await refreshAccessList();
                                  }}
                                  className="text-error font-label cursor-pointer shrink-0"
                                >
                                  Revoke
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {invites.length > 0 && (
                        <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant">
                          <span className="font-label text-label-sm text-on-surface-variant">
                            Pending invites ({invites.length})
                          </span>
                          {invites.map((inv) => (
                            <div
                              key={inv.id}
                              className="flex items-center justify-between gap-2 text-label-sm bg-surface-container-lowest px-3 py-2 rounded-md border border-outline-variant"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-on-surface truncate">
                                  {inv.email} ({inv.role})
                                </p>
                                <p className="text-on-surface-variant tabular-nums">Code: {inv.id}</p>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  await revokeClinicInvite(clinicId, inv.id);
                                  await refreshAccessList();
                                }}
                                className="text-error font-label cursor-pointer shrink-0"
                              >
                                Cancel
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </motion.div>
          )}
          </AnimatePresence>
        </div>
    </ModalSheet>
  );
};
