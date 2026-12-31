import React from 'react';
import { motion } from 'framer-motion';
import { Package, ReceiptText, Users } from 'lucide-react';
import { ActiveTab } from '../types/clinic';
import { NAV_SPRING } from './MotionPrimitives';

interface BottomDockProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({ activeTab, onSelectTab }) => {
  const items: {
    id: ActiveTab;
    label: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
  }[] = [
    { id: 'stock', label: 'Stock', Icon: Package },
    { id: 'pos', label: 'POS', Icon: ReceiptText },
    { id: 'patients', label: 'Patients', Icon: Users },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-4 inset-x-0 z-20 max-w-md mx-auto px-4 pointer-events-none print:hidden"
    >
      <div className="bg-surface-container-lowest/95 backdrop-blur-md border border-outline-variant rounded-full shadow-dock p-1 pointer-events-auto">
        <div className="relative grid grid-cols-3">
          {items.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <motion.button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                whileTap={{ scale: 0.97 }}
                aria-current={active ? 'page' : undefined}
                className={`relative z-10 min-h-12 rounded-full flex items-center justify-center gap-1.5 transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 px-2 ${
                  active
                    ? 'text-on-primary'
                    : 'text-[#233329]/80 hover:text-on-surface'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeNavPill"
                    transition={NAV_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-primary shadow-sm -z-10"
                  />
                )}
                <motion.span
                  animate={active ? { y: [0, -3, 0] } : { y: 0 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-flex items-center justify-center"
                >
                  <Icon
                    className="w-[18px] h-[18px]"
                    strokeWidth={active ? 2.25 : 2}
                    aria-hidden={true}
                  />
                </motion.span>
                <span className="font-label text-label-md">{label}</span>
              </motion.button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
