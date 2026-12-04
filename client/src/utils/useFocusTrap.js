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

// Global stack of active modal traps so nested dialogs (e.g., HowToPlayModal over LobbyVoteModal)
// route Escape and Tab strictly to the topmost open modal.
const activeTrapStack = [];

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

    const trapToken = Symbol('focus-trap');
    activeTrapStack.push(trapToken);

    prevFocusRef.current = document.activeElement;
    const container = containerRef.current;

    const focusTimer = setTimeout(() => {
      const targetContainer = containerRef.current;
      if (!targetContainer) return;
      if (activeTrapStack[activeTrapStack.length - 1] !== trapToken) return;
      const focusables = getVisibleFocusable(targetContainer);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        targetContainer.setAttribute('tabindex', '-1');
        targetContainer.focus();
      }
    }, 0);

    const handleKeyDown = (e) => {
      // Only the topmost active modal handles Escape / Tab
      if (activeTrapStack[activeTrapStack.length - 1] !== trapToken) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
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
      const idx = activeTrapStack.lastIndexOf(trapToken);
      if (idx !== -1) activeTrapStack.splice(idx, 1);

      if (container && prevFocusRef.current && typeof prevFocusRef.current.focus === 'function') {
        try {
          const target = prevFocusRef.current.isConnected
            ? prevFocusRef.current
            : (document.querySelector('[role="tabpanel"]:not([hidden])') || document.getElementById('main-content'));
          if (target && !target.hasAttribute('tabindex') && target.getAttribute('role') === 'tabpanel') target.setAttribute('tabindex', '-1');
          target?.focus();
        } catch {
          // ignore if previous node was unmounted
        }
      }
    };
  }, [isOpen, containerRef]);
}
