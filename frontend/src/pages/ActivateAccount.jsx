import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, KeyRound, Lock } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import AnimatedBackground from '../components/AnimatedBackground';

export default function ActivateAccount() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!token) return setError('Missing activation token. Please use the full link from your email.');
    if (password !== confirm) return setError('Passwords do not match.');

    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/activate-account', { token, password });
      setDone(data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to activate account.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <AnimatedBackground />
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-md rounded-2xl border border-white/15 bg-white p-8 shadow-2xl"
      >
        {done ? (
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-navy-900">Account Activated!</h1>
            <p className="mt-2 text-sm text-slate-600">{done.message}</p>
            <Link
              to={done.role === 'admin' ? '/admin/login' : '/club-head/login'}
              className="btn-primary mt-6 w-full"
            >
              Proceed to Login
            </Link>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-electric-600 text-white">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-xl font-extrabold text-navy-900">Set Your Password</h1>
                <p className="text-xs text-slate-500">Activate your KLU Events Hub account</p>
              </div>
            </div>

            {error && (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="label-text">New Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, upper, lower & number"
                    className="input-field pl-10"
                  />
                </div>
              </div>
              <div>
                <label className="label-text">Confirm Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Re-enter your password"
                  className="input-field"
                />
              </div>
              <button type="submit" disabled={submitting} className="btn-primary w-full !py-3">
                {submitting ? 'Activating...' : 'Activate Account'}
              </button>
            </form>
          </>
        )}
      </motion.div>
    </div>
  );
}

