/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { db, auth } from './lib/firebase';
import { doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore';
import { signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { UserRole, AppSettings } from './types';
import { LoginPage } from './components/LoginPage';
import { AdminDashboard } from './components/AdminDashboard';
import { ViewerPage } from './components/ViewerPage';
import { motion, AnimatePresence } from 'framer-motion';

const DEFAULT_SETTINGS: AppSettings = {
  adminPassword: '156786000',
  viewerPassword: '789123',
};

export default function App() {
  const [role, setRole] = useState<UserRole>(UserRole.NONE);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);

  // Initialize Auth & Settings
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        signInAnonymously(auth);
      }
      setIsAuthReady(true);
    });

    const unsubscribeSettings = onSnapshot(doc(db, 'settings', 'global'), (snapshot) => {
      if (snapshot.exists()) {
        setSettings(snapshot.data() as AppSettings);
      } else {
        // Init default settings if missing
        setDoc(doc(db, 'settings', 'global'), DEFAULT_SETTINGS);
        setSettings(DEFAULT_SETTINGS);
      }
    });

    return () => {
      unsubscribeAuth();
      unsubscribeSettings();
    };
  }, []);

  if (!isAuthReady || !settings) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <motion.div 
          animate={{ scale: [1, 1.1, 1] }}
          transition={{ repeat: Infinity, duration: 1.5 }}
          className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full"
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white font-sans overflow-x-hidden">
      <AnimatePresence mode="wait">
        {role === UserRole.NONE ? (
          <LoginPage 
            adminPass={settings.adminPassword} 
            viewerPass={settings.viewerPassword}
            onLogin={setRole}
          />
        ) : role === UserRole.ADMIN ? (
          <AdminDashboard settings={settings} onLogout={() => setRole(UserRole.NONE)} />
        ) : (
          <ViewerPage onLogout={() => setRole(UserRole.NONE)} />
        )}
      </AnimatePresence>
    </div>
  );
}
