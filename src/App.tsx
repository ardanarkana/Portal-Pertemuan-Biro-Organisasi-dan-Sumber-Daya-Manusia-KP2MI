import { useCallback, useEffect, useState } from 'react';
import { AttendanceFormView } from './components/AttendanceFormView.tsx';
import { OperatorDashboard } from './components/OperatorDashboard.tsx';
import { OperatorLoginView } from './components/OperatorLoginView.tsx';
import { PortalHome } from './components/PortalHome.tsx';
import { TopBar, type ActiveRoute } from './components/TopBar.tsx';
import type { Meeting, OperatorProfile } from './types.ts';

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'presensi' || params.get('meeting')) {
      return 'presensi';
    }
    return 'portal';
  });

  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('meeting');
  });

  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loadingMeetings, setLoadingMeetings] = useState(true);
  const [meetingsError, setMeetingsError] = useState<string | null>(null);

  // Operator session kept strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [operator, setOperator] = useState<OperatorProfile | null>(null);

  const fetchMeetings = useCallback(async () => {
    setMeetingsError(null);
    try {
      const response = await fetch('/api/meetings');
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal memuat jadwal pertemuan.');
      }
      setMeetings(data.meetings ?? []);
    } catch (err) {
      setMeetingsError(err instanceof Error ? err.message : 'Gagal terhubung ke server.');
    } finally {
      setLoadingMeetings(false);
    }
  }, []);

  useEffect(() => {
    fetchMeetings();
  }, [fetchMeetings]);

  const handleNavigate = (nextRoute: ActiveRoute, sectionId?: string) => {
    if (nextRoute === 'operator' && !authToken) {
      setRoute('login');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setRoute(nextRoute);

    if (nextRoute === 'portal' && sectionId) {
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        el?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenPresensi = (meetingId: string) => {
    setSelectedMeetingId(meetingId);
    setRoute('presensi');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoginSuccess = (token: string, profile: OperatorProfile) => {
    setAuthToken(token);
    setOperator(profile);
    setRoute('operator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    if (authToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {
        // ignore network errors on logout
      }
    }
    setAuthToken(null);
    setOperator(null);
    setRoute('portal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthExpired = useCallback(() => {
    setAuthToken(null);
    setOperator(null);
    setRoute('login');
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FB] text-slate-900">
      <TopBar
        activeRoute={route}
        operator={operator}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {route === 'portal' && (
          <PortalHome
            meetings={meetings}
            isLoading={loadingMeetings}
            error={meetingsError}
            onOpenPresensi={handleOpenPresensi}
            onRetry={fetchMeetings}
          />
        )}

        {route === 'presensi' && (
          <AttendanceFormView
            meetings={meetings}
            selectedMeetingId={selectedMeetingId}
            onSelectMeeting={(id) => setSelectedMeetingId(id)}
            onBackToPortal={() => handleNavigate('portal')}
            onSubmitted={fetchMeetings}
          />
        )}

        {route === 'login' && (
          <OperatorLoginView
            onSuccess={handleLoginSuccess}
            onBackToPortal={() => handleNavigate('portal')}
          />
        )}

        {route === 'operator' && authToken && operator && (
          <OperatorDashboard
            token={authToken}
            operator={operator}
            onRefreshPublicMeetings={fetchMeetings}
            onAuthExpired={handleAuthExpired}
          />
        )}
      </div>

      <footer className="no-print border-t border-slate-200 bg-white mt-16">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2.5">
            <img
              src="/src/assets/images/logo_kp2mi.svg"
              alt="Logo KP2MI"
              className="h-5 w-5 object-contain shrink-0"
            />
            <p>
              &copy; {new Date().getFullYear()} PORTAL PERTEMUAN BIRO OSDM KP2MI · Kementerian Pelindungan Pekerja Migran Indonesia
            </p>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => handleNavigate('portal', 'jadwal')}
              className="hover:text-[#0B2545] cursor-pointer"
            >
              Jadwal Pertemuan
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('presensi')}
              className="hover:text-[#0B2545] cursor-pointer"
            >
              Formulir Presensi
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(operator ? 'operator' : 'login')}
              className="hover:text-[#0B2545] cursor-pointer"
            >
              {operator ? 'Panel Operator' : 'Login Operator'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
