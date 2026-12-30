import React, { useEffect, useState } from 'react';
import { Database, RotateCcw, Save, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useStore } from '../contexts/StoreContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { dataService } from '../services/dataService.js';
import { demoActions } from '../services/demoStore.js';
import { CURRENCIES } from '../utils/constants.js';

export default function SettingsPage() {
  const { user, firebaseMode } = useAuth();
  const { settings } = useStore();
  const { notify, confirm } = useToast();

  const [form, setForm] = useState(settings);
  const [gstSlabsInput, setGstSlabsInput] = useState((settings.gstRates || [0, 5, 12, 18]).join(', '));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
    setGstSlabsInput((settings.gstRates || [0, 5, 12, 18]).join(', '));
  }, [settings]);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 350 * 1024) {
      notify('Logo must be under 350 KB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((prev) => ({ ...prev, shopLogo: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const parsedRates = gstSlabsInput
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100);

    if (parsedRates.length === 0) {
      notify('Provide at least one valid GST slab rate (e.g. 0, 5, 12, 18).', 'error');
      return;
    }

    setSaving(true);
    try {
      await dataService.saveSettings({
        ...form,
        defaultGstRate: Number(form.defaultGstRate) || 0,
        lowStockThreshold: Math.max(1, Math.round(Number(form.lowStockThreshold) || 5)),
        nextInvoiceNumber: Math.max(1, Math.round(Number(form.nextInvoiceNumber) || 1001)),
        gstRates: parsedRates,
      });
      notify('Store settings saved.', 'success');
    } catch (err) {
      notify(err.message || 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSeed = async () => {
    const ok = await confirm({
      title: 'Seed Sample Clothing Data',
      message: 'Add sample clothing products, suppliers, customers, and starter bills without overwriting existing IDs?',
      confirmText: 'Seed Sample Data',
    });
    if (!ok) return;
    try {
      await dataService.seedSampleStoreData(user);
      notify('Sample store data added.', 'success');
    } catch (err) {
      notify(err.message || 'Failed to seed data.', 'error');
    }
  };

  const handleResetDemo = async () => {
    const ok = await confirm({
      title: 'Reset Local Demo Store',
      message: 'This resets all local demo sales, products, and settings back to initial sample state.',
      confirmText: 'Reset Demo Store',
      danger: true,
    });
    if (!ok) return;
    demoActions.resetDemoStore();
    notify('Local demo store reset.', 'info');
  };

  return (
    <div className="grid" style={{ gap: 18 }}>
      <form onSubmit={handleSave} className="card grid" style={{ gap: 16 }}>
        <div className="card-header">
          <h2 className="card-title">
            <SettingsIcon size={18} className="text-green" />
            Store, GST & Invoice Configuration
          </h2>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        <div className="grid grid-3">
          <div className="form-group">
            <label className="form-label">Shop Name</label>
            <input
              className="input"
              required
              value={form.shopName || ''}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Contact Number</label>
            <input
              className="input"
              value={form.contactNumber || ''}
              onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">GSTIN</label>
            <input
              className="input mono"
              value={form.gstin || ''}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-2">
          <div className="form-group">
            <label className="form-label">Shop Address</label>
            <input
              className="input"
              value={form.shopAddress || ''}
              onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Shop Logo (Upload or URL)</label>
            <div className="flex items-center gap-2">
              <input
                type="file"
                accept="image/*"
                className="input"
                onChange={handleLogoUpload}
              />
              {form.shopLogo && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setForm({ ...form, shopLogo: '' })}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-4">
          <div className="form-group">
            <label className="form-label">Currency</label>
            <select
              className="select"
              value={form.currencyCode || 'INR'}
              onChange={(e) => {
                const chosen = CURRENCIES.find((c) => c.code === e.target.value);
                setForm({
                  ...form,
                  currencyCode: chosen.code,
                  currencySymbol: chosen.symbol,
                });
              }}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Default GST Rate (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              className="input"
              value={form.defaultGstRate ?? 5}
              onChange={(e) => setForm({ ...form, defaultGstRate: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Available GST Slabs (%)</label>
            <input
              className="input mono"
              value={gstSlabsInput}
              onChange={(e) => setGstSlabsInput(e.target.value)}
              placeholder="0, 5, 12, 18"
            />
          </div>

          <div className="form-group">
            <label className="form-label">Default Low-Stock Alert</label>
            <input
              type="number"
              min="1"
              className="input"
              value={form.lowStockThreshold ?? 5}
              onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-3">
          <div className="form-group">
            <label className="form-label">Invoice Prefix</label>
            <input
              className="input mono"
              value={form.invoicePrefix || 'ZB-'}
              onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Next Invoice Number</label>
            <input
              type="number"
              min="1"
              className="input mono"
              value={form.nextInvoiceNumber ?? 1001}
              onChange={(e) => setForm({ ...form, nextInvoiceNumber: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Default Print Layout</label>
            <select
              className="select"
              value={form.defaultPrintLayout || 'thermal'}
              onChange={(e) => setForm({ ...form, defaultPrintLayout: e.target.value })}
            >
              <option value="thermal">80mm Thermal Printer Layout</option>
              <option value="a4">A4 GST Tax Invoice Layout</option>
            </select>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Invoice Footer Note</label>
          <textarea
            className="textarea"
            rows={2}
            value={form.invoiceFooter || ''}
            onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
          />
        </div>
      </form>

      {/* Demo Data Management */}
      <div className="card flex items-center justify-between wrap gap-3">
        <div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Demonstration & Sample Data Tools</div>
          <div className="text-secondary" style={{ fontSize: 13 }}>
            Populate sample clothing inventory, suppliers, and bills for demonstration or testing.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary" onClick={handleSeed}>
            <Database size={16} className="text-green" />
            Seed Sample Data
          </button>
          {!firebaseMode && (
            <button type="button" className="btn btn-danger" onClick={handleResetDemo}>
              <RotateCcw size={16} />
              Reset Demo Store
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
