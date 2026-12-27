import React from 'react';
import { ActiveTab } from '../types/clinic';

interface BottomDockProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({ activeTab, onSelectTab }) => {
  const items: { id: ActiveTab; label: string; icon: string }[] = [
    { id: 'stock', label: 'Stock', icon: 'inventory_2' },
    { id: 'pos', label: 'POS', icon: 'point_of_sale' },
    { id: 'patients', label: 'Patients', icon: 'group' },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-4 inset-x-0 z-20 max-w-md mx-auto px-4 pointer-events-none print:hidden"
    >
      <div className="bg-surface-container-lowest border border-outline-variant rounded-full shadow-dock p-1 grid grid-cols-3 gap-1 pointer-events-auto">
        {items.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-12 rounded-full flex items-center justify-center gap-1.5 transition-all duration-state-change ease-state-change active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 px-2 ${
                active
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span
                className={`material-symbols-outlined text-title-md ${
                  active ? 'material-symbols-filled' : ''
                }`}
                aria-hidden="true"
              >
                {item.icon}
              </span>
              <span className="font-label text-label-md">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
