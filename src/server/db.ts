import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'kp2mi.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS operators (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    unit_kerja TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator')),
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    operator_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (operator_id) REFERENCES operators(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meetings (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    meeting_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    zoom_link TEXT NOT NULL,
    live_embed_url TEXT NOT NULL DEFAULT '',
    meeting_id_text TEXT NOT NULL DEFAULT '',
    passcode TEXT NOT NULL DEFAULT '',
    host_unit TEXT NOT NULL,
    narasumber_type TEXT NOT NULL CHECK (narasumber_type IN ('honorarium', 'non_honorarium')),
    status TEXT NOT NULL DEFAULT 'terjadwal' CHECK (status IN ('terjadwal', 'berlangsung', 'selesai')),
    is_attendance_open INTEGER NOT NULL DEFAULT 1,
    minutes_notes TEXT NOT NULL DEFAULT '',
    summary_text TEXT NOT NULL DEFAULT '',
    summary_generated_at TEXT NOT NULL DEFAULT '',
    minutes_doc_name TEXT NOT NULL DEFAULT '',
    minutes_doc_mime TEXT NOT NULL DEFAULT '',
    minutes_doc_data TEXT NOT NULL DEFAULT '',
    created_by INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (created_by) REFERENCES operators(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS attendances (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL,
    role_type TEXT NOT NULL CHECK (role_type IN ('narasumber', 'peserta')),
    narasumber_category TEXT CHECK (narasumber_category IN ('honorarium', 'non_honorarium') OR narasumber_category IS NULL),
    full_name TEXT NOT NULL,
    institution TEXT NOT NULL,
    unit_kerja TEXT NOT NULL,
    position TEXT NOT NULL,
    rank TEXT NOT NULL DEFAULT '',
    bank_name TEXT NOT NULL DEFAULT '',
    bank_account TEXT NOT NULL DEFAULT '',
    npwp TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    signature_data TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_meetings_date ON meetings(meeting_date DESC, start_time ASC);
  CREATE INDEX IF NOT EXISTS idx_attendances_meeting ON attendances(meeting_id, submitted_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
`);

function ensureColumnExists(tableName: string, columnName: string, columnDef: string): void {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

ensureColumnExists('meetings', 'live_embed_url', "TEXT NOT NULL DEFAULT ''");
ensureColumnExists('meetings', 'minutes_notes', "TEXT NOT NULL DEFAULT ''");
ensureColumnExists('meetings', 'summary_text', "TEXT NOT NULL DEFAULT ''");
ensureColumnExists('meetings', 'summary_generated_at', "TEXT NOT NULL DEFAULT ''");
ensureColumnExists('meetings', 'minutes_doc_name', "TEXT NOT NULL DEFAULT ''");
ensureColumnExists('meetings', 'minutes_doc_mime', "TEXT NOT NULL DEFAULT ''");
ensureColumnExists('meetings', 'minutes_doc_data', "TEXT NOT NULL DEFAULT ''");
ensureColumnExists('attendances', 'rank', "TEXT NOT NULL DEFAULT ''");

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

const FIXED_OPERATORS = [
  { username: 'admin1@biroosdmkp2mi', fullName: 'Admin Operator 1 Biro OSDM' },
  { username: 'admin2@biroosdmkp2mi', fullName: 'Admin Operator 2 Biro OSDM' },
  { username: 'admin3@biroosdmkp2mi', fullName: 'Admin Operator 3 Biro OSDM' },
  { username: 'admin4@biroosdmkp2mi', fullName: 'Admin Operator 4 Biro OSDM' },
  { username: 'admin5@biroosdmkp2mi', fullName: 'Admin Operator 5 Biro OSDM' },
];

export function seedFixedOperators(): void {
  const defaultPass = process.env.OPERATOR_DEFAULT_PASSWORD?.trim() || 'KP2MI191919';
  const nowIso = new Date().toISOString();

  const insertOperator = db.prepare(`
    INSERT OR IGNORE INTO operators (username, full_name, unit_kerja, role, password_hash, created_at)
    VALUES (?, ?, ?, 'admin', ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const op of FIXED_OPERATORS) {
      const existing = db
        .prepare('SELECT id FROM operators WHERE username = ?')
        .get(op.username);
      if (!existing) {
        insertOperator.run(
          op.username,
          op.fullName,
          'Biro Organisasi dan Sumber Daya Manusia',
          hashPassword(defaultPass),
          nowIso
        );
      }
    }
  });

  tx();
}

export function seedInitialMeetingsIfNeeded(): void {
  const seeded = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get('initial_meetings_seeded') as { value: string } | undefined;

  if (seeded) return;

  const existingCount = db.prepare('SELECT COUNT(*) as count FROM meetings').get() as { count: number };
  if (existingCount.count > 0) {
    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('initial_meetings_seeded', '1');
    return;
  }

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const nextWeek = new Date(now.getTime() + 3 * 86400000).toISOString().slice(0, 10);
  const isoNow = now.toISOString();

  const insertMeeting = db.prepare(`
    INSERT INTO meetings (
      id, title, description, meeting_date, start_time, end_time,
      zoom_link, meeting_id_text, passcode, host_unit,
      narasumber_type, status, is_attendance_open, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedTx = db.transaction(() => {
    insertMeeting.run(
      'mtg-rakor-osdm-01',
      'Rapat Koordinasi Penataan Organisasi dan Tata Kelola SDM Aparatur KP2MI Tahun 2026',
      'Pembahasan penyelarasan peta jabatan, analisis beban kerja, dan transformasi layanan kepegawaian di lingkungan Kementerian Pelindungan Pekerja Migran Indonesia.',
      todayStr,
      '09:00',
      '12:00',
      'https://zoom.us/j/94827103456',
      '948 2710 3456',
      'OSDM2026',
      'Biro Organisasi dan Sumber Daya Manusia',
      'honorarium',
      'berlangsung',
      1,
      null,
      isoNow,
      isoNow
    );

    insertMeeting.run(
      'mtg-pembinaan-jf-02',
      'Sosialisasi Pembinaan Jabatan Fungsional dan Manajemen Talenta ASN KP2MI',
      'Sosialisasi mekanisme pengangkatan, uji kompetensi, dan pengembangan karier pejabat fungsional bersama Kementerian PANRB dan BKN.',
      tomorrow,
      '13:30',
      '15:30',
      'https://zoom.us/j/92145801923',
      '921 4580 1923',
      'TALENTA26',
      'Biro Organisasi dan Sumber Daya Manusia',
      'non_honorarium',
      'terjadwal',
      1,
      null,
      isoNow,
      isoNow
    );

    insertMeeting.run(
      'mtg-evaluasi-rb-03',
      'Evaluasi Pelaksanaan Reformasi Birokrasi dan Penilaian Kinerja Unit Kerja',
      'Monitoring capaian indikator reformasi birokrasi tematik dan penguatan budaya kerja ASN di seluruh unit kerja dan BP3MI.',
      nextWeek,
      '10:00',
      '12:30',
      'https://zoom.us/j/97612304881',
      '976 1230 4881',
      'RBKP2MI26',
      'Biro Organisasi dan Sumber Daya Manusia',
      'honorarium',
      'terjadwal',
      1,
      null,
      isoNow,
      isoNow
    );

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('initial_meetings_seeded', '1');
  });

  seedTx();
}

seedFixedOperators();
seedInitialMeetingsIfNeeded();
