import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useShop } from '../context/ShopContext';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  maxWidth?: string;
  className?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  title,
  maxWidth = 'max-w-lg',
  className = '',
}) => {
  const { tt } = useShop();
  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Lock body scroll while open
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-x-hidden overflow-y-auto"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-modal="true"
      role="dialog"
    >
      <div
        className={`bg-white rounded-3xl !w-[calc(100vw-1.5rem)] !max-w-[calc(100vw-1.5rem)] min-w-0 [&_*]:min-w-0 [&_*]:max-w-full [&_.grid]:grid-cols-1 sm:[&_.grid]:grid-cols-2 max-h-[90vh] overflow-x-hidden overflow-y-auto shadow-2xl animate-in fade-in zoom-in-95 duration-150 my-auto ${className}`}
        style={{ width: 'min(32rem, calc(100vw - 1.5rem))', maxWidth: 'min(32rem, calc(100vw - 1.5rem))' }}
        onClick={e => e.stopPropagation()}
      >
        {title && (
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 pt-4 pb-3 bg-white/95 backdrop-blur-xs border-b border-gray-100">
            <h2 className="text-sm sm:text-base font-black text-gray-900 leading-tight">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={tt('Funga', 'Close')}
              className="shrink-0 w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-lg leading-none"
            >
              ×
            </button>
          </div>
        )}
        <div className={title ? 'p-5' : ''}>{children}</div>
      </div>
    </div>,
    document.body
  );
};
