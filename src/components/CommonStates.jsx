import React from 'react';
import { Loader2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading...' }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 48,
        gap: 12,
        color: '#B0B0B0',
      }}
    >
      <Loader2 size={28} className="text-green" style={{ animation: 'spin 0.9s linear infinite' }} />
      <span style={{ fontSize: 14 }}>{label}</span>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div
      style={{
        padding: '44px 20px',
        textAlign: 'center',
        border: '1px dashed #333333',
        borderRadius: 12,
        background: '#161616',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
      }}
    >
      {Icon && (
        <div className="stat-icon" style={{ width: 46, height: 46 }}>
          <Icon size={22} />
        </div>
      )}
      <div style={{ fontWeight: 700, fontSize: 16 }}>{title}</div>
      {description && (
        <div className="text-secondary" style={{ fontSize: 13.5, maxWidth: 420 }}>
          {description}
        </div>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
