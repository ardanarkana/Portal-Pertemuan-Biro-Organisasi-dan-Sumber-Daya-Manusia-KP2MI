import type { MeetingStatus, NarasumberType } from '../types.ts';

export function formatIndonesianDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeID(isoStr: string): string {
  if (!isoStr) return '-';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return isoStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getStatusLabel(status: MeetingStatus): string {
  switch (status) {
    case 'berlangsung':
      return 'Sedang Berlangsung';
    case 'terjadwal':
      return 'Terjadwal';
    case 'selesai':
      return 'Selesai';
    default:
      return status;
  }
}

export function getNarasumberTypeLabel(type: NarasumberType): string {
  return type === 'honorarium' ? 'Narasumber Honorarium' : 'Narasumber Non-Honorarium';
}

export function getSafeExternalUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function getSafeEmbedUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    // Convert standard YouTube / YouTube Live links to embed format
    if (host.includes('youtube.com')) {
      if (parsed.pathname.startsWith('/embed/')) {
        return parsed.toString();
      }
      if (parsed.pathname.startsWith('/live/')) {
        const videoId = parsed.pathname.split('/live/')[1]?.split('/')[0];
        if (videoId) return `https://www.youtube.com/embed/${videoId}?autoplay=0&rel=0`;
      }
      const v = parsed.searchParams.get('v');
      if (v) {
        return `https://www.youtube.com/embed/${v}?autoplay=0&rel=0`;
      }
    }
    if (host === 'youtu.be') {
      const videoId = parsed.pathname.replace(/^\//, '').split('/')[0];
      if (videoId) return `https://www.youtube.com/embed/${videoId}?autoplay=0&rel=0`;
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

export function getZoomWebClientUrl(zoomLink: string, meetingIdText?: string): string | null {
  const fromText = (meetingIdText || '').replace(/\D/g, '');
  if (fromText.length >= 9 && fromText.length <= 12) {
    return `https://app.zoom.us/wc/join/${fromText}`;
  }
  try {
    const parsed = new URL(zoomLink);
    if (!parsed.hostname.toLowerCase().includes('zoom.us')) return null;
    const match = parsed.pathname.match(/\/(?:j|wc\/join)\/(\d{9,12})/);
    if (match?.[1]) {
      return `https://app.zoom.us/wc/join/${match[1]}`;
    }
    return null;
  } catch {
    return null;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadMeetingMinutesDoc(params: {
  title: string;
  meetingDate: string;
  startTime: string;
  endTime: string;
  hostUnit: string;
  summaryText: string;
  minutesNotes?: string;
  attendees?: Array<{
    full_name: string;
    role_type: string;
    rank?: string;
    position: string;
    unit_kerja: string;
    institution: string;
  }>;
}): void {
  const {
    title,
    meetingDate,
    startTime,
    endTime,
    hostUnit,
    summaryText,
    minutesNotes,
    attendees = [],
  } = params;

  const formattedSummary = escapeHtml(summaryText || 'Belum ada ringkasan rapat.')
    .replace(/\r?\n/g, '<br/>');
  const formattedNotes = minutesNotes?.trim()
    ? `<h3>Catatan / Transkrip Pertemuan</h3><p>${escapeHtml(minutesNotes.trim()).replace(/\r?\n/g, '<br/>')}</p>`
    : '';

  const attendeeRows = attendees.length
    ? `<h3>Daftar Hadir (${attendees.length} Orang)</h3>
       <table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%;font-size:10.5pt;">
         <thead>
           <tr style="background:#f1f5f9;">
             <th>No</th>
             <th>Nama</th>
             <th>Peran</th>
             <th>Pangkat / Golongan</th>
             <th>Jabatan</th>
             <th>Unit Kerja &amp; Instansi</th>
           </tr>
         </thead>
         <tbody>
           ${attendees
             .map(
               (a, i) => `<tr>
                 <td>${i + 1}</td>
                 <td>${escapeHtml(a.full_name)}</td>
                 <td>${a.role_type === 'narasumber' ? 'Narasumber' : 'Peserta'}</td>
                 <td>${escapeHtml(a.rank || '-')}</td>
                 <td>${escapeHtml(a.position)}</td>
                 <td>${escapeHtml(a.unit_kerja)} — ${escapeHtml(a.institution)}</td>
               </tr>`
             )
             .join('')}
         </tbody>
       </table>`
    : '';

  const docHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="id">
<head><meta charset="utf-8"/><title>Notulensi - ${escapeHtml(title)}</title></head>
<body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#0f172a;line-height:1.5;">
  <div style="text-align:center;border-bottom:2px solid #0B2545;padding-bottom:10px;margin-bottom:16px;">
    <div style="font-weight:bold;font-size:13pt;text-transform:uppercase;">Kementerian Pelindungan Pekerja Migran Indonesia</div>
    <div style="font-weight:bold;font-size:11.5pt;">Biro Organisasi dan Sumber Daya Manusia</div>
    <div style="font-size:10pt;color:#475569;">Dokumen Notulensi &amp; Summary Pertemuan Daring</div>
  </div>
  <table style="width:100%;margin-bottom:16px;font-size:10.5pt;">
    <tr><td style="width:160px;"><strong>Nama Pertemuan</strong></td><td>: ${escapeHtml(title)}</td></tr>
    <tr><td><strong>Tanggal</strong></td><td>: ${escapeHtml(formatIndonesianDate(meetingDate))}</td></tr>
    <tr><td><strong>Waktu</strong></td><td>: ${escapeHtml(startTime)} – ${escapeHtml(endTime)} WIB</td></tr>
    <tr><td><strong>Unit Penyelenggara</strong></td><td>: ${escapeHtml(hostUnit)}</td></tr>
  </table>
  <h3>Notulensi &amp; Summary Rapat</h3>
  <div>${formattedSummary}</div>
  ${formattedNotes}
  ${attendeeRows}
</body>
</html>`;

  const blob = new Blob(['\uFEFF', docHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
  a.href = url;
  a.download = `notulensi-${slug || 'rapat-kp2mi'}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

