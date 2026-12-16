import { ArrowLeft, KeyRound } from 'lucide-react';
import { useState } from 'react';
import type { LoginResponse, OperatorProfile } from '../types.ts';

interface OperatorLoginViewProps {
  onSuccess: (token: string, operator: OperatorProfile) => void;
  onBackToPortal: () => void;
}

export function OperatorLoginView({ onSuccess, onBackToPortal }: OperatorLoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Login gagal.');
      }
      const result = data as LoginResponse;
      onSuccess(result.token, result.operator);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat login.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-[480px] mx-auto px-4 sm:px-6 py-12 space-y-6">
      <button
        type="button"
        onClick={onBackToPortal}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0B2545] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Kembali ke Portal Pertemuan
      </button>

      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 space-y-6 shadow-[0_1px_4px_rgba(11,37,69,0.04)]">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/logo_kp2mi.svg"
              alt="Logo KP2MI"
              className="h-10 w-10 object-contain shrink-0"
            />
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9A6E12]">
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              Akses Khusus Operator
            </div>
          </div>

          <h1 className="text-xl sm:text-2xl font-bold text-[#0B2545]">
            Login Operator Biro OSDM KP2MI
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Masuk menggunakan akun operator resmi Biro Organisasi dan SDM KP2MI untuk mengelola jadwal pertemuan dan rekapan absensi.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-sm font-medium text-slate-700 mb-1.5">
              Username
            </label>
            <input
              id="login-username"
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Contoh: admin1@biroosdmkp2mi"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1.5">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password operator"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#133863] disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
          >
            {submitting ? 'Memverifikasi...' : 'Masuk ke Panel Operator'}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200 text-xs text-slate-500 leading-relaxed">
          Peserta dan Narasumber tidak memerlukan akun login untuk mengakses tautan Zoom maupun mengisi formulir presensi.
        </div>
      </div>
    </main>
  );
}
