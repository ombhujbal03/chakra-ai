import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface SlideOverDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: string;
  widthClass?: string;
  children: React.ReactNode;
}

export const SlideOverDrawer: React.FC<SlideOverDrawerProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  badge,
  widthClass = 'max-w-2xl',
  children
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const drawerMarkup = (
    <div className="fixed inset-0 z-[1000] overflow-hidden">
      {/* Soft Backdrop Blur */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-[1000] bg-slate-900/35 backdrop-blur-xs transition-opacity"
      />

      <div className="fixed top-0 right-0 h-full z-[1010] flex max-w-full pl-10">
        <div
          className={`w-screen ${widthClass} h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col transition-transform duration-300 ease-out`}
        >
          {/* Drawer Header */}
          <div className="px-6 py-5 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                  {title}
                </h3>
                {badge && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#F0F9FF] text-[#0284C7] border border-[#BAE6FD]">
                    {badge}
                  </span>
                )}
              </div>
              {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
              aria-label="Close drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Drawer Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-6 pb-6 space-y-6 bg-[#F8FAFC]">
            {children}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(drawerMarkup, document.body);
  }
  return drawerMarkup;
};
