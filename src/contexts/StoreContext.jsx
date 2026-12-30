import React, { createContext, useContext, useEffect, useState } from 'react';
import { dataService } from '../services/dataService.js';
import { DEFAULT_SETTINGS } from '../utils/constants.js';
import { useAuth } from './AuthContext.jsx';

const StoreContext = createContext(null);

export function StoreProvider({ children }) {
  const { user, hasPermission } = useAuth();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [products, setProducts] = useState([]);
  const [variants, setVariants] = useState([]);
  const [sales, setSales] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [stockMovements, setStockMovements] = useState([]);
  const [returns, setReturns] = useState([]);
  const [users, setUsers] = useState([]);
  const [storeLoading, setStoreLoading] = useState(false);

  useEffect(() => {
    if (!user) {
      setProducts([]);
      setVariants([]);
      setSales([]);
      setCustomers([]);
      setSuppliers([]);
      setPurchases([]);
      setStockMovements([]);
      setReturns([]);
      setUsers([]);
      return undefined;
    }

    setStoreLoading(true);
    const unsubs = [];

    unsubs.push(dataService.subscribeSettings(setSettings));
    unsubs.push(
      dataService.subscribeProducts((rows) => {
        setProducts(rows);
        setStoreLoading(false);
      })
    );
    unsubs.push(dataService.subscribeVariants(setVariants));
    unsubs.push(dataService.subscribeSales(setSales, user));
    unsubs.push(dataService.subscribeCustomers(setCustomers));

    if (user.role === 'admin' || user.role === 'staff') {
      unsubs.push(dataService.subscribeSuppliers(setSuppliers));
      unsubs.push(dataService.subscribePurchases(setPurchases));
      unsubs.push(dataService.subscribeStockMovements(setStockMovements));
      unsubs.push(dataService.subscribeReturns(setReturns));
    }

    if (hasPermission('users')) {
      unsubs.push(dataService.subscribeUsers(setUsers));
    }

    return () => {
      unsubs.forEach((u) => typeof u === 'function' && u());
    };
  }, [user]);

  return (
    <StoreContext.Provider
      value={{
        settings,
        products,
        variants,
        sales,
        customers,
        suppliers,
        purchases,
        stockMovements,
        returns,
        users,
        storeLoading,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
