import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';
import Login from './components/auth/Login';
import Register from './components/auth/Register';
import OtpVerification from './components/auth/OtpVerification';
import VoterDashboard from './components/voter/VoterDashboard';
import AdminDashboard from './components/admin/AdminDashboard';
import { ShieldCheck, Database, Cpu } from 'lucide-react';

const AppContent = () => {
  const { user, isAuthenticated, loading, otpSession, setOtpSession } = useAuth();
  const [authView, setAuthView] = useState('login'); // 'login' | 'register'
  const [activeTab, setActiveTab] = useState('voter'); // 'voter' | 'admin'

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm">Connecting to Secure Enclave...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!isAuthenticated ? (
          <div className="max-w-md mx-auto pt-6">
            {otpSession ? (
              <OtpVerification onCancel={() => setOtpSession(null)} />
            ) : authView === 'login' ? (
              <Login onSwitchToRegister={() => setAuthView('register')} />
            ) : (
              <Register onSwitchToLogin={() => setAuthView('login')} />
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Authenticated Dashboard Header Badge */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse" />
                <div>
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Session Status
                  </span>
                  <p className="text-sm font-medium text-slate-200">
                    Connected as <span className="text-indigo-400">{user?.username}</span> ({user?.role})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-indigo-400" />
                  MongoDB Synchronized
                </span>
                <span className="flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-purple-400" />
                  Ganache EVM Ready
                </span>
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  JWT Verified
                </span>
              </div>
            </div>

            {/* View Switcher: Voter Dashboard vs Admin Dashboard */}
            {activeTab === 'voter' ? (
              <VoterDashboard />
            ) : (
              <AdminDashboard />
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950/80 py-4 text-center text-xs text-slate-600">
        ChainVote E-Voting System • Solidity Smart Contracts • Web3.js • Mongoose Hybrid Architecture
      </footer>
    </div>
  );
};

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
