import {
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AttendanceRecord,
  Meeting,
  MeetingStatus,
  NarasumberType,
  OperatorProfile,
} from '../types.ts';
import {
  downloadMeetingMinutesDoc,
  formatDateTimeID,
  formatIndonesianDate,
  formatShortDate,
  getNarasumberTypeLabel,
  getStatusLabel,
} from '../utils/formatters.ts';
import { SummaryContent } from './SummaryContent.tsx';

interface OperatorDashboardProps {
  token: string;
  operator: OperatorProfile;
  onRefreshPublicMeetings: () => Promise<void>;
  onAuthExpired: () => void;
}

type AdminTab = 'meetings' | 'recap' | 'operators';
type RoleFilter = 'all' | 'honorarium' | 'non_honorarium' | 'peserta';

interface MeetingFormState {
  id: string | null;
  title: string;
  description: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  zoom_link: string;
  live_embed_url: string;
  meeting_id_text: string;
  passcode: string;
  host_unit: string;
  narasumber_type: NarasumberType;
  status: MeetingStatus;
  is_attendance_open: boolean;
}

function emptyMeetingForm(): MeetingFormState {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: null,
    title: '',
    description: '',
    meeting_date: today,
    start_time: '09:00',
    end_time: '11:30',
    zoom_link: '',
    live_embed_url: '',
    meeting_id_text: '',
    passcode: '',
    host_unit: '',
    narasumber_type: 'honorarium',
    status: 'terjadwal',
    is_attendance_open: true,
  };
}

export function OperatorDashboard({
  token,
  operator,
  onRefreshPublicMeetings,
  onAuthExpired,
}: OperatorDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('meetings');

  // Admin meetings (includes narasumber_type)
  const [adminMeetings, setAdminMeetings] = useState<Meeting[]>([]);
  const [loadingMeetings, setLoadingMeetings] = useState(true);

  // Meetings form state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [meetingForm, setMeetingForm] = useState<MeetingFormState>(emptyMeetingForm);
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [meetingError, setMeetingError] = useState<string | null>(null);
  const [confirmDeleteMeetingId, setConfirmDeleteMeetingId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  // Recap state
  const [selectedMeetingId, setSelectedMeetingId] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [recapSearch, setRecapSearch] = useState('');
  const [attendances, setAttendances] = useState<AttendanceRecord[]>([]);
  const [loadingRecap, setLoadingRecap] = useState(false);
  const [recapError, setRecapError] = useState<string | null>(null);
  const [confirmDeleteAttId, setConfirmDeleteAttId] = useState<string | null>(null);
  const [previewSignature, setPreviewSignature] = useState<AttendanceRecord | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Notulensi & AI Summary state
  const [finishingMeetingId, setFinishingMeetingId] = useState<string | null>(null);
  const [minutesNotesDraft, setMinutesNotesDraft] = useState('');
  const [summaryTextDraft, setSummaryTextDraft] = useState('');
  const [extraInstructionDraft, setExtraInstructionDraft] = useState('');
  const [savingMinutes, setSavingMinutes] = useState(false);
  const [generatingAiSummary, setGeneratingAiSummary] = useState(false);
  const [uploadingMinutesDoc, setUploadingMinutesDoc] = useState(false);
  const [previewSummaryMode, setPreviewSummaryMode] = useState(true);
  const [minutesMsg, setMinutesMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Operators list & password update
  const [operatorsList, setOperatorsList] = useState<OperatorProfile[]>([]);
  const [loadingOperators, setLoadingOperators] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    }),
    [token]
  );

  const fetchAdminMeetings = useCallback(async () => {
    setLoadingMeetings(true);
    try {
      const response = await fetch('/api/admin/meetings', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (response.ok) {
        setAdminMeetings(data.meetings ?? []);
      }
    } finally {
      setLoadingMeetings(false);
    }
  }, [token, onAuthExpired]);

  const fetchAttendances = useCallback(async () => {
    setLoadingRecap(true);
    setRecapError(null);
    try {
      const params = new URLSearchParams();
      if (selectedMeetingId !== 'all') params.set('meeting_id', selectedMeetingId);
      if (roleFilter !== 'all') params.set('role_filter', roleFilter);

      const response = await fetch(`/api/admin/attendances?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Gagal memuat rekapan presensi.');
      setAttendances(data.attendances ?? []);
    } catch (err) {
      setRecapError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoadingRecap(false);
    }
  }, [selectedMeetingId, roleFilter, token, onAuthExpired]);

  const fetchOperators = useCallback(async () => {
    setLoadingOperators(true);
    try {
      const response = await fetch('/api/admin/operators', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (response.ok) {
        setOperatorsList(data.operators ?? []);
      }
    } finally {
      setLoadingOperators(false);
    }
  }, [token, onAuthExpired]);

  useEffect(() => {
    fetchAdminMeetings();
  }, [fetchAdminMeetings]);

  useEffect(() => {
    if (activeTab === 'recap') {
      fetchAttendances();
    } else if (activeTab === 'operators') {
      fetchOperators();
    }
  }, [activeTab, fetchAttendances, fetchOperators]);

  const openCreateForm = () => {
    setMeetingForm(emptyMeetingForm());
    setMeetingError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (m: Meeting) => {
    setMeetingForm({
      id: m.id,
      title: m.title,
      description: m.description,
      meeting_date: m.meeting_date,
      start_time: m.start_time,
      end_time: m.end_time,
      zoom_link: m.zoom_link,
      live_embed_url: m.live_embed_url ?? '',
      meeting_id_text: m.meeting_id_text,
      passcode: m.passcode,
      host_unit: m.host_unit,
      narasumber_type: m.narasumber_type ?? 'honorarium',
      status: m.status,
      is_attendance_open: m.is_attendance_open === 1,
    });
    setMeetingError(null);
    setIsFormOpen(true);
  };

  const handleSaveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setMeetingError(null);
    setSavingMeeting(true);
    try {
      const isEdit = Boolean(meetingForm.id);
      const url = isEdit
        ? `/api/admin/meetings/${encodeURIComponent(meetingForm.id!)}`
        : '/api/admin/meetings';
      const response = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: authHeaders,
        body: JSON.stringify(meetingForm),
      });
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal menyimpan jadwal pertemuan.');
      }
      await Promise.all([fetchAdminMeetings(), onRefreshPublicMeetings()]);
      setIsFormOpen(false);
      if (data.meeting?.status === 'selesai' && data.summary_error) {
        setSelectedMeetingId(data.meeting.id);
        setActiveTab('recap');
        setMinutesMsg({ type: 'err', text: `Rapat ditandai selesai, namun Summary AI gagal dibuat: ${data.summary_error}` });
      } else if (data.meeting?.status === 'selesai' && data.meeting?.summary_text) {
        setSelectedMeetingId(data.meeting.id);
        setActiveTab('recap');
        setMinutesMsg({ type: 'ok', text: 'Pertemuan selesai dan Summary AI telah otomatis dibuat.' });
      }
    } catch (err) {
      setMeetingError(err instanceof Error ? err.message : 'Gagal menyimpan pertemuan.');
    } finally {
      setSavingMeeting(false);
    }
  };

  const handleFinishAndSummarize = async (m: Meeting) => {
    setFinishingMeetingId(m.id);
    setMinutesMsg(null);
    try {
      const response = await fetch(`/api/admin/meetings/${encodeURIComponent(m.id)}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          title: m.title,
          description: m.description,
          meeting_date: m.meeting_date,
          start_time: m.start_time,
          end_time: m.end_time,
          zoom_link: m.zoom_link,
          live_embed_url: m.live_embed_url ?? '',
          meeting_id_text: m.meeting_id_text,
          passcode: m.passcode,
          host_unit: m.host_unit,
          narasumber_type: m.narasumber_type ?? 'honorarium',
          status: 'selesai',
          is_attendance_open: m.is_attendance_open === 1,
        }),
      });
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal menyelesaikan pertemuan.');
      }
      await Promise.all([fetchAdminMeetings(), onRefreshPublicMeetings()]);
      setSelectedMeetingId(m.id);
      setActiveTab('recap');
      if (data.summary_error) {
        setMinutesMsg({
          type: 'err',
          text: `Rapat telah ditandai selesai, namun pembuatan Summary AI otomatis gagal: ${data.summary_error}`,
        });
      } else {
        setMinutesMsg({
          type: 'ok',
          text: 'Zoom selesai. Notulensi dan Summary Rapat AI otomatis tersedia di bawah.',
        });
      }
    } catch (err) {
      setMeetingError(err instanceof Error ? err.message : 'Gagal menyelesaikan pertemuan.');
    } finally {
      setFinishingMeetingId(null);
    }
  };

  const handleDeleteMeeting = async (id: string) => {
    const response = await fetch(`/api/admin/meetings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
      onAuthExpired();
      return;
    }
    setConfirmDeleteMeetingId(null);
    await Promise.all([fetchAdminMeetings(), onRefreshPublicMeetings()]);
  };

  const handleCopyPresensiLink = async (meetingId: string) => {
    const shareUrl = `${window.location.origin}/?meeting=${encodeURIComponent(meetingId)}&view=presensi`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLinkId(meetingId);
      setTimeout(() => setCopiedLinkId((curr) => (curr === meetingId ? null : curr)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDeleteAttendance = async (id: string) => {
    const response = await fetch(`/api/admin/attendances/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
      onAuthExpired();
      return;
    }
    setConfirmDeleteAttId(null);
    await Promise.all([fetchAttendances(), fetchAdminMeetings(), onRefreshPublicMeetings()]);
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const params = new URLSearchParams();
      if (selectedMeetingId !== 'all') params.set('meeting_id', selectedMeetingId);
      const response = await fetch(`/api/admin/attendances/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      if (!response.ok) throw new Error('Gagal mengunduh CSV.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `rekapan-presensi-biro-osdm-kp2mi-${selectedMeetingId === 'all' ? 'semua' : selectedMeetingId}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    try {
      const response = await fetch('/api/admin/operators/password', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Gagal memperbarui password.');
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg({ type: 'ok', text: 'Password berhasil diperbarui.' });
    } catch (err) {
      setPwMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui password.',
      });
    }
  };

  const filteredAttendances = useMemo(() => {
    const q = recapSearch.trim().toLowerCase();
    if (!q) return attendances;
    return attendances.filter(
      (row) =>
        row.full_name.toLowerCase().includes(q) ||
        row.institution.toLowerCase().includes(q) ||
        row.unit_kerja.toLowerCase().includes(q) ||
        (row.rank || '').toLowerCase().includes(q) ||
        row.position.toLowerCase().includes(q)
    );
  }, [attendances, recapSearch]);

  const recapCounts = useMemo(() => {
    const total = filteredAttendances.length;
    const honorarium = filteredAttendances.filter(
      (a) => a.role_type === 'narasumber' && a.narasumber_category === 'honorarium'
    ).length;
    const nonHonorarium = filteredAttendances.filter(
      (a) => a.role_type === 'narasumber' && a.narasumber_category === 'non_honorarium'
    ).length;
    const peserta = filteredAttendances.filter((a) => a.role_type === 'peserta').length;
    return { total, honorarium, nonHonorarium, peserta };
  }, [filteredAttendances]);

  const selectedMeetingObj = useMemo(
    () => adminMeetings.find((m) => m.id === selectedMeetingId) ?? null,
    [adminMeetings, selectedMeetingId]
  );

  useEffect(() => {
    if (selectedMeetingObj) {
      setMinutesNotesDraft(selectedMeetingObj.minutes_notes ?? '');
      setSummaryTextDraft(selectedMeetingObj.summary_text ?? '');
      setPreviewSummaryMode(Boolean(selectedMeetingObj.summary_text));
    } else {
      setMinutesNotesDraft('');
      setSummaryTextDraft('');
    }
    setExtraInstructionDraft('');
  }, [
    selectedMeetingObj?.id,
    selectedMeetingObj?.minutes_notes,
    selectedMeetingObj?.summary_text,
  ]);

  const handleSaveMinutes = async () => {
    if (!selectedMeetingObj) return;
    setSavingMinutes(true);
    setMinutesMsg(null);
    try {
      const response = await fetch(
        `/api/admin/meetings/${encodeURIComponent(selectedMeetingObj.id)}/minutes`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            minutes_notes: minutesNotesDraft,
            summary_text: summaryTextDraft,
          }),
        }
      );
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Gagal menyimpan notulensi.');
      await Promise.all([fetchAdminMeetings(), onRefreshPublicMeetings()]);
      setMinutesMsg({ type: 'ok', text: 'Notulensi dan summary rapat berhasil disimpan.' });
    } catch (err) {
      setMinutesMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan notulensi.',
      });
    } finally {
      setSavingMinutes(false);
    }
  };

  const handleGenerateAiSummary = async () => {
    if (!selectedMeetingObj) return;
    setGeneratingAiSummary(true);
    setMinutesMsg(null);
    try {
      const response = await fetch(
        `/api/admin/meetings/${encodeURIComponent(selectedMeetingObj.id)}/ai-summary`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            minutes_notes: minutesNotesDraft,
            extra_instruction: extraInstructionDraft,
          }),
        }
      );
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Gagal menyusun Summary AI.');
      setSummaryTextDraft(data.summary_text ?? '');
      setPreviewSummaryMode(true);
      await Promise.all([fetchAdminMeetings(), onRefreshPublicMeetings()]);
      setMinutesMsg({
        type: 'ok',
        text: 'Summary & Notulensi Rapat berhasil disusun oleh AI dan disimpan.',
      });
    } catch (err) {
      setMinutesMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyusun Summary AI.',
      });
    } finally {
      setGeneratingAiSummary(false);
    }
  };

  const handleUploadMinutesDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedMeetingObj) return;

    if (file.size > 4 * 1024 * 1024) {
      setMinutesMsg({ type: 'err', text: 'Ukuran dokumen notulensi maksimal 4 MB.' });
      return;
    }

    setUploadingMinutesDoc(true);
    setMinutesMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
        reader.readAsDataURL(file);
      });

      const response = await fetch(
        `/api/admin/meetings/${encodeURIComponent(selectedMeetingObj.id)}/minutes`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            minutes_doc_name: file.name,
            minutes_doc_mime: file.type || '',
            minutes_doc_data: dataUrl,
          }),
        }
      );
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Gagal mengunggah dokumen notulensi.');
      await Promise.all([fetchAdminMeetings(), onRefreshPublicMeetings()]);
      setMinutesMsg({ type: 'ok', text: `Dokumen "${file.name}" berhasil dilampirkan.` });
    } catch (err) {
      setMinutesMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah dokumen.',
      });
    } finally {
      setUploadingMinutesDoc(false);
    }
  };

  const handleRemoveMinutesDoc = async () => {
    if (!selectedMeetingObj) return;
    setUploadingMinutesDoc(true);
    setMinutesMsg(null);
    try {
      const response = await fetch(
        `/api/admin/meetings/${encodeURIComponent(selectedMeetingObj.id)}/minutes`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({ remove_doc: true }),
        }
      );
      if (response.status === 401) {
        onAuthExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Gagal menghapus lampiran.');
      await Promise.all([fetchAdminMeetings(), onRefreshPublicMeetings()]);
      setMinutesMsg({ type: 'ok', text: 'Lampiran dokumen notulensi telah dihapus.' });
    } catch (err) {
      setMinutesMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus lampiran.',
      });
    } finally {
      setUploadingMinutesDoc(false);
    }
  };

  const handleDownloadAdminMinutesDoc = async (meeting: Meeting) => {
    const response = await fetch(
      `/api/admin/meetings/${encodeURIComponent(meeting.id)}/minutes-doc`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (response.status === 401) {
      onAuthExpired();
      return;
    }
    if (!response.ok) {
      setMinutesMsg({ type: 'err', text: 'Gagal mengunduh dokumen notulensi.' });
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = meeting.minutes_doc_name || 'notulensi-rapat';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Screen Header & Sub-navigation */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-start gap-3.5">
          <img
            src="/src/assets/images/logo_kp2mi.svg"
            alt="Logo KP2MI"
            className="h-11 w-11 object-contain shrink-0 mt-0.5"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#9A6E12]">
              Panel Operator Biro OSDM KP2MI
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0B2545] mt-0.5">
              Manajemen Pertemuan &amp; Rekapitulasi Presensi
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Masuk sebagai <strong className="text-slate-900">{operator.full_name}</strong> ({operator.username})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveTab('meetings')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'meetings'
                ? 'bg-white text-[#0B2545] shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarPlus className="w-4 h-4" aria-hidden="true" />
            Jadwal &amp; Link Zoom
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recap')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'recap'
                ? 'bg-white text-[#0B2545] shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
            Rekapan Absensi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('operators')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'operators'
                ? 'bg-white text-[#0B2545] shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" aria-hidden="true" />
            Akun Operator
          </button>
        </div>
      </div>

      {/* TAB 1: MANAGE MEETINGS */}
      {activeTab === 'meetings' && (
        <section className="no-print space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#0B2545]">Daftar Pertemuan Biro OSDM KP2MI</h2>
              <p className="text-sm text-slate-600">
                Pengaturan Honorarium / Non-Honorarium hanya terlihat oleh operator di panel ini dan tidak ditampilkan kepada peserta maupun narasumber.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4" aria-hidden="true" />
              Tambah Pertemuan
            </button>
          </div>

          {isFormOpen && (
            <form
              onSubmit={handleSaveMeeting}
              className="bg-white border border-slate-300 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm"
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <h3 className="text-lg font-bold text-[#0B2545]">
                  {meetingForm.id ? 'Ubah Data Pertemuan' : 'Input Jadwal & Link Pertemuan Baru'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
                  aria-label="Tutup formulir"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="md:col-span-2">
                  <label htmlFor="m-title" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Nama Pertemuan / Judul Rapat <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="m-title"
                    type="text"
                    required
                    value={meetingForm.title}
                    onChange={(e) => setMeetingForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Contoh: Rapat Koordinasi Penataan SDM Aparatur KP2MI"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="m-desc" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Agenda / Keterangan Singkat
                  </label>
                  <textarea
                    id="m-desc"
                    rows={2}
                    value={meetingForm.description}
                    onChange={(e) => setMeetingForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Ringkasan topik pertemuan untuk peserta dan narasumber..."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>

                <div>
                  <label htmlFor="m-date" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Tanggal Pertemuan <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="m-date"
                    type="date"
                    required
                    value={meetingForm.meeting_date}
                    onChange={(e) => setMeetingForm((p) => ({ ...p, meeting_date: e.target.value }))}
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="m-start" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Jam Mulai (WIB) <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="m-start"
                      type="time"
                      required
                      value={meetingForm.start_time}
                      onChange={(e) => setMeetingForm((p) => ({ ...p, start_time: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-end" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Jam Selesai (WIB) <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="m-end"
                      type="time"
                      required
                      value={meetingForm.end_time}
                      onChange={(e) => setMeetingForm((p) => ({ ...p, end_time: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                    />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="m-zoom" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Link Pertemuan / Zoom Meeting <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="m-zoom"
                    type="url"
                    required
                    value={meetingForm.zoom_link}
                    onChange={(e) => setMeetingForm((p) => ({ ...p, zoom_link: e.target.value }))}
                    placeholder="https://zoom.us/j/..."
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="m-live-embed" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Link Live Video / YouTube Live (Opsional)
                  </label>
                  <input
                    id="m-live-embed"
                    type="url"
                    value={meetingForm.live_embed_url}
                    onChange={(e) => setMeetingForm((p) => ({ ...p, live_embed_url: e.target.value }))}
                    placeholder="https://www.youtube.com/watch?v=... atau https://www.youtube.com/live/..."
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    Jika diisi (mis. dari fitur Zoom Live on YouTube), pemutar video langsung akan tampil otomatis di beranda saat pertemuan berstatus Sedang Berlangsung.
                  </p>
                </div>

                <div>
                  <label htmlFor="m-mid" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Meeting ID (Opsional)
                  </label>
                  <input
                    id="m-mid"
                    type="text"
                    value={meetingForm.meeting_id_text}
                    onChange={(e) => setMeetingForm((p) => ({ ...p, meeting_id_text: e.target.value }))}
                    placeholder="948 2710 3456"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>

                <div>
                  <label htmlFor="m-pass" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Passcode Zoom (Opsional)
                  </label>
                  <input
                    id="m-pass"
                    type="text"
                    value={meetingForm.passcode}
                    onChange={(e) => setMeetingForm((p) => ({ ...p, passcode: e.target.value }))}
                    placeholder="OSDM2026"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>

                <div>
                  <label htmlFor="m-unit" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Unit Kerja (Diisi Manual) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="m-unit"
                    type="text"
                    required
                    value={meetingForm.host_unit}
                    onChange={(e) => setMeetingForm((p) => ({ ...p, host_unit: e.target.value }))}
                    placeholder="Contoh: Biro Organisasi dan Sumber Daya Manusia"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>

                <div>
                  <label htmlFor="m-status" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Status Pertemuan
                  </label>
                  <select
                    id="m-status"
                    value={meetingForm.status}
                    onChange={(e) =>
                      setMeetingForm((p) => ({ ...p, status: e.target.value as MeetingStatus }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  >
                    <option value="terjadwal">Terjadwal</option>
                    <option value="berlangsung">Sedang Berlangsung</option>
                    <option value="selesai">Selesai</option>
                  </select>
                </div>

                {/* Operator-only Narasumber Honorarium vs Non-Honorarium */}
                <div className="md:col-span-2 pt-2">
                  <label className="block text-sm font-bold text-[#0B2545] mb-2">
                    Pengaturan Narasumber (Khusus Operator) <span className="text-red-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <button
                      type="button"
                      onClick={() =>
                        setMeetingForm((p) => ({ ...p, narasumber_type: 'honorarium' }))
                      }
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                        meetingForm.narasumber_type === 'honorarium'
                          ? 'border-[#0B2545] bg-[#0B2545]/[0.04] ring-1 ring-[#0B2545]'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className="text-sm font-bold text-[#0B2545]">Narasumber Honorarium</p>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        Menampilkan kolom Nomor Rekening &amp; NPWP pada formulir presensi Narasumber (status Honorarium tetap dirahasiakan dari tampilan publik).
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setMeetingForm((p) => ({ ...p, narasumber_type: 'non_honorarium' }))
                      }
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                        meetingForm.narasumber_type === 'non_honorarium'
                          ? 'border-[#0B2545] bg-[#0B2545]/[0.04] ring-1 ring-[#0B2545]'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className="text-sm font-bold text-[#0B2545]">Narasumber Non-Honorarium</p>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        Menyembunyikan kolom Nomor Rekening &amp; NPWP pada formulir presensi Narasumber.
                      </p>
                    </button>
                  </div>
                </div>

                <div className="md:col-span-2 flex items-center gap-3 pt-1">
                  <input
                    id="m-open"
                    type="checkbox"
                    checked={meetingForm.is_attendance_open}
                    onChange={(e) =>
                      setMeetingForm((p) => ({ ...p, is_attendance_open: e.target.checked }))
                    }
                    className="w-4 h-4 accent-[#0B2545] rounded"
                  />
                  <label htmlFor="m-open" className="text-sm text-slate-700 cursor-pointer">
                    Buka pengisian formulir presensi untuk peserta &amp; narasumber
                  </label>
                </div>
              </div>

              {meetingError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {meetingError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingMeeting}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#133863] disabled:bg-slate-400 rounded-lg cursor-pointer"
                >
                  {savingMeeting ? 'Menyimpan...' : meetingForm.id ? 'Simpan Perubahan' : 'Terbitkan Pertemuan'}
                </button>
              </div>
            </form>
          )}

          {/* Meetings Table */}
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-x-auto shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3.5 px-4">Jadwal</th>
                  <th className="py-3.5 px-4">Nama Pertemuan &amp; Unit</th>
                  <th className="py-3.5 px-4">Opsi Narasumber</th>
                  <th className="py-3.5 px-4 text-right">Hadir</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {loadingMeetings ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Memuat daftar pertemuan...
                    </td>
                  </tr>
                ) : adminMeetings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Belum ada pertemuan. Klik &ldquo;Tambah Pertemuan&rdquo; untuk membuat jadwal pertama.
                    </td>
                  </tr>
                ) : (
                  adminMeetings.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-4 px-4 align-top whitespace-nowrap">
                        <p className="font-medium text-slate-900 tabular-nums">
                          {formatShortDate(m.meeting_date)}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                          {m.start_time}–{m.end_time} WIB
                        </p>
                        <p className="text-xs text-slate-500 mt-1">{getStatusLabel(m.status)}</p>
                      </td>

                      <td className="py-4 px-4 align-top max-w-md">
                        <p className="font-semibold text-[#0B2545]">{m.title}</p>
                        <p className="text-xs text-slate-500 mt-1">{m.host_unit}</p>
                        <p className="text-xs font-mono text-teal-700 truncate mt-1">{m.zoom_link}</p>
                      </td>

                      <td className="py-4 px-4 align-top whitespace-nowrap">
                        <p className="font-medium text-slate-900">
                          {m.narasumber_type ? getNarasumberTypeLabel(m.narasumber_type) : '-'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Presensi: {m.is_attendance_open === 1 ? 'Dibuka' : 'Ditutup'}
                        </p>
                      </td>

                      <td className="py-4 px-4 align-top text-right whitespace-nowrap font-mono tabular-nums">
                        <p className="font-bold text-[#0B2545]">{m.total_attendees ?? 0}</p>
                        <p className="text-xs text-slate-500">
                          {m.narasumber_count ?? 0} Nrs · {m.peserta_count ?? 0} Pst
                        </p>
                      </td>

                      <td className="py-4 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {m.status !== 'selesai' && (
                            <button
                              type="button"
                              disabled={finishingMeetingId === m.id}
                              onClick={() => handleFinishAndSummarize(m)}
                              title="Tandai Zoom selesai dan buat Summary AI otomatis"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-md cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              {finishingMeetingId === m.id ? 'Memproses...' : 'Selesaikan'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMeetingId(m.id);
                              setMinutesMsg(null);
                              setActiveTab('recap');
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-[#0B2545] bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                          >
                            Rekap
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyPresensiLink(m.id)}
                            title="Salin tautan presensi langsung"
                            className="p-1.5 text-slate-600 hover:text-[#0B2545] hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            {copiedLinkId === m.id ? (
                              <Check className="w-4 h-4 text-teal-700" aria-hidden="true" />
                            ) : (
                              <Copy className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditForm(m)}
                            title="Ubah pertemuan"
                            className="p-1.5 text-slate-600 hover:text-[#0B2545] hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>

                          {confirmDeleteMeetingId === m.id ? (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteMeeting(m.id)}
                                className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMeetingId(null)}
                                className="px-2 py-1 text-xs text-slate-600 bg-slate-100 rounded cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMeetingId(m.id)}
                              title="Hapus pertemuan"
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: ATTENDANCE RECAP */}
      {activeTab === 'recap' && (
        <section className="space-y-6">
          {/* Print Letterhead */}
          <div className="hidden print-only border-b-2 border-black pb-3 mb-4">
            <div className="flex items-center justify-center gap-3">
              <img
                src="/src/assets/images/logo_kp2mi.svg"
                alt="Logo KP2MI"
                className="h-12 w-12 object-contain"
              />
              <div className="text-center">
                <h1 className="text-base font-bold uppercase tracking-wide">
                  Kementerian Pelindungan Pekerja Migran Indonesia
                </h1>
                <p className="text-sm font-semibold">
                  Biro Organisasi dan Sumber Daya Manusia
                </p>
                <p className="text-xs mt-0.5">
                  Daftar Hadir Pertemuan &amp; Rekapitulasi Presensi Digital
                </p>
              </div>
            </div>
            {selectedMeetingObj && (
              <div className="mt-3 text-xs space-y-0.5">
                <p>
                  <strong>Pertemuan:</strong> {selectedMeetingObj.title}
                </p>
                <p>
                  <strong>Waktu:</strong> {formatIndonesianDate(selectedMeetingObj.meeting_date)} ·{' '}
                  {selectedMeetingObj.start_time}–{selectedMeetingObj.end_time} WIB ·{' '}
                  {selectedMeetingObj.host_unit}
                </p>
              </div>
            )}
          </div>

          {/* Filter & Action Toolbar */}
          <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="recap-meeting" className="block text-xs font-medium text-slate-600 mb-1">
                  Filter Pertemuan
                </label>
                <select
                  id="recap-meeting"
                  value={selectedMeetingId}
                  onChange={(e) => setSelectedMeetingId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                >
                  <option value="all">Semua Pertemuan ({adminMeetings.length})</option>
                  {adminMeetings.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} ({m.meeting_date})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="recap-role" className="block text-xs font-medium text-slate-600 mb-1">
                  Kategori Kehadiran
                </label>
                <select
                  id="recap-role"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                >
                  <option value="all">Semua Kategori</option>
                  <option value="honorarium">Narasumber Honorarium</option>
                  <option value="non_honorarium">Narasumber Non-Honorarium</option>
                  <option value="peserta">Peserta</option>
                </select>
              </div>

              <div>
                <label htmlFor="recap-search" className="block text-xs font-medium text-slate-600 mb-1">
                  Cari Nama / Instansi / Unit
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="recap-search"
                    type="text"
                    value={recapSearch}
                    onChange={(e) => setRecapSearch(e.target.value)}
                    placeholder="Ketik nama atau instansi..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span>
                  Total: <strong className="font-mono tabular-nums text-[#0B2545]">{recapCounts.total}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Narasumber Honorarium:{' '}
                  <strong className="font-mono tabular-nums text-slate-900">{recapCounts.honorarium}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Narasumber Non-Honorarium:{' '}
                  <strong className="font-mono tabular-nums text-slate-900">{recapCounts.nonHonorarium}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Peserta: <strong className="font-mono tabular-nums text-slate-900">{recapCounts.peserta}</strong>
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={exportingCsv || filteredAttendances.length === 0}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  {exportingCsv ? 'Mengunduh...' : 'Unduh CSV (Excel)'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={filteredAttendances.length === 0}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  Cetak Daftar Hadir
                </button>
              </div>
            </div>
          </div>

          {recapError && (
            <div className="no-print p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              {recapError}
            </div>
          )}

          {/* Recap Data Table */}
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-x-auto shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-3">No</th>
                  <th className="py-3 px-3">Nama, Pangkat &amp; Jabatan</th>
                  <th className="py-3 px-3">Kategori</th>
                  <th className="py-3 px-3">Instansi &amp; Unit Kerja</th>
                  <th className="py-3 px-3">Email</th>
                  <th className="py-3 px-3">Rekening &amp; NPWP</th>
                  <th className="py-3 px-3">Tanda Tangan</th>
                  <th className="no-print py-3 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                {loadingRecap ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      Memuat rekapan data presensi...
                    </td>
                  </tr>
                ) : filteredAttendances.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      Belum ada data kehadiran yang tercatat untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredAttendances.map((row, idx) => {
                    const kategoriLabel =
                      row.role_type === 'narasumber'
                        ? row.narasumber_category === 'honorarium'
                          ? 'Narasumber (Honorarium)'
                          : 'Narasumber (Non-Honorarium)'
                        : 'Peserta';

                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70 align-top">
                        <td className="py-3.5 px-3 font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-3.5 px-3">
                          <p className="font-semibold text-[#0B2545]">{row.full_name}</p>
                          {row.rank && (
                            <p className="text-xs font-medium text-slate-700 mt-0.5">{row.rank}</p>
                          )}
                          <p className="text-xs text-slate-600 mt-0.5">{row.position}</p>
                          {selectedMeetingId === 'all' && row.meeting_title && (
                            <p className="text-xs text-slate-400 mt-1">{row.meeting_title}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <p className="font-medium text-slate-800">{kategoriLabel}</p>
                          <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                            {formatDateTimeID(row.submitted_at)}
                          </p>
                        </td>
                        <td className="py-3.5 px-3 max-w-xs">
                          <p className="font-medium text-slate-900">{row.institution}</p>
                          <p className="text-xs text-slate-600 mt-0.5">{row.unit_kerja}</p>
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap text-xs text-slate-700">
                          {row.email || '—'}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {row.bank_account || row.npwp ? (
                            <div className="space-y-0.5 text-xs">
                              {row.bank_name && (
                                <p className="font-medium text-slate-700">{row.bank_name}</p>
                              )}
                              <p className="font-mono tabular-nums text-slate-900">
                                Rek: {row.bank_account || '—'}
                              </p>
                              <p className="font-mono tabular-nums text-slate-600">
                                NPWP: {row.npwp || '—'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3">
                          <button
                            type="button"
                            onClick={() => setPreviewSignature(row)}
                            className="p-1 bg-white border border-slate-200 rounded hover:border-[#0B2545] cursor-pointer"
                            title="Perbesar tanda tangan"
                          >
                            <img
                              src={row.signature_data}
                              alt={`Tanda tangan ${row.full_name}`}
                              className="h-10 w-24 object-contain"
                            />
                          </button>
                        </td>
                        <td className="no-print py-3.5 px-3 text-right whitespace-nowrap">
                          {confirmDeleteAttId === row.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteAttendance(row.id)}
                                className="px-2 py-1 text-xs font-semibold text-white bg-red-600 rounded cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAttId(null)}
                                className="px-2 py-1 text-xs text-slate-600 bg-slate-100 rounded cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAttId(row.id)}
                              title="Hapus entri presensi"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Print-only Notulensi & Summary section */}
          {selectedMeetingObj?.summary_text && (
            <div className="hidden print-only border-t-2 border-black pt-4 mt-6 space-y-2">
              <h2 className="text-sm font-bold uppercase">
                Notulensi &amp; Summary Rapat
              </h2>
              <SummaryContent text={selectedMeetingObj.summary_text} />
            </div>
          )}

          {/* Dokumen Notulensi & AI Meeting Summary Section */}
          <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5 shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-[#0B2545]/5 text-[#0B2545] rounded-lg shrink-0">
                  <FileText className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#0B2545]">
                    Dokumen Notulensi &amp; Summary Rapat (AI)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    Kelola dokumen notulensi, transkrip Zoom, dan ringkasan rapat otomatis berbasis AI. Ketika rapat diselesaikan, summary akan dibuat otomatis.
                  </p>
                </div>
              </div>

              {selectedMeetingObj && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedMeetingObj.has_minutes_doc && (
                    <button
                      type="button"
                      onClick={() => handleDownloadAdminMinutesDoc(selectedMeetingObj)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B2545] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Unduh Lampiran
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!summaryTextDraft.trim() && !minutesNotesDraft.trim()}
                    onClick={() =>
                      downloadMeetingMinutesDoc({
                        title: selectedMeetingObj.title,
                        meetingDate: selectedMeetingObj.meeting_date,
                        startTime: selectedMeetingObj.start_time,
                        endTime: selectedMeetingObj.end_time,
                        hostUnit: selectedMeetingObj.host_unit,
                        summaryText: summaryTextDraft,
                        minutesNotes: minutesNotesDraft,
                        attendees: filteredAttendances,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-[#133863] disabled:bg-slate-300 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Unduh Dokumen Notulensi (.doc)
                  </button>
                </div>
              )}
            </div>

            {!selectedMeetingObj ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3">
                <p className="text-sm font-medium text-slate-800">
                  Pilih salah satu pertemuan di bawah atau pada filter di atas untuk melihat, mengunggah dokumen notulensi, dan menyusun Summary AI rapat.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {adminMeetings.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedMeetingId(m.id);
                        setMinutesMsg(null);
                      }}
                      className="p-3.5 text-left bg-white border border-slate-200 hover:border-[#0B2545] rounded-xl transition-colors cursor-pointer space-y-1"
                    >
                      <p className="text-xs font-semibold text-[#9A6E12]">
                        {getStatusLabel(m.status)} · {formatShortDate(m.meeting_date)}
                      </p>
                      <p className="text-sm font-bold text-[#0B2545] line-clamp-2">{m.title}</p>
                      <p className="text-xs text-slate-500">
                        {m.summary_text ? 'Summary tersedia' : 'Belum ada summary'}
                        {m.has_minutes_doc ? ' · Ada lampiran' : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600">
                  <div>
                    <span className="font-semibold text-[#0B2545]">{selectedMeetingObj.title}</span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span>Status: {getStatusLabel(selectedMeetingObj.status)}</span>
                    {selectedMeetingObj.summary_generated_at && (
                      <>
                        <span className="mx-2" aria-hidden="true">·</span>
                        <span>Diperbarui: {formatDateTimeID(selectedMeetingObj.summary_generated_at)} WIB</span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B2545] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer">
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      {uploadingMinutesDoc ? 'Mengunggah...' : 'Unggah PDF / Transkrip Zoom'}
                      <input
                        type="file"
                        accept=".pdf,.txt,.md,.vtt,.srt,application/pdf,text/plain,text/vtt,text/markdown"
                        onChange={handleUploadMinutesDoc}
                        disabled={uploadingMinutesDoc}
                        className="sr-only"
                      />
                    </label>
                    {selectedMeetingObj.has_minutes_doc && (
                      <button
                        type="button"
                        onClick={handleRemoveMinutesDoc}
                        disabled={uploadingMinutesDoc}
                        className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                      >
                        Hapus File ({selectedMeetingObj.minutes_doc_name})
                      </button>
                    )}
                  </div>
                </div>

                {minutesMsg && (
                  <div
                    className={`p-3.5 rounded-xl border text-sm ${
                      minutesMsg.type === 'ok'
                        ? 'bg-teal-50 border-teal-200 text-teal-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {minutesMsg.text}
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Left: Raw notes / Zoom transcript + AI trigger */}
                  <div className="space-y-3">
                    <label htmlFor="recap-notes" className="block text-sm font-bold text-[#0B2545]">
                      Catatan Rapat / Transkrip Zoom
                    </label>
                    <textarea
                      id="recap-notes"
                      rows={9}
                      value={minutesNotesDraft}
                      onChange={(e) => setMinutesNotesDraft(e.target.value)}
                      placeholder="Tempelkan transkrip Zoom, poin diskusi narasumber, atau catatan jalannya rapat di sini..."
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-[#0B2545]"
                    />

                    <div>
                      <label htmlFor="recap-ai-extra" className="block text-xs font-medium text-slate-600 mb-1">
                        Arahan Tambahan untuk AI (Opsional)
                      </label>
                      <input
                        id="recap-ai-extra"
                        type="text"
                        value={extraInstructionDraft}
                        onChange={(e) => setExtraInstructionDraft(e.target.value)}
                        placeholder="Contoh: Fokuskan pada keputusan anggaran dan tenggat waktu..."
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={generatingAiSummary}
                        onClick={handleGenerateAiSummary}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        {generatingAiSummary ? 'Menyusun Summary AI...' : 'Buat Summary & Notulensi AI'}
                      </button>

                      <button
                        type="button"
                        disabled={savingMinutes}
                        onClick={handleSaveMinutes}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B2545] bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                      >
                        {savingMinutes ? 'Menyimpan...' : 'Simpan Catatan & Summary'}
                      </button>
                    </div>
                  </div>

                  {/* Right: Summary & Notulensi output (Preview or Edit) */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#0B2545]">
                        Hasil Notulensi &amp; Summary Rapat
                      </span>
                      <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-xs">
                        <button
                          type="button"
                          onClick={() => setPreviewSummaryMode(true)}
                          className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                            previewSummaryMode ? 'bg-white text-[#0B2545] shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          Pratinjau
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewSummaryMode(false)}
                          className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                            !previewSummaryMode ? 'bg-white text-[#0B2545] shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          Edit Teks
                        </button>
                      </div>
                    </div>

                    {previewSummaryMode ? (
                      <div className="min-h-[268px] max-h-[380px] overflow-y-auto p-4 bg-slate-50 border border-slate-200 rounded-xl">
                        {summaryTextDraft.trim() ? (
                          <SummaryContent text={summaryTextDraft} />
                        ) : (
                          <p className="text-sm text-slate-500">
                            Belum ada summary rapat. Klik tombol &ldquo;Buat Summary &amp; Notulensi AI&rdquo; atau tulis manual pada tab Edit Teks.
                          </p>
                        )}
                      </div>
                    ) : (
                      <textarea
                        rows={11}
                        value={summaryTextDraft}
                        onChange={(e) => setSummaryTextDraft(e.target.value)}
                        placeholder="Ringkasan dan notulensi rapat resmi..."
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-[#0B2545]"
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: OPERATOR ACCOUNTS (LOCKED TO OFFICIAL 5 ACCOUNTS + PASSWORD CHANGE) */}
      {activeTab === 'operators' && (
        <section className="no-print grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-[#0B2545]">
                Database Akun Operator Biro OSDM KP2MI
              </h2>
              <p className="text-sm text-slate-600">
                Akses panel operator dibatasi hanya untuk akun resmi Biro OSDM KP2MI yang terdaftar di database.
              </p>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-x-auto shadow-[0_1px_3px_rgba(11,37,69,0.03)]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Username</th>
                    <th className="py-3 px-4">Nama &amp; Unit Kerja</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {loadingOperators ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-500">
                        Memuat daftar operator...
                      </td>
                    </tr>
                  ) : (
                    operatorsList.map((op) => (
                      <tr key={op.id}>
                        <td className="py-3.5 px-4 font-mono text-xs sm:text-sm font-medium text-[#0B2545]">
                          {op.username}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-900">{op.full_name}</p>
                          <p className="text-xs text-slate-500">{op.unit_kerja}</p>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-slate-600">
                          {op.id === operator.id ? 'Sedang Login' : 'Terdaftar'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5">
            <form
              onSubmit={handleChangePassword}
              className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4 shadow-[0_1px_3px_rgba(11,37,69,0.03)]"
            >
              <h3 className="text-base font-bold text-[#0B2545]">Ubah Password Akun Anda</h3>

              <div>
                <label htmlFor="pw-curr" className="block text-xs font-medium text-slate-700 mb-1">
                  Password Saat Ini
                </label>
                <input
                  id="pw-curr"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                />
              </div>

              <div>
                <label htmlFor="pw-new" className="block text-xs font-medium text-slate-700 mb-1">
                  Password Baru (Min. 8 karakter)
                </label>
                <input
                  id="pw-new"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B2545]"
                />
              </div>

              {pwMsg && (
                <p
                  className={`text-xs p-2.5 rounded-lg border ${
                    pwMsg.type === 'ok'
                      ? 'bg-teal-50 border-teal-200 text-teal-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {pwMsg.text}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg cursor-pointer"
              >
                Perbarui Password
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Signature Preview Modal */}
      {previewSignature && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setPreviewSignature(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-[#0B2545]">
                  {previewSignature.full_name}
                </h3>
                <p className="text-xs text-slate-500">{previewSignature.institution}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSignature(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup pratinjau"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex items-center justify-center">
              <img
                src={previewSignature.signature_data}
                alt={`Tanda tangan ${previewSignature.full_name}`}
                className="max-h-48 w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
