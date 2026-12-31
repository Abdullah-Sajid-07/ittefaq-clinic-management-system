import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Cloud,
  CloudCheck,
  CloudOff,
  CloudUpload,
  DatabaseBackup,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { CachedAuthProfile, SyncQueueItem } from '../types/clinic';
import { ModalSheet } from './MotionPrimitives';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaSyncBarProps {
  isOnline: boolean;
  isSyncing: boolean;
  syncQueue: SyncQueueItem[];
  conflictCount: number;
  authProfile: CachedAuthProfile | null;
  onOpenSyncCenter: () => void;
  onQuickSync: () => void;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

function isIosBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    /iphone|ipad|ipod/i.test(window.navigator.userAgent) &&
    !isStandaloneMode()
  );
}

export const PwaSyncBar: React.FC<PwaSyncBarProps> = ({
  isOnline,
  isSyncing,
  syncQueue,
  conflictCount,
  authProfile,
  onOpenSyncCenter,
  onQuickSync,
}) => {
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(isStandaloneMode);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const pendingCount = syncQueue.filter((q) => q.status === 'pending').length;
  const failedCount = syncQueue.filter((q) => q.status === 'failed').length;

  let statusText = 'Offline · Saved locally';
  let statusTone =
    'bg-warning-container text-on-warning-container border-warning/35';
  let StatusIcon: React.ComponentType<{
    className?: string;
    strokeWidth?: number;
    'aria-hidden'?: boolean;
  }> = CloudOff;

  if (isSyncing) {
    statusText = pendingCount > 0 ? `Syncing (${pendingCount} left)...` : 'Syncing...';
    statusTone = 'bg-primary-container text-[#233329] border-primary/30';
    StatusIcon = RefreshCw;
  } else if (failedCount > 0) {
    statusText = `${failedCount} failed · Local safe`;
    statusTone = 'bg-error-container text-on-error-container border-error/35';
    StatusIcon = AlertTriangle;
  } else if (pendingCount > 0) {
    statusText = isOnline
      ? `${pendingCount} pending sync`
      : `Offline · ${pendingCount} queued`;
    statusTone =
      'bg-warning-container text-on-warning-container border-warning/35';
    StatusIcon = isOnline ? CloudUpload : CloudOff;
  } else if (isOnline && authProfile?.authorized) {
    statusText = 'Synced';
    statusTone =
      'bg-success-container text-on-success-container border-success/35';
    StatusIcon = CloudCheck;
  } else if (isOnline) {
    statusText = 'Online · Local mode';
    statusTone =
      'bg-surface-container-low text-[#233329] border-outline-variant hover:border-primary/35';
    StatusIcon = Cloud;
  }

  const handleInstallClick = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
      }
      return;
    }
    if (isIosBrowser()) {
      setShowIosGuide(true);
    }
  };

  const canShowInstall = !isInstalled && (Boolean(installPrompt) || isIosBrowser());

  return (
    <div
      aria-label="Clinic connection and backup"
      className="w-full max-w-md lg:max-w-5xl mx-auto px-4 pt-3 print:hidden"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <motion.button
            type="button"
            onClick={onOpenSyncCenter}
            data-testid="sync-status-trigger"
            whileTap={{ scale: 0.97 }}
            className={`inline-flex items-center gap-1.5 sm:gap-2 min-h-11 px-3.5 sm:px-4 rounded-full border font-label text-[14px] sm:text-[15px] leading-5 font-semibold transition-colors cursor-pointer whitespace-nowrap ${statusTone}`}
          >
            <StatusIcon
              className={`w-[18px] h-[18px] shrink-0 ${
                isSyncing ? 'animate-spin' : ''
              }`}
              strokeWidth={2}
              aria-hidden={true}
            />
            <span className="tabular-nums">{statusText}</span>
            {conflictCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-warning text-on-warning text-[12px] leading-none tabular-nums">
                {conflictCount}
              </span>
            )}
          </motion.button>

          {isOnline &&
            authProfile?.authorized &&
            (pendingCount > 0 || failedCount > 0) &&
            !isSyncing && (
              <motion.button
                type="button"
                onClick={onQuickSync}
                whileTap={{ scale: 0.97 }}
                className="inline-flex items-center gap-1.5 min-h-11 px-3.5 sm:px-4 rounded-full bg-primary text-on-primary font-label text-[14px] sm:text-[15px] leading-5 font-semibold hover:bg-on-primary-container transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-[18px] h-[18px] shrink-0" strokeWidth={2} aria-hidden={true} />
                <span>Sync now</span>
              </motion.button>
            )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canShowInstall && (
            <motion.button
              type="button"
              onClick={handleInstallClick}
              whileTap={{ scale: 0.97 }}
              className="inline-flex items-center gap-1.5 sm:gap-2 min-h-11 px-3.5 sm:px-4 rounded-full bg-primary text-on-primary font-label text-[14px] sm:text-[15px] leading-5 font-semibold hover:bg-on-primary-container transition-colors cursor-pointer whitespace-nowrap"
            >
              <Smartphone className="w-[18px] h-[18px] shrink-0" strokeWidth={2} aria-hidden={true} />
              <span>Install app</span>
            </motion.button>
          )}

          <motion.button
            type="button"
            onClick={onOpenSyncCenter}
            aria-label="Open sync, backup, and account settings"
            whileTap={{ scale: 0.97 }}
            className="inline-flex items-center gap-1.5 sm:gap-2 min-h-11 px-3.5 sm:px-4 rounded-full bg-surface-container-lowest border border-outline-variant text-[#233329] hover:border-primary/40 hover:text-primary font-label text-[14px] sm:text-[15px] leading-5 font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-card"
          >
            <DatabaseBackup className="w-[18px] h-[18px] shrink-0" strokeWidth={2} aria-hidden={true} />
            <span>{authProfile?.authorized ? 'Sync & Backup' : 'Backup / Sync'}</span>
          </motion.button>
        </div>
      </div>

      <AnimatePresence>
      {showIosGuide && (
        <ModalSheet
          ariaLabel="Install app instructions"
          maxWidthClass="max-w-sm"
          onClose={() => setShowIosGuide(false)}
          sheetClassName="p-5 flex flex-col gap-3"
        >
            <h2 className="font-headline text-title-lg text-primary">
              Install Ittefaq Homeo
            </h2>
            <p className="font-body text-body-md text-[#233329]">
              In Safari, tap the <strong>Share</strong> icon and select{' '}
              <strong>Add to Home Screen</strong> to use the clinic app offline.
            </p>
            <motion.button
              type="button"
              onClick={() => setShowIosGuide(false)}
              whileTap={{ scale: 0.97 }}
              className="min-h-11 rounded-full bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-container transition-colors cursor-pointer"
            >
              Got it
            </motion.button>
        </ModalSheet>
      )}
      </AnimatePresence>
    </div>
  );
};
