import { GoogleGenAI } from '@google/genai';

export interface MeetingSummarySource {
  title: string;
  description: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  host_unit: string;
  minutes_notes: string;
  minutes_doc_name: string;
  minutes_doc_mime: string;
  minutes_doc_data: string;
}

export interface AttendeeSummaryItem {
  role_type: string;
  full_name: string;
  institution: string;
  unit_kerja: string;
  position: string;
  rank: string;
}

const SYSTEM_INSTRUCTION = `Anda adalah Sekretaris Rapat / Notulis resmi di Biro Organisasi dan Sumber Daya Manusia, Kementerian Pelindungan Pekerja Migran Indonesia (KP2MI).
Tugas Anda menyusun dokumen Notulensi & Summary Rapat berbahasa Indonesia yang baku, rapi, terstruktur, dan faktual berdasarkan informasi pertemuan, daftar hadir, catatan rapat, transkrip Zoom, dan/atau dokumen terlampir.
Jangan mengarang fakta, angka, atau keputusan yang tidak tercantum pada sumber. Apabila catatan/transkrip belum rinci, susun ringkasan berdasarkan agenda resmi dan daftar peserta/narasumber serta tandai bagian tindak lanjut yang perlu dikonfirmasi notulis.
Gunakan format Markdown yang bersih dengan bagian:
## 1. Ringkasan Eksekutif
## 2. Pokok-Pokok Pembahasan
## 3. Keputusan & Kesepakatan Rapat
## 4. Rencana Tindak Lanjut (Action Items)`;

export async function generateMeetingMinutesWithAI(params: {
  meeting: MeetingSummarySource;
  attendees: AttendeeSummaryItem[];
  extraInstruction?: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum tersedia. Mohon atur API key di panel Settings > Secrets untuk mengaktifkan Summary AI.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const { meeting, attendees, extraInstruction } = params;

  const narasumberLines = attendees
    .filter((a) => a.role_type === 'narasumber')
    .map(
      (a, idx) =>
        `${idx + 1}. ${a.full_name} — ${a.position}${a.rank ? ` (${a.rank})` : ''}, ${a.unit_kerja}, ${a.institution}`
    );

  const pesertaCount = attendees.filter((a) => a.role_type === 'peserta').length;
  const pesertaPreview = attendees
    .filter((a) => a.role_type === 'peserta')
    .slice(0, 35)
    .map(
      (a, idx) =>
        `${idx + 1}. ${a.full_name} — ${a.position}${a.rank ? ` (${a.rank})` : ''}, ${a.institution}`
    );

  const textContextParts: string[] = [
    `Judul Pertemuan: ${meeting.title}`,
    `Tanggal & Waktu: ${meeting.meeting_date}, ${meeting.start_time}–${meeting.end_time} WIB`,
    `Unit Penyelenggara: ${meeting.host_unit}`,
    `Deskripsi/Agenda Awal: ${meeting.description || '-'}`,
    '',
    `Daftar Narasumber (${narasumberLines.length} orang):`,
    narasumberLines.length > 0 ? narasumberLines.join('\n') : '- Belum ada narasumber tercatat di presensi.',
    '',
    `Peserta Tercatat (${pesertaCount} orang):`,
    pesertaPreview.length > 0
      ? pesertaPreview.join('\n') + (pesertaCount > 35 ? `\n...dan ${pesertaCount - 35} peserta lainnya.` : '')
      : '- Belum ada peserta tercatat di presensi.',
  ];

  if (meeting.minutes_notes.trim()) {
    textContextParts.push('', 'Catatan / Transkrip Rapat Zoom:', meeting.minutes_notes.trim());
  }

  if (extraInstruction?.trim()) {
    textContextParts.push('', `Arahan Tambahan Operator: ${extraInstruction.trim()}`);
  }

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'document'; mime_type: 'application/pdf'; data: string }
  > = [];

  if (meeting.minutes_doc_data && meeting.minutes_doc_mime) {
    if (meeting.minutes_doc_mime === 'application/pdf') {
      inputBlocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: meeting.minutes_doc_data,
      });
    } else if (meeting.minutes_doc_mime.startsWith('text/')) {
      try {
        const decodedText = Buffer.from(meeting.minutes_doc_data, 'base64')
          .toString('utf8')
          .slice(0, 45_000);
        if (decodedText.trim()) {
          textContextParts.push(
            '',
            `Lampiran Dokumen/Transkrip (${meeting.minutes_doc_name || 'file teks'}):`,
            decodedText.trim()
          );
        }
      } catch {
        // Ignore malformed text attachment
      }
    }
  }

  const combinedText = textContextParts.join('\n');
  inputBlocks.push({
    type: 'text',
    text: combinedText,
  });

  const maxAttempts = 3;
  let lastError: unknown;
  let outputText: string | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: SYSTEM_INSTRUCTION,
        input: inputBlocks.length === 1 ? combinedText : inputBlocks,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });
      outputText = interaction.output_text?.trim();
      break;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.toLowerCase().includes('high demand') || msg.toLowerCase().includes('unavailable');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
    }
  }

  if (!outputText) {
    if (lastError instanceof Error) throw lastError;
    throw new Error('Model AI tidak mengembalikan teks ringkasan rapat.');
  }
  return outputText;
}
