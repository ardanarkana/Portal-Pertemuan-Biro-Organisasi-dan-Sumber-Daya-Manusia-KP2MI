import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Mic,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BANK_OPTIONS, JABATAN_OPTIONS, PANGKAT_OPTIONS } from '../data/institutions.ts';
import type { AttendanceRole, Meeting } from '../types.ts';
import {
  formatDateTimeID,
  formatIndonesianDate,
  getSafeExternalUrl,
} from '../utils/formatters.ts';
import { InstitutionCombobox } from './InstitutionCombobox.tsx';
import { SignaturePad } from './SignaturePad.tsx';

interface AttendanceFormViewProps {
  meetings: Meeting[];
  selectedMeetingId: string | null;
  onSelectMeeting: (meetingId: string) => void;
  onBackToPortal: () => void;
  onSubmitted: () => void;
}

interface SubmittedReceipt {
  id: string;
  full_name: string;
  institution: string;
  role_type: AttendanceRole;
  submitted_at: string;
}

export function AttendanceFormView({
  meetings,
  selectedMeetingId,
  onSelectMeeting,
  onBackToPortal,
  onSubmitted,
}: AttendanceFormViewProps) {
  const openMeetings = useMemo(
    () => meetings.filter((m) => m.is_attendance_open === 1),
    [meetings]
  );

  const activeMeeting = useMemo(() => {
    if (selectedMeetingId) {
      return meetings.find((m) => m.id === selectedMeetingId) ?? null;
    }
    return openMeetings[0] ?? meetings[0] ?? null;
  }, [meetings, openMeetings, selectedMeetingId]);

  const [roleType, setRoleType] = useState<AttendanceRole>('peserta');
  const [fullName, setFullName] = useState('');
  const [institution, setInstitution] = useState('');
  const [unitKerja, setUnitKerja] = useState('');
  const [selectedPangkat, setSelectedPangkat] = useState('');
  const [customPangkat, setCustomPangkat] = useState('');
  const [selectedJabatan, setSelectedJabatan] = useState('');
  const [customJabatan, setCustomJabatan] = useState('');
  const [email, setEmail] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [npwp, setNpwp] = useState('');
  const [signatureData, setSignatureData] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);

  useEffect(() => {
    setFormError(null);
    setReceipt(null);
  }, [activeMeeting?.id]);

  // Determine field visibility without exposing honorarium/non-honorarium terminology publicly
  const showEmailField = roleType === 'narasumber';
  const showBankFields =
    roleType === 'narasumber' &&
    Boolean(activeMeeting?.requires_bank_info ?? activeMeeting?.narasumber_type === 'honorarium');

  const resolvedRank =
    selectedPangkat === 'Lainnya (Isi Manual)' ? customPangkat.trim() : selectedPangkat;

  const resolvedPosition =
    selectedJabatan === 'Lainnya (Isi Manual)' ? customJabatan.trim() : selectedJabatan;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMeeting) return;
    setFormError(null);

    if (
      !fullName.trim() ||
      !institution.trim() ||
      !unitKerja.trim() ||
      !resolvedRank ||
      !resolvedPosition
    ) {
      setFormError('Mohon lengkapi Nama, Instansi, Unit Kerja, Pangkat / Golongan, dan Jabatan.');
      return;
    }
    if (showEmailField && (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()))) {
      setFormError('Mohon masukkan alamat email aktif yang valid.');
      return;
    }
    if (showBankFields && (!bankAccount.trim() || !npwp.trim())) {
      setFormError('Nomor Rekening dan NPWP wajib diisi.');
      return;
    }
    if (!signatureData) {
      setFormError('Mohon bubuhkan tanda tangan digital Anda sebelum mengirim presensi.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/meetings/${encodeURIComponent(activeMeeting.id)}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role_type: roleType,
          full_name: fullName.trim(),
          institution: institution.trim(),
          unit_kerja: unitKerja.trim(),
          rank: resolvedRank,
          position: resolvedPosition,
          email: showEmailField ? email.trim() : '',
          bank_name: showBankFields ? bankName.trim() : '',
          bank_account: showBankFields ? bankAccount.trim() : '',
          npwp: showBankFields ? npwp.trim() : '',
          signature_data: signatureData,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal menyimpan presensi.');
      }

      setReceipt(data.attendance);
      onSubmitted();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengirim data.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!activeMeeting) {
    return (
      <main className="max-w-[820px] mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
          <h1 className="text-xl font-bold text-[#0B2545]">Belum Ada Jadwal Pertemuan</h1>
          <p className="text-sm text-slate-600">
            Operator belum menambahkan pertemuan yang terbuka untuk presensi.
          </p>
          <button
            type="button"
            onClick={onBackToPortal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0B2545] rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Kembali ke Portal
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-[860px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToPortal}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0B2545] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Kembali ke Jadwal Pertemuan
        </button>

        <a
          href={getSafeExternalUrl(activeMeeting.zoom_link)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
        >
          <ExternalLink className="w-4 h-4" aria-hidden="true" />
          Buka Link Zoom
        </a>
      </div>

      {/* Meeting Header (Clean, no honorarium status exposed) */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4 shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
        <div className="flex items-start gap-3.5">
          <img
            src="/src/assets/images/logo_kp2mi.svg"
            alt="Logo KP2MI"
            className="h-10 w-10 object-contain shrink-0 mt-0.5"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#9A6E12]">
              Daftar Hadir Pertemuan Biro OSDM KP2MI
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0B2545] mt-1">
              {activeMeeting.title}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
          <span className="font-medium text-slate-700">
            {formatIndonesianDate(activeMeeting.meeting_date)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-700">
            {activeMeeting.start_time} – {activeMeeting.end_time} WIB
          </span>
          <span aria-hidden="true">·</span>
          <span>{activeMeeting.host_unit}</span>
        </div>

        {meetings.length > 1 && (
          <div className="pt-3 border-t border-slate-200">
            <label htmlFor="meeting-switcher" className="block text-xs font-medium text-slate-600 mb-1.5">
              Ganti Pertemuan Tujuan
            </label>
            <select
              id="meeting-switcher"
              value={activeMeeting.id}
              onChange={(e) => onSelectMeeting(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
            >
              {meetings.map((m) => (
                <option key={m.id} value={m.id} disabled={m.is_attendance_open !== 1}>
                  {m.title} ({m.meeting_date}){m.is_attendance_open !== 1 ? ' — Ditutup' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      {activeMeeting.is_attendance_open !== 1 ? (
        <div className="bg-white border border-amber-200 rounded-2xl p-8 text-center space-y-2">
          <h2 className="text-lg font-bold text-slate-900">Presensi Telah Ditutup</h2>
          <p className="text-sm text-slate-600">
            Operator telah menutup pengisian daftar hadir untuk pertemuan ini.
          </p>
        </div>
      ) : receipt ? (
        /* Success Receipt (No honorarium status leaked) */
        <section className="bg-white border border-teal-200 rounded-2xl p-8 space-y-6 shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
          <div className="flex items-start gap-4">
            <div className="p-2.5 bg-teal-50 text-teal-700 rounded-lg shrink-0">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-[#0B2545]">
                Presensi Berhasil Tercatat
              </h2>
              <p className="text-sm text-slate-600">
                Terima kasih, kehadiran Anda telah tersimpan di Portal Pertemuan Biro OSDM KP2MI.
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Nama Lengkap</dt>
              <dd className="font-semibold text-slate-900 mt-0.5">{receipt.full_name}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Peran Kehadiran</dt>
              <dd className="font-semibold text-slate-900 mt-0.5">
                {receipt.role_type === 'narasumber' ? 'Narasumber' : 'Peserta'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Instansi</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{receipt.institution}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Waktu Tercatat</dt>
              <dd className="font-mono tabular-nums text-slate-900 mt-0.5">
                {formatDateTimeID(receipt.submitted_at)} WIB
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href={getSafeExternalUrl(activeMeeting.zoom_link)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              Gabung ke Ruang Zoom
            </a>
            <button
              type="button"
              onClick={onBackToPortal}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-[#0B2545] cursor-pointer"
            >
              Kembali ke Jadwal
            </button>
          </div>
        </section>
      ) : (
        /* Role Selection + Adaptive Form */
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 space-y-8 shadow-[0_1px_3px_rgba(11,37,69,0.03)]"
        >
          {/* Step 1: Role Switcher (Clean labels ONLY, no explanatory text) */}
          <div className="space-y-3">
            <label className="block text-sm font-bold text-[#0B2545]">
              1. Pilih Peran Kehadiran
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setRoleType('narasumber')}
                className={`px-5 py-4 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3.5 ${
                  roleType === 'narasumber'
                    ? 'border-[#0B2545] bg-[#0B2545]/[0.05] ring-1 ring-[#0B2545]'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div
                  className={`p-2.5 rounded-lg shrink-0 ${
                    roleType === 'narasumber'
                      ? 'bg-[#0B2545] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Mic className="w-5 h-5" aria-hidden="true" />
                </div>
                <span className="text-base font-bold text-[#0B2545]">Narasumber</span>
              </button>

              <button
                type="button"
                onClick={() => setRoleType('peserta')}
                className={`px-5 py-4 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3.5 ${
                  roleType === 'peserta'
                    ? 'border-[#0B2545] bg-[#0B2545]/[0.05] ring-1 ring-[#0B2545]'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div
                  className={`p-2.5 rounded-lg shrink-0 ${
                    roleType === 'peserta'
                      ? 'bg-[#0B2545] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Users className="w-5 h-5" aria-hidden="true" />
                </div>
                <span className="text-base font-bold text-[#0B2545]">Peserta</span>
              </button>
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Step 2: Identity Fields */}
          <div className="space-y-5">
            <h2 className="text-sm font-bold text-[#0B2545]">
              2. Data Identitas &amp; Instansi
            </h2>

            <div className="grid grid-cols-1 gap-5">
              <div>
                <label htmlFor="att-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Nama Lengkap <span className="text-red-600">*</span>
                </label>
                <input
                  id="att-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Dr. Budi Santoso, M.Si."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Instansi (Kementerian / Lembaga Terbaru 2026, A–Z) <span className="text-red-600">*</span>
                </label>
                <InstitutionCombobox value={institution} onChange={setInstitution} />
              </div>

              <div>
                <label htmlFor="att-unit" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Unit Kerja <span className="text-red-600">*</span>
                </label>
                <input
                  id="att-unit"
                  type="text"
                  required
                  value={unitKerja}
                  onChange={(e) => setUnitKerja(e.target.value)}
                  placeholder="Tuliskan nama unit kerja Anda..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="att-pangkat" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Pangkat / Golongan <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="att-pangkat"
                    required
                    value={selectedPangkat}
                    onChange={(e) => setSelectedPangkat(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  >
                    <option value="">Pilih pangkat / golongan...</option>
                    {PANGKAT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="att-jabatan" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Jabatan <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="att-jabatan"
                    required
                    value={selectedJabatan}
                    onChange={(e) => setSelectedJabatan(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  >
                    <option value="">Pilih kategori jabatan...</option>
                    {JABATAN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedPangkat === 'Lainnya (Isi Manual)' && (
                <div>
                  <label htmlFor="att-custom-pangkat" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Sebutkan Pangkat / Golongan Anda <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="att-custom-pangkat"
                    type="text"
                    required
                    value={customPangkat}
                    onChange={(e) => setCustomPangkat(e.target.value)}
                    placeholder="Tuliskan pangkat / golongan..."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>
              )}

              {selectedJabatan === 'Lainnya (Isi Manual)' && (
                <div>
                  <label htmlFor="att-custom-jabatan" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Sebutkan Jabatan Anda <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="att-custom-jabatan"
                    type="text"
                    required
                    value={customJabatan}
                    onChange={(e) => setCustomJabatan(e.target.value)}
                    placeholder="Tuliskan nama jabatan lengkap..."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>
              )}

              {showEmailField && (
                <div>
                  <label htmlFor="att-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Alamat Email Aktif <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="att-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@instansi.go.id"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Conditional Bank & NPWP section (Neutral label, never mentions Honorarium) */}
          {showBankFields && (
            <>
              <hr className="border-slate-200" />
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[#0B2545]">
                    3. Data Rekening &amp; NPWP
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Diperlukan untuk kelengkapan administrasi keuangan narasumber.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="att-bank" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Nama Bank
                    </label>
                    <select
                      id="att-bank"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                    >
                      <option value="">Pilih Bank...</option>
                      {BANK_OPTIONS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="att-rekening" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Nomor Rekening <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="att-rekening"
                      type="text"
                      required
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value)}
                      placeholder="Contoh: 1230004567890"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                    />
                  </div>

                  <div>
                    <label htmlFor="att-npwp" className="block text-sm font-medium text-slate-700 mb-1.5">
                      NPWP (15 / 16 Digit) <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="att-npwp"
                      type="text"
                      required
                      value={npwp}
                      onChange={(e) => setNpwp(e.target.value)}
                      placeholder="Contoh: 09.254.294.3-407.000"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          <hr className="border-slate-200" />

          {/* Digital Signature */}
          <div className="space-y-3">
            <label className="block text-sm font-bold text-[#0B2545]">
              {showBankFields ? '4.' : '3.'} Tanda Tangan Digital <span className="text-red-600">*</span>
            </label>
            <SignaturePad
              value={signatureData}
              onChange={setSignatureData}
              hasError={Boolean(formError && !signatureData)}
            />
          </div>

          {formError && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <p className="text-xs text-slate-500">
              Dengan mengirim formulir ini, Anda menyatakan data kehadiran yang diisi adalah benar.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#133863] disabled:bg-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              {submitting ? 'Menyimpan Presensi...' : 'Kirim Presensi Sekarang'}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
