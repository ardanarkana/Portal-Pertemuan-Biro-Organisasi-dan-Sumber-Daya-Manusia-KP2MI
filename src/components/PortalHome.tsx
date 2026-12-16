import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Search,
  Video,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Meeting, MeetingStatus } from '../types.ts';
import {
  downloadMeetingMinutesDoc,
  formatDateTimeID,
  formatIndonesianDate,
  getSafeEmbedUrl,
  getSafeExternalUrl,
  getStatusLabel,
  getZoomWebClientUrl,
} from '../utils/formatters.ts';
import { SummaryContent } from './SummaryContent.tsx';

interface PortalHomeProps {
  meetings: Meeting[];
  isLoading: boolean;
  error: string | null;
  onOpenPresensi: (meetingId: string) => void;
  onRetry: () => void;
}

type StatusFilter = 'all' | MeetingStatus;

export function PortalHome({
  meetings,
  isLoading,
  error,
  onOpenPresensi,
  onRetry,
}: PortalHomeProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [summaryModalMeeting, setSummaryModalMeeting] = useState<Meeting | null>(null);

  const stats = useMemo(() => {
    const total = meetings.length;
    const active = meetings.filter((m) => m.status === 'berlangsung').length;
    const upcoming = meetings.filter((m) => m.status === 'terjadwal').length;
    const totalAttendances = meetings.reduce((acc, m) => acc + (m.total_attendees ?? 0), 0);
    return { total, active, upcoming, totalAttendances };
  }, [meetings]);

  const filteredMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meetings.filter((meeting) => {
      if (statusFilter !== 'all' && meeting.status !== statusFilter) return false;
      if (!q) return true;
      return (
        meeting.title.toLowerCase().includes(q) ||
        meeting.host_unit.toLowerCase().includes(q) ||
        meeting.description.toLowerCase().includes(q)
      );
    });
  }, [meetings, statusFilter, searchQuery]);

  const handleCopyZoom = async (meeting: Meeting) => {
    try {
      await navigator.clipboard.writeText(meeting.zoom_link);
      setCopiedId(meeting.id);
      setTimeout(() => setCopiedId((curr) => (curr === meeting.id ? null : curr)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const firstOpenMeeting = useMemo(
    () => meetings.find((m) => m.is_attendance_open === 1 && m.status !== 'selesai') ?? meetings[0],
    [meetings]
  );

  const ongoingMeetings = useMemo(
    () => meetings.filter((m) => m.status === 'berlangsung'),
    [meetings]
  );
  const featuredMeeting = ongoingMeetings[0] ?? null;
  const featuredEmbedUrl = featuredMeeting ? getSafeEmbedUrl(featuredMeeting.live_embed_url) : null;
  const featuredWebClientUrl = featuredMeeting
    ? getZoomWebClientUrl(featuredMeeting.zoom_link, featuredMeeting.meeting_id_text)
    : null;

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
      {/* 2-Column Institutional Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-9 shadow-[0_1px_4px_rgba(11,37,69,0.04)]">
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/src/assets/images/logo_kp2mi.svg"
                alt="Logo KP2MI"
                className="h-12 w-12 object-contain shrink-0"
              />
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#9A6E12]">
                  Kementerian Pelindungan Pekerja Migran Indonesia
                </p>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  Biro Organisasi dan Sumber Daya Manusia
                </p>
              </div>
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#0B2545] leading-[1.2] [text-wrap:balance] pt-2">
              PORTAL PERTEMUAN BIRO OSDM KP2MI
            </h1>
          </div>

          <div className="pt-8 flex flex-wrap items-center gap-3">
            <a
              href="#jadwal"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-4 h-4" aria-hidden="true" />
              Lihat Jadwal Pertemuan
            </a>
            {firstOpenMeeting && (
              <button
                type="button"
                onClick={() => onOpenPresensi(firstOpenMeeting.id)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0B2545] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                Isi Presensi Pertemuan
              </button>
            )}
          </div>
        </div>

        {/* Featured Ongoing Zoom Meeting Card (Live Video Embed or Real KP2MI Photo) */}
        <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-slate-200/90 bg-[#0B2545] min-h-[290px] shadow-[0_1px_4px_rgba(11,37,69,0.04)] flex flex-col justify-end">
          {featuredMeeting && featuredEmbedUrl ? (
            <div className="flex flex-col h-full bg-[#0B2545]">
              <div className="aspect-video w-full bg-slate-950 border-b border-white/10">
                <iframe
                  src={featuredEmbedUrl}
                  title={`Siaran Langsung ${featuredMeeting.title}`}
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="no-referrer"
                  className="w-full h-full border-0"
                />
              </div>
              <div className="p-5 text-white space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-amber-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Video className="w-3.5 h-3.5" aria-hidden="true" />
                      Live Pertemuan Berlangsung
                    </span>
                    {ongoingMeetings.length > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{ongoingMeetings.length} Rapat Aktif</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-base font-bold text-white leading-snug line-clamp-2">
                    {featuredMeeting.title}
                  </h2>
                  <p className="text-xs text-slate-200 font-mono tabular-nums">
                    {featuredMeeting.start_time} – {featuredMeeting.end_time} WIB · {featuredMeeting.host_unit}
                  </p>
                </div>

                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <a
                    href={getSafeExternalUrl(featuredMeeting.zoom_link)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Gabung Zoom
                  </a>
                  {featuredMeeting.is_attendance_open === 1 && (
                    <button
                      type="button"
                      onClick={() => onOpenPresensi(featuredMeeting.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B2545] bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      Isi Presensi
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <>
              {!imgFailed && (
                <img
                  src="/src/assets/images/kp2mi_gedung_baru_real.webp"
                  alt="Gedung Kementerian Pelindungan Pekerja Migran Indonesia (KP2MI)"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-slate-950/15 pointer-events-none" />

              <div className="relative z-10 p-6 text-white space-y-3">
                {isLoading ? (
                  <p className="text-xs font-medium text-slate-200">Memuat status ruang rapat...</p>
                ) : featuredMeeting ? (
                  <>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-amber-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Video className="w-3.5 h-3.5" aria-hidden="true" />
                        Sedang Berlangsung
                      </span>
                      {ongoingMeetings.length > 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{ongoingMeetings.length} Rapat Aktif</span>
                        </>
                      )}
                    </div>

                    <h2 className="text-base sm:text-lg font-bold text-white leading-snug line-clamp-2">
                      {featuredMeeting.title}
                    </h2>

                    <p className="text-xs text-slate-200 font-mono tabular-nums">
                      {featuredMeeting.start_time} – {featuredMeeting.end_time} WIB · {featuredMeeting.host_unit}
                    </p>

                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      <a
                        href={getSafeExternalUrl(featuredMeeting.zoom_link)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        Gabung Zoom
                      </a>
                      {featuredWebClientUrl && (
                        <a
                          href={featuredWebClientUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Video className="w-3.5 h-3.5" aria-hidden="true" />
                          Zoom Web
                        </a>
                      )}
                      {featuredMeeting.is_attendance_open === 1 && (
                        <button
                          type="button"
                          onClick={() => onOpenPresensi(featuredMeeting.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B2545] bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Isi Presensi
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      Status Pertemuan Daring
                    </div>
                    <h2 className="text-lg font-bold text-white leading-snug">
                      Belum Ada Zoom yang Sedang Berlangsung
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      Saat ini belum ada ruang rapat daring yang aktif. Silakan lihat daftar jadwal pertemuan mendatang di bawah.
                    </p>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 4-Column Summary Strip */}
      <section
        aria-label="Ringkasan jadwal pertemuan"
        className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/90 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 shadow-[0_1px_3px_rgba(11,37,69,0.03)]"
      >
        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500">Total Pertemuan Terjadwal</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#0B2545] font-mono tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500">Sedang Berlangsung</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-teal-700 font-mono tabular-nums">
            {stats.active}
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500">Agenda Akan Datang</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.upcoming}
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500">Total Kehadiran Tercatat</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.totalAttendances}
          </p>
        </div>
      </section>

      {/* Schedule & Zoom Links Directory (NO Honorarium / Non-Honorarium info shown) */}
      <section id="jadwal" className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0B2545]">
              Jadwal Pertemuan &amp; Tautan Zoom
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Pilih pertemuan untuk bergabung ke ruang Zoom atau mengisi formulir presensi.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari pertemuan atau unit kerja..."
                className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'berlangsung', label: 'Berlangsung' },
                  { id: 'terjadwal', label: 'Terjadwal' },
                  { id: 'selesai', label: 'Selesai' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#0B2545] shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200 rounded-2xl p-6 animate-pulse space-y-3"
              >
                <div className="h-4 bg-slate-200 rounded w-1/3" />
                <div className="h-6 bg-slate-200 rounded w-2/3" />
                <div className="h-4 bg-slate-100 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-white border border-red-200 rounded-2xl p-8 text-center space-y-3">
            <p className="text-sm font-medium text-red-700">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B2545] rounded-lg hover:bg-[#133863] cursor-pointer"
            >
              Muat Ulang Jadwal
            </button>
          </div>
        ) : filteredMeetings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
            <p className="text-base font-semibold text-slate-900">
              Tidak ada pertemuan yang sesuai filter
            </p>
            <p className="text-sm text-slate-500">
              Coba ubah kata kunci pencarian atau pilih status pertemuan lainnya.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-200 shadow-[0_1px_3px_rgba(11,37,69,0.03)] overflow-hidden">
            {filteredMeetings.map((meeting) => {
              const safeZoomUrl = getSafeExternalUrl(meeting.zoom_link);
              const isCopied = copiedId === meeting.id;
              const statusTone =
                meeting.status === 'berlangsung'
                  ? 'text-teal-700 font-semibold'
                  : meeting.status === 'terjadwal'
                  ? 'text-[#0B2545] font-semibold'
                  : 'text-slate-500 font-medium';

              return (
                <article
                  key={meeting.id}
                  className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                      <span className={`inline-flex items-center gap-1 ${statusTone}`}>
                        {meeting.status === 'berlangsung' && (
                          <Video className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {meeting.status === 'terjadwal' && (
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {meeting.status === 'selesai' && (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {getStatusLabel(meeting.status)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700 tabular-nums">
                        {formatIndonesianDate(meeting.meeting_date)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {meeting.start_time} – {meeting.end_time} WIB
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{meeting.host_unit}</span>
                    </div>

                    <h3 className="text-base sm:text-lg font-bold text-[#0B2545] leading-snug">
                      {meeting.title}
                    </h3>

                    {meeting.description && (
                      <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                        {meeting.description}
                      </p>
                    )}

                    {(meeting.meeting_id_text || meeting.passcode) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
                        {meeting.meeting_id_text && (
                          <span>
                            Meeting ID:{' '}
                            <strong className="font-mono tabular-nums text-slate-800">
                              {meeting.meeting_id_text}
                            </strong>
                          </span>
                        )}
                        {meeting.passcode && (
                          <span>
                            Passcode:{' '}
                            <strong className="font-mono tabular-nums text-slate-800">
                              {meeting.passcode}
                            </strong>
                          </span>
                        )}
                        <span>
                          Tercatat hadir:{' '}
                          <strong className="font-mono tabular-nums text-slate-800">
                            {meeting.total_attendees ?? 0} orang
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
                    <a
                      href={safeZoomUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      Gabung Zoom
                    </a>

                    <button
                      type="button"
                      onClick={() => handleCopyZoom(meeting)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-4 h-4 text-teal-700" aria-hidden="true" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 text-slate-500" aria-hidden="true" />
                          <span>Salin Link</span>
                        </>
                      )}
                    </button>

                    {meeting.status === 'selesai' && (meeting.summary_text || meeting.has_minutes_doc) && (
                      <button
                        type="button"
                        onClick={() => setSummaryModalMeeting(meeting)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B2545] bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-[#9A6E12]" aria-hidden="true" />
                        Notulensi &amp; Summary
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={meeting.is_attendance_open !== 1}
                      onClick={() => onOpenPresensi(meeting.id)}
                      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        meeting.is_attendance_open === 1
                          ? 'text-white bg-[#0B2545] hover:bg-[#133863] cursor-pointer'
                          : 'text-slate-400 bg-slate-100 cursor-not-allowed'
                      }`}
                    >
                      <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                      {meeting.is_attendance_open === 1 ? 'Isi Presensi' : 'Presensi Ditutup'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Panduan Penggunaan */}
      <section id="panduan" className="border-t border-slate-200 pt-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#0B2545]">
              Alur Mengikuti Pertemuan &amp; Mengisi Presensi
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Peserta dan Narasumber dapat langsung mengikuti pertemuan tanpa perlu login akun.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-2 shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
            <p className="text-xs font-mono font-semibold text-[#9A6E12]">01. Akses Tautan Rapat</p>
            <h3 className="text-base font-bold text-[#0B2545]">Pilih Jadwal Pertemuan</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Temukan agenda pertemuan pada daftar jadwal di atas, lalu tekan tombol Gabung Zoom atau salin tautan rapat beserta passcode-nya.
            </p>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-2 shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
            <p className="text-xs font-mono font-semibold text-[#9A6E12]">02. Pilih Peran Kehadiran</p>
            <h3 className="text-base font-bold text-[#0B2545]">Narasumber atau Peserta</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Buka halaman presensi dan pilih peran Anda sebagai Narasumber atau Peserta sesuai undangan pertemuan.
            </p>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-2 shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
            <p className="text-xs font-mono font-semibold text-[#9A6E12]">03. Lengkapi Data &amp; Paraf</p>
            <h3 className="text-base font-bold text-[#0B2545]">Simpan Bukti Kehadiran</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Pilih Kementerian/Lembaga per 2026 dari daftar A–Z, ketik unit kerja Anda secara manual, pilih jabatan, bubuhkan tanda tangan, lalu kirim.
            </p>
          </div>
        </div>
      </section>

      {/* Public Notulensi & Summary Modal for Completed Meetings */}
      {summaryModalMeeting && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setSummaryModalMeeting(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#9A6E12]">
                  Notulensi &amp; Summary Rapat Biro OSDM KP2MI
                </p>
                <h3 className="text-lg font-bold text-[#0B2545] mt-1">
                  {summaryModalMeeting.title}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {formatIndonesianDate(summaryModalMeeting.meeting_date)} ·{' '}
                  {summaryModalMeeting.start_time}–{summaryModalMeeting.end_time} WIB ·{' '}
                  {summaryModalMeeting.host_unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSummaryModalMeeting(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
                aria-label="Tutup notulensi"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {summaryModalMeeting.summary_text ? (
                <SummaryContent text={summaryModalMeeting.summary_text} />
              ) : (
                <p className="text-sm text-slate-500">
                  Ringkasan teks belum diterbitkan. Anda dapat mengunduh dokumen notulensi terlampir di bawah ini.
                </p>
              )}

              {summaryModalMeeting.summary_generated_at && (
                <p className="text-xs text-slate-400 pt-2 border-t border-slate-100">
                  Diperbarui pada {formatDateTimeID(summaryModalMeeting.summary_generated_at)} WIB
                </p>
              )}
            </div>

            <div className="p-4 sm:px-6 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2.5">
              {summaryModalMeeting.has_minutes_doc && (
                <a
                  href={`/api/meetings/${encodeURIComponent(summaryModalMeeting.id)}/minutes-doc`}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-[#0B2545] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Unduh Lampiran ({summaryModalMeeting.minutes_doc_name || 'Dokumen'})
                </a>
              )}
              {summaryModalMeeting.summary_text && (
                <button
                  type="button"
                  onClick={() =>
                    downloadMeetingMinutesDoc({
                      title: summaryModalMeeting.title,
                      meetingDate: summaryModalMeeting.meeting_date,
                      startTime: summaryModalMeeting.start_time,
                      endTime: summaryModalMeeting.end_time,
                      hostUnit: summaryModalMeeting.host_unit,
                      summaryText: summaryModalMeeting.summary_text,
                    })
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Unduh Notulensi (.doc)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
