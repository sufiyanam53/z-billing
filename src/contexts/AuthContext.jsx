import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut as fbSignOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured, isLocalDemoEnabled } from '../services/firebase.js';
import { demoSignIn, demoSignOut, getDemoSessionUser } from '../services/demoStore.js';
import { ROLE_PERMISSIONS } from '../utils/constants.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const firebaseMode = isFirebaseConfigured();
  const demoMode = isLocalDemoEnabled();

  useEffect(() => {
    if (!firebaseMode) {
      const demoUser = demoMode ? getDemoSessionUser() : null;
      setUser(demoUser);
      setLoading(false);
      return undefined;
    }

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setLoading(false);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', fbUser.uid));
        if (!snap.exists()) {
          setAuthError(
            `Signed in as ${fbUser.email}, but no profile document exists at users/${fbUser.uid}. Create an active profile in Firestore first.`
          );
          await fbSignOut(auth);
          setUser(null);
          setLoading(false);
          return;
        }
        const profile = { id: snap.id, ...snap.data() };
        if (profile.active === false) {
          setAuthError('Your account has been deactivated. Contact an Administrator.');
          await fbSignOut(auth);
          setUser(null);
          setLoading(false);
          return;
        }
        setAuthError('');
        setUser(profile);
      } catch (err) {
        setAuthError(err.message || 'Failed to load user profile from Firestore.');
        setUser(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsub();
  }, [firebaseMode, demoMode]);

  const login = async (email, password) => {
    setAuthError('');
    if (!firebaseMode) {
      if (!demoMode) {
        throw new Error('Firebase is not configured and local demo mode is disabled.');
      }
      const demoUser = demoSignIn(email);
      setUser(demoUser);
      return demoUser;
    }
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const snap = await getDoc(doc(db, 'users', cred.user.uid));
    if (!snap.exists()) {
      await fbSignOut(auth);
      throw new Error(`No user profile found in Firestore (users/${cred.user.uid}).`);
    }
    const profile = { id: snap.id, ...snap.data() };
    if (profile.active === false) {
      await fbSignOut(auth);
      throw new Error('This user account is deactivated.');
    }
    setUser(profile);
    return profile;
  };

  const loginDemoRole = async (role) => {
    setAuthError('');
    const demoUser = demoSignIn('', role);
    setUser(demoUser);
    return demoUser;
  };

  const logout = async () => {
    setAuthError('');
    if (!firebaseMode) {
      demoSignOut();
      setUser(null);
      return;
    }
    await fbSignOut(auth);
    setUser(null);
  };

  const hasPermission = (perm) => {
    if (!user?.role) return false;
    return ROLE_PERMISSIONS[user.role]?.includes(perm) || false;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authError,
        firebaseMode,
        demoMode,
        login,
        loginDemoRole,
        logout,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
