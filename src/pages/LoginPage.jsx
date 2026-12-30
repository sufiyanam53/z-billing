import React, { useState } from 'react';
import { AlertCircle, Lock, Mail, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';

export default function LoginPage() {
  const { login, loginDemoRole, authError, firebaseMode, demoMode } = useAuth();
  const { notify } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    if (firebaseMode && !password) {
      setError('Please enter your password.');
      return;
    }
    setSubmitting(true);
    try {
      const profile = await login(email, password);
      notify(`Welcome back, ${profile.name}!`, 'success');
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (role) => {
    setError('');
    setSubmitting(true);
    try {
      const profile = await loginDemoRole(role);
      notify(`Signed in as ${profile.name} (${profile.role})`, 'success');
    } catch (err) {
      setError(err.message || 'Demo sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || authError;

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="flex items-center gap-3 mb-4">
          <div className="brand-mark" style={{ width: 48, height: 48, fontSize: 22 }}>
            Z
          </div>
          <div>
            <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '0.07em' }}>
              ZEE BILLING
            </div>
            <div className="text-green" style={{ fontSize: 12.5, fontWeight: 600 }}>
              Clothing Retail Billing & Inventory POS
            </div>
          </div>
        </div>

        <div className="mb-4">
          <span className={`badge ${firebaseMode ? 'badge-green' : 'badge-warning'}`}>
            <ShieldCheck size={13} />
            {firebaseMode
              ? 'Connected to Firebase Auth & Cloud Firestore'
              : 'Local Demo Mode (Configure .env for Firebase)'}
          </span>
        </div>

        {displayError && (
          <div
            className="mb-4"
            style={{
              background: 'var(--danger-soft)',
              border: '1px solid rgba(255,82,82,0.4)',
              borderRadius: 10,
              padding: '10px 12px',
              display: 'flex',
              gap: 8,
              alignItems: 'flex-start',
              color: '#ff9e9e',
              fontSize: 13,
            }}
          >
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{displayError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid" style={{ gap: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              Email Address
            </label>
            <div className="input-icon-wrap">
              <Mail size={16} />
              <input
                id="login-email"
                type="email"
                className="input"
                placeholder="name@store.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <div className="input-icon-wrap">
              <Lock size={16} />
              <input
                id="login-password"
                type="password"
                className="input"
                placeholder={firebaseMode ? 'Enter password' : 'Any password in Local Demo Mode'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting}>
            {submitting ? 'Signing In...' : 'Sign In to ZEE BILLING'}
          </button>
        </form>

        {demoMode && (
          <div
            className="mt-4"
            style={{ borderTop: '1px solid var(--border-color)', paddingTop: 16 }}
          >
            <div className="text-secondary" style={{ fontSize: 12, marginBottom: 10 }}>
              Quick Role Access (Local Demo Mode — no Firebase credentials configured):
            </div>
            <div className="grid grid-3" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleDemoLogin('admin')}
                disabled={submitting}
              >
                <UserCheck size={14} className="text-green" />
                Admin
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleDemoLogin('staff')}
                disabled={submitting}
              >
                <UserCheck size={14} className="text-info" />
                Staff
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleDemoLogin('cashier')}
                disabled={submitting}
              >
                <UserCheck size={14} className="text-warning" />
                Cashier
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
