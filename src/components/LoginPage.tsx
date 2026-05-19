/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Key, Bike, Eye, Radio } from 'lucide-react';
import { UserRole } from '../types';

interface LoginPageProps {
  onLogin: (role: UserRole) => void;
  adminPass: string;
  viewerPass: string;
}

export function LoginPage({ onLogin, adminPass, viewerPass }: LoginPageProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === adminPass) {
      onLogin(UserRole.ADMIN);
    } else if (password === viewerPass) {
      onLogin(UserRole.VIEWER);
    } else {
      setError('Invalid password');
      setTimeout(() => setError(''), 3000);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#050505]">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-zinc-900/50 p-12 border border-white/10"
      >
        <div className="flex flex-col items-center mb-12">
          <h1 className="text-6xl font-black tracking-tighter leading-none mb-2 italic">PEDALCAST</h1>
          <div className="flex items-center bg-accent px-4 py-1 rounded-full">
            <span className="w-2 h-2 bg-white rounded-full animate-pulse mr-2"></span>
            <span className="text-[10px] font-bold uppercase tracking-[0.2em]">JOURNEY CAM LIVE</span>
          </div>
        </div>

        <form onSubmit={handleLogin} className="space-y-6">
          <div className="space-y-1">
            <label className="label-caps px-4">Access Key</label>
            <div className="relative">
              <Key className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-600" size={18} />
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-black/40 border border-white/10 py-5 pl-12 pr-4 focus:outline-none focus:border-white/30 transition-all font-mono text-xl"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full bg-white hover:bg-zinc-200 text-black font-black py-5 uppercase tracking-widest transition-all active:scale-95 text-lg"
          >
            Enter Station
          </button>

          {error && (
            <motion.p 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-accent text-center text-xs font-black uppercase tracking-widest"
            >
              {error}
            </motion.p>
          )}
        </form>

        <div className="mt-12 flex justify-center gap-8 opacity-20">
          <Bike size={20} />
          <Radio size={20} />
          <Eye size={20} />
        </div>
      </motion.div>
    </div>
  );
}
