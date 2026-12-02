import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

function getVisibleFocusable(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute('hidden')) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

/**
 * Traps keyboard focus inside a modal container, handles Escape on window,
 * and restores focus to the previously focused element when closed.
 */
export function useFocusTrap(isOpen, containerRef, onClose) {
  const prevFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;

    prevFocusRef.current = document.activeElement;
    const container = containerRef.current;

    const focusTimer = setTimeout(() => {
      const targetContainer = containerRef.current;
      if (!targetContainer) return;
      const focusables = getVisibleFocusable(targetContainer);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        targetContainer.setAttribute('tabindex', '-1');
        targetContainer.focus();
      }
    }, 0);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (typeof onCloseRef.current === 'function') {
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab') {
        const targetContainer = containerRef.current;
        if (!targetContainer) return;
        const focusables = getVisibleFocusable(targetContainer);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (!targetContainer.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (container && prevFocusRef.current && typeof prevFocusRef.current.focus === 'function') {
        try {
          prevFocusRef.current.focus();
        } catch {
          // ignore if previous node was unmounted
        }
      }
    };
  }, [isOpen, containerRef]);
}

export default useFocusTrap;
