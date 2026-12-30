export const CATEGORIES = ['Men', 'Women', 'Kids', 'Accessories'];

export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export const PAYMENT_METHODS = ['Cash', 'UPI', 'Card'];

export const RETURN_CONDITIONS = ['Resellable', 'Damaged', 'Defective'];

export const DEFAULT_GST_RATES = [0, 5, 12, 18];

export const ROLES = {
  ADMIN: 'admin',
  STAFF: 'staff',
  CASHIER: 'cashier',
};

export const ROLE_LABELS = {
  admin: 'Admin',
  staff: 'Staff',
  cashier: 'Cashier',
};

export const CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee (₹)' },
  { code: 'USD', symbol: '$', name: 'US Dollar ($)' },
  { code: 'EUR', symbol: '€', name: 'Euro (€)' },
  { code: 'GBP', symbol: '£', name: 'British Pound (£)' },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham (AED)' },
];

export const ROLE_PERMISSIONS = {
  admin: [
    'dashboard',
    'pos',
    'products',
    'inventory',
    'customers',
    'suppliers',
    'returns',
    'reports',
    'users',
    'settings',
  ],
  staff: [
    'pos',
    'products',
    'inventory',
    'customers',
    'suppliers',
    'returns',
    'reports',
  ],
  cashier: ['pos', 'customers', 'billing_history'],
};

export const DEFAULT_SETTINGS = {
  shopName: 'ZEE BILLING',
  shopLogo: '',
  shopAddress: '124 Fashion Avenue, Retail Plaza, Bengaluru 560001',
  contactNumber: '+91 98765 43210',
  gstin: '29AABCU9603R1ZM',
  currencyCode: 'INR',
  currencySymbol: '₹',
  defaultGstRate: 5,
  gstRates: [0, 5, 12, 18],
  lowStockThreshold: 5,
  invoicePrefix: 'ZB-',
  nextInvoiceNumber: 1001,
  invoiceFooter: 'Thank you for shopping with ZEE BILLING! Exchange within 7 days with original tag & invoice.',
  defaultPrintLayout: 'thermal', // 'thermal' | 'a4'
};
