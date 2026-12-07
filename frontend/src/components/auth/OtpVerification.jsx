import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { KeyRound, Timer, RefreshCw, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';

const OtpVerification = ({ onCancel }) => {
  const { otpSession, verifyOtp, requestNewOtp } = useAuth();
  const [otp, setOtp] = useState('');
  const [timeLeft, setTimeLeft] = useState(300); // 5 minutes (300 seconds)
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Active Countdown Timer
  useEffect(() => {
    if (timeLeft <= 0) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!otp || otp.length < 6) {
      setError('Please enter the complete 6-digit verification code.');
      return;
    }

    if (timeLeft <= 0) {
      setError('Your OTP code has expired. Please request a new code.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      await verifyOtp(otpSession.email, otp, otpSession.purpose || 'LOGIN');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setResending(true);
    setSuccessMsg(null);

    try {
      const res = await requestNewOtp(otpSession.email, otpSession.purpose || 'LOGIN');
      setTimeLeft(300);
      setSuccessMsg('A new 6-digit OTP code has been sent!');
      setOtp('');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to resend OTP.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-8 shadow-2xl backdrop-blur">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-indigo-500/10 text-indigo-400 mb-3 border border-indigo-500/20">
            <KeyRound className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Two-Factor Security</h2>
          <p className="text-sm text-slate-400 mt-1">
            Enter the 6-digit One-Time Password sent to{' '}
            <span className="text-slate-200 font-semibold">{otpSession?.email}</span>
          </p>
        </div>

        {/* Development Helper Badge */}
        {otpSession?.devOtp && (
          <div className="mb-4 p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-between text-xs text-indigo-300">
            <span className="font-semibold">Dev Auto-fill OTP:</span>
            <button
              type="button"
              onClick={() => setOtp(otpSession.devOtp)}
              className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-mono font-bold transition cursor-pointer"
            >
              Use {otpSession.devOtp}
            </button>
          </div>
        )}

        {/* Active Countdown Timer Display */}
        <div className="mb-6 py-3 px-4 rounded-xl bg-slate-900/80 border border-slate-700/70 flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-300 text-xs font-medium">
            <Timer className={`w-4 h-4 ${timeLeft < 60 ? 'text-rose-400 animate-pulse' : 'text-indigo-400'}`} />
            <span>Passcode Validity</span>
          </div>
          <div
            className={`font-mono text-base font-bold ${
              timeLeft === 0
                ? 'text-rose-400'
                : timeLeft < 60
                ? 'text-amber-400'
                : 'text-emerald-400'
            }`}
          >
            {timeLeft === 0 ? 'EXPIRED' : formatTime(timeLeft)}
          </div>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 text-rose-300 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3 text-emerald-300 text-sm">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2 text-center">
              6-Digit Security Code
            </label>
            <input
              type="text"
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              autoFocus
              className="w-full text-center tracking-[0.5em] text-2xl font-mono py-3 px-4 bg-slate-900/90 border border-slate-700 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading || otp.length !== 6 || timeLeft === 0}
            className="w-full py-3 px-4 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-lg shadow-indigo-500/25 transition disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>Verify & Issue Access Token</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-700/60 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-200 transition cursor-pointer"
          >
            ← Back to Login
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="flex items-center gap-1.5 text-indigo-400 hover:text-indigo-300 font-semibold transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
            <span>Resend Code</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default OtpVerification;
