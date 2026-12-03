import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

let openModalCount = 0;
let previousBodyOverflow = '';

/**
 * Renders modal dialogs directly into document.body via a React Portal so
 * ancestor CSS transforms, filters, or stacking contexts never trap `position: fixed`.
 */
export const ModalPortal = ({
  isOpen = true,
  onClose,
  children,
  align = 'center', // 'center' | 'top' | 'column-top'
  backdropClassName = 'bg-black/60 backdrop-blur-md',
  containerClassName = 'p-4',
  closeOnBackdropClick = false,
  zIndexClass = 'z-50',
}) => {
  useEffect(() => {
    if (!isOpen) return;

    if (openModalCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const alignmentClasses =
    align === 'column-top'
      ? 'flex-col items-center justify-start'
      : align === 'top'
        ? 'items-start justify-center'
        : 'items-center justify-center';

  const handleBackdropClick = (e) => {
    if (closeOnBackdropClick && onClose && e.target === e.currentTarget) {
      onClose();
    }
  };

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} ${backdropClassName} overflow-y-auto overscroll-contain`}
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`min-h-full w-full flex ${alignmentClasses} ${containerClassName}`}
        onClick={handleBackdropClick}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};
