# ZEE BILLING — Clothing Retail POS & Inventory Management

A modern black-and-green clothing retail billing, POS, inventory, supplier purchase, returns/exchanges, and reporting web application built with **React + Vite** and **Firebase (Authentication + Cloud Firestore)**, ready for **GitHub** and **Cloudflare Pages**.

---

## Features

- **Role-Based Access Control (RBAC)**:
  - **Admin**: Full access to Dashboard, POS, Products, Inventory, Customers, Suppliers & Purchases, Returns & Exchanges, Reports, Staff & Roles, and Settings.
  - **Staff**: Products, Inventory, Suppliers & Purchases, POS Billing, Customers, Returns & Exchanges, and Reports.
  - **Cashier**: POS Billing, Customers, and Permitted Billing History.
- **Product & Variant Management**: Separate stock tracking per Size (`XS`–`XXL`) and Color combination, Categories (`Men`, `Women`, `Kids`, `Accessories`), unique EAN-13 & Code 128 barcode generation with duplicate protection, downloadable PNG/PDF labels, bulk label printing, and live camera + USB/Bluetooth barcode scanning (`F2` search, `F3` camera scan, `F9` complete sale).
- **Fast POS Billing**:
  - Prevents overselling (UI validation + atomic Firestore transactions).
  - Integer minor-unit currency arithmetic (paise/cents) with documented calculation order:
    1. `Line Gross = Unit Selling Price × Quantity`
    2. `Line Item Discount` (`%` or flat, clamped)
    3. `Bill Discount` (`%` or flat, allocated proportionally across lines using largest-remainder method)
    4. `Line Taxable Amount = Line After Item Discount − Allocated Bill Discount`
    5. `Line GST = round(Line Taxable Amount × GST Rate / 100)`
    6. `Grand Total = sum(Line Taxable Amount + Line GST)`
  - Cash, UPI, and Card tender recording (tracking tender type only; no online payment gateway is invoked).
  - **80mm Thermal** & **A4 Tax Invoice** printing and PDF download.
- **Inventory, Suppliers & Purchases**: Stock entry/adjustments with mandatory reason & date, low-stock & out-of-stock alerts, immutable stock movement audit log, and supplier purchase invoices that automatically increment stock.
- **Returns & Exchanges**: Search by original invoice number, full/partial returns, prevents returning more units than sold, size/color exchange price differences, and stock restoration only for `Resellable` condition items.
- **Reports & Exports**: Daily, Weekly, Monthly, and Custom Date Range reports, Product-wise, Category-wise, Payment Method, Inventory Valuation, and Gross Profit (using purchase cost recorded at time of sale) with **Excel (`.xlsx`)** and **PDF** export.

---

## Local Installation

```bash
npm install
npm run dev
```

Run automated tests:

```bash
npm test
```

Build for production:

```bash
npm run build
```

---

## Firebase Configuration (Production Setup)

1. Create a project in [Firebase Console](https://console.firebase.google.com/).
2. Enable **Authentication → Email/Password**.
3. Enable **Cloud Firestore**.
4. Copy `.env.example` to `.env` and fill in your Firebase Web App config:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   ```
5. Deploy Firestore security rules & composite indexes:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
   *(Files included: `firestore.rules` and `firestore.indexes.json`)*
6. **Bootstrap your first Admin user**:
   - In Firebase Console → Authentication, create an initial Admin user (e.g., `admin@yourstore.com`).
   - In Firestore Database → create collection `users` and document with ID = `<that user's UID>`:
     ```json
     {
       "id": "<UID>",
       "name": "Store Admin",
       "email": "admin@yourstore.com",
       "role": "admin",
       "active": true,
       "createdAt": "2026-01-01T00:00:00.000Z"
     }
     ```
   - Sign in on the ZEE BILLING login page. Once logged in as Admin, you can create Staff and Cashier accounts directly from **Staff & Roles** and optionally seed sample data from **Settings** or **Dashboard**.

> **Local Demo Mode**: When `.env` Firebase credentials are not configured (`VITE_ENABLE_LOCAL_DEMO=true`), ZEE BILLING runs in an offline browser `localStorage` demo mode with quick-login buttons for Admin, Staff, and Cashier so every workflow can be tested immediately.

---

## GitHub & Cloudflare Pages Deployment

1. Commit and push to GitHub:
   ```bash
   git add .
   git commit -m "Build ZEE BILLING retail POS application"
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**:
   - Select your GitHub repository.
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Environment variables**: Add all `VITE_FIREBASE_*` keys from `.env` (and set `VITE_ENABLE_LOCAL_DEMO=false` for production).
   - `public/_redirects` is already included (`/* /index.html 200`) for client-side React Router SPA routing.
