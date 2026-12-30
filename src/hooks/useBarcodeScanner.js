import { useEffect, useRef } from 'react';

/**
 * Global USB / Bluetooth keyboard-wedge barcode scanner listener.
 * Detects rapid character bursts (< 60ms/keystroke) ending with Enter when not actively
 * typing in an input/textarea, so cashiers can scan anytime on POS/Inventory screens.
 */
export function useBarcodeScanner({ enabled = true, onScan }) {
  const bufferRef = useRef('');
  const lastKeyAtRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return undefined;

    const handleKeyDown = (e) => {
      const target = e.target;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;

      // Do not intercept normal user typing inside form fields
      if (isEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      if (now - lastKeyAtRef.current > 80) {
        bufferRef.current = '';
      }
      lastKeyAtRef.current = now;

      if (e.key === 'Enter') {
        const code = bufferRef.current.trim();
        bufferRef.current = '';
        if (code.length >= 4) {
          e.preventDefault();
          onScanRef.current?.(code, 'keyboard_wedge');
        }
        return;
      }

      if (e.key.length === 1) {
        bufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}
