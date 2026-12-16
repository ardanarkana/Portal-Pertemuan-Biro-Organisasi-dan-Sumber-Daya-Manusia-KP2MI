import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  generateMeetingMinutesWithAI,
  type AttendeeSummaryItem,
  type MeetingSummarySource,
} from './src/server/aiSummary.ts';
import { db, generateId, hashPassword, hashToken, verifyPassword } from './src/server/db.ts';
import type { OperatorProfile } from './src/types.ts';

interface AuthenticatedRequest extends Request {
  operator?: OperatorProfile;
  sessionTokenHash?: string;
}

const PORT = 3000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 15) {
    return false;
  }
  entry.count += 1;
  return true;
}

function clearLoginRateLimit(key: string): void {
  loginAttempts.delete(key);
}

function validateHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function csvSafeCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/vtt',
  'text/markdown',
]);

function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 140) || 'notulensi-rapat';
}

function normalizeDocMime(rawMime: string, filename: string): string {
  const lowerMime = rawMime.trim().toLowerCase();
  if (ALLOWED_DOC_MIMES.has(lowerMime)) return lowerMime;
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.vtt') return 'text/vtt';
  if (ext === '.md') return 'text/markdown';
  if (ext === '.txt' || ext === '.srt') return 'text/plain';
  return '';
}

async function generateAndPersistMeetingSummary(
  meetingId: string,
  extraInstruction?: string
): Promise<{ summary_text: string; summary_generated_at: string }> {
  const meeting = db
    .prepare(
      `SELECT title, description, meeting_date, start_time, end_time, host_unit,
              minutes_notes, minutes_doc_name, minutes_doc_mime, minutes_doc_data
       FROM meetings WHERE id = ?`
    )
    .get(meetingId) as MeetingSummarySource | undefined;

  if (!meeting) {
    throw new Error('Pertemuan tidak ditemukan.');
  }

  const attendees = db
    .prepare(
      `SELECT role_type, full_name, institution, unit_kerja, position, rank
       FROM attendances WHERE meeting_id = ?
       ORDER BY role_type ASC, submitted_at ASC`
    )
    .all(meetingId) as AttendeeSummaryItem[];

  const summaryText = await generateMeetingMinutesWithAI({
    meeting,
    attendees,
    extraInstruction,
  });
  const generatedAt = new Date().toISOString();

  db.prepare(
    'UPDATE meetings SET summary_text = ?, summary_generated_at = ?, updated_at = ? WHERE id = ?'
  ).run(summaryText, generatedAt, generatedAt, meetingId);

  return { summary_text: summaryText, summary_generated_at: generatedAt };
}

function createOperatorSession(operatorId: number): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
  db.prepare(
    'INSERT INTO sessions (token_hash, operator_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, operatorId, expiresAt, now.toISOString());

  return rawToken;
}

function requireOperator(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi operator diperlukan. Silakan login terlebih dahulu.' });
    return;
  }

  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) {
    res.status(401).json({ error: 'Token sesi tidak valid.' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT o.id, o.username, o.full_name, o.unit_kerja, o.role, o.created_at, s.expires_at
       FROM sessions s
       JOIN operators o ON o.id = s.operator_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (OperatorProfile & { expires_at: string }) | undefined;

  if (!row || row.expires_at < nowIso) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Sesi telah berakhir. Silakan login kembali.' });
    return;
  }

  req.operator = {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    unit_kerja: row.unit_kerja,
    role: row.role,
    created_at: row.created_at,
  };
  req.sessionTokenHash = tokenHash;
  next();
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // --- AUTH ENDPOINTS (FIXED DATABASE OPERATOR ACCOUNTS ONLY) ---
  app.post('/api/auth/login', (req, res) => {
    const username = sanitizeText(req.body?.username, 64).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rateKey = `${req.ip || 'unknown'}:${username}`;

    if (!checkLoginRateLimit(rateKey)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan login. Silakan coba lagi dalam 15 menit.' });
      return;
    }

    if (!username || !password) {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }

    const row = db
      .prepare('SELECT id, username, full_name, unit_kerja, role, password_hash, created_at FROM operators WHERE username = ?')
      .get(username) as (OperatorProfile & { password_hash: string }) | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Username atau password salah.' });
      return;
    }

    clearLoginRateLimit(rateKey);
    const token = createOperatorSession(row.id);
    const operator: OperatorProfile = {
      id: row.id,
      username: row.username,
      full_name: row.full_name,
      unit_kerja: row.unit_kerja,
      role: row.role,
      created_at: row.created_at,
    };

    res.json({ token, operator });
  });

  app.get('/api/auth/me', requireOperator, (req: AuthenticatedRequest, res) => {
    res.json({ operator: req.operator });
  });

  app.post('/api/auth/logout', requireOperator, (req: AuthenticatedRequest, res) => {
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
    }
    res.json({ ok: true });
  });

  // --- PUBLIC MEETINGS & ATTENDANCE SUBMISSION (NO LOGIN REQUIRED, NO HONORARIUM EXPOSURE) ---
  app.get('/api/meetings', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT
          m.id, m.title, m.description, m.meeting_date, m.start_time, m.end_time,
          m.zoom_link, m.live_embed_url, m.meeting_id_text, m.passcode, m.host_unit,
          m.narasumber_type, m.status, m.is_attendance_open,
          m.summary_text, m.summary_generated_at, m.minutes_doc_name, m.minutes_doc_mime,
          CASE WHEN m.minutes_doc_data != '' THEN 1 ELSE 0 END AS has_minutes_doc,
          m.created_by, m.created_at, m.updated_at,
          COUNT(a.id) AS total_attendees,
          SUM(CASE WHEN a.role_type = 'narasumber' THEN 1 ELSE 0 END) AS narasumber_count,
          SUM(CASE WHEN a.role_type = 'peserta' THEN 1 ELSE 0 END) AS peserta_count
        FROM meetings m
        LEFT JOIN attendances a ON a.meeting_id = m.id
        GROUP BY m.id
        ORDER BY
          CASE m.status WHEN 'berlangsung' THEN 0 WHEN 'terjadwal' THEN 1 ELSE 2 END,
          m.meeting_date DESC,
          m.start_time ASC`
      )
      .all() as Array<Record<string, unknown>>;

    // Strip narasumber_type from public response; reveal summary & minutes doc once meeting finishes
    const meetings = rows.map(
      ({
        narasumber_type,
        summary_text,
        summary_generated_at,
        minutes_doc_name,
        minutes_doc_mime,
        has_minutes_doc,
        ...rest
      }) => {
        const isFinished = rest.status === 'selesai';
        return {
          ...rest,
          minutes_notes: '',
          summary_text: isFinished ? summary_text : '',
          summary_generated_at: isFinished ? summary_generated_at : '',
          minutes_doc_name: isFinished ? minutes_doc_name : '',
          minutes_doc_mime: isFinished ? minutes_doc_mime : '',
          has_minutes_doc: isFinished ? Boolean(has_minutes_doc) : false,
          requires_bank_info: narasumber_type === 'honorarium',
        };
      }
    );

    res.json({ meetings });
  });

  app.get('/api/meetings/:id', (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const row = db
      .prepare(
        `SELECT
          m.id, m.title, m.description, m.meeting_date, m.start_time, m.end_time,
          m.zoom_link, m.live_embed_url, m.meeting_id_text, m.passcode, m.host_unit,
          m.narasumber_type, m.status, m.is_attendance_open,
          m.summary_text, m.summary_generated_at, m.minutes_doc_name, m.minutes_doc_mime,
          CASE WHEN m.minutes_doc_data != '' THEN 1 ELSE 0 END AS has_minutes_doc,
          m.created_by, m.created_at, m.updated_at,
          COUNT(a.id) AS total_attendees,
          SUM(CASE WHEN a.role_type = 'narasumber' THEN 1 ELSE 0 END) AS narasumber_count,
          SUM(CASE WHEN a.role_type = 'peserta' THEN 1 ELSE 0 END) AS peserta_count
        FROM meetings m
        LEFT JOIN attendances a ON a.meeting_id = m.id
        WHERE m.id = ?
        GROUP BY m.id`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'Pertemuan tidak ditemukan.' });
      return;
    }

    const {
      narasumber_type,
      summary_text,
      summary_generated_at,
      minutes_doc_name,
      minutes_doc_mime,
      has_minutes_doc,
      ...rest
    } = row;
    const isFinished = rest.status === 'selesai';
    res.json({
      meeting: {
        ...rest,
        minutes_notes: '',
        summary_text: isFinished ? summary_text : '',
        summary_generated_at: isFinished ? summary_generated_at : '',
        minutes_doc_name: isFinished ? minutes_doc_name : '',
        minutes_doc_mime: isFinished ? minutes_doc_mime : '',
        has_minutes_doc: isFinished ? Boolean(has_minutes_doc) : false,
        requires_bank_info: narasumber_type === 'honorarium',
      },
    });
  });

  app.get('/api/meetings/:id/minutes-doc', (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const row = db
      .prepare(
        'SELECT status, minutes_doc_name, minutes_doc_mime, minutes_doc_data FROM meetings WHERE id = ?'
      )
      .get(id) as
      | {
          status: string;
          minutes_doc_name: string;
          minutes_doc_mime: string;
          minutes_doc_data: string;
        }
      | undefined;

    if (!row || row.status !== 'selesai' || !row.minutes_doc_data) {
      res.status(404).json({ error: 'Dokumen notulensi belum tersedia untuk pertemuan ini.' });
      return;
    }

    const safeMime = ALLOWED_DOC_MIMES.has(row.minutes_doc_mime)
      ? row.minutes_doc_mime
      : 'application/octet-stream';
    const safeName = sanitizeFilename(row.minutes_doc_name || 'notulensi-rapat');
    const fileBuf = Buffer.from(row.minutes_doc_data, 'base64');

    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(fileBuf);
  });

  app.post('/api/meetings/:id/attendance', (req, res) => {
    const meetingId = sanitizeText(req.params.id, 64);
    const meeting = db
      .prepare('SELECT id, narasumber_type, is_attendance_open FROM meetings WHERE id = ?')
      .get(meetingId) as
      | { id: string; narasumber_type: 'honorarium' | 'non_honorarium'; is_attendance_open: number }
      | undefined;

    if (!meeting) {
      res.status(404).json({ error: 'Pertemuan tidak ditemukan.' });
      return;
    }
    if (meeting.is_attendance_open !== 1) {
      res.status(403).json({ error: 'Presensi untuk pertemuan ini telah ditutup oleh operator.' });
      return;
    }

    const roleType = req.body?.role_type;
    if (roleType !== 'narasumber' && roleType !== 'peserta') {
      res.status(400).json({ error: 'Pilih peran kehadiran: Narasumber atau Peserta.' });
      return;
    }

    const fullName = sanitizeText(req.body?.full_name, 160);
    const institution = sanitizeText(req.body?.institution, 220);
    const unitKerja = sanitizeText(req.body?.unit_kerja, 180);
    const position = sanitizeText(req.body?.position, 160);
    const rank = sanitizeText(req.body?.rank, 120);
    const signatureData = typeof req.body?.signature_data === 'string' ? req.body.signature_data.trim() : '';

    if (!fullName || !institution || !unitKerja || !position || !rank) {
      res.status(400).json({ error: 'Nama, Instansi, Unit Kerja, Pangkat/Golongan, dan Jabatan wajib diisi.' });
      return;
    }

    if (!signatureData.startsWith('data:image/png;base64,') || signatureData.length > 350_000 || signatureData.length < 150) {
      res.status(400).json({ error: 'Tanda tangan digital wajib diisi dengan format yang valid.' });
      return;
    }

    let narasumberCategory: 'honorarium' | 'non_honorarium' | null = null;
    let email = '';
    let bankName = '';
    let bankAccount = '';
    let npwp = '';

    if (roleType === 'narasumber') {
      narasumberCategory = meeting.narasumber_type;
      email = sanitizeText(req.body?.email, 160);
      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'Alamat email yang valid wajib diisi untuk Narasumber.' });
        return;
      }

      if (meeting.narasumber_type === 'honorarium') {
        bankName = sanitizeText(req.body?.bank_name, 100);
        bankAccount = sanitizeText(req.body?.bank_account, 60);
        npwp = sanitizeText(req.body?.npwp, 40);

        if (!bankAccount) {
          res.status(400).json({ error: 'Nomor Rekening wajib diisi.' });
          return;
        }
        if (!npwp) {
          res.status(400).json({ error: 'NPWP wajib diisi.' });
          return;
        }
      }
    }

    const attendanceId = generateId('att');
    const submittedAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO attendances (
        id, meeting_id, role_type, narasumber_category,
        full_name, institution, unit_kerja, position, rank,
        bank_name, bank_account, npwp, email, signature_data, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      attendanceId,
      meetingId,
      roleType,
      narasumberCategory,
      fullName,
      institution,
      unitKerja,
      position,
      rank,
      bankName,
      bankAccount,
      npwp,
      email,
      signatureData,
      submittedAt
    );

    res.status(201).json({
      ok: true,
      attendance: {
        id: attendanceId,
        meeting_id: meetingId,
        role_type: roleType,
        full_name: fullName,
        institution,
        submitted_at: submittedAt,
      },
    });
  });

  // --- ADMIN / OPERATOR PROTECTED ROUTES (INCLUDES HONORARIUM / NON-HONORARIUM DETAILS) ---
  app.get('/api/admin/meetings', requireOperator, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT
          m.id, m.title, m.description, m.meeting_date, m.start_time, m.end_time,
          m.zoom_link, m.live_embed_url, m.meeting_id_text, m.passcode, m.host_unit,
          m.narasumber_type, m.status, m.is_attendance_open,
          m.minutes_notes, m.summary_text, m.summary_generated_at,
          m.minutes_doc_name, m.minutes_doc_mime,
          CASE WHEN m.minutes_doc_data != '' THEN 1 ELSE 0 END AS has_minutes_doc,
          m.created_by, m.created_at, m.updated_at,
          COUNT(a.id) AS total_attendees,
          SUM(CASE WHEN a.role_type = 'narasumber' THEN 1 ELSE 0 END) AS narasumber_count,
          SUM(CASE WHEN a.role_type = 'peserta' THEN 1 ELSE 0 END) AS peserta_count
        FROM meetings m
        LEFT JOIN attendances a ON a.meeting_id = m.id
        GROUP BY m.id
        ORDER BY
          CASE m.status WHEN 'berlangsung' THEN 0 WHEN 'terjadwal' THEN 1 ELSE 2 END,
          m.meeting_date DESC,
          m.start_time ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const meetings = rows.map(({ has_minutes_doc, ...rest }) => ({
      ...rest,
      has_minutes_doc: Boolean(has_minutes_doc),
    }));

    res.json({ meetings });
  });

  app.post('/api/admin/meetings', requireOperator, (req: AuthenticatedRequest, res) => {
    const title = sanitizeText(req.body?.title, 240);
    const description = sanitizeText(req.body?.description, 1000);
    const meetingDate = sanitizeText(req.body?.meeting_date, 20);
    const startTime = sanitizeText(req.body?.start_time, 10);
    const endTime = sanitizeText(req.body?.end_time, 10);
    const rawZoomLink = sanitizeText(req.body?.zoom_link, 500);
    const rawLiveEmbedUrl = sanitizeText(req.body?.live_embed_url, 500);
    const meetingIdText = sanitizeText(req.body?.meeting_id_text, 64);
    const passcode = sanitizeText(req.body?.passcode, 64);
    const hostUnit = sanitizeText(req.body?.host_unit, 180);
    const narasumberType = req.body?.narasumber_type;
    const status = req.body?.status ?? 'terjadwal';
    const isAttendanceOpen = req.body?.is_attendance_open === false || req.body?.is_attendance_open === 0 ? 0 : 1;

    if (!title || !meetingDate || !startTime || !endTime || !hostUnit) {
      res.status(400).json({ error: 'Nama pertemuan, tanggal, jam mulai/selesai, dan unit kerja wajib diisi.' });
      return;
    }

    const validZoomUrl = validateHttpUrl(rawZoomLink);
    if (!validZoomUrl) {
      res.status(400).json({ error: 'Link pertemuan harus berupa URL valid (http:// atau https://).' });
      return;
    }

    let validLiveEmbedUrl = '';
    if (rawLiveEmbedUrl) {
      const checked = validateHttpUrl(rawLiveEmbedUrl);
      if (!checked) {
        res.status(400).json({ error: 'Link Live Video harus berupa URL valid (http:// atau https://).' });
        return;
      }
      validLiveEmbedUrl = checked;
    }

    if (narasumberType !== 'honorarium' && narasumberType !== 'non_honorarium') {
      res.status(400).json({ error: 'Opsi narasumber harus dipilih: Honorarium atau Non-Honorarium.' });
      return;
    }

    if (status !== 'terjadwal' && status !== 'berlangsung' && status !== 'selesai') {
      res.status(400).json({ error: 'Status pertemuan tidak valid.' });
      return;
    }

    const id = generateId('mtg');
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO meetings (
        id, title, description, meeting_date, start_time, end_time,
        zoom_link, live_embed_url, meeting_id_text, passcode, host_unit,
        narasumber_type, status, is_attendance_open, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      title,
      description,
      meetingDate,
      startTime,
      endTime,
      validZoomUrl,
      validLiveEmbedUrl,
      meetingIdText,
      passcode,
      hostUnit,
      narasumberType,
      status,
      isAttendanceOpen,
      req.operator?.id ?? null,
      nowIso,
      nowIso
    );

    const created = db
      .prepare(
        `SELECT id, title, description, meeting_date, start_time, end_time,
                zoom_link, live_embed_url, meeting_id_text, passcode, host_unit,
                narasumber_type, status, is_attendance_open,
                minutes_notes, summary_text, summary_generated_at,
                minutes_doc_name, minutes_doc_mime,
                CASE WHEN minutes_doc_data != '' THEN 1 ELSE 0 END AS has_minutes_doc,
                created_by, created_at, updated_at
         FROM meetings WHERE id = ?`
      )
      .get(id) as Record<string, unknown>;
    res.status(201).json({
      meeting: { ...created, has_minutes_doc: Boolean(created.has_minutes_doc) },
    });
  });

  app.put('/api/admin/meetings/:id', requireOperator, async (req: AuthenticatedRequest, res) => {
    const id = sanitizeText(req.params.id, 64);
    const existing = db
      .prepare('SELECT id, status, summary_text FROM meetings WHERE id = ?')
      .get(id) as { id: string; status: string; summary_text: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Pertemuan tidak ditemukan.' });
      return;
    }

    const title = sanitizeText(req.body?.title, 240);
    const description = sanitizeText(req.body?.description, 1000);
    const meetingDate = sanitizeText(req.body?.meeting_date, 20);
    const startTime = sanitizeText(req.body?.start_time, 10);
    const endTime = sanitizeText(req.body?.end_time, 10);
    const rawZoomLink = sanitizeText(req.body?.zoom_link, 500);
    const rawLiveEmbedUrl = sanitizeText(req.body?.live_embed_url, 500);
    const meetingIdText = sanitizeText(req.body?.meeting_id_text, 64);
    const passcode = sanitizeText(req.body?.passcode, 64);
    const hostUnit = sanitizeText(req.body?.host_unit, 180);
    const narasumberType = req.body?.narasumber_type;
    const status = req.body?.status ?? 'terjadwal';
    const isAttendanceOpen = req.body?.is_attendance_open === false || req.body?.is_attendance_open === 0 ? 0 : 1;

    if (!title || !meetingDate || !startTime || !endTime || !hostUnit) {
      res.status(400).json({ error: 'Nama pertemuan, tanggal, jam mulai/selesai, dan unit kerja wajib diisi.' });
      return;
    }

    const validZoomUrl = validateHttpUrl(rawZoomLink);
    if (!validZoomUrl) {
      res.status(400).json({ error: 'Link pertemuan harus berupa URL valid (http:// atau https://).' });
      return;
    }

    let validLiveEmbedUrl = '';
    if (rawLiveEmbedUrl) {
      const checked = validateHttpUrl(rawLiveEmbedUrl);
      if (!checked) {
        res.status(400).json({ error: 'Link Live Video harus berupa URL valid (http:// atau https://).' });
        return;
      }
      validLiveEmbedUrl = checked;
    }

    if (narasumberType !== 'honorarium' && narasumberType !== 'non_honorarium') {
      res.status(400).json({ error: 'Opsi narasumber harus dipilih: Honorarium atau Non-Honorarium.' });
      return;
    }

    if (status !== 'terjadwal' && status !== 'berlangsung' && status !== 'selesai') {
      res.status(400).json({ error: 'Status pertemuan tidak valid.' });
      return;
    }

    const updatedAt = new Date().toISOString();

    db.prepare(
      `UPDATE meetings
       SET title = ?, description = ?, meeting_date = ?, start_time = ?, end_time = ?,
           zoom_link = ?, live_embed_url = ?, meeting_id_text = ?, passcode = ?, host_unit = ?,
           narasumber_type = ?, status = ?, is_attendance_open = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      title,
      description,
      meetingDate,
      startTime,
      endTime,
      validZoomUrl,
      validLiveEmbedUrl,
      meetingIdText,
      passcode,
      hostUnit,
      narasumberType,
      status,
      isAttendanceOpen,
      updatedAt,
      id
    );

    let summaryError: string | undefined;
    const becameFinished = status === 'selesai' && existing.status !== 'selesai';
    if (becameFinished && !existing.summary_text.trim()) {
      try {
        await generateAndPersistMeetingSummary(id);
      } catch (err) {
        summaryError =
          err instanceof Error
            ? err.message
            : 'Gagal membuat summary AI otomatis saat rapat selesai.';
      }
    }

    const updated = db
      .prepare(
        `SELECT id, title, description, meeting_date, start_time, end_time,
                zoom_link, live_embed_url, meeting_id_text, passcode, host_unit,
                narasumber_type, status, is_attendance_open,
                minutes_notes, summary_text, summary_generated_at,
                minutes_doc_name, minutes_doc_mime,
                CASE WHEN minutes_doc_data != '' THEN 1 ELSE 0 END AS has_minutes_doc,
                created_by, created_at, updated_at
         FROM meetings WHERE id = ?`
      )
      .get(id) as Record<string, unknown>;

    res.json({
      meeting: { ...updated, has_minutes_doc: Boolean(updated.has_minutes_doc) },
      summary_error: summaryError,
    });
  });

  app.patch('/api/admin/meetings/:id/minutes', requireOperator, (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const existing = db.prepare('SELECT id FROM meetings WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Pertemuan tidak ditemukan.' });
      return;
    }

    const minutesNotes =
      typeof req.body?.minutes_notes === 'string'
        ? req.body.minutes_notes.trim().slice(0, 80_000)
        : undefined;
    const summaryText =
      typeof req.body?.summary_text === 'string'
        ? req.body.summary_text.trim().slice(0, 80_000)
        : undefined;
    const removeDoc = req.body?.remove_doc === true;

    const rawDocName = sanitizeText(req.body?.minutes_doc_name, 160);
    const rawDocMime = sanitizeText(req.body?.minutes_doc_mime, 100);
    const rawDocData =
      typeof req.body?.minutes_doc_data === 'string' ? req.body.minutes_doc_data.trim() : '';

    const updates: string[] = [];
    const params: unknown[] = [];

    if (minutesNotes !== undefined) {
      updates.push('minutes_notes = ?');
      params.push(minutesNotes);
    }
    if (summaryText !== undefined) {
      updates.push('summary_text = ?');
      params.push(summaryText);
    }

    if (removeDoc) {
      updates.push("minutes_doc_name = ''", "minutes_doc_mime = ''", "minutes_doc_data = ''");
    } else if (rawDocData) {
      const normalizedMime = normalizeDocMime(rawDocMime, rawDocName);
      if (!normalizedMime) {
        res.status(400).json({
          error: 'Format dokumen tidak didukung. Unggah file PDF, TXT, MD, atau transkrip Zoom (.vtt/.srt).',
        });
        return;
      }
      const cleanedBase64 = rawDocData.includes(',') ? rawDocData.split(',').pop() || '' : rawDocData;
      const decodedBytes = Buffer.from(cleanedBase64, 'base64');
      if (!decodedBytes.length || decodedBytes.length > 4 * 1024 * 1024) {
        res.status(400).json({ error: 'Ukuran dokumen notulensi maksimal 4 MB.' });
        return;
      }
      updates.push('minutes_doc_name = ?', 'minutes_doc_mime = ?', 'minutes_doc_data = ?');
      params.push(sanitizeFilename(rawDocName || 'notulensi.pdf'), normalizedMime, cleanedBase64);
    }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      params.push(new Date().toISOString(), id);
      db.prepare(`UPDATE meetings SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    }

    const updated = db
      .prepare(
        `SELECT id, title, description, meeting_date, start_time, end_time,
                zoom_link, live_embed_url, meeting_id_text, passcode, host_unit,
                narasumber_type, status, is_attendance_open,
                minutes_notes, summary_text, summary_generated_at,
                minutes_doc_name, minutes_doc_mime,
                CASE WHEN minutes_doc_data != '' THEN 1 ELSE 0 END AS has_minutes_doc,
                created_by, created_at, updated_at
         FROM meetings WHERE id = ?`
      )
      .get(id) as Record<string, unknown>;

    res.json({
      meeting: { ...updated, has_minutes_doc: Boolean(updated.has_minutes_doc) },
    });
  });

  app.post('/api/admin/meetings/:id/ai-summary', requireOperator, async (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const existing = db.prepare('SELECT id FROM meetings WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Pertemuan tidak ditemukan.' });
      return;
    }

    if (typeof req.body?.minutes_notes === 'string') {
      db.prepare('UPDATE meetings SET minutes_notes = ?, updated_at = ? WHERE id = ?').run(
        req.body.minutes_notes.trim().slice(0, 80_000),
        new Date().toISOString(),
        id
      );
    }

    const extraInstruction =
      typeof req.body?.extra_instruction === 'string'
        ? req.body.extra_instruction.trim().slice(0, 1000)
        : undefined;

    try {
      const result = await generateAndPersistMeetingSummary(id, extraInstruction);
      const updated = db
        .prepare(
          `SELECT id, title, description, meeting_date, start_time, end_time,
                  zoom_link, live_embed_url, meeting_id_text, passcode, host_unit,
                  narasumber_type, status, is_attendance_open,
                  minutes_notes, summary_text, summary_generated_at,
                  minutes_doc_name, minutes_doc_mime,
                  CASE WHEN minutes_doc_data != '' THEN 1 ELSE 0 END AS has_minutes_doc,
                  created_by, created_at, updated_at
           FROM meetings WHERE id = ?`
        )
        .get(id) as Record<string, unknown>;

      res.json({
        ...result,
        meeting: { ...updated, has_minutes_doc: Boolean(updated.has_minutes_doc) },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membuat summary AI rapat.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/admin/meetings/:id/minutes-doc', requireOperator, (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const row = db
      .prepare('SELECT minutes_doc_name, minutes_doc_mime, minutes_doc_data FROM meetings WHERE id = ?')
      .get(id) as
      | { minutes_doc_name: string; minutes_doc_mime: string; minutes_doc_data: string }
      | undefined;

    if (!row || !row.minutes_doc_data) {
      res.status(404).json({ error: 'Dokumen notulensi belum diunggah.' });
      return;
    }

    const safeMime = ALLOWED_DOC_MIMES.has(row.minutes_doc_mime)
      ? row.minutes_doc_mime
      : 'application/octet-stream';
    const safeName = sanitizeFilename(row.minutes_doc_name || 'notulensi-rapat');
    const fileBuf = Buffer.from(row.minutes_doc_data, 'base64');

    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(fileBuf);
  });

  app.delete('/api/admin/meetings/:id', requireOperator, (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const info = db.prepare('DELETE FROM meetings WHERE id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Pertemuan tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/attendances', requireOperator, (req, res) => {
    const meetingId = sanitizeText(req.query.meeting_id, 64);
    const roleFilter = sanitizeText(req.query.role_filter, 32);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (meetingId && meetingId !== 'all') {
      conditions.push('a.meeting_id = ?');
      params.push(meetingId);
    }

    if (roleFilter === 'honorarium') {
      conditions.push("a.role_type = 'narasumber' AND a.narasumber_category = 'honorarium'");
    } else if (roleFilter === 'non_honorarium') {
      conditions.push("a.role_type = 'narasumber' AND a.narasumber_category = 'non_honorarium'");
    } else if (roleFilter === 'peserta') {
      conditions.push("a.role_type = 'peserta'");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT
          a.id, a.meeting_id, m.title AS meeting_title, m.meeting_date AS meeting_date,
          a.role_type, a.narasumber_category,
          a.full_name, a.institution, a.unit_kerja, a.position, a.rank,
          a.bank_name, a.bank_account, a.npwp, a.email,
          a.signature_data, a.submitted_at
        FROM attendances a
        JOIN meetings m ON m.id = a.meeting_id
        ${whereClause}
        ORDER BY a.submitted_at DESC`
      )
      .all(...params);

    res.json({ attendances: rows });
  });

  app.delete('/api/admin/attendances/:id', requireOperator, (req, res) => {
    const id = sanitizeText(req.params.id, 64);
    const info = db.prepare('DELETE FROM attendances WHERE id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Data presensi tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/attendances/export', requireOperator, (req, res) => {
    const meetingId = sanitizeText(req.query.meeting_id, 64);
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (meetingId && meetingId !== 'all') {
      conditions.push('a.meeting_id = ?');
      params.push(meetingId);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT
          m.title AS meeting_title, m.meeting_date AS meeting_date,
          a.role_type, a.narasumber_category,
          a.full_name, a.institution, a.unit_kerja, a.position, a.rank,
          a.bank_name, a.bank_account, a.npwp, a.email, a.submitted_at
        FROM attendances a
        JOIN meetings m ON m.id = a.meeting_id
        ${whereClause}
        ORDER BY m.meeting_date DESC, a.submitted_at ASC`
      )
      .all(...params) as Array<{
      meeting_title: string;
      meeting_date: string;
      role_type: string;
      narasumber_category: string | null;
      full_name: string;
      institution: string;
      unit_kerja: string;
      position: string;
      rank: string;
      bank_name: string;
      bank_account: string;
      npwp: string;
      email: string;
      submitted_at: string;
    }>;

    const header = [
      'No',
      'Nama Pertemuan',
      'Tanggal Pertemuan',
      'Kategori Kehadiran',
      'Nama Lengkap',
      'Instansi',
      'Unit Kerja',
      'Pangkat / Golongan',
      'Jabatan',
      'Nama Bank',
      'Nomor Rekening',
      'NPWP',
      'Email',
      'Waktu Presensi (ISO)',
    ];

    const lines = [header.map(csvSafeCell).join(',')];

    rows.forEach((row, index) => {
      const kategori =
        row.role_type === 'narasumber'
          ? row.narasumber_category === 'honorarium'
            ? 'Narasumber (Honorarium)'
            : 'Narasumber (Non-Honorarium)'
          : 'Peserta';

      lines.push(
        [
          index + 1,
          row.meeting_title,
          row.meeting_date,
          kategori,
          row.full_name,
          row.institution,
          row.unit_kerja,
          row.rank || '-',
          row.position,
          row.bank_name || '-',
          row.bank_account || '-',
          row.npwp || '-',
          row.email || '-',
          row.submitted_at,
        ]
          .map(csvSafeCell)
          .join(',')
      );
    });

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rekapan-presensi-biro-osdm-kp2mi.csv"');
    res.send(csvContent);
  });

  // --- OPERATOR ACCOUNTS (READ-ONLY LIST + OWN PASSWORD UPDATE) ---
  app.get('/api/admin/operators', requireOperator, (_req, res) => {
    const operators = db
      .prepare('SELECT id, username, full_name, unit_kerja, role, created_at FROM operators ORDER BY id ASC')
      .all();
    res.json({ operators });
  });

  app.patch('/api/admin/operators/password', requireOperator, (req: AuthenticatedRequest, res) => {
    const currentPassword = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
    const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
      return;
    }

    if (!req.operator) {
      res.status(401).json({ error: 'Tidak terautentikasi.' });
      return;
    }

    const row = db
      .prepare('SELECT password_hash FROM operators WHERE id = ?')
      .get(req.operator.id) as { password_hash: string } | undefined;

    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
      return;
    }

    const newHash = hashPassword(newPassword);
    db.prepare('UPDATE operators SET password_hash = ? WHERE id = ?').run(newHash, req.operator.id);
    res.json({ ok: true });
  });

  // --- VITE / STATIC FRONTEND SERVING ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PORTAL PERTEMUAN BIRO OSDM KP2MI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
