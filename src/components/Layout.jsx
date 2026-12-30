import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useStore } from '../contexts/StoreContext.jsx';
import { ROLE_LABELS } from '../utils/constants.js';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', perm: 'dashboard', icon: LayoutDashboard },
  { to: '/pos', label: 'Billing / POS', perm: 'pos', icon: ShoppingCart },
  { to: '/products', label: 'Products', perm: 'products', icon: Package },
  { to: '/inventory', label: 'Inventory', perm: 'inventory', icon: Boxes },
  { to: '/customers', label: 'Customers', perm: 'customers', icon: Users },
  { to: '/suppliers', label: 'Suppliers & Purchases', perm: 'suppliers', icon: Truck },
  { to: '/returns', label: 'Returns & Exchanges', perm: 'returns', icon: ArrowLeftRight },
  { to: '/reports', label: 'Reports', perm: 'reports', icon: BarChart3 },
  { to: '/history', label: 'Billing History', perm: 'billing_history', icon: History },
  { to: '/users', label: 'Staff & Roles', perm: 'users', icon: UserCog },
  { to: '/settings', label: 'Settings', perm: 'settings', icon: Settings },
];

export default function Layout({ children }) {
  const { user, logout, hasPermission, firebaseMode } = useAuth();
  const { settings } = useStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  const visibleItems = NAV_ITEMS.filter((item) => hasPermission(item.perm));
  const currentTitle =
    visibleItems.find((item) => location.pathname.startsWith(item.to))?.label || 'ZEE BILLING';

  return (
    <div className="app-shell">
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">Z</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="brand-title">ZEE BILLING</div>
            <div className="brand-subtitle">
              {settings?.shopName && settings.shopName !== 'ZEE BILLING'
                ? settings.shopName
                : 'Clothing POS'}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn mobile-menu-btn"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Primary Navigation">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div
            style={{
              background: '#1C1C1C',
              border: '1px solid #2d2d2d',
              borderRadius: 10,
              padding: '10px 12px',
            }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>{user?.name}</div>
            <div className="text-secondary" style={{ fontSize: 11.5, marginBottom: 6 }}>
              {user?.email}
            </div>
            <span className="badge badge-green">{ROLE_LABELS[user?.role] || user?.role}</span>
          </div>

          <button type="button" className="btn btn-secondary w-full" onClick={logout}>
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <h1 className="topbar-title">{currentTitle}</h1>
          </div>

          <div className="topbar-right">
            <span className={`badge ${firebaseMode ? 'badge-green' : 'badge-warning'}`}>
              {firebaseMode ? 'Firebase Live' : 'Local Demo Mode'}
            </span>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
