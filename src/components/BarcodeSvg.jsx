import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

export default function BarcodeSvg({ value, height = 42, width = 1.6, displayValue = true }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      const clean = String(value).trim();
      const isEan13 = /^\d{12,13}$/.test(clean);
      JsBarcode(svgRef.current, clean, {
        format: isEan13 ? 'EAN13' : 'CODE128',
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
        JsBarcode(svgRef.current, String(value), {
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
        // Ignore invalid barcode render
      }
    }
  }, [value, height, width, displayValue]);

  if (!value) return null;
  return (
    <div style={{ background: '#ffffff', padding: '4px 6px', borderRadius: 6, display: 'inline-block' }}>
      <svg ref={svgRef} />
    </div>
  );
}
