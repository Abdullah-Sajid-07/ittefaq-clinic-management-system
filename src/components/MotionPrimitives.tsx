import React, { useEffect, useRef } from 'react';
import { motion, useAnimationControls } from 'framer-motion';

export const NAV_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 32,
};

export const SHEET_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 30,
  mass: 0.9,
};

export const VIEW_TRANSITION = {
  duration: 0.24,
  ease: [0.16, 1, 0.3, 1] as const,
};

export const CARD_TRANSITION = {
  duration: 0.24,
  ease: [0.16, 1, 0.3, 1] as const,
};

/** 35ms stagger capped at 10 items (350ms max) so large registers stay snappy. */
export function getStaggerDelay(index: number): number {
  return Math.min(index, 10) * 0.035;
}

/**
 * Displays a numeric value (counts, currency, KPI totals) with tabular-nums
 * and a calm, brief scale pop whenever the value changes after initial mount.
 */
interface AnimatedNumberProps {
  value: number | string;
  children?: React.ReactNode;
  className?: string;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  children,
  className = '',
}) => {
  const controls = useAnimationControls();
  const prevRef = useRef<number | string>(value);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevRef.current = value;
      return;
    }
    if (prevRef.current !== value) {
      prevRef.current = value;
      void controls.start({
        scale: [1, 1.09, 1],
        transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
      });
    }
  }, [value, controls]);

  return (
    <motion.span
      animate={controls}
      className={`inline-block tabular-nums origin-center ${className}`}
    >
      {children ?? value}
    </motion.span>
  );
};

/**
 * Shared spring modal / bottom sheet overlay used across all clinic dialogs.
 * Slides up from the bottom on mobile and scales gently (0.96 -> 1) on desktop.
 */
interface ModalSheetProps {
  ariaLabel: string;
  onClose: () => void;
  maxWidthClass?: string;
  backdropClassName?: string;
  sheetClassName?: string;
  children: React.ReactNode;
}

export const ModalSheet: React.FC<ModalSheetProps> = ({
  ariaLabel,
  onClose,
  maxWidthClass = 'max-w-md',
  backdropClassName = '',
  sheetClassName = '',
  children,
}) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.18, ease: 'easeOut' }}
    className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-on-surface/40 backdrop-blur-[2px] p-0 sm:p-4 ${backdropClassName}`}
    onClick={onClose}
    role="dialog"
    aria-modal="true"
    aria-label={ariaLabel}
  >
    <motion.div
      initial={{ opacity: 0, y: 36, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 24, scale: 0.97 }}
      transition={SHEET_SPRING}
      className={`w-full ${maxWidthClass} bg-surface rounded-t-xl sm:rounded-xl border border-outline-variant shadow-dock max-h-[92vh] overflow-y-auto ${sheetClassName}`}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </motion.div>
  </motion.div>
);
