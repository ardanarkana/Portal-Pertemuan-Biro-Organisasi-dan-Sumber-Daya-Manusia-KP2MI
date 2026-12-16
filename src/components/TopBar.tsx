import type { OperatorProfile } from '../types.ts';

export type ActiveRoute = 'portal' | 'presensi' | 'login' | 'operator';

interface TopBarProps {
  activeRoute: ActiveRoute;
  operator: OperatorProfile | null;
  onNavigate: (route: ActiveRoute, sectionId?: string) => void;
  onLogout: () => void;
}

export function TopBar({ activeRoute, operator, onNavigate, onLogout }: TopBarProps) {
  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/90">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6 lg:gap-8">
        <button
          type="button"
          onClick={() => onNavigate('portal')}
          className="inline-flex items-center gap-3 text-sm sm:text-base font-bold tracking-tight text-[#0B2545] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0B2545]"
        >
          <img
            src="/src/assets/images/logo_kp2mi.svg"
            alt="Logo Kementerian Pelindungan Pekerja Migran Indonesia"
            className="h-8 w-8 object-contain shrink-0"
          />
          <span>PORTAL PERTEMUAN BIRO OSDM KP2MI</span>
        </button>

        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => onNavigate('portal', 'jadwal')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0B2545] hover:underline underline-offset-4 ${
              activeRoute === 'portal' ? 'text-[#0B2545] font-semibold' : ''
            }`}
          >
            Jadwal Pertemuan
          </button>
          <button
            type="button"
            onClick={() => onNavigate('presensi')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0B2545] hover:underline underline-offset-4 ${
              activeRoute === 'presensi' ? 'text-[#0B2545] font-semibold' : ''
            }`}
          >
            Isi Presensi
          </button>
          <button
            type="button"
            onClick={() => onNavigate('portal', 'panduan')}
            className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0B2545] hover:underline underline-offset-4"
          >
            Panduan
          </button>
          <button
            type="button"
            onClick={() => onNavigate(operator ? 'operator' : 'login')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0B2545] hover:underline underline-offset-4 ${
              activeRoute === 'operator' || activeRoute === 'login' ? 'text-[#0B2545] font-semibold' : ''
            }`}
          >
            {operator ? 'Panel Operator' : 'Rekapitulasi'}
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {operator ? (
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Keluar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Login Operator
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
