import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { detectBarcodeFormat } from '../utils/barcode.js';

export default function BarcodeSvg({
  value,
  format = 'AUTO',
  height = 46,
  width = 1.7,
  displayValue = true,
}) {
  const svgRef = useRef(null);
  const [resolvedFormat, setResolvedFormat] = useState('CODE128');

  useEffect(() => {
    if (!svgRef.current || !value) return;
    const clean = String(value).trim();
    const detected = detectBarcodeFormat(clean, format) || 'CODE128';
    setResolvedFormat(detected);
    try {
      JsBarcode(svgRef.current, clean, {
        format: detected,
        lineColor: '#111111',
        background: '#ffffff',
        width,
        height,
        displayValue,
        fontSize: 12,
        margin: 6,
      });
    } catch {
      try {
        setResolvedFormat('CODE128');
        JsBarcode(svgRef.current, clean, {
          format: 'CODE128',
          lineColor: '#111111',
          background: '#ffffff',
          width,
          height,
          displayValue,
          fontSize: 12,
          margin: 6,
        });
      } catch {
        // Ignore invalid render
      }
    }
  }, [value, format, height, width, displayValue]);

  if (!value) return null;
  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <div style={{ background: '#ffffff', padding: '4px 8px', borderRadius: 6, display: 'inline-block' }}>
        <svg ref={svgRef} />
      </div>
      <span className="mono text-muted" style={{ fontSize: 10 }}>
        {resolvedFormat}
      </span>
    </div>
  );
}
